// Puente: las apps de cada negocio (hechas originalmente para Claude) guardan aquí en Firebase.
// Imita la interfaz claude.use("db" | "user" | "assets" | "downloads") sobre Firestore,
// dentro de apps/<negocio>/..., y con el usuario que entró en la app principal.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, getFirestore, doc as fDoc, collection as fCol, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  onSnapshot as fSnap, query as fQuery, where as fWhere, orderBy as fOrder, limit as fLimit
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig, OWNER_EMAIL } from "../config.js";
import { LINK_INSTALAR, versionNueva } from "../actualizar.js";
import { textoActividad, resumenNegocio, diaLargo, rangoDia, moverDia, ymd } from "../resumen.js";

const NEG = window.__NEG;
const APP_NAMES = { finca: "Libreta de Finca", tuche: "Libreta de Tuche", parqueos: "Parqueo San José", vinos: "Vino de Dios" };
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
// Copia en el teléfono: la finca a veces no tiene señal; lo anotado se sube cuando vuelve
let fs;
try { fs = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }), ignoreUndefinedProperties: true }); }
catch (e) { fs = getFirestore(app); }
const PREFIX = "apps/" + NEG + "/";

// ---------- errores al estilo de Claude ----------
function mapErr(e) {
  const c = (e && e.code) || "";
  const code = c === "permission-denied" ? "invalid_argument" :
    c === "invalid-argument" ? "invalid_argument" :
    c === "resource-exhausted" ? "resource_exhausted" : "unavailable";
  return { code, message: (e && e.message) || code };
}
const wrapP = p => p.catch(e => { throw mapErr(e); });

// ---------- bitácora: todo lo que se anota aquí le llega al dueño ----------
// Cada vez que alguien guarda, cambia o borra algo, se deja una línea en apps/<negocio>/actividad
// que solo el dueño puede leer (la ve en la app DGP Dueño).
const cache = new Map();          // última versión conocida de cada documento ("col/id" -> datos)
let me = { uid: null, nombre: "" };
const SIN_BITACORA = new Set(["fotos", "actividad", "reportes", "meta", "config", "filas"]);
function slim(v, depth) {
  if (v == null || typeof v === "number" || typeof v === "boolean") return v;
  if (typeof v === "string") return v.length > 300 ? undefined : v;
  if (Array.isArray(v)) return { _n: v.length, _u: v.length ? slim(v[v.length - 1], (depth || 0) + 1) : null };
  if (typeof v === "object") {
    if ((depth || 0) > 3) return undefined;
    const o = {};
    for (const [k, x] of Object.entries(v)) { const y = slim(x, (depth || 0) + 1); if (y !== undefined) o[k] = y; }
    return o;
  }
  return undefined;
}
function aplicar(prev, data) {   // igual que update() de Firebase, con "a.b" para campos adentro
  const n = JSON.parse(JSON.stringify(prev || {}));
  for (const [k, v] of Object.entries(data || {})) {
    const ps = k.split("."); let o = n;
    ps.slice(0, -1).forEach(p => { if (typeof o[p] !== "object" || o[p] === null) o[p] = {}; o = o[p]; });
    o[ps[ps.length - 1]] = v;
  }
  return n;
}
function bitacora(path, op, nuevo, antes) {
  try {
    if (!me.uid || isOwner) return;
    const seg = path.split("/"); if (seg.length !== 2 || SIN_BITACORA.has(seg[0])) return;
    // En Vinos varias personas usan la misma cuenta y entran con su PIN: se anota quién entró
    const e = { t: Date.now(), uid: me.uid, nombre: window.__dgpQuien || me.nombre, neg: NEG, col: seg[0], doc: seg[1], op };
    const d = slim(nuevo), p = slim(antes);
    if (d) e.d = d; if (p) e.p = p;
    // El texto se arma aquí, donde están los nombres de animales y productos
    try { e.txt = textoActividad(e, (col, id) => cache.get(col + "/" + id) || null); } catch (x) { }
    setDoc(fDoc(fCol(fs, PREFIX + "actividad")), e).catch(() => { });
  } catch (x) { }
}

// ---------- snapshots ----------
function dSnap(s) {
  const data = s.exists() ? s.data() : undefined;
  return { id: s.id, exists: s.exists(), data: () => data, metadata: { fromCache: s.metadata.fromCache, hasPendingWrites: s.metadata.hasPendingWrites } };
}
function qSnap(s) {
  const docs = s.docs.map(dSnap);
  const byId = new Map(docs.map(d => [d.id, d]));
  return {
    docs, size: docs.length, empty: !docs.length,
    metadata: { fromCache: s.metadata.fromCache, hasPendingWrites: s.metadata.hasPendingWrites },
    docChanges: () => s.docChanges().map(ch => ({ type: ch.type, doc: byId.get(ch.doc.id) || dSnap(ch.doc), oldIndex: ch.oldIndex, newIndex: ch.newIndex }))
  };
}

// ---------- referencias ----------
function DocRef(path) {
  const ref = fDoc(fs, PREFIX + path);
  return {
    id: ref.id, path,
    get: () => wrapP(getDoc(ref).then(s => { if (s.exists()) cache.set(path, s.data()); return dSnap(s); })),
    set: data => { const antes = cache.get(path); return wrapP(setDoc(ref, data)).then(r => { bitacora(path, antes ? "cambio" : "nuevo", data, antes); cache.set(path, JSON.parse(JSON.stringify(data))); return r; }); },
    update: data => { const antes = cache.get(path); return wrapP(updateDoc(ref, data)).then(r => { const n = aplicar(antes, data); bitacora(path, "cambio", n, antes); cache.set(path, n); return r; }); },
    delete: () => { const antes = cache.get(path); return wrapP(deleteDoc(ref)).then(r => { bitacora(path, "borrado", null, antes); cache.delete(path); return r; }); },
    acquire: async () => ({ acquired: true }),
    onSnapshot: (next, error) => fSnap(ref, { includeMetadataChanges: false }, s => { if (s.exists()) cache.set(path, s.data()); next(dSnap(s)); }, e => error && error(mapErr(e))),
    collection: sub => Coll(path + "/" + sub)
  };
}
function Query(path, cons) {
  const build = () => fQuery(fCol(fs, PREFIX + path), ...cons);
  return {
    where: (f, op, v) => Query(path, cons.concat(fWhere(f, op, v))),
    orderBy: (f, dir) => Query(path, cons.concat(fOrder(f, dir || "asc"))),
    limit: n => Query(path, cons.concat(fLimit(n))),
    get: () => wrapP(getDocs(build()).then(s => { s.docs.forEach(d => cache.set(path + "/" + d.id, d.data())); return qSnap(s); })),
    onSnapshot: (next, error) => fSnap(build(), s => { s.docs.forEach(d => cache.set(path + "/" + d.id, d.data())); next(qSnap(s)); }, e => error && error(mapErr(e)))
  };
}
function Coll(path) {
  const q = Query(path, []);
  return Object.assign({}, q, {
    path,
    doc: id => DocRef(path + "/" + (id || fDoc(fCol(fs, PREFIX + path)).id)),
    add: async data => { const r = DocRef(path + "/" + fDoc(fCol(fs, PREFIX + path)).id); await r.set(data); return r; }
  });
}
const DB = { doc: p => DocRef(p), collection: p => Coll(p) };

// ---------- fotos: se guardan achicadas en apps/<negocio>/fotos ----------
const fotos = new Map();
function cargarImg(blob) {
  return new Promise((ok, no) => { const u = URL.createObjectURL(blob), i = new Image(); i.onload = () => { ok(i); setTimeout(() => URL.revokeObjectURL(u), 1000); }; i.onerror = () => { URL.revokeObjectURL(u); no(new Error("foto")); }; i.src = u; });
}
async function aTexto(blob) {
  const img = await cargarImg(blob);
  for (const [lado, q] of [[1280, .72], [1024, .62], [800, .55], [640, .5]]) {
    const k = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    const url = c.toDataURL("image/jpeg", q);
    if (url.length < 900000) return url;   // Firebase guarda hasta ~1 MB por registro
  }
  throw { code: "invalid_argument", message: "La foto es muy grande." };
}
const ASSETS = {
  upload: async blob => {
    const data = await aTexto(blob);
    const ref = fDoc(fCol(fs, PREFIX + "fotos"));
    await wrapP(setDoc(ref, { data, t: Date.now(), uid: me.uid }));
    fotos.set(ref.id, Promise.resolve(data));
    return { id: ref.id, url: "/_blob/" + ref.id };
  }
};
function foto(id) {
  if (!fotos.has(id)) fotos.set(id, getDoc(fDoc(fs, PREFIX + "fotos/" + id)).then(s => s.exists() ? s.data().data : null).catch(() => { fotos.delete(id); return null; }));
  return fotos.get(id);
}
// Las apps piden las fotos como "/_blob/<id>": aquí se cambian por la foto guardada en Firebase
const VACIO = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
function arreglarImg(img) {
  const src = img.getAttribute("src") || "", i = src.indexOf("/_blob/");
  if (i < 0) return;
  const id = decodeURIComponent(src.slice(i + 7));
  img.setAttribute("src", VACIO); img.dataset.blob = id;
  foto(id).then(u => { if (img.dataset.blob !== id) return; if (u && String(u).startsWith("data:image/")) img.setAttribute("src", u); else img.alt = "Foto no disponible"; });
}
function vigilarFotos() {
  const todo = root => { if (root.tagName === "IMG") arreglarImg(root); if (root.querySelectorAll) root.querySelectorAll('img[src*="/_blob/"]').forEach(arreglarImg); };
  todo(document.body);
  new MutationObserver(ms => ms.forEach(m => {
    if (m.type === "attributes") { if (m.target.tagName === "IMG") arreglarImg(m.target); }
    else m.addedNodes.forEach(n => { if (n.nodeType === 1) todo(n); });
  })).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["src"] });
}

// ---------- usuario ----------
let current = null, isOwner = false;
const USER = {
  id: async () => current ? current.uid : null,
  // Estas apps son solo de empleados: el dueño trabaja desde el motherboard
  isOwner: async () => false,
  canEdit: async () => false,
  can: async () => true,
  profiles: async ids => {
    const out = {};
    await Promise.all((ids || []).map(async id => {
      try { const s = await getDoc(fDoc(fs, "users/" + id)); if (s.exists()) out[id] = { name: s.data().nombre || s.data().email || "" }; } catch (e) { }
    }));
    return out;
  }
};

// ---------- barra de arriba: volver y "Resumen del día" ----------
function bar(multi, mb) {
  const b = document.createElement("div");
  b.setAttribute("role", "navigation");
  b.setAttribute("aria-label", "DGP");
  b.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;padding:calc(6px + env(safe-area-inset-top)) 10px 6px;background:#17251D;color:#fff;font:600 13px Inter,system-ui,sans-serif;position:relative;z-index:50";
  const left = document.createElement("a");
  left.style.cssText = "color:#fff;text-decoration:none;padding:8px 4px;min-height:40px;display:inline-flex;align-items:center";
  if (multi) { left.href = mb ? "../index.html#" + NEG : "../index.html"; left.textContent = mb ? "‹ Motherboard" : "‹ Mis apps"; }
  else { left.href = "../index.html#cuenta"; left.textContent = "DGP · " + APP_NAMES[NEG] + " ›"; left.setAttribute("aria-label", "Mi cuenta"); }
  const r = document.createElement("button");
  r.type = "button"; r.textContent = "Resumen del día"; r.id = "dgp-resumen";
  r.style.cssText = "font:600 13px Inter,system-ui,sans-serif;color:#17251D;background:#CFE6D8;border:0;border-radius:999px;padding:8px 14px;min-height:40px;cursor:pointer";
  r.onclick = () => resumen(ymd(new Date()));
  if (NEG === "vinos") b.append(left); else b.append(left, r);   // Vinos trae su propio "Resumen del día"
  document.body.prepend(b);
  // Aviso de versión nueva: se baja con el mismo link y se instala encima
  versionNueva().then(v => {
    if (!v || !LINK_INSTALAR) return;
    const a = document.createElement("a");
    a.href = LINK_INSTALAR; a.id = "dgp-nueva";
    a.textContent = "Hay una versión nueva de DGP · toca para bajarla";
    a.style.cssText = "display:block;background:#FFF4D6;color:#5A4300;font:600 13px Inter,system-ui,sans-serif;text-align:center;padding:10px 12px;text-decoration:none";
    b.after(a);
  });
}
function copiar(t) {
  const viejo = () => { const x = document.createElement("textarea"); x.value = t; x.setAttribute("readonly", ""); x.style.cssText = "position:fixed;top:-1000px"; document.body.append(x); x.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (e) { } x.remove(); return ok; };
  try { return navigator.clipboard.writeText(t).then(() => true, viejo); } catch (e) { return Promise.resolve(viejo()); }
}
let caja = null;
async function resumen(dia) {
  if (!caja) {
    caja = document.createElement("div");
    caja.setAttribute("role", "dialog"); caja.setAttribute("aria-modal", "true"); caja.setAttribute("aria-label", "Resumen del día");
    caja.style.cssText = "position:fixed;inset:0;z-index:1000;background:rgba(10,20,14,.55);display:flex;align-items:flex-end;justify-content:center;font-family:Inter,system-ui,sans-serif";
    caja.addEventListener("click", e => { if (e.target === caja) caja.remove(); });
  }
  const hoy = ymd(new Date());
  caja.innerHTML = '<div style="background:#fff;color:#17251D;width:100%;max-width:560px;max-height:92vh;border-radius:20px 20px 0 0;padding:16px 16px calc(16px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:12px">' +
    '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><strong style="font-size:18px">Resumen del día</strong><button type="button" data-r="x" style="font:600 14px Inter,sans-serif;background:none;border:0;padding:10px;min-height:44px;cursor:pointer;color:#17251D">Cerrar</button></div>' +
    '<div style="display:flex;align-items:center;gap:8px"><button type="button" data-r="-1" aria-label="Día anterior" style="font:700 18px Inter,sans-serif;width:44px;height:44px;border-radius:12px;border:1px solid #C9D3CC;background:#fff;cursor:pointer">‹</button><strong style="flex:1;text-align:center;font-size:15px">' + diaLargo(dia) + '</strong><button type="button" data-r="1" aria-label="Día siguiente" ' + (dia >= hoy ? "disabled " : "") + 'style="font:700 18px Inter,sans-serif;width:44px;height:44px;border-radius:12px;border:1px solid #C9D3CC;background:#fff;cursor:pointer' + (dia >= hoy ? ";opacity:.35" : "") + '">›</button></div>' +
    '<pre id="dgp-rtexto" style="white-space:pre-wrap;font:14px/1.5 Inter,system-ui,sans-serif;background:#F4F5F2;border-radius:12px;padding:12px;margin:0;overflow:auto;flex:1;min-height:120px">Cargando…</pre>' +
    '<button type="button" data-r="c" disabled style="font:600 16px Inter,sans-serif;color:#fff;background:#2D6A4F;border:0;border-radius:14px;min-height:52px;cursor:pointer">Copiar para WhatsApp</button></div>';
  if (!caja.isConnected) document.body.append(caja);
  caja.querySelector('[data-r="x"]').onclick = () => caja.remove();
  caja.querySelector('[data-r="-1"]').onclick = () => resumen(moverDia(dia, -1));
  caja.querySelector('[data-r="1"]').onclick = () => { if (dia < hoy) resumen(moverDia(dia, 1)); };
  const pre = caja.querySelector("#dgp-rtexto"), cb = caja.querySelector('[data-r="c"]');
  let texto = "";
  try {
    const [a, z] = rangoDia(dia);
    const s = await getDocs(fQuery(fCol(fs, PREFIX + "actividad"), fWhere("t", ">=", a), fWhere("t", "<", z), fOrder("t", "asc")));
    const ls = s.docs.map(d => ({ ...d.data(), neg: NEG }));
    texto = ("*Resumen del día · " + APP_NAMES[NEG] + "*\n" + diaLargo(dia) + "\n\n" + resumenNegocio(NEG, dia, ls, x => x.txt || textoActividad(x, (c, i) => cache.get(c + "/" + i) || null))).trim();
  } catch (e) { texto = "No se pudo armar el resumen. Revisa tu internet."; }
  if (!caja.isConnected || pre !== caja.querySelector("#dgp-rtexto")) return;
  pre.textContent = texto; cb.disabled = false;
  cb.onclick = async () => { const ok = await copiar(texto); cb.textContent = ok ? "¡Copiado! Pégalo en WhatsApp" : "No se pudo copiar"; setTimeout(() => { if (cb.isConnected) cb.textContent = "Copiar para WhatsApp"; }, 2500); };
}

// ---------- arranque ----------
onAuthStateChanged(auth, async user => {
  if (!user) { location.replace("../index.html"); return; }
  current = user;
  isOwner = !!(user.email && user.email.toLowerCase() === OWNER_EMAIL.toLowerCase());
  let negocios = [];
  me = { uid: user.uid, nombre: user.displayName || (user.email || "").split("@")[0] };
  if (!isOwner) {
    // El acceso lo da el dueño: por su cuenta (users) o por su correo (permisos)
    const mail = (user.email || "").trim().toLowerCase();
    const acc = { u: [], p: [] };
    try { const s = await getDoc(fDoc(fs, "users/" + user.uid)); if (s.exists()) { acc.u = s.data().negocios || []; if (s.data().nombre) me.nombre = s.data().nombre; } } catch (e) { }
    try { const s = await getDoc(fDoc(fs, "permisos/" + mail)); if (s.exists()) acc.p = s.data().negocios || []; } catch (e) { }
    negocios = [...new Set([...acc.u, ...acc.p])];
    const puede = () => [...acc.u, ...acc.p].some(n => n === NEG || n === "dgp");
    if (!puede()) { location.replace("../index.html"); return; }
    // Si el dueño le quita el acceso, la app se cierra sola y queda esperando
    const revisar = () => { if (!puede()) location.replace("../index.html"); };
    fSnap(fDoc(fs, "users/" + user.uid), s => { acc.u = s.exists() ? (s.data().negocios || []) : []; revisar(); }, () => { });
    fSnap(fDoc(fs, "permisos/" + mail), s => { acc.p = s.exists() ? (s.data().negocios || []) : []; revisar(); }, () => { });
  }
  const opciones = isOwner || negocios.includes("dgp") || negocios.filter(n => ["finca", "tuche", "parqueos", "vinos"].includes(n)).length > 1;
  window.__dgpOwner = isOwner || negocios.includes("dgp");   // el dueño entra a Vinos sin PIN
  const ready = () => { bar(opciones, isOwner || negocios.includes("dgp")); vigilarFotos(); };
  if (document.body) ready(); else document.addEventListener("DOMContentLoaded", ready);
  document.title = APP_NAMES[NEG] + " · DGP";
  window.__shimResolve({
    use: async name => name === "db" ? DB : name === "user" ? USER : name === "assets" ? ASSETS : null
  });
});
