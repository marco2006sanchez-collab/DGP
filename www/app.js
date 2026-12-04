import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, updateProfile, sendPasswordResetEmail, deleteUser, reauthenticateWithCredential, EmailAuthProvider } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, addDoc, setDoc, updateDoc, deleteDoc, getDoc, getDocs, onSnapshot, query, where, orderBy, limit } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig, OWNER_EMAIL } from "./config.js";
import { LINK_INSTALAR, MI_VERSION, versionNueva } from "./actualizar.js";
import { textoActividad, resumenNegocio, diaLargo, rangoDia, moverDia, hora as horaDe, ymd } from "./resumen.js";

// ---------- negocios ----------
const NEG = [
  { id: "finca", name: "Finca", sub: "Ganado, cultivos y reportes del mandador" },
  { id: "tuche", name: "Tuche", sub: "Back hoe: facturas, gastos y pagos" },
  { id: "parqueos", name: "Parqueos", sub: "Administración de parqueos" },
  { id: "vinos", name: "Vinos", sub: "Reportes desde Facture CR" }
];
const VARIANTS = {
  dueno: { name: "DGP Dueño", sub: "Motherboard de tus negocios" },
  finca: { name: "Libreta de Finca", sub: "Reportes de la finca" },
  tuche: { name: "Libreta de Tuche", sub: "Facturas y gastos" },
  parqueos: { name: "Parqueo San José", sub: "Entradas, salidas y mensuales" },
  vinos: { name: "Vino de Dios", sub: "Reportes desde Facture CR" }
};
const VAR = { name: "DGP", sub: "Desarrollos González Pinto" };
const NEGMAP = Object.fromEntries(NEG.map(n => [n.id, n]));
// A qué le puedes dar acceso a cada persona
const ACCESOS = [
  { id: "finca", name: "Finca", largo: "Finca (Libreta de Finca)" },
  { id: "tuche", name: "Tuche", largo: "Tuche (Libreta de Tuche)" },
  { id: "parqueos", name: "Parqueo", largo: "Parqueo San José" },
  { id: "vinos", name: "Vinos", largo: "Vino de Dios (suben el Excel de Facture; cada quien entra con su PIN)" },
  { id: "dgp", name: "Motherboard", largo: "Motherboard (ve todo, como tú)" }
];
// Negocios que tienen su propia app (las de antes). Vinos todavía usa la vista general.
const APPS = { finca: "Libreta de Finca", tuche: "Libreta de Tuche", parqueos: "Parqueo San José", vinos: "Vino de Dios" };
const FINCA_INICIAL = {
  animales: [
    { nombre: "Vacas de carne", cantidad: 18 },
    { nombre: "Vacas de leche", cantidad: 2 },
    { nombre: "Toro", cantidad: 1 },
    { nombre: "Chanchos", cantidad: 3 }
  ],
  cultivos: [
    { nombre: "Culantro", nota: "Recién naciendo" },
    { nombre: "Caña y pasto de corte", nota: "Unas 2 hectáreas" },
    { nombre: "Vivero", nota: "Tomate cherry y uchuva" },
    { nombre: "Próximos cultivos", nota: "Pepino, tomate, cebolla, maíz" }
  ]
};

// ---------- estado ----------
const S = {
  authReady: false, user: null, profile: null, perm: null, perms: [], isOwner: false, esDueno: false, started: false,
  view: "inicio", mov: [], rep: [], pend: [], inv: {}, users: [], planilla: {}, qOffset: 0, iOffset: 0, noAccess: false, confirmPay: null,
  A: { fincaMovs: [], fincaRep: {}, fincaTrab: [], fincaAni: [], fLeche: [], fAlim: [], fAlmov: [], fCult: [], fTareas: [], fNotas: [], tCobros: [], tFact: [], tGast: [], tPagos: {}, tAj: null, pDentro: [], pHist: [], pCli: [], vImp: [], vFilas: [], vCfg: {}, act: {} },
  loaded: false, sheet: null, busy: false, confirmDel: null,
  authMode: "login", authErr: "", configOk: true
};
let unsubs = [], negUnsubs = [], repInitDone = false;

const configOk = !String(firebaseConfig.apiKey || "").includes("PEGAR") && !OWNER_EMAIL.includes("TU_CORREO");
S.configOk = configOk;
let auth = null, db = null;
if (configOk) {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  // Guarda una copia en el teléfono: funciona sin señal y sube todo cuando vuelve
  try { db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }), ignoreUndefinedProperties: true }); }
  catch (e) { db = getFirestore(app); }
}

// ---------- utilidades ----------
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
function today() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
function money(n) { n = Number(n) || 0; return (n < 0 ? "−" : "") + "₡" + Math.round(Math.abs(n)).toLocaleString("es-CR"); }
function fdate(f) { if (!f) return ""; const p = f.split("-"); return Number(p[2]) + " " + MESES[Number(p[1]) - 1].slice(0, 3); }
function negName(id) { return NEGMAP[id] ? NEGMAP[id].name : id; }
function toast(msg) { const t = $("toast"); t.innerHTML = '<div class="toast" role="status">' + esc(msg) + "</div>"; clearTimeout(toast._t); toast._t = setTimeout(() => { t.innerHTML = ""; }, 2800); }
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
const rows = snap => snap.docs.map(d => ({ id: d.id, ...d.data() }));
const emailKey = e => String(e || "").trim().toLowerCase();
// El acceso de un empleado viene de su cuenta (users) o de su correo (permisos, lo agrega el dueño)
const accesos = () => [...new Set([
  ...(S.profile && Array.isArray(S.profile.negocios) ? S.profile.negocios : []),
  ...(S.perm && Array.isArray(S.perm.negocios) ? S.perm.negocios : [])])];
const myNegocios = () => S.isOwner ? NEG.map(n => n.id) : accesos().filter(n => NEGMAP[n]);
// "dgp" = acceso al motherboard (lo da el dueño en Usuarios)
const tieneMB = () => S.esDueno || accesos().includes("dgp");

const num = v => { const n = parseFloat(String(v == null ? "" : v).replace(/\s/g, "").replace(",", ".")); return isFinite(n) ? n : 0; };
function tucheMes(mk) {
  const A = S.A;
  const tot = f => f.tipo === "hora" ? num(f.horas) * num(f.tarifa) : num(f.monto);
  const fact = A.tFact.filter(f => (f.fecha || "").startsWith(mk)).reduce((a, f) => a + tot(f), 0);
  const gasto = A.tGast.filter(g => (g.fecha || "").startsWith(mk)).reduce((a, g) => a + num(g.monto), 0);
  // Salario y seguro de Tuche cuentan como gasto cuando los marcas pagados (igual que en la finca)
  const pagos = Object.values(A.tPagos).filter(x => (x.fecha || "").startsWith(mk)).reduce((a, x) => a + num(x.monto), 0);
  return { inc: fact, gas: gasto + pagos };
}
function totals(neg, mkIn) {
  const mk = mkIn || today().slice(0, 7); let inc = 0, gas = 0;
  S.mov.forEach(m => {
    if (neg && m.negocio !== neg) return;
    if (!m.fecha || !m.fecha.startsWith(mk)) return;
    if (m.tipo === "ingreso") inc += Number(m.monto) || 0; else gas += Number(m.monto) || 0;
  });
  if (S.isOwner && (!neg || neg === "finca")) S.A.fincaMovs.forEach(m => {
    if (!(m.fecha || "").startsWith(mk)) return;
    if (m.tipo === "ingreso") inc += num(m.monto); else if (m.tipo === "gasto") gas += num(m.monto);
  });
  if (S.isOwner && (!neg || neg === "tuche")) { const t = tucheMes(mk); inc += t.inc; gas += t.gas; }
  if (S.isOwner && (!neg || neg === "vinos")) { const v = vinosMes(mk); inc += v.ventas; if (v.costo) gas += v.ventas - v.util; }
  return { inc, gas, bal: inc - gas };
}
const aniLabel = id => { const a = (S.A.fincaAll || []).find(x => x.id === id); return a ? "#" + a.arete + (a.nombre ? " " + a.nombre : "") : "animal"; };
// Reportes que llegan desde la Libreta de Finca, en el mismo formato que los demás
function fincaReportes() {
  const out = [];
  Object.entries(S.A.fincaRep).forEach(([uid, items]) => items.forEach(r => {
    const u = S.users.find(x => x.id === uid);
    const tipo = r.tipo, Qm = v => money(num(v));
    const txt = tipo === "ordeno" ? "Ordeño · " + num(r.litros) + " L" :
      tipo === "consumo" ? "Consumo de alimento · " + num(r.cantidad) + (r.consumidor ? " · " + r.consumidor : "") :
      tipo === "pesaje" ? "Pesaje · " + aniLabel(r.animalId) + " · " + num(r.lb) + " kg" :
      tipo === "sanidad" ? (r.sanTipo || "Sanidad") + (r.producto ? ": " + r.producto : "") :
      tipo === "gasto" ? "Gasto · " + Qm(r.monto) :
      tipo === "tarea" ? "Tarea hecha" + (r.tareaTxt ? ": " + r.tareaTxt : "") : "Novedad";
    const creado = typeof r.creado === "number" ? r.creado : (Date.parse(r.creado) || Date.parse(r.fecha) || 0);
    out.push({ id: "f-" + uid + "-" + r._id, negocio: "finca", texto: txt + (r.nota ? "\n" + r.nota : ""), fecha: r.fecha || "", autorUid: uid, autorNombre: u ? (u.nombre || u.email) : "", creado, app: true, estado: r.estado || "pendiente", _uid: uid, _rid: r._id });
  }));
  return out;
}
const allReports = () => S.rep.concat(S.isOwner ? fincaReportes() : []).sort((a, b) => (b.creado || 0) - (a.creado || 0));
function unseen(neg) {
  const seen = Number(lsGet("visto_" + neg) || 0);
  return allReports().filter(r => r.negocio === neg && (r.creado || 0) > seen && r.autorUid !== (S.user && S.user.uid)).length +
    (S.A.act[neg] || []).filter(a => (a.t || 0) > seen).length;
}
function markSeen(neg) { lsSet("visto_" + neg, String(Date.now())); }

// ---------- quincenas ----------
const CON_PLANILLA = []; // Los salarios de Finca y Tuche se llevan dentro de sus propias apps
const PLANILLA_INICIAL = {
  finca: { empleados: [
    { id: "marcelino", nombre: "Marcelino", puesto: "Mandador", salario: 0, seguro: 0 },
    { id: "tachi", nombre: "Tachi", puesto: "Peón", salario: 0, seguro: 0 },
    { id: "jeancarlos", nombre: "Jean Carlos", puesto: "Peón", salario: 0, seguro: 0 }
  ] },
  tuche: { empleados: [
    { id: "tuche", nombre: "Tuche", puesto: "Operador de back hoe", salario: 0, seguro: 0 }
  ] }
};
function quincenaKey(offset) {
  const d = new Date(); let y = d.getFullYear(), m = d.getMonth(), q = d.getDate() <= 15 ? 1 : 2;
  let idx = (y * 12 + m) * 2 + (q - 1) + (offset || 0);
  q = (idx % 2) + 1; idx = Math.floor(idx / 2); y = Math.floor(idx / 12); m = idx % 12;
  return y + "-" + String(m + 1).padStart(2, "0") + "-q" + q;
}
function quincenaLabel(key) {
  const [y, m, q] = key.split("-");
  return (q === "q1" ? "1ra" : "2da") + " quincena de " + MESES[Number(m) - 1] + (Number(y) !== new Date().getFullYear() ? " " + y : "");
}

// ---------- suscripciones ----------
function clearSubs() { unsubs.forEach(u => u()); negUnsubs.forEach(u => u()); unsubs = []; negUnsubs = []; repInitDone = false; }
function err(e) { console.warn(e); if (e && e.code === "permission-denied") toast("No tienes permiso para ver parte de esta información."); }

function startOwner() {
  unsubs.push(onSnapshot(query(collection(db, "movimientos"), orderBy("creado", "desc"), limit(1000)), s => {
    S.mov = rows(s).sort((a, b) => (b.fecha || "").localeCompare(a.fecha || "") || (b.creado || 0) - (a.creado || 0));
    S.loaded = true; render();
  }, err));
  unsubs.push(onSnapshot(query(collection(db, "reportes"), orderBy("creado", "desc"), limit(300)), s => {
    if (repInitDone) {
      s.docChanges().forEach(ch => {
        const r = ch.doc.data();
        if (ch.type === "added" && r.autorUid !== S.user.uid) showBanner(r);
      });
    }
    repInitDone = true; S.rep = rows(s); render();
  }, err));
  unsubs.push(onSnapshot(query(collection(db, "pendientes"), orderBy("creado", "asc"), limit(500)), s => { S.pend = rows(s); render(); }, err));
  if (S.esDueno) {
    unsubs.push(onSnapshot(query(collection(db, "users"), orderBy("creado", "asc")), s => { S.users = rows(s); render(); }, err));
    unsubs.push(onSnapshot(collection(db, "permisos"), s => { S.perms = rows(s); render(); }, err));
    importarDatosIniciales();
  }
  const A = S.A, sub = (ref, fn) => unsubs.push(onSnapshot(ref, fn, err));
  sub(collection(db, "apps/finca/movs"), s => { A.fincaMovs = rows(s); render(); });
  // Bitácora: todo lo que anotan en las apps de cada negocio
  // ...y te avisa al momento cuando llega algo nuevo
  NEG.forEach(n => {
    let primera = true;
    sub(query(collection(db, "apps/" + n.id + "/actividad"), orderBy("t", "desc"), limit(300)), s => {
      A.act[n.id] = rows(s).map(a => ({ ...a, neg: a.neg || n.id }));
      if (!primera) s.docChanges().forEach(ch => {
        if (ch.type !== "added") return;
        const a = { ...ch.doc.data(), neg: n.id };
        if (a.uid !== S.user.uid && Date.now() - (a.t || 0) < 600000) showBanner({ negocio: n.id, autorNombre: a.nombre, texto: actTexto(a), titulo: negName(n.id) });
      });
      primera = false; render();
    });
  });
  const repSubs = {};
  let fincaInit = false;
  sub(collection(db, "apps/finca/reportes"), s => {
    s.docs.forEach(d => {
      const uid = d.id; if (repSubs[uid]) return; repSubs[uid] = true; let first = true;
      sub(collection(db, "apps/finca/reportes/" + uid + "/items"), s2 => {
        if (!first && fincaInit) s2.docChanges().forEach(ch => { if (ch.type === "added") { const u = S.users.find(x => x.id === uid); showBanner({ negocio: "finca", autorNombre: u ? u.nombre : "", texto: "Reporte desde la Libreta de Finca" }); } });
        first = false; A.fincaRep[uid] = s2.docs.map(x => ({ ...x.data(), _id: x.id })); render();
      });
    });
    setTimeout(() => { fincaInit = true; }, 4000);
  });
  sub(collection(db, "apps/finca/leche"), s => { A.fLeche = rows(s); render(); });
  sub(collection(db, "apps/finca/alimentos"), s => { A.fAlim = rows(s); render(); });
  sub(collection(db, "apps/finca/almov"), s => { A.fAlmov = rows(s); render(); });
  sub(collection(db, "apps/finca/cultivos"), s => { A.fCult = rows(s); render(); });
  sub(collection(db, "apps/finca/tareas"), s => { A.fTareas = rows(s); render(); });
  sub(collection(db, "apps/finca/notas"), s => { A.fNotas = rows(s); render(); });
  sub(collection(db, "apps/tuche/cobros"), s => { A.tCobros = rows(s); render(); });
  sub(collection(db, "apps/finca/animales"), s => { A.fincaAll = rows(s); A.fincaAni = A.fincaAll.filter(a => a.estado === "activo"); render(); });
  sub(collection(db, "apps/finca/trabajadores"), s => { A.fincaTrab = rows(s).sort((a, b) => (a.nombre || "").localeCompare(b.nombre || "", "es")); render(); });
  sub(collection(db, "apps/tuche/pagos"), s => { A.tPagos = Object.fromEntries(rows(s).map(x => [x.id, x])); render(); });
  sub(collection(db, "apps/tuche/facturas"), s => { A.tFact = rows(s); render(); });
  sub(collection(db, "apps/tuche/gastos"), s => { A.tGast = rows(s); render(); });
  sub(doc(db, "apps/tuche/ajustes/app"), d => { A.tAj = d.exists() ? d.data() : null; render(); });
  sub(query(collection(db, "apps/parqueos/movimientos"), where("estado", "==", "dentro")), s => { A.pDentro = rows(s); render(); });
  sub(query(collection(db, "apps/parqueos/movimientos"), orderBy("entrada", "desc"), limit(150)), s => { A.pHist = rows(s); render(); });
  sub(collection(db, "apps/parqueos/clientes"), s => { A.pCli = rows(s).filter(c => c.inicio && c.nombre); render(); });
  sub(collection(db, "apps/vinos/imports"), s => { A.vImp = rows(s); render(); });
  sub(collection(db, "apps/vinos/filas"), s => { A.vFilas = rows(s); render(); });
  sub(collection(db, "apps/vinos/config"), s => { const a = rows(s).find(d => d.id === "ajustes"); A.vCfg = a || {}; render(); });
  CON_PLANILLA.forEach(neg => unsubs.push(onSnapshot(doc(db, "planilla", neg), d => {
    if (d.exists()) S.planilla[neg] = d.data();
    else if (!d.metadata.fromCache) setDoc(doc(db, "planilla", neg), PLANILLA_INICIAL[neg]).catch(err);
    render();
  }, err)));
  unsubs.push(onSnapshot(doc(db, "inventario", "finca"), d => {
    if (d.exists()) S.inv.finca = d.data();
    else if (!d.metadata.fromCache) setDoc(doc(db, "inventario", "finca"), FINCA_INICIAL).catch(err);
    render();
  }, err));
}

// Una sola vez: pasa los datos que ya tenías en las apps de Claude (animales, cultivos, trabajadores…)
async function importarDatosIniciales() {
  try {
    const marca = doc(db, "apps/finca/meta/importado");
    if ((await getDoc(marca)).exists()) return;
    const res = await fetch("apps/datos-iniciales.json"); if (!res.ok) return;
    const data = await res.json();
    for (const [neg, cols] of Object.entries(data))
      for (const [col, docs] of Object.entries(cols))
        for (const [id, body] of Object.entries(docs)) {
          const ref = doc(db, "apps/" + neg + "/" + col + "/" + id);
          if (!(await getDoc(ref)).exists()) await setDoc(ref, body);
        }
    await setDoc(marca, { en: Date.now() });
    toast("Se pasaron los datos de la finca que ya tenías.");
  } catch (e) { err(e); }
}

function startWorker() {
  const uid = S.user.uid;
  unsubs.push(onSnapshot(doc(db, "users", uid), d => {
    S.profile = d.exists() ? d.data() : null; S.gotProfile = true;
    subscribeNegocios(); render();
  }, e => { S.gotProfile = true; err(e); render(); }));
  unsubs.push(onSnapshot(doc(db, "permisos", emailKey(S.user.email)), d => {
    S.perm = d.exists() ? d.data() : null; S.gotPerm = true;
    subscribeNegocios(); render();
  }, () => { S.perm = null; S.gotPerm = true; subscribeNegocios(); render(); }));
  unsubs.push(onSnapshot(query(collection(db, "movimientos"), where("autorUid", "==", uid)), s => {
    S.mov = rows(s).sort((a, b) => (b.creado || 0) - (a.creado || 0)); S.loaded = true; render();
  }, err));
}
let subscribedKey = "";
// Empleado: según lo que le dio el dueño, va al motherboard, directo a su app, o elige entre sus apps
function subscribeNegocios() {
  if (!S.gotProfile || !S.gotPerm) return;   // esperar a tener las dos cosas antes de decidir
  if ((location.hash || "") === "#cuenta") return;
  const key = accesos().slice().sort().join(",");
  if (key === subscribedKey) return;
  subscribedKey = key;
  if (tieneMB()) {
    if (!S.started) { S.isOwner = true; S.started = true; S.view = routeFromHash() || "inicio"; startOwner(); }
    return;
  }
  if (S.started) { location.reload(); return; }    // le quitaron el motherboard
  const negs = myNegocios();
  if (negs.length === 1 && !S.quedarse) { location.replace("apps/" + negs[0] + ".html"); return; }
}

function showBanner(r) {
  const b = $("banner");
  b.innerHTML = '<button class="banner" id="bannerbtn">' + esc(r.titulo ? r.titulo : "Nuevo reporte de " + negName(r.negocio)) + (r.autorNombre ? " · " + esc(r.autorNombre) : "") + "<br><span style=\"opacity:.85\">" + esc(String(r.texto || "").slice(0, 90)) + "</span></button>";
  $("bannerbtn").onclick = () => { b.innerHTML = ""; location.hash = r.negocio; };
  clearTimeout(showBanner._t); showBanner._t = setTimeout(() => { b.innerHTML = ""; }, 7000);
  try { if (navigator.vibrate) navigator.vibrate(200); } catch (e) { }
}

// ---------- auth ----------
if (auth) {
  onAuthStateChanged(auth, async user => {
    clearSubs(); subscribedKey = "";
    S.user = user; S.authReady = true; S.mov = []; S.rep = []; S.pend = []; S.users = []; S.inv = {}; S.planilla = {}; S.A = { fincaMovs: [], fincaRep: {}, fincaTrab: [], fincaAni: [], fLeche: [], fAlim: [], fAlmov: [], fCult: [], fTareas: [], fNotas: [], tCobros: [], tFact: [], tGast: [], tPagos: {}, tAj: null, pDentro: [], pHist: [], pCli: [], vImp: [], vFilas: [], vCfg: {}, act: {} }; S.noAccess = false; S.qOffset = 0; S.profile = null; S.perm = null; S.perms = []; S.loaded = false;
    S.gotProfile = false; S.gotPerm = false;
    S.esDueno = !!(user && user.email && user.email.toLowerCase() === OWNER_EMAIL.toLowerCase());
    S.isOwner = S.esDueno; S.started = false;
    if (user && !S.revisoVersion) { S.revisoVersion = true; versionNueva().then(v => { S.nueva = v; render(); }); }
    if (user) {
      if (S.esDueno) { S.started = true; S.view = routeFromHash() || "inicio"; startOwner(); }
      else {
        try {
          const ref = doc(db, "users", user.uid);
          const snap = await getDoc(ref);
          if (!snap.exists()) await setDoc(ref, { email: user.email, nombre: user.displayName || user.email.split("@")[0], negocios: [], creado: Date.now() });
        } catch (e) { err(e); }
        startWorker();
      }
    }
    render();
  });
}

async function doAuth(ev) {
  ev.preventDefault();
  // Leer todo ANTES de redibujar la pantalla (redibujar borra lo escrito)
  const email = $("a-email").value.trim(), pass = $("a-pass").value;
  const nombre = S.authMode === "registro" ? $("a-nombre").value.trim() : "";
  S.authForm = { nombre, email };
  S.authErr = ""; S.busy = true; render();
  try {
    if (S.authMode === "registro") {
      if (!nombre) throw { code: "nombre" };
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      await updateProfile(cred.user, { displayName: nombre });
      if (email.toLowerCase() !== OWNER_EMAIL.toLowerCase()) {
        await setDoc(doc(db, "users", cred.user.uid), { email, nombre, negocios: [], creado: Date.now() });
      }
    } else {
      await signInWithEmailAndPassword(auth, email, pass);
    }
  } catch (e) {
    const c = e && e.code || "";
    S.authErr = c === "nombre" ? "Escribe tu nombre." :
      c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found") ? "Correo o contraseña incorrectos." :
      c.includes("email-already-in-use") ? "Ese correo ya tiene cuenta. Entra con él." :
      c.includes("weak-password") ? "La contraseña debe tener al menos 6 caracteres." :
      c.includes("invalid-email") ? "Ese correo no es válido." :
      c.includes("network") ? "Sin conexión. Revisa tu internet." : "No se pudo entrar. Intenta de nuevo.";
  }
  S.busy = false; render();
}

// ---------- vistas ----------
function statCards(t) {
  return '<div class="grid3">' +
    '<div class="card stat"><span class="label">Ingresos</span><span class="num">' + money(t.inc) + "</span></div>" +
    '<div class="card stat"><span class="label">Gastos</span><span class="num">' + money(t.gas) + "</span></div>" +
    '<div class="card stat dark"><span class="label">Ganancia</span><span class="num">' + money(t.bal) + "</span></div></div>";
}
function delBtn(col, id) {
  if (!S.isOwner) return "";
  const key = col + "/" + id, on = S.confirmDel === key;
  return '<button class="x' + (on ? " confirm" : "") + '" data-act="del" data-key="' + esc(key) + '" aria-label="' + (on ? "Confirmar borrar" : "Borrar") + '">' + (on ? "¿Borrar?" : "✕") + "</button>";
}
const sortPend = a => a.slice().sort((x, y) => (x.hecho ? 1 : 0) - (y.hecho ? 1 : 0) || (x.creado || 0) - (y.creado || 0));
function pendList(items, showTag) {
  if (!items.length) return '<div class="empty">No hay pendientes.' + (S.isOwner ? " Agrega uno con el botón +." : "") + "</div>";
  return '<div class="card list">' + items.map(p =>
    '<div class="item' + (p.hecho ? " done" : "") + '">' +
    '<button class="check' + (p.hecho ? " on" : "") + '" data-act="toggle" data-id="' + esc(p.id) + '" aria-pressed="' + (p.hecho ? "true" : "false") + '" aria-label="Marcar como hecho: ' + esc(p.texto) + '">' +
    (p.hecho ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>' : "") + "</button>" +
    '<div class="grow">' + (showTag ? '<span class="tag">' + esc(negName(p.negocio)) + "</span>" : "") + '<span class="t">' + esc(p.texto) + "</span>" +
    (p.hecho && p.hechoPor ? '<span class="muted">Hecho por ' + esc(p.hechoPor) + "</span>" : "") + "</div>" + delBtn("pendientes", p.id) + "</div>").join("") + "</div>";
}
function movList(items, showTag) {
  if (!items.length) return '<div class="empty">Todavía no hay movimientos. Registra un ingreso o un gasto con el botón +.</div>';
  return '<div class="card list">' + items.slice(0, 40).map(m => {
    const cls = m.tipo === "ingreso" ? "pos" : "neg", sign = m.tipo === "ingreso" ? "+" : "−";
    return '<div class="item"><div class="grow"><span class="tag">' + (showTag ? esc(negName(m.negocio)) + " · " : "") + esc(fdate(m.fecha)) + (S.isOwner && m.autorNombre ? " · " + esc(m.autorNombre) : "") + "</span>" +
      '<span class="t">' + esc(m.descripcion || (m.tipo === "ingreso" ? "Ingreso" : "Gasto")) + "</span></div>" +
      '<span class="amt ' + cls + '">' + sign + money(m.monto) + "</span>" + delBtn("movimientos", m.id) + "</div>";
  }).join("") + "</div>";
}
function repList(items, showTag) {
  if (!items.length) return '<div class="empty">Todavía no hay reportes.</div>';
  return '<div class="card list">' + items.slice(0, 30).map(r =>
    '<div class="item"><div class="grow"><span class="tag">' + (showTag ? esc(negName(r.negocio)) + " · " : "") + esc(fdate(r.fecha)) + (r.autorNombre ? " · " + esc(r.autorNombre) : "") + "</span>" +
    '<span class="t" style="white-space:pre-line">' + esc(r.texto) + "</span>" + (r.app && r.estado !== "pendiente" ? '<span class="muted">' + (r.estado === "aceptado" ? "Aceptado y registrado" : "Descartado") + "</span>" : "") + "</div>" +
    (r.app ? (S.isOwner && r.estado === "pendiente" ? '<div style="display:flex;flex-direction:column;gap:6px"><button class="chip" data-act="repOk" data-u="' + esc(r._uid) + '" data-r="' + esc(r._rid) + '">Aceptar</button><button class="x" data-act="repNo" data-u="' + esc(r._uid) + '" data-r="' + esc(r._rid) + '">Descartar</button></div>' : "") : delBtn("reportes", r.id)) + "</div>").join("") + "</div>";
}
function fincaBlock() {
  const f = S.inv.finca; if (!f) return "";
  const animales = Array.isArray(f.animales) ? f.animales : [], cultivos = Array.isArray(f.cultivos) ? f.cultivos : [];
  const total = animales.reduce((s, a) => s + (Number(a.cantidad) || 0), 0);
  let h = '<section><div class="row"><h2>Animales</h2><span class="muted">' + total + ' en total</span></div><div class="card list">' + animales.map((a, i) =>
    '<div class="item" style="align-items:center"><div class="grow"><span class="t">' + esc(a.nombre) + "</span></div>" +
    (S.isOwner ? '<div class="stepper"><button data-act="ani" data-i="' + i + '" data-d="-1" aria-label="Uno menos: ' + esc(a.nombre) + '">−</button><span class="num">' + esc(a.cantidad) + '</span><button data-act="ani" data-i="' + i + '" data-d="1" aria-label="Uno más: ' + esc(a.nombre) + '">+</button></div>'
      : '<span class="num" style="font-weight:700">' + esc(a.cantidad) + "</span>") + "</div>").join("") + "</div></section>";
  h += '<section><h2>Cultivos</h2><div class="card list">' + cultivos.map(c =>
    '<div class="item"><div class="grow"><span class="t" style="font-weight:600">' + esc(c.nombre) + '</span><span class="muted">' + esc(c.nota || "") + "</span></div></div>").join("") + "</div></section>";
  return h;
}


// ---------- bitácora: lo que anotan los empleados en sus apps ----------
function hace(t) {
  const m = Math.round((Date.now() - (t || 0)) / 60000);
  if (m < 1) return "ahora"; if (m < 60) return "hace " + m + " min";
  const h = Math.round(m / 60); if (h < 24) return "hace " + h + " h";
  const d = new Date(t); return d.getDate() + " " + MESES[d.getMonth()].slice(0, 3) + " · " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}
// El texto de cada línea lo arma la app que la anotó (a.txt); si falta, se arma aquí igual
function lookAct(neg) {
  return (col, id) => neg === "finca" ? (col === "animales" ? (S.A.fincaAll || []).find(x => x.id === id) : col === "alimentos" ? S.A.fAlim.find(x => x.id === id) : null) : null;
}
function actTexto(a) { return a.txt || textoActividad(a, lookAct(a.neg)); }
// Foto que vino con lo anotado (si trae)
function fotoDe(a) {
  const d = a.d || {}, p = a.p || {};
  if (a.op === "borrado") return null;
  if (d.foto && d.foto !== p.foto) return d.foto;
  if (a.neg === "parqueos" && a.col === "movimientos") return a.op === "nuevo" ? d.fotoEntrada : d.fotoSalida !== p.fotoSalida ? d.fotoSalida : null;
  if (a.neg === "parqueos" && a.col === "clientes") { const k = Object.keys(d.pagos || {}).find(x => !(p.pagos || {})[x]); return k && d.pagos[k] ? d.pagos[k].fotoId : null; }
  return null;
}
function allAct(neg) { return (neg ? (S.A.act[neg] || []) : Object.values(S.A.act).flat()).slice().sort((a, b) => (b.t || 0) - (a.t || 0)); }
function actList(items, showTag, max) {
  if (!items.length) return '<div class="empty">Todavía no han anotado nada en las apps.</div>';
  return '<div class="card list">' + items.slice(0, max || 40).map(a =>
    '<div class="item"><div class="grow"><span class="tag">' + (showTag ? esc(negName(a.neg)) + " · " : "") + esc(a.nombre || "") + " · " + esc(hace(a.t)) + "</span>" +
    '<span class="t">' + esc(actTexto(a)) + "</span></div>" +
    (fotoDe(a) ? '<button class="chip" data-act="verFoto" data-neg="' + esc(a.neg) + '" data-id="' + esc(fotoDe(a)) + '">Ver foto</button>' : "") + "</div>").join("") + "</div>";
}
function viewInicio() {
  let h = '<section><button class="primary" data-act="resumen" style="width:100%">Resumen del día · copiar para WhatsApp</button></section><section><div class="row"><h2>Este mes</h2><span class="muted">' + MESES[new Date().getMonth()] + "</span></div>" + statCards(totals(null)) + "</section>";
  h += '<section><h2>Mis negocios</h2><div class="grid2">' + NEG.map(n => {
    const t = totals(n.id), nu = unseen(n.id), open = S.pend.filter(p => p.negocio === n.id && !p.hecho).length;
    return '<a class="card biz" href="#' + n.id + '" style="text-decoration:none"><span class="name">' + esc(n.name) + (nu ? '<span class="new">' + nu + " nuevo" + (nu > 1 ? "s" : "") + "</span>" : "") + "</span>" +
      '<span class="num ' + (t.bal < 0 ? "neg" : "") + '">' + money(t.bal) + "</span>" +
      '<span class="pill' + (open ? " warn" : "") + '">' + (open ? open + " pendiente" + (open > 1 ? "s" : "") : "Sin pendientes") + "</span></a>";
  }).join("") + "</div></section>";
  const open = sortPend(S.pend.filter(p => !p.hecho));
  h += '<section><div class="row"><h2>Pendientes</h2><span class="muted">' + open.length + " abiertos</span></div>" + pendList(open, true) + "</section>";
  h += '<section><div class="row"><h2>Lo último que anotaron</h2><span class="muted">en las apps</span></div>' + actList(allAct(), true, 10) + "</section>";
  h += "<section><h2>Últimos reportes</h2>" + repList(allReports().slice(0, 6), true) + "</section>";
  h += "<section><h2>Últimos movimientos</h2>" + movList(S.mov.slice(0, 8), true) + "</section>";
  return h + cuentaLink();
}
function salariosBlock(neg) {
  const p = S.planilla[neg]; if (!p) return "";
  const key = quincenaKey(S.qOffset), emps = Array.isArray(p.empleados) ? p.empleados : [];
  let total = 0, pagado = 0;
  const rowsH = emps.map((e, i) => {
    const monto = (Number(e.salario) || 0) + (Number(e.seguro) || 0); total += monto;
    const pago = S.mov.find(m => m.categoria === "salario" && m.negocio === neg && m.empleadoId === e.id && m.quincena === key);
    if (pago) pagado += Number(pago.monto) || 0;
    const detalle = monto ? money(e.salario) + (Number(e.seguro) ? " + seguro " + money(e.seguro) : "") : "Falta definir el salario";
    const accion = pago
      ? '<span class="pill">Pagado ' + esc(fdate(pago.fecha)) + "</span>"
      : (monto ? '<button class="chip" data-act="pagar" data-neg="' + neg + '" data-i="' + i + '">Marcar pagado</button>' : "");
    return '<div class="item" style="align-items:center"><div class="grow"><span class="t" style="font-weight:600">' + esc(e.nombre) + (e.puesto ? ' <span class="muted" style="font-weight:400">· ' + esc(e.puesto) + "</span>" : "") + "</span>" +
      '<span class="muted">' + esc(detalle) + "</span></div>" + accion +
      '<button class="x" data-act="emp" data-neg="' + neg + '" data-i="' + i + '" aria-label="Editar ' + esc(e.nombre) + '">Editar</button></div>';
  }).join("");
  return '<section><div class="row"><h2>Salarios</h2><span class="muted">Solo tú ves esto</span></div>' +
    '<div class="card list">' +
      '<div class="item" style="align-items:center"><button class="x" data-act="qprev" aria-label="Quincena anterior">‹</button>' +
        '<div class="grow" style="align-items:center;text-align:center"><span class="t" style="font-weight:600">' + esc(quincenaLabel(key)) + '</span>' +
        '<span class="muted">Total ' + money(total) + " · Pagado " + money(pagado) + " · Falta " + money(Math.max(0, total - pagado)) + "</span></div>" +
        '<button class="x" data-act="qnext" aria-label="Quincena siguiente">›</button></div>' +
      (rowsH || '<div class="item"><span class="muted">No hay empleados.</span></div>') +
    '</div><button class="ghost" data-act="emp" data-neg="' + neg + '" data-i="-1">+ Agregar empleado</button></section>';
}
function appCard(id) {
  if (!APPS[id] || S.isOwner) return "";
  return '<section><a class="primary" href="apps/' + id + '.html" style="display:flex;align-items:center;justify-content:center;text-decoration:none;gap:8px">Abrir ' + esc(APPS[id]) + " ›</a>" +
    '<span class="muted" style="text-align:center">' + (S.isOwner ? "Entras como dueño: ves todo, incluidos los salarios." : "Aquí anotas y mandas tus reportes.") + "</span></section>";
}
function fincaResumen() {
  const a = S.A.fincaAni; if (!a.length) return "";
  const n = f => a.filter(f).length, vaca = x => x.categoria === "Vaca";
  return '<section><div class="row"><h2>Animales</h2><span class="muted">' + a.length + ' activos · los lleva Marcelino</span></div><div class="grid2">' +
    [["Vacas de carne", n(x => vaca(x) && x.proposito !== "leche" && (x.especie || "ganado") === "ganado")], ["Vacas de leche", n(x => vaca(x) && x.proposito === "leche")],
     ["Toros", n(x => x.categoria === "Toro")], ["Cerdos", n(x => x.especie === "cerdos")]].map(([t, v]) =>
      '<div class="card stat"><span class="label">' + t + '</span><span class="num">' + v + "</span></div>").join("") + "</div></section>";
}
// ---------- aceptar reportes de Marcelino (hace lo mismo que la Libreta de Finca) ----------
const nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const repBusy = {};
async function repDecide(uid, rid, aceptar) {
  const items = S.A.fincaRep[uid] || [], r = items.find(x => x._id === rid), key = uid + rid;
  if (!r || (r.estado && r.estado !== "pendiente") || repBusy[key]) return;
  repBusy[key] = true;
  const F = (c, id) => doc(db, "apps/finca/" + c + "/" + id), ft = r.foto ? { foto: r.foto } : {};
  try {
    if (aceptar) {
      const ani = id => (S.A.fincaAll || []).find(a => a.id === id);
      switch (r.tipo) {
        case "gasto": await setDoc(F("movs", nid()), { area: "general", tipo: "gasto", cat: "Otros gastos", monto: num(r.monto), fecha: r.fecha, nota: r.nota || "Reporte del mandador", ...ft }); break;
        case "ordeno": { const d = { litros: num(r.litros), turno: r.turno || "", fecha: r.fecha, ...ft }; if (r.vacaId) d.vacaId = r.vacaId; await setDoc(F("leche", nid()), d); break; }
        case "consumo": { const d = { alimentoId: r.alimentoId, tipo: "consumo", cantidad: num(r.cantidad), fecha: r.fecha, ...ft }; if (r.consumidor) d.consumidor = r.consumidor; if (r.nota) d.nota = r.nota; await setDoc(F("almov", nid()), d); break; }
        case "pesaje": { const a = ani(r.animalId); if (!a) throw { msg: "Ese animal ya no existe." }; const { id, ...b } = a; await setDoc(F("animales", id), { ...b, pesos: [...(b.pesos || []), { fecha: r.fecha, lb: r.lb, ...ft }] }); break; }
        case "sanidad": {
          const T = r.lote ? (S.A.fincaAni || []).filter(a => a.lote === r.lote) : [ani(r.animalId)].filter(Boolean);
          if (!T.length) throw { msg: "No encontré esos animales." };
          for (const a of T) { const { id, ...b } = a; await setDoc(F("animales", id), { ...b, sanidad: [...(b.sanidad || []).map(z => z.producto === r.producto && z.proxima && !z.proxHecha ? { ...z, proxHecha: true } : z), { tipo: r.sanTipo, producto: r.producto, fecha: r.fecha, ...ft }] }); }
          break;
        }
        case "tarea": if (r.tareaId) await deleteDoc(F("tareas", r.tareaId)); if (r.nota) await setDoc(F("notas", nid()), { texto: "Tarea hecha: " + (r.tareaTxt || "") + "\n" + r.nota, fecha: r.fecha, ...ft }); break;
        default: { const a = r.animalId && ani(r.animalId); await setDoc(F("notas", nid()), { texto: (a ? "#" + a.arete + ": " : "") + (r.nota || ""), fecha: r.fecha, ...ft }); }
      }
    }
    const { _id, ...body } = r;
    await setDoc(doc(db, "apps/finca/reportes/" + uid + "/items/" + rid), { ...body, id: rid, estado: aceptar ? "aceptado" : "descartado", revisado: new Date().toISOString() });
    toast(aceptar ? "Reporte aceptado y registrado" : "Reporte descartado");
  } catch (e) { err(e); toast(e && e.msg ? e.msg : "No se pudo guardar."); }
  repBusy[key] = false;
}

// ---------- detalle de cada negocio (solo lectura) ----------
const addDaysYmd = (s, n) => { const d = new Date(s + "T12:00"); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const card = (title, body, extra) => '<section><div class="row"><h2>' + title + "</h2>" + (extra ? '<span class="muted">' + extra + "</span>" : "") + "</div>" + body + "</section>";
const listCard = items => items.length ? '<div class="card list">' + items.join("") + "</div>" : '<div class="empty">Todavía no hay nada anotado.</div>';
const li = (t, sub, right) => '<div class="item" style="align-items:center"><div class="grow"><span class="t">' + t + "</span>" + (sub ? '<span class="muted">' + sub + "</span>" : "") + "</div>" + (right || "") + "</div>";
function fincaDetalle() {
  const A = S.A, hoy = today(), hace7 = addDaysYmd(hoy, -6), hace30 = addDaysYmd(hoy, -30);
  let h = "";
  // Leche
  const lHoy = A.fLeche.filter(l => l.fecha === hoy).reduce((a, l) => a + num(l.litros), 0);
  const l7 = A.fLeche.filter(l => (l.fecha || "") >= hace7).reduce((a, l) => a + num(l.litros), 0);
  h += card("Leche", '<div class="grid2"><div class="card stat"><span class="label">Hoy</span><span class="num">' + lHoy + ' L</span></div><div class="card stat"><span class="label">Últimos 7 días</span><span class="num">' + l7 + " L</span></div></div>");
  // Bodega
  const stock = id => A.fAlmov.filter(m => m.alimentoId === id).reduce((a, m) => a + (m.tipo === "entrada" ? num(m.cantidad) : -num(m.cantidad)), 0);
  const porDia = id => A.fAlmov.filter(m => m.alimentoId === id && m.tipo === "consumo" && (m.fecha || "") >= hace30).reduce((a, m) => a + num(m.cantidad), 0) / 30;
  h += card("Bodega", listCard(A.fAlim.slice().sort((a, b) => (a.nombre || "").localeCompare(b.nombre || "", "es")).map(f => {
    const st = stock(f.id), pd = porDia(f.id), dias = pd > 0 ? Math.floor(st / pd) : null;
    const u = f.unidad || "", plural = w => /[aeiou]$/i.test(w) ? w + "s" : w + "es";
    return li(esc(f.nombre || "Sin nombre"), (f.para ? "Para " + esc(String(f.para).toLowerCase()) : "") + (f.propio ? " · propio" : ""),
      '<span class="amt' + (dias !== null && dias <= 7 ? " neg" : "") + '">' + (Math.round(st * 10) / 10) + " " + esc(u && Math.abs(st) !== 1 ? plural(u) : u) + (dias !== null ? " · " + dias + " días" : "") + "</span>");
  })));
  // Cultivos
  h += card("Cultivos", listCard(A.fCult.slice().sort((a, b) => (a.nombre || "").localeCompare(b.nombre || "", "es")).map(c =>
    li(esc(c.nombre || ""), esc([c.etapa, c.cantidad, c.area ? c.area + " ha" : ""].filter(Boolean).join(" · "))))));
  // Tareas
  h += card("Tareas pendientes", listCard(A.fTareas.slice().sort((a, b) => (a.fecha || "9") < (b.fecha || "9") ? -1 : 1).map(t =>
    li(esc(t.texto || ""), t.fecha ? (t.fecha < hoy ? "Atrasada · " : "") + esc(fdate(t.fecha)) : ""))));
  // Notas
  h += card("Notas recientes", listCard(A.fNotas.slice().sort((a, b) => (b.fecha || "") < (a.fecha || "") ? -1 : 1).slice(0, 6).map(n =>
    li('<span style="white-space:pre-line">' + esc(n.texto || "") + "</span>", esc(fdate(n.fecha))))));
  // Plata de la finca
  h += card("Ingresos y gastos de la finca", listCard(A.fincaMovs.slice().sort((a, b) => (b.fecha || "") < (a.fecha || "") ? -1 : 1).slice(0, 12).map(m =>
    li(esc(m.nota || m.cat || (m.tipo === "ingreso" ? "Ingreso" : "Gasto")), esc(fdate(m.fecha) + (m.cat && m.nota ? " · " + m.cat : "")),
      '<span class="amt ' + (m.tipo === "ingreso" ? "pos" : "neg") + '">' + (m.tipo === "ingreso" ? "+" : "−") + money(num(m.monto)) + "</span>"))), "los últimos 12");
  return h;
}
function tucheDetalle() {
  const A = S.A, mk = today().slice(0, 7);
  const tot = f => f.tipo === "hora" ? num(f.horas) * num(f.tarifa) : num(f.monto);
  const pagado = f => (f.pagos || []).concat(A.tCobros.filter(c => c.fid === f.id)).reduce((a, p) => a + num(p.monto), 0);
  const saldo = f => Math.max(0, tot(f) - pagado(f));
  const mes = A.tFact.filter(f => (f.fecha || "").slice(0, 7) === mk);
  const horas = mes.filter(f => f.tipo === "hora").reduce((a, f) => a + num(f.horas), 0);
  const porCobrar = A.tFact.reduce((a, f) => a + saldo(f), 0);
  let h = '<section><div class="grid2"><div class="card stat"><span class="label">Horas este mes</span><span class="num">' + (Math.round(horas * 10) / 10) + ' h</span></div><div class="card stat"><span class="label">Le deben a Tuche</span><span class="num">' + money(porCobrar) + "</span></div></div></section>";
  h += card("Facturas del mes", listCard(mes.slice().sort((a, b) => (b.fecha || "") < (a.fecha || "") ? -1 : 1).map(f => {
    const s2 = saldo(f), est = s2 <= 0 ? "Pagada" : pagado(f) > 0 ? "Abonó · debe " + money(s2) : "Debe";
    return li(esc(f.cliente || "Sin cliente"), esc(fdate(f.fecha)) + (f.tipo === "hora" ? " · " + num(f.horas) + " h" : "") + " · " + est, '<span class="amt pos">' + money(tot(f)) + "</span>");
  })));
  h += card("Gastos del mes", listCard(A.tGast.filter(g => (g.fecha || "").slice(0, 7) === mk).sort((a, b) => (b.fecha || "") < (a.fecha || "") ? -1 : 1).map(g =>
    li(esc(g.cat || "Gasto"), esc(fdate(g.fecha)) + (g.nota ? " · " + esc(g.nota) : ""), '<span class="amt neg">−' + money(num(g.monto)) + "</span>"))));
  return h;
}
function cliEstado(c) {
  const p2 = n => String(n).padStart(2, "0");
  const ymdD = d => d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
  const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const due = (y, m, dia) => new Date(y, m, Math.min(dia, new Date(y, m + 1, 0).getDate()));
  const hoy = parse(ymdD(new Date())), st = parse(c.inicio), dia = st.getDate(), pagos = c.pagos || {};
  let y = st.getFullYear(), m = st.getMonth(), g = 0, deudas = 0;
  while (g++ < 240) { const d = due(y, m, dia); if (d > hoy) break; if (!pagos[d.getFullYear() + "-" + p2(d.getMonth() + 1)] && d < hoy) deudas++; m++; if (m > 11) { m = 0; y++; } }
  return deudas;
}
function parqueoDetalle() {
  const A = S.A;
  const hm = ms => { const d = new Date(ms); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
  let h = card("Carros adentro ahora", listCard(A.pDentro.slice().sort((a, b) => (a.entrada || 0) - (b.entrada || 0)).map(m =>
    li("<strong>" + esc(m.placa || "") + "</strong>", "Entró a las " + hm(m.entrada)))));
  const venc = A.pCli.map(c => ({ c, d: cliEstado(c) })).filter(x => x.d > 0);
  h += card("Mensuales sin pagar", venc.length ? listCard(venc.map(x => li(esc(x.c.nombre || ""), esc(x.c.placa || ""), '<span class="amt neg">' + (x.d > 1 ? x.d + " meses" : "Vencido") + "</span>"))) : '<div class="empty">Todos los mensuales están al día.</div>', A.pCli.length + " clientes");
  return h;
}
function parqueoStats() {
  const A = S.A, hoy = today();
  const ymdOf = ms => { const d = new Date(ms); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const hoyN = A.pHist.filter(m => m.entrada && ymdOf(m.entrada) === hoy).length;
  return '<section><h2>Hoy en el parqueo</h2><div class="grid3">' +
    '<div class="card stat"><span class="label">Carros adentro</span><span class="num">' + A.pDentro.length + "</span></div>" +
    '<div class="card stat"><span class="label">Entradas hoy</span><span class="num">' + hoyN + "</span></div>" +
    '<div class="card stat"><span class="label">Clientes mensuales</span><span class="num">' + A.pCli.length + "</span></div></div></section>";
}
// ---------- Vinos (Vino de Dios): reportes con los Excel de Facture CR que suben William y Johann ----------
const sinTildeV = x => String(x == null ? "" : x).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
function vinosData() {
  const A = S.A, listos = A.vImp.filter(i => i.estado === "listo").sort((a, b) => (b.creado || 0) - (a.creado || 0));
  const filasDe = id => A.vFilas.filter(f => f.imp === id).sort((a, b) => a.k - b.k).flatMap(f => f.rows || []);
  const porRango = tipo => { const imps = listos.filter(i => i.tipo === tipo), res = [];
    imps.forEach((imp, idx) => { const newer = imps.slice(0, idx); filasDe(imp.id).forEach(r => { if (!newer.some(n => r.fecha >= n.desde && r.fecha <= n.hasta)) res.push(r); }); });
    return res; };
  const ultimo = tipo => { const imp = listos.find(i => i.tipo === tipo); return { imp: imp || null, filas: imp ? filasDe(imp.id) : [] }; };
  const vendidos = listos.filter(i => i.tipo === "vendidos").map(imp => ({ imp, filas: filasDe(imp.id) }));
  return { ventas: porRango("ventas"), salidas: porRango("salidas"), inv: ultimo("inventario"), cob: ultimo("cobrar"), vendidos, listos };
}
// Mismo cálculo que la app Vino de Dios: vendido = Reporte de ventas (con IVA); botellas y ganancia = Productos vendidos del mes × costo del inventario (sin IVA)
function vinosMes(mk) {
  const D = vinosData(), vm = D.ventas.filter(r => String(r.fecha).startsWith(mk));
  const key = r => r.codigo ? "c:" + sinTildeV(r.codigo) : "p:" + sinTildeV(r.producto);
  const fich = {}; D.inv.filas.forEach(r => { const k = key(r); if (!fich[k]) fich[k] = r; const kp = "p:" + sinTildeV(r.producto); if (!fich[kp]) fich[kp] = r; });
  const V = D.vendidos.find(x => x.imp.desde && x.imp.desde.slice(0, 7) === mk && String(x.imp.hasta).slice(0, 7) === mk);
  const lineas = V ? V.filas : vm.filter(r => r.producto);
  let costo = 0, sinIva = 0, fuera = 0;
  lineas.forEach(l => { const f = fich[key(l)] || fich["p:" + sinTildeV(l.producto)]; const iva = f && f.iva != null ? num(f.iva) : 13;
    const s = V ? num(l.total) / (1 + iva / 100) : num(l.total);
    if (l.costo != null) { costo += num(l.costo); sinIva += s; } else if (f && f.costo != null) { costo += num(l.cant) * num(f.costo); sinIva += s; } else if (l.cant) fuera += s; });
  const ok = costo > 0 && fuera <= (sinIva + fuera) * 0.2;
  const ventas = vm.length ? vm.reduce((a, r) => a + num(r.total), 0) : lineas.reduce((a, r) => a + num(r.total), 0);
  const bot = lineas.reduce((a, r) => a + num(r.cant), 0);
  if (!ok || !costo) costo = 0;
  return { ventas, costo, bot, n: vm.length, util: costo ? sinIva - costo : 0, conLineas: lineas.length > 0, D };
}
function vinosDetalle() {
  const hoy = today(); let mk = hoy.slice(0, 7); let m = vinosMes(mk);
  const D = m.D;
  if (!m.ventas && D.ventas.length) { mk = D.ventas.map(r => r.fecha).sort().pop().slice(0, 7); m = vinosMes(mk); }
  const invPorBod = {}; D.inv.filas.forEach(r => { const b = String(r.bodega || "").replace(/^bodega\s+/i, "").replace(/^(consignaci[oó]n).*\((.+)\)\s*$/i, "$1 $2") || "Bodega"; invPorBod[b] = (invPorBod[b] || 0) + num(r.existencia); });
  let h = '<section><a class="primary" href="apps/vinos.html" style="display:flex;align-items:center;justify-content:center;text-decoration:none;gap:8px">Abrir Vino de Dios ›</a><span class="muted" style="text-align:center">Entras como Dueño, sin PIN: ves todos los reportes.</span></section>';
  if (!D.listos.length) return h + '<section><div class="card pad" style="font-size:14px;line-height:1.5">Todavía no han subido ningún Excel de Facture CR. Cuando lo suban, aquí ves las ventas, la bodega y lo que falta por cobrar.</div></section>';
  const [y, mo] = mk.split("-").map(Number); const mesTxt = new Date(y, mo - 1, 1).toLocaleDateString("es-CR", { month: "long", year: "numeric" });
  const cobTot = D.cob.filas.reduce((a, r) => a + num(r.saldo), 0), venc = D.cob.filas.filter(r => r.vence && r.vence < hoy);
  const bod = D.inv.filas.reduce((a, r) => a + num(r.existencia), 0);
  const min = (S.A.vCfg && S.A.vCfg.minimos) || {}; const tot = {}; D.inv.filas.forEach(r => { const k = sinTildeV(r.producto); tot[k] = tot[k] || { producto: r.producto, existencia: 0 }; tot[k].existencia += num(r.existencia); });
  const bajos = Object.entries(tot).filter(([k, r]) => { const x = num(min[k]); return x > 0 && r.existencia <= x; }).map(([, r]) => r);
  h += '<section><h2>Vino de Dios · ' + esc(mesTxt) + '</h2><div class="grid3">' +
    '<div class="card stat"><span class="label">Vendido</span><span class="num">' + money(m.ventas) + "</span></div>" +
    (m.costo ? '<div class="card stat"><span class="label">Ganancia en vinos (sin IVA)</span><span class="num ' + (m.util < 0 ? "neg" : "") + '">' + money(m.util) + "</span></div>" : "") +
    (m.conLineas ? '<div class="card stat"><span class="label">Botellas vendidas</span><span class="num">' + m.bot + "</span></div>" : "") +
    (D.cob.imp ? '<div class="card stat"><span class="label">Por cobrar</span><span class="num ' + (venc.length ? "neg" : "") + '">' + money(cobTot) + "</span></div>" : "") +
    (D.inv.imp ? '<div class="card stat"><span class="label">En bodega</span><span class="num">' + bod + "</span></div>" : "") +
    "</div>" + (D.inv.imp && Object.keys(invPorBod).length > 1 ? '<span class="muted">Bodegas: ' + Object.entries(invPorBod).map(([b, q]) => esc(b) + " " + q).join(" · ") + "</span>" : "");
  const ult = D.listos[0];
  h += '<span class="muted">Datos de Facture CR. Último Excel subido por ' + esc(({ johann: "Johann", william: "William", marco: "Marco", dueno: "Don Carlos" })[String(ult.quien || "").toLowerCase()] || "Dueño") + " el " + esc(new Date(ult.creado).toLocaleDateString("es-CR", { day: "numeric", month: "short" })) + ".</span></section>";
  const avisos = [];
  if (venc.length) avisos.push("Cuentas vencidas: " + venc.length + " facturas por " + money(venc.reduce((a, r) => a + num(r.saldo), 0)) + " (" + [...new Set(venc.map(r => r.cliente))].slice(0, 5).join(", ") + (new Set(venc.map(r => r.cliente)).size > 5 ? "…" : "") + ")");
  if (bajos.length) avisos.push("Vinos por pedir: " + bajos.map(r => r.producto).join(", "));
  if (avisos.length) h += '<section><h2>Ojo</h2><div class="card pad" style="font-size:14px;line-height:1.5;display:flex;flex-direction:column;gap:6px">' + avisos.map(a => "<span>• " + esc(a) + "</span>").join("") + "</div></section>";
  return h;
}
function viewNegOwner(id) {
  let h = appCard(id) + '<section><button class="ghost" data-act="resumen" data-neg="' + id + '" style="width:100%">Resumen del día de ' + esc(negName(id)) + "</button></section>";
  if (id === "parqueos") h += parqueoStats();
  else if (id === "vinos") h += vinosDetalle();
  else h += '<section><div class="row"><h2>Este mes</h2><span class="muted">' + MESES[new Date().getMonth()] + "</span></div>" + statCards(totals(id)) +
    (id === "tuche" ? '<span class="muted">Entró = facturas que anotó Tuche. Salió = sus gastos y los pagos de salario que marcaste.</span>' : id === "finca" ? '<span class="muted">Incluye los salarios que ya marcaste pagados y lo que anotes con el botón +.</span>' : "") + "</section>";
  if (id === "finca") h += fincaResumen() + fincaDetalle();
  if (id === "tuche") h += tucheDetalle();
  if (id === "parqueos") h += parqueoDetalle();
  if (CON_PLANILLA.includes(id)) h += salariosBlock(id);
  if (id === "finca" && !APPS.finca) h += fincaBlock();
  const pend = sortPend(S.pend.filter(p => p.negocio === id));
  h += '<section><div class="row"><h2>Pendientes</h2><span class="muted">' + pend.filter(p => !p.hecho).length + " abiertos</span></div>" + pendList(pend, false) + "</section>";
  const reps = allReports().filter(r => r.negocio === id);
  if (!APPS[id] || reps.length) h += "<section><h2>Reportes</h2>" + repList(reps, false) + "</section>";
  const movs = S.mov.filter(m => m.negocio === id);
  if (!APPS[id] || movs.length) h += "<section><h2>" + (APPS[id] ? "Otros movimientos" : "Movimientos") + "</h2>" + movList(movs, false) + "</section>";
  if (APPS[id]) h += '<section><div class="row"><h2>Todo lo que anotaron</h2><span class="muted">' + allAct(id).length + "</span></div>" + actList(allAct(id), false, 60) + "</section>";
  const who = personas().filter(p => (p.negocios || []).includes(id)).map(p => p.nombre || p.email);
  h += '<section><h2>Quién tiene acceso</h2><div class="card pad" style="font-size:14px">' + (who.length ? esc(who.join(", ")) : "Nadie todavía. Dale acceso a alguien en Usuarios.") + "</div></section>";
  return h;
}
function viewNegWorker(id) {
  if (APPS[id]) return appCard(id);
  let h = "";
  h += '<section><div class="card pad" style="font-size:14px;line-height:1.45">Usa el botón <strong>+</strong> para mandar un reporte, un gasto o un ingreso de ' + esc(negName(id)) + ". Le llega al dueño de una vez.</div></section>";
  if (id === "finca") h += fincaBlock();
  const pend = sortPend(S.pend.filter(p => p.negocio === id));
  h += '<section><div class="row"><h2>Pendientes</h2><span class="muted">' + pend.filter(p => !p.hecho).length + " abiertos</span></div>" + pendList(pend, false) + "</section>";
  h += "<section><h2>Reportes</h2>" + repList(S.rep.filter(r => r.negocio === id), false) + "</section>";
  h += "<section><h2>Lo que yo registré</h2>" + movList(S.mov.filter(m => m.negocio === id), false) + "</section>";
  return h;
}
// Personas con acceso: las que agregaste por correo + las que ya crearon su cuenta
function personas() {
  const m = new Map(), dueno = emailKey(OWNER_EMAIL);
  (S.perms || []).forEach(p => m.set(p.id, { key: p.id, email: p.email || p.id, nombre: p.nombre || "", negocios: (p.negocios || []).slice(), perm: true }));
  S.users.forEach(u => {
    const k = emailKey(u.email); if (!k || k === dueno) return;
    const x = m.get(k) || { key: k, email: u.email, nombre: "", negocios: [], perm: false };
    x.uid = u.id; x.nombre = x.nombre || u.nombre || ""; x.negocios = [...new Set([...x.negocios, ...(u.negocios || [])])];
    m.set(k, x);
  });
  m.delete(dueno);
  return [...m.values()].sort((a, b) => (a.nombre || a.email).localeCompare(b.nombre || b.email, "es"));
}
function viewUsuarios() {
  const list = personas();
  let h = '<section><div class="card pad" style="font-size:14px;line-height:1.5">Todos usan la misma app <strong>DGP</strong>. Agrega a cada persona con su <strong>correo</strong> y marca a qué entra: Finca, Tuche, Parqueo o Motherboard. Cuando cree su cuenta con ese correo, entra directo. Puedes cambiarlo o quitarlo cuando quieras.</div>' +
    '<button class="primary" data-act="persona" style="width:100%;margin-top:10px">+ Agregar persona</button></section>' +
    '<section><h2>Link para instalar DGP</h2><div class="card pad" style="display:flex;flex-direction:column;gap:10px;font-size:14px;line-height:1.5">' +
    (LINK_INSTALAR
      ? '<span>Mándale este link por WhatsApp a cada persona. Lo abre en su teléfono, instala DGP y entra con su correo. Siempre baja la versión más nueva.</span><span style="overflow-wrap:anywhere;font-weight:600">' + esc(LINK_INSTALAR) + '</span><button class="primary" data-act="copiarLink">Copiar mensaje para WhatsApp</button>'
      : "<span>El link aparece aquí cuando GitHub arma la app (en la app instalada en el teléfono).</span>") +
    "</div></section>";
  h += "<section><h2>Personas · " + (list.length + 1) + "</h2>";
  h += '<div class="card pad" style="display:flex;flex-direction:column;gap:6px"><div class="row"><div style="display:flex;flex-direction:column;gap:2px;min-width:0"><strong style="font-size:15px">Tú (dueño)</strong><span class="muted" style="overflow-wrap:anywhere">' + esc(OWNER_EMAIL) + '</span></div><span class="pill">Acceso a todo</span></div><span class="muted">Motherboard, Finca, Tuche y Parqueo. Solo tú manejas esta lista.</span></div>';
  h += list.map(p => {
    const negs = p.negocios || [];
    const est = !negs.length ? ["Sin acceso", " warn"] : p.uid ? ["Ya entró", ""] : ["Aún no ha entrado", " warn"];
    return '<div class="card pad" style="display:flex;flex-direction:column;gap:10px">' +
      '<div class="row"><div style="display:flex;flex-direction:column;gap:2px;min-width:0"><strong style="font-size:15px">' + esc(p.nombre || "Sin nombre") + '</strong><span class="muted" style="overflow-wrap:anywhere">' + esc(p.email || "") + "</span></div>" +
      '<span class="pill' + est[1] + '">' + est[0] + "</span></div>" +
      '<div class="chips" role="group" aria-label="A qué entra ' + esc(p.nombre || p.email) + '">' + ACCESOS.map(n =>
        '<button class="chip" data-act="acc" data-k="' + esc(p.key) + '" data-neg="' + n.id + '" aria-pressed="' + (negs.includes(n.id) ? "true" : "false") + '">' + esc(n.name) + "</button>").join("") + "</div>" +
      '<button class="x" data-act="persona" data-k="' + esc(p.key) + '" style="align-self:flex-start">Editar o quitar</button></div>';
  }).join("") + "</section>";
  return h;
}
// Aviso de versión nueva: se baja con el mismo link y se instala encima
function avisoVersion() {
  if (!S.nueva || !LINK_INSTALAR) return "";
  return '<section><a class="card pad" href="' + esc(LINK_INSTALAR) + '" style="display:flex;flex-direction:column;gap:4px;text-decoration:none;background:#FFF4D6;border-color:#E8C46A"><strong>Hay una versión nueva de DGP</strong><span class="muted">Toca aquí para bajarla e instalarla encima. No se pierde nada.</span></a></section>';
}
// Mi cuenta: ver el correo y borrar la cuenta
const cuentaLink = () => '<section style="text-align:center"><a href="#cuenta" class="muted" style="display:inline-block;padding:12px">Mi cuenta</a></section>';
function viewCuenta() {
  const nombre = (S.profile && S.profile.nombre) || S.user.displayName || "";
  let h = '<section><div class="card pad" style="display:flex;flex-direction:column;gap:4px"><strong style="font-size:16px">' + esc(nombre || "Sin nombre") + '</strong><span class="muted">' + esc(S.user.email || "") + "</span></div>" +
    '<span class="muted" style="text-align:center">DGP versión ' + (MI_VERSION || "de prueba") + "</span>" +
    '<a class="ghost" href="' + (S.isOwner ? "#inicio" : "index.html") + '" style="display:flex;justify-content:center;text-decoration:none;padding:12px">‹ Volver</a>' +
    '<button class="ghost" data-act="salir" style="padding:12px">Cerrar sesión</button></section>';
  if (S.esDueno) return h + '<section><div class="card pad muted" style="font-size:14px">Eres el dueño: tu cuenta no se puede borrar desde aquí.</div></section>';
  h += '<section><h2>Borrar mi cuenta</h2><form class="card pad" id="borrarform" style="display:flex;flex-direction:column;gap:10px">' +
    '<p style="margin:0;font-size:14px;line-height:1.5">Se borra tu cuenta y tu acceso. Lo que anotaste en el trabajo (ordeños, facturas, carros…) se queda, porque es del negocio. Para confirmar, escribe tu contraseña.</p>' +
    '<label>Contraseña<input id="b-pass" type="password" autocomplete="current-password" required></label>' +
    (S.borrarErr ? '<div class="notice" role="alert">' + esc(S.borrarErr) + "</div>" : "") +
    '<button type="submit" class="x confirm"' + (S.busy ? " disabled" : "") + ">" + (S.busy ? "Borrando…" : "Borrar mi cuenta para siempre") + "</button></form></section>";
  return h;
}
async function borrarCuenta(ev) {
  ev.preventDefault(); if (S.busy) return;
  const pass = $("b-pass").value, u = auth.currentUser;
  if (!u) return;
  S.busy = true; S.borrarErr = ""; render();
  try {
    await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, pass));
    const uid = u.uid;
    clearSubs();   // dejar de escuchar antes de borrar, para que no salgan avisos de "sin permiso"
    try { await deleteDoc(doc(db, "users", uid)); } catch (e) { }
    await deleteUser(u);
    S.busy = false; location.hash = ""; toast("Tu cuenta se borró.");
  } catch (e) {
    const c = e && e.code || "";
    S.borrarErr = c.includes("wrong-password") || c.includes("invalid-credential") ? "Contraseña incorrecta." : c.includes("network") ? "Sin conexión. Revisa tu internet." : "No se pudo borrar. Intenta de nuevo.";
    S.busy = false; render();
  }
}
function viewAuth() {
  const reg = S.authMode === "registro";
  if (!S.configOk) return '<div class="auth"><div class="notice">Falta configurar la app: llena el archivo <strong>www/config.js</strong> con los datos de Firebase y tu correo (ver LEEME.md).</div></div>';
  return '<form class="auth" id="authform">' +
    '<img src="logos/dueno.svg" alt="" width="88" height="88" style="align-self:center;border-radius:20px">' +
    "<h2>" + (reg ? "Crear cuenta" : "Entrar") + "</h2>" +
    (reg ? '<label>Tu nombre<input id="a-nombre" type="text" autocomplete="name" required value="' + esc((S.authForm || {}).nombre || "") + '"></label>' : "") +
    '<label>Correo<input id="a-email" type="email" autocomplete="email" required value="' + esc((S.authForm || {}).email || "") + '"></label>' +
    '<label>Contraseña<input id="a-pass" type="password" autocomplete="' + (reg ? "new-password" : "current-password") + '" minlength="6" required></label>' +
    (S.authErr ? '<div class="notice" role="alert">' + esc(S.authErr) + "</div>" : "") +
    '<button type="submit" class="primary"' + (S.busy ? " disabled" : "") + ">" + (S.busy ? "Un momento…" : (reg ? "Crear cuenta" : "Entrar")) + "</button>" +
    '<button type="button" class="link" data-act="mode">' + (reg ? "Ya tengo cuenta: entrar" : "Soy nuevo: crear cuenta") + "</button>" +
    (reg ? "" : '<button type="button" class="link" data-act="reset">Olvidé mi contraseña</button>') +
    "</form>";
}

function navItems() {
  if (S.isOwner) return [{ id: "inicio", name: "Inicio" }, { id: "salarios", name: "Salarios" }, { id: "informe", name: "Informe" }].concat(S.esDueno ? [{ id: "usuarios", name: "Usuarios" }] : []);
  return myNegocios().map(id => NEGMAP[id]);
}
function validViews() { return navItems().map(x => x.id).concat(S.isOwner ? NEG.map(n => n.id) : []); }
function routeFromHash() {
  const h = (location.hash || "").replace("#", "");
  return validViews().includes(h) ? h : "";
}

function render() {
  const main = $("main"), user = S.user;
  if (!S.configOk || (S.authReady && !user)) {
    $("title").textContent = VAR.name; $("subtitle").textContent = "Entra con tu usuario y contraseña";
    $("navwrap").hidden = true; $("fab").hidden = true; main.innerHTML = viewAuth(); renderSheet(); return;
  }
  if (!S.authReady) { $("title").textContent = "Cargando…"; main.innerHTML = ""; return; }

  const items = navItems();
  if ((location.hash || "") === "#cuenta") {
    $("title").textContent = "Mi cuenta"; $("subtitle").textContent = S.user.email || "";
    $("navwrap").hidden = true; $("fab").hidden = true;
    main.innerHTML = avisoVersion() + viewCuenta(); renderSheet(); return;
  }
  if (!S.isOwner) {
    const hola = "Hola" + (S.profile && S.profile.nombre ? ", " + S.profile.nombre : (S.user.displayName ? ", " + S.user.displayName : ""));
    $("title").textContent = hola; $("navwrap").hidden = true; $("fab").hidden = true;
    if (!S.gotProfile || !S.gotPerm || (items.length === 1 && !S.quedarse)) { $("subtitle").textContent = "Cargando…"; main.innerHTML = ""; renderSheet(); return; }
    if (!items.length) {
      $("subtitle").textContent = "Esperando acceso";
      main.innerHTML = avisoVersion() + '<div class="empty">Tu cuenta ya está creada. Carlos tiene que darte acceso desde su app. Cuando lo haga, esta pantalla se abre sola.</div>' + cuentaLink();
    } else {
      $("subtitle").textContent = "Elige a dónde entrar";
      main.innerHTML = avisoVersion() + '<section style="display:flex;flex-direction:column;gap:12px">' + items.map(x =>
        '<a class="card pad biz" href="apps/' + x.id + '.html" style="text-decoration:none;display:flex;align-items:center;gap:14px"><img src="logos/' + x.id + '.svg" alt="" width="52" height="52" style="border-radius:14px"><span style="display:flex;flex-direction:column;gap:2px"><strong style="font-size:17px">' + esc(APPS[x.id] || x.name) + '</strong><span class="muted">' + esc(x.sub) + "</span></span></a>").join("") + "</section>" + cuentaLink();
    }
    renderSheet(); return;
  }
  if (!validViews().includes(S.view)) S.view = items[0].id;
  const v = S.view, n = NEGMAP[v];
  const TT = { inicio: ["Inicio", "Resumen de todos tus negocios"], usuarios: ["Usuarios", "Quién tiene acceso a cada negocio"], salarios: ["Salarios", "Lo que toca pagar cada quincena"], informe: ["Informe del mes", "Ganancias, gastos y salarios por negocio"] };
  $("title").textContent = n ? n.name : TT[v][0];
  $("subtitle").textContent = n ? n.sub : TT[v][1];
  $("navwrap").hidden = items.length < 2;
  $("nav").style.gridTemplateColumns = "repeat(" + items.length + ",minmax(0,1fr))";
  $("nav").innerHTML = items.map(x => {
    const nu = S.isOwner && NEGMAP[x.id] ? unseen(x.id) : 0;
    const on = x.id === v || (S.isOwner && n && x.id === "inicio");
    return '<a href="#' + x.id + '"' + (on ? ' aria-current="page"' : "") + '><span class="bar"></span><span>' + esc(x.name) + (nu ? '<span class="new" aria-label="' + nu + ' nuevos">' + nu + "</span>" : "") + "</span></a>";
  }).join("");
  $("fab").hidden = v === "usuarios" || v === "salarios" || v === "informe";
  if (S.isOwner && n) markSeen(v);

  let h = avisoVersion() + (S.loaded ? "" : '<div class="muted" style="padding:4px 2px">Cargando…</div>');
  if (S.isOwner) h += v === "inicio" ? viewInicio() : v === "usuarios" ? viewUsuarios() : v === "salarios" ? viewSalarios() : v === "informe" ? viewInforme() : viewNegOwner(v);
  else h += viewNegWorker(v);
  main.innerHTML = h;
  renderSheet();
}

// ---------- salarios por quincena (Finca + Tuche) ----------
const SAL = "Salarios", SEG = "Seguro de trabajadores";
function tucheAj() { return Object.assign({ salarioQ: 0, seguroM: 0 }, S.A.tAj || {}); }
function salItems(K) {
  const ym = K.slice(0, 7), q = K.slice(8), A = S.A, out = [];
  A.fincaTrab.forEach(t => {
    if (num(t.salario)) out.push({ id: "fs-" + t.id, neg: "finca", who: t.nombre, what: "Salario", monto: num(t.salario), kind: "fmov", cat: SAL, tid: t.id, per: K,
      paid: A.fincaMovs.find(m => m.trabajadorId === t.id && m.cat === SAL && m.periodo === K) });
    if (q === "q2" && num(t.seguro)) out.push({ id: "fg-" + t.id, neg: "finca", who: t.nombre, what: "Seguro del mes", monto: num(t.seguro), kind: "fmov", cat: SEG, tid: t.id, per: ym,
      paid: A.fincaMovs.find(m => m.trabajadorId === t.id && m.cat === SEG && m.periodo === ym) });
  });
  const aj = tucheAj();
  if (num(aj.salarioQ)) out.push({ id: "ts", neg: "tuche", who: "Tuche", what: "Salario", monto: num(aj.salarioQ), kind: "tpago", pid: ym + "-" + q, paid: A.tPagos[ym + "-" + q] });
  if (q === "q2" && num(aj.seguroM)) out.push({ id: "tg", neg: "tuche", who: "Tuche", what: "Seguro del mes", monto: num(aj.seguroM), kind: "tpago", pid: ym + "-seg", paid: A.tPagos[ym + "-seg"] });
  return out;
}
function fechaPagoPer(per) { const m = per.slice(0, 7), q = per.slice(8); return m === today().slice(0, 7) ? today() : m + (q === "q1" ? "-15" : "-28"); }
function viewSalarios() {
  const K = quincenaKey(S.qOffset), items = salItems(K);
  const total = items.reduce((a, x) => a + x.monto, 0), pagado = items.filter(x => x.paid).reduce((a, x) => a + num(x.paid.monto || x.monto), 0);
  let h = '<section><div class="card list"><div class="item" style="align-items:center">' +
    '<button class="x" data-act="qprev" aria-label="Quincena anterior">‹</button>' +
    '<div class="grow" style="align-items:center;text-align:center"><span class="t" style="font-weight:600">' + esc(quincenaLabel(K)) + "</span></div>" +
    '<button class="x" data-act="qnext" aria-label="Quincena siguiente"' + (S.qOffset >= 1 ? " disabled" : "") + ">›</button></div></div>" +
    '<div class="grid3"><div class="card stat"><span class="label">Toca pagar</span><span class="num">' + money(total) + '</span></div>' +
    '<div class="card stat"><span class="label">Ya pagado</span><span class="num pos">' + money(pagado) + '</span></div>' +
    '<div class="card stat dark"><span class="label">Falta</span><span class="num">' + money(Math.max(0, total - pagado)) + "</span></div></div></section>";
  ["finca", "tuche"].forEach(neg => {
    const L = items.filter(x => x.neg === neg);
    h += '<section><div class="row"><h2>' + (neg === "finca" ? "Finca" : "Tuche") + "</h2></div>";
    if (!L.length) { h += '<div class="empty">' + (neg === "finca" ? "No hay trabajadores con salario. Agrégalos abajo, en Trabajadores y montos." : "Pon el salario de Tuche abajo, en Trabajadores y montos.") + "</div></section>"; return; }
    h += '<div class="card list">' + L.map(x => {
      const conf = S.confirmPay === x.id;
      const btn = x.paid
        ? '<button class="chip" aria-pressed="true" data-act="unpay" data-id="' + x.id + '">' + (conf ? "¿Deshacer? Toca otra vez" : "Pagado ✓") + "</button>"
        : '<button class="chip" data-act="pay" data-id="' + x.id + '">' + (conf ? "¿Pagar " + money(x.monto) + "? Toca otra vez" : "Marcar pagado") + "</button>";
      return '<div class="item" style="align-items:center"><div class="grow"><span class="t" style="font-weight:600">' + esc(x.who) + '</span><span class="muted">' + esc(x.what) + " · " + money(x.monto) + (x.paid && x.paid.fecha ? " · pagado " + esc(fdate(x.paid.fecha)) : "") + "</span></div>" + btn + "</div>";
    }).join("") + "</div></section>";
  });
  const aj = tucheAj();
  h += '<section><div class="row"><h2>Trabajadores y montos</h2></div><div class="card list">' +
    S.A.fincaTrab.map(t => '<div class="item" style="align-items:center"><div class="grow"><span class="t" style="font-weight:600">' + esc(t.nombre) + ' <span class="muted" style="font-weight:400">· Finca</span></span><span class="muted">' + money(num(t.salario)) + " por quincena · seguro " + money(num(t.seguro)) + ' al mes</span></div><button class="x" data-act="trab" data-neg="finca" data-id="' + esc(t.id) + '">Editar</button></div>').join("") +
    '<div class="item" style="align-items:center"><div class="grow"><span class="t" style="font-weight:600">Tuche <span class="muted" style="font-weight:400">· Back hoe</span></span><span class="muted">' + money(num(aj.salarioQ)) + " por quincena · seguro " + money(num(aj.seguroM)) + ' al mes</span></div><button class="x" data-act="trab" data-neg="tuche" data-id="tuche">Editar</button></div>' +
    '</div><button class="ghost" data-act="trab" data-neg="finca" data-id="">+ Agregar trabajador de la finca</button></section>';
  h += '<p class="muted" style="margin:0">Los salarios son por quincena y el seguro se paga una vez al mes, en la 2ª quincena. Los empleados no ven salarios.</p>';
  return h;
}
const payBusy = {};
async function payToggle(id, undo) {
  const K = quincenaKey(S.qOffset), x = salItems(K).find(i => i.id === id); if (!x || payBusy[id]) return;
  if (S.confirmPay !== id) { S.confirmPay = id; render(); clearTimeout(payToggle._t); payToggle._t = setTimeout(() => { if (S.confirmPay === id) { S.confirmPay = null; render(); } }, 4000); return; }
  S.confirmPay = null; payBusy[id] = true; render();
  try {
    if (undo) {
      if (x.kind === "fmov") await deleteDoc(doc(db, "apps/finca/movs/" + x.paid.id));
      else await deleteDoc(doc(db, "apps/tuche/pagos/" + x.pid));
      toast("Pago deshecho");
    } else if (x.kind === "fmov") {
      const mid = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      await setDoc(doc(db, "apps/finca/movs/" + mid), { area: "general", tipo: "gasto", cat: x.cat, monto: x.monto, fecha: fechaPagoPer(x.per), trabajadorId: x.tid, periodo: x.per, nota: x.who + (x.per.length > 7 ? " · " + quincenaLabel(x.per).split(" de ")[0] : "") });
      toast("Pago registrado");
    } else {
      await setDoc(doc(db, "apps/tuche/pagos/" + x.pid), { id: x.pid, fecha: today(), monto: x.monto });
      toast("Pago registrado");
    }
  } catch (e) { err(e); toast("No se pudo guardar el pago."); }
  payBusy[id] = false; render();
}

// ---------- informe del mes ----------
function monthKeyOff(off) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + off); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); }
function mesLabel(mk) { const [y, m] = mk.split("-"); return MESES[Number(m) - 1] + " " + y; }
function informeData(mk) {
  const A = S.A, negs = {};
  NEG.forEach(n => { negs[n.id] = { ...totals(n.id, mk), reps: allReports().filter(r => r.negocio === n.id && (r.fecha || "").slice(0, 7) === mk).length, pend: S.pend.filter(p => p.negocio === n.id && !p.hecho).length }; });
  const ymd = ms => { const d = new Date(ms); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); };
  negs.parqueos.entradas = A.pHist.filter(m => m.entrada && ymd(m.entrada) === mk).length;
  const sal = salItems(mk + "-q1").concat(salItems(mk + "-q2"));
  const salTotal = sal.reduce((a, x) => a + x.monto, 0), salPag = sal.filter(x => x.paid).reduce((a, x) => a + num(x.paid.monto || x.monto), 0);
  const tot = totals(null, mk);
  return { mk, negs, tot, salTotal, salPag };
}
function informeTexto(d) {
  const L = ["*Informe de " + mesLabel(d.mk) + " — Desarrollos González Pinto*", ""];
  L.push("Total: entró " + money(d.tot.inc) + ", salió " + money(d.tot.gas) + ", ganancia " + money(d.tot.bal) + ".");
  NEG.forEach(n => {
    const x = d.negs[n.id];
    if (n.id === "vinos") L.push("• Vinos: vendió " + money(x.inc) + ", costo del vino " + money(x.gas) + ", ganancia " + money(x.bal) + " (según Facture CR).");
    else if (n.id === "parqueos") L.push("• Parqueo: " + x.entradas + " entradas registradas" + (x.inc || x.gas ? ", ganancia " + money(x.bal) : "") + ".");
    else L.push("• " + n.name + ": entró " + money(x.inc) + ", salió " + money(x.gas) + ", ganancia " + money(x.bal) + ".");
  });
  L.push("Salarios del mes: " + money(d.salTotal) + " (pagado " + money(d.salPag) + ", falta " + money(Math.max(0, d.salTotal - d.salPag)) + ").");
  return L.join("\n");
}
function viewInforme() {
  const d = informeData(monthKeyOff(S.iOffset));
  let h = '<section><div class="card list"><div class="item" style="align-items:center">' +
    '<button class="x" data-act="iprev" aria-label="Mes anterior">‹</button>' +
    '<div class="grow" style="align-items:center;text-align:center"><span class="t" style="font-weight:600;text-transform:capitalize">' + esc(mesLabel(d.mk)) + "</span></div>" +
    '<button class="x" data-act="inext" aria-label="Mes siguiente"' + (S.iOffset >= 0 ? " disabled" : "") + ">›</button></div></div>" + statCards(d.tot) + "</section>";
  h += '<section><h2>Por negocio</h2><div class="card list">' + NEG.map(n => {
    const x = d.negs[n.id];
    const det = n.id === "parqueos" ? x.entradas + " entradas registradas" : n.id === "vinos" ? "Vendió " + money(x.inc) + " · Costo del vino " + money(x.gas) : "Entró " + money(x.inc) + " · Salió " + money(x.gas);
    return '<a class="item" href="#' + n.id + '" style="text-decoration:none;color:inherit;align-items:center"><div class="grow"><span class="t" style="font-weight:600">' + esc(APPS[n.id] || n.name) + '</span><span class="muted">' + det + " · " + x.reps + " reporte" + (x.reps === 1 ? "" : "s") + "</span></div>" +
      (n.id === "parqueos" ? "" : '<span class="amt ' + (x.bal < 0 ? "neg" : "pos") + '">' + money(x.bal) + "</span>") + "</a>";
  }).join("") + "</div></section>";
  h += '<section><h2>Salarios del mes</h2><div class="card pad" style="display:flex;flex-direction:column;gap:4px"><span class="num" style="font-size:20px;font-weight:700">' + money(d.salTotal) + '</span><span class="muted">Pagado ' + money(d.salPag) + " · Falta " + money(Math.max(0, d.salTotal - d.salPag)) + "</span></div></section>";
  h += '<section><button class="primary" data-act="copiarInforme">Copiar informe para WhatsApp</button><span class="muted">Los salarios y el seguro cuentan como gasto cuando los marcas pagados.</span></section>';
  return h;
}

// ---------- formulario + ----------
function openSheet() {
  const negs = myNegocios();
  S.sheet = { tipo: S.isOwner ? "gasto" : "reporte", negocio: negs.includes(S.view) ? S.view : negs[0] };
  renderSheet(); setTimeout(() => { const el = document.querySelector("#sheet input, #sheet textarea"); if (el) el.focus(); }, 30);
}
function closeSheet() { S.sheet = null; renderSheet(); $("fab").focus(); }
function renderSheet() {
  const el = $("sheet");
  if (!S.sheet || !S.user) { el.innerHTML = ""; return; }
  const s = S.sheet;
  if (s.tipo === "resumen") {
    el.innerHTML = '<div class="sheet-bg" data-act="bg"><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-t">' +
      '<div class="row"><h2 id="sheet-t">Resumen del día' + (s.neg ? " · " + esc(negName(s.neg)) : "") + '</h2><button type="button" class="x" data-act="close">Cerrar</button></div>' +
      '<div class="row" style="gap:8px"><button type="button" class="chip" data-act="rdia" data-d="-1" aria-label="Día anterior">‹</button><strong style="flex:1;text-align:center">' + esc(diaLargo(s.dia)) + '</strong><button type="button" class="chip" data-act="rdia" data-d="1" aria-label="Día siguiente"' + (s.dia >= today() ? " disabled" : "") + ">›</button></div>" +
      '<pre id="r-texto" style="white-space:pre-wrap;font:14px/1.5 Inter,system-ui,sans-serif;background:#F4F5F2;border-radius:12px;padding:12px;margin:0;max-height:52vh;overflow:auto">' + esc(s.texto == null ? "Cargando…" : s.texto) + "</pre>" +
      '<div class="actions"><button type="button" class="ghost" data-act="close">Cerrar</button><button type="button" class="primary" data-act="rcopiar"' + (s.texto == null ? " disabled" : "") + ">Copiar para WhatsApp</button></div></div></div>";
    return;
  }
  if (s.tipo === "foto") {
    el.innerHTML = '<div class="sheet-bg" data-act="bg"><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-t">' +
      '<div class="row"><h2 id="sheet-t">Foto</h2><button type="button" class="x" data-act="close">Cerrar</button></div>' +
      (s.src ? '<img src="' + esc(s.src) + '" alt="Foto que mandaron" style="width:100%;border-radius:12px">' : '<div class="empty">' + (s.falla ? "No se encontró la foto." : "Cargando…") + "</div>") + "</div></div>";
    return;
  }
  if (s.tipo === "persona") {
    const p = s.p || {}, negs = p.negocios || [];
    el.innerHTML = '<div class="sheet-bg" data-act="bg"><form class="sheet" id="f" role="dialog" aria-modal="true" aria-labelledby="sheet-t">' +
      '<div class="row"><h2 id="sheet-t">' + (s.key ? "Editar persona" : "Agregar persona") + '</h2><button type="button" class="x" data-act="close">Cerrar</button></div>' +
      '<label>Nombre<input id="p-nombre" type="text" maxlength="80" value="' + esc(p.nombre || "") + '" placeholder="Ej.: Marcelino"></label>' +
      '<label>Correo<input id="p-email" type="email" maxlength="120" required value="' + esc(p.email || "") + '"' + (s.key ? " readonly" : "") + ' placeholder="correo@ejemplo.com"></label>' +
      '<fieldset style="border:0;padding:0;margin:0;display:flex;flex-direction:column;gap:8px"><legend style="font-weight:600;font-size:14px;margin-bottom:6px">Puede entrar a</legend>' +
      ACCESOS.map(n => '<label style="flex-direction:row;align-items:center;gap:10px;font-weight:500"><input type="checkbox" id="p-neg-' + n.id + '"' + (negs.includes(n.id) ? " checked" : "") + ' style="width:22px;height:22px"> ' + esc(n.largo) + "</label>").join("") + "</fieldset>" +
      '<p class="muted" style="margin:0">La persona instala DGP y crea su cuenta con este mismo correo y una contraseña. Si solo le das Finca, Tuche o Parqueo, nunca ve salarios ni ganancias. <strong>Motherboard</strong> ve todo, como tú.</p>' +
      (s.key ? '<button type="button" class="x' + (S.confirmDel === "persona" ? " confirm" : "") + '" data-act="perdel" style="align-self:flex-start">' + (S.confirmDel === "persona" ? "¿Seguro? Toca otra vez para quitarla" : "Quitar a esta persona") + "</button>" : "") +
      '<div class="actions"><button type="button" class="ghost" data-act="close">Cancelar</button><button type="submit" class="primary"' + (S.busy ? " disabled" : "") + ">" + (S.busy ? "Guardando…" : "Guardar") + "</button></div></form></div>";
    return;
  }
  if (s.tipo === "empleado") {
    const e = s.emp || {};
    el.innerHTML = '<div class="sheet-bg" data-act="bg"><form class="sheet" id="f" role="dialog" aria-modal="true" aria-labelledby="sheet-t">' +
      '<div class="row"><h2 id="sheet-t">' + (s.i ? "Editar trabajador" : "Agregar trabajador") + " · " + esc(negName(s.negocio)) + '</h2><button type="button" class="x" data-act="close">Cerrar</button></div>' +
      '<label>Nombre<input id="e-nombre" type="text" maxlength="80" required value="' + esc(e.nombre || "") + '"' + (s.negocio === "tuche" ? " readonly" : "") + "></label>" +
      (s.negocio === "tuche" ? "" : '<label>Puesto<input id="e-puesto" type="text" maxlength="80" value="' + esc(e.puesto || "") + '" placeholder="Ej.: mandador, peón"></label>') +
      '<label>Salario por quincena (colones)<input id="e-salario" type="number" inputmode="decimal" min="0" step="any" value="' + (Number(e.salario) || "") + '" placeholder="0"></label>' +
      (s.negocio === "tuche" ? '<label>Tarifa de la back hoe por hora (colones)<input id="e-tarifa" type="number" inputmode="decimal" min="0" step="any" value="' + (Number(e.tarifa) || "") + '" placeholder="0"></label>' : "") +
      '<label>Seguro por mes (colones)<input id="e-seguro" type="number" inputmode="decimal" min="0" step="any" value="' + (Number(e.seguro) || "") + '" placeholder="0"></label>' +
      '<p class="muted" style="margin:0">Esto solo lo ves tú. Los empleados no ven salarios ni pagos.</p>' +
      (s.i && s.negocio === "finca" ? '<button type="button" class="x' + (S.confirmDel === "emp" ? " confirm" : "") + '" data-act="empdel" style="align-self:flex-start">' + (S.confirmDel === "emp" ? "¿Seguro? Toca otra vez para quitar" : "Quitar empleado") + "</button>" : "") +
      '<div class="actions"><button type="button" class="ghost" data-act="close">Cancelar</button><button type="submit" class="primary"' + (S.busy ? " disabled" : "") + ">" + (S.busy ? "Guardando…" : "Guardar") + "</button></div></form></div>";
    return;
  }
  const tipos = [["reporte", "Reporte"], ["gasto", "Gasto"], ["ingreso", "Ingreso"]].concat(S.isOwner ? [["pendiente", "Pendiente"]] : []);
  let fields = "";
  if (s.tipo === "gasto" || s.tipo === "ingreso") {
    fields = '<label>Monto (colones)<input id="f-monto" type="number" inputmode="decimal" min="0" step="any" required placeholder="0"></label>' +
      '<label>Descripción<input id="f-desc" type="text" maxlength="200" placeholder="' + (s.tipo === "gasto" ? "Ej.: concentrado, diésel, repuesto" : "Ej.: venta, factura de cliente") + '"></label>' +
      '<label>Fecha<input id="f-fecha" type="date" value="' + today() + '" required></label>';
  } else if (s.tipo === "reporte") {
    fields = '<label>Reporte<textarea id="f-texto" maxlength="4000" required placeholder="Qué pasó, qué se hizo, qué hace falta"></textarea></label>' +
      '<label>Fecha<input id="f-fecha" type="date" value="' + today() + '" required></label>';
  } else {
    fields = '<label>Pendiente<input id="f-texto" type="text" maxlength="300" required placeholder="Qué hay que hacer"></label>';
  }
  const negs = myNegocios();
  el.innerHTML = '<div class="sheet-bg" data-act="bg"><form class="sheet" id="f" role="dialog" aria-modal="true" aria-labelledby="sheet-t">' +
    '<div class="row"><h2 id="sheet-t">Agregar</h2><button type="button" class="x" data-act="close">Cerrar</button></div>' +
    '<div class="seg" role="group" aria-label="Tipo" style="grid-template-columns:repeat(' + tipos.length + ',minmax(0,1fr))">' + tipos.map(t => '<button type="button" data-act="tipo" data-v="' + t[0] + '" aria-pressed="' + (s.tipo === t[0]) + '">' + t[1] + "</button>").join("") + "</div>" +
    (negs.length > 1 ? '<label>Negocio<select id="f-neg">' + negs.map(id => '<option value="' + id + '"' + (id === s.negocio ? " selected" : "") + ">" + esc(negName(id)) + "</option>").join("") + "</select></label>" : "") +
    fields +
    '<div class="actions"><button type="button" class="ghost" data-act="close">Cancelar</button><button type="submit" class="primary"' + (S.busy ? " disabled" : "") + ">" + (S.busy ? "Guardando…" : "Guardar") + "</button></div></form></div>";
}
function currentNeg() { const sel = $("f-neg"); return sel ? sel.value : S.sheet.negocio; }
async function submitSheet(ev) {
  ev.preventDefault(); if (S.busy) return;
  if (S.sheet && S.sheet.tipo === "empleado") return saveEmpleado();
  if (S.sheet && S.sheet.tipo === "persona") return savePersona();
  const s = S.sheet, neg = currentNeg(), base = { negocio: neg, autorUid: S.user.uid, autorNombre: S.user.displayName || (S.profile && S.profile.nombre) || S.user.email, creado: Date.now() };
  let col, data;
  if (s.tipo === "gasto" || s.tipo === "ingreso") {
    const monto = parseFloat($("f-monto").value);
    if (!(monto > 0)) return toast("Escribe un monto mayor que cero.");
    col = "movimientos"; data = { ...base, tipo: s.tipo, monto, descripcion: $("f-desc").value.trim(), fecha: $("f-fecha").value || today() };
  } else if (s.tipo === "reporte") {
    const tx = $("f-texto").value.trim(); if (!tx) return toast("Escribe el reporte.");
    col = "reportes"; data = { ...base, texto: tx, fecha: $("f-fecha").value || today() };
  } else {
    const tp = $("f-texto").value.trim(); if (!tp) return toast("Escribe el pendiente.");
    col = "pendientes"; data = { negocio: neg, texto: tp, hecho: false, creado: Date.now() };
  }
  S.busy = true; renderSheet();
  try { await addDoc(collection(db, col), data); S.sheet = null; toast(s.tipo === "reporte" ? "Reporte enviado" : "Guardado"); }
  catch (e) { err(e); toast(e && e.code === "permission-denied" ? "No tienes permiso para eso." : "No se pudo guardar. Revisa tu internet."); }
  S.busy = false; render();
}

// ---------- acciones ----------
const writing = {};
async function toggle(id) {
  const p = S.pend.find(x => x.id === id); if (!p || writing[id]) return;
  writing[id] = true;
  try { await updateDoc(doc(db, "pendientes", id), { hecho: !p.hecho, hechoEn: !p.hecho ? today() : null, hechoPor: !p.hecho ? (S.user.displayName || S.user.email) : null }); }
  catch (e) { err(e); toast("No se pudo cambiar."); }
  writing[id] = false;
}
async function del(key) {
  if (S.confirmDel !== key) { S.confirmDel = key; render(); clearTimeout(del._t); del._t = setTimeout(() => { if (S.confirmDel === key) { S.confirmDel = null; render(); } }, 4000); return; }
  S.confirmDel = null; render();
  const [c, id] = key.split("/");
  try { await deleteDoc(doc(db, c, id)); toast("Borrado"); } catch (e) { err(e); toast("No se pudo borrar."); }
}
let aniTimer = null, aniBody = null, aniWriting = false;
function ani(i, d) {
  const f = JSON.parse(JSON.stringify(S.inv.finca || {})); const a = f.animales && f.animales[i]; if (!a) return;
  a.cantidad = Math.max(0, (Number(a.cantidad) || 0) + d); S.inv.finca = f; render();
  aniBody = f; clearTimeout(aniTimer); aniTimer = setTimeout(flushAni, 700);
}
async function flushAni() {
  if (aniWriting || !aniBody) return;
  const body = aniBody; aniBody = null; aniWriting = true;
  try { await setDoc(doc(db, "inventario", "finca"), body); } catch (e) { err(e); toast("No se pudo guardar el inventario."); }
  aniWriting = false; if (aniBody) flushAni();
}
function planillaCopy(neg) { return JSON.parse(JSON.stringify(S.planilla[neg] || { empleados: [] })); }
function openEmpleado(neg, i) {
  const p = S.planilla[neg] || { empleados: [] };
  S.confirmDel = null;
  S.sheet = { tipo: "empleado", negocio: neg, i, emp: i >= 0 ? p.empleados[i] : {} };
  renderSheet(); setTimeout(() => { const el = $("e-nombre"); if (el) el.focus(); }, 30);
}
// Trabajadores: los de la finca viven en la Libreta de Finca; el salario de Tuche en sus ajustes
function openTrab(neg, id) {
  S.confirmDel = null;
  let emp = {};
  if (neg === "tuche") { const aj = tucheAj(); emp = { nombre: "Tuche", salario: aj.salarioQ, seguro: aj.seguroM, tarifa: num((S.A.tAj || {}).tarifa) }; id = "tuche"; }
  else if (id) emp = S.A.fincaTrab.find(t => t.id === id) || {};
  S.sheet = { tipo: "empleado", negocio: neg, i: id || "", emp };
  renderSheet(); setTimeout(() => { const el = $(neg === "tuche" ? "e-salario" : "e-nombre"); if (el) el.focus(); }, 30);
}
async function saveEmpleado() {
  const s = S.sheet, nombre = $("e-nombre").value.trim();
  if (!nombre) return toast("Escribe el nombre.");
  const salario = Math.max(0, parseFloat($("e-salario").value) || 0), seguro = Math.max(0, parseFloat($("e-seguro").value) || 0);
  const tarifa = Math.max(0, parseFloat(($("e-tarifa") || {}).value) || 0), puesto = (($("e-puesto") || {}).value || "").trim();
  S.busy = true; renderSheet(); // redibujar borra lo escrito: todo se leyó antes
  try {
    if (s.negocio === "tuche") {
      await setDoc(doc(db, "apps/tuche/ajustes/app"), { moneda: "₡", ...(S.A.tAj || {}), tarifa, salarioQ: salario, seguroM: seguro });
    } else {
      const id = s.i || (nombre.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "t") + "-" + Date.now().toString(36).slice(-4);
      const prev = S.A.fincaTrab.find(t => t.id === id) || {};
      const body = { ...prev, nombre, salario, seguro }; delete body.id;
      if (puesto) body.puesto = puesto; else delete body.puesto;
      await setDoc(doc(db, "apps/finca/trabajadores/" + id), body);
    }
    S.sheet = null; toast("Guardado");
  } catch (e) { err(e); toast("No se pudo guardar."); }
  S.busy = false; render();
}
async function deleteEmpleado() {
  const s = S.sheet; if (s.negocio !== "finca" || !s.i) return;
  if (S.confirmDel !== "emp") { S.confirmDel = "emp"; renderSheet(); return; }
  S.confirmDel = null;
  try { await deleteDoc(doc(db, "apps/finca/trabajadores/" + s.i)); S.sheet = null; toast("Trabajador quitado"); }
  catch (e) { err(e); toast("No se pudo quitar."); }
  render();
}
const paying = {};
async function pagar(neg, i) {
  const e = (S.planilla[neg] || { empleados: [] }).empleados[i]; if (!e) return;
  const key = quincenaKey(S.qOffset), lock = neg + e.id + key;
  if (paying[lock] || S.mov.some(m => m.categoria === "salario" && m.negocio === neg && m.empleadoId === e.id && m.quincena === key)) return;
  const salario = Number(e.salario) || 0, seguro = Number(e.seguro) || 0;
  paying[lock] = true;
  try {
    await addDoc(collection(db, "movimientos"), {
      negocio: neg, tipo: "gasto", categoria: "salario", empleadoId: e.id, empleado: e.nombre, quincena: key,
      monto: salario + seguro, salario, seguro,
      descripcion: "Salario " + e.nombre + " · " + quincenaLabel(key) + (seguro ? " (con seguro)" : ""),
      fecha: today(), autorUid: S.user.uid, autorNombre: S.user.displayName || S.user.email, creado: Date.now()
    });
    toast("Pago registrado");
  } catch (e2) { err(e2); toast("No se pudo registrar el pago."); }
  paying[lock] = false;
}
// ---------- resumen del día (para copiar y pegar) ----------
async function openResumen(neg, dia) {
  S.sheet = { tipo: "resumen", neg: neg || "", dia: dia || today(), texto: null };
  renderSheet();
  const me = S.sheet, [a, b] = rangoDia(me.dia), negs = neg ? [neg] : NEG.map(n => n.id);
  try {
    const por = {};
    await Promise.all(negs.map(async n => {
      const snap = await getDocs(query(collection(db, "apps/" + n + "/actividad"), where("t", ">=", a), where("t", "<", b), orderBy("t", "asc")));
      por[n] = rows(snap).map(x => ({ ...x, neg: n }));
    }));
    let t = "*Resumen del día" + (neg ? " · " + negName(neg) : " · DGP") + "*\n" + diaLargo(me.dia) + "\n";
    const plata = negs.map(n => { const x = totals(n, me.dia); return x.inc || x.gas ? "  " + negName(n) + ": entró " + money(x.inc) + " · salió " + money(x.gas) : ""; }).filter(Boolean);
    if (plata.length) t += "\n*Plata del día*\n" + plata.join("\n") + "\n";
    negs.forEach(n => { t += "\n" + resumenNegocio(n, me.dia, por[n], actTexto); });
    const reps = allReports().filter(r => r.fecha === me.dia && (!neg || r.negocio === neg));
    if (reps.length) t += "\n*Reportes del día*\n" + reps.map(r => "  • " + (neg ? "" : negName(r.negocio) + " · ") + (r.autorNombre ? r.autorNombre + ": " : "") + String(r.texto || "").replace(/\n/g, " ")).join("\n") + "\n";
    const abiertos = S.pend.filter(p => !p.hecho && (!neg || p.negocio === neg));
    if (abiertos.length) t += "\n*Pendientes abiertos (" + abiertos.length + ")*\n" + abiertos.slice(0, 15).map(p => "  • " + (neg ? "" : negName(p.negocio) + " · ") + p.texto).join("\n") + "\n";
    if (S.sheet === me) { me.texto = t.trim(); renderSheet(); }
  } catch (e) { err(e); if (S.sheet === me) { me.texto = "No se pudo armar el resumen. Revisa tu internet."; renderSheet(); } }
}
function copiar(t, ok) {
  const listo = () => toast(ok || "Copiado. Pégalo en WhatsApp.");
  const viejo = () => { const x = document.createElement("textarea"); x.value = t; x.setAttribute("readonly", ""); x.style.cssText = "position:fixed;top:-1000px"; document.body.append(x); x.select(); let r = false; try { r = document.execCommand("copy"); } catch (e) { } x.remove(); r ? listo() : toast("No se pudo copiar."); };
  try { navigator.clipboard.writeText(t).then(listo, viejo); } catch (e) { viejo(); }
}
async function openFoto(neg, id) {
  S.sheet = { tipo: "foto" }; renderSheet();
  const me = S.sheet;
  try { const d = await getDoc(doc(db, "apps/" + neg + "/fotos/" + id)); if (S.sheet !== me) return; const u = d.exists() ? String(d.data().data || "") : ""; if (u.startsWith("data:image/")) me.src = u; else me.falla = true; }
  catch (e) { me.falla = true; }
  if (S.sheet === me) renderSheet();
}

const accWriting = {};
async function guardarAcceso(key, nombre, negs) {
  const p = personas().find(x => x.key === key);
  await setDoc(doc(db, "permisos", key), { email: key, nombre: nombre || (p && p.nombre) || "", negocios: negs, cambiado: Date.now() });
  if (p && p.uid) await updateDoc(doc(db, "users", p.uid), { negocios: negs });
}
async function acceso(key, neg) {
  const p = personas().find(x => x.key === key); if (!p || accWriting[key]) return;
  const negs = new Set(p.negocios || []); negs.has(neg) ? negs.delete(neg) : negs.add(neg);
  accWriting[key] = true;
  try { await guardarAcceso(key, p.nombre, [...negs]); toast("Acceso actualizado"); }
  catch (e) { err(e); toast("No se pudo cambiar el acceso."); }
  accWriting[key] = false;
}
function openPersona(key) {
  S.confirmDel = null;
  const p = key ? personas().find(x => x.key === key) : null;
  S.sheet = { tipo: "persona", key: p ? key : "", p: p || {} };
  renderSheet(); setTimeout(() => { const el = $(p ? "p-nombre" : "p-nombre"); if (el) el.focus(); }, 30);
}
async function savePersona() {
  const s = S.sheet, nombre = $("p-nombre").value.trim(), email = emailKey($("p-email").value);
  const negs = ACCESOS.map(n => n.id).filter(id => { const c = $("p-neg-" + id); return c && c.checked; });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast("Escribe un correo válido.");
  if (email === emailKey(OWNER_EMAIL)) return toast("Ese es tu correo: tú ya tienes acceso a todo.");
  if (!s.key && personas().some(p => p.key === email)) return toast("Ese correo ya está en la lista. Tócalo para editarlo.");
  S.busy = true; renderSheet();
  try { await guardarAcceso(email, nombre, negs); S.sheet = null; toast(s.key ? "Cambios guardados" : "Persona agregada"); }
  catch (e) { err(e); toast("No se pudo guardar."); }
  S.busy = false; render();
}
async function deletePersona() {
  const s = S.sheet; if (!s || !s.key) return;
  if (S.confirmDel !== "persona") { S.confirmDel = "persona"; renderSheet(); return; }
  S.confirmDel = null;
  const p = personas().find(x => x.key === s.key);
  try {
    await deleteDoc(doc(db, "permisos", s.key));
    if (p && p.uid) await deleteDoc(doc(db, "users", p.uid));
    S.sheet = null; toast("Persona quitada. Ya no puede entrar.");
  } catch (e) { err(e); toast("No se pudo quitar."); }
  render();
}

document.addEventListener("click", e => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  const act = b.getAttribute("data-act");
  if (act === "bg") { if (e.target === b) closeSheet(); return; }
  if (act === "close") return closeSheet();
  if (act === "tipo") { S.sheet.negocio = currentNeg(); S.sheet.tipo = b.getAttribute("data-v"); renderSheet(); return; }
  if (act === "toggle") return toggle(b.getAttribute("data-id"));
  if (act === "del") return del(b.getAttribute("data-key"));
  if (act === "ani") return ani(Number(b.getAttribute("data-i")), Number(b.getAttribute("data-d")));
  if (act === "acc") return acceso(b.getAttribute("data-k"), b.getAttribute("data-neg"));
  if (act === "persona") return openPersona(b.getAttribute("data-k") || "");
  if (act === "perdel") return deletePersona();
  if (act === "trab") return openTrab(b.getAttribute("data-neg"), b.getAttribute("data-id"));
  if (act === "empdel") return deleteEmpleado();
  if (act === "pagar") return pagar(b.getAttribute("data-neg"), Number(b.getAttribute("data-i")));
  if (act === "qprev") { S.qOffset -= 1; S.confirmPay = null; render(); return; }
  if (act === "qnext") { if (S.qOffset < 1) { S.qOffset += 1; S.confirmPay = null; render(); } return; }
  if (act === "pay") return payToggle(b.getAttribute("data-id"), false);
  if (act === "repOk") return repDecide(b.getAttribute("data-u"), b.getAttribute("data-r"), true);
  if (act === "repNo") return repDecide(b.getAttribute("data-u"), b.getAttribute("data-r"), false);
  if (act === "unpay") return payToggle(b.getAttribute("data-id"), true);
  if (act === "iprev") { S.iOffset -= 1; render(); return; }
  if (act === "inext") { if (S.iOffset < 0) { S.iOffset += 1; render(); } return; }
  if (act === "copiarInforme") return copiar(informeTexto(informeData(monthKeyOff(S.iOffset))), "Informe copiado. Pégalo en WhatsApp.");
  if (act === "salir") { signOut(auth).then(() => { location.hash = ""; location.reload(); }).catch(() => toast("No se pudo cerrar la sesión.")); return; }
  if (act === "copiarLink") return copiar("Hola, instala la app DGP desde este link (ábrelo en tu teléfono Android): " + LINK_INSTALAR + "\nCuando termine de bajar, tócala para instalar (si pregunta, permite instalar apps de esta fuente). Luego toca \"Soy nuevo: crear cuenta\" y usa tu correo.", "Mensaje copiado. Pégalo en WhatsApp.");
  if (act === "resumen") return openResumen(b.getAttribute("data-neg") || "", today());
  if (act === "rdia") { const s2 = S.sheet; if (!s2) return; const nd = moverDia(s2.dia, Number(b.getAttribute("data-d"))); if (nd > today()) return; return openResumen(s2.neg, nd); }
  if (act === "rcopiar") { if (S.sheet && S.sheet.texto) copiar(S.sheet.texto); return; }
  if (act === "verFoto") return openFoto(b.getAttribute("data-neg"), b.getAttribute("data-id"));
  if (act === "mode") { S.authMode = S.authMode === "login" ? "registro" : "login"; S.authErr = ""; render(); return; }
  if (act === "reset") {
    const em = ($("a-email") || {}).value; if (!em) { S.authErr = "Escribe tu correo arriba y vuelve a tocar \"Olvidé mi contraseña\"."; render(); return; }
    sendPasswordResetEmail(auth, em.trim()).then(() => toast("Te mandamos un correo para cambiar la contraseña.")).catch(() => toast("No se pudo enviar el correo."));
  }
});
document.addEventListener("submit", e => { if (e.target.id === "f") submitSheet(e); if (e.target.id === "authform") doAuth(e); if (e.target.id === "borrarform") borrarCuenta(e); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && S.sheet) closeSheet(); });
$("fab").addEventListener("click", openSheet);
window.addEventListener("hashchange", () => {
  if (location.hash === "#cuenta" || S.enCuenta) { S.enCuenta = location.hash === "#cuenta"; S.borrarErr = ""; if (!S.enCuenta && !S.isOwner) { subscribedKey = ""; subscribeNegocios(); } render(); return; }
  const r = routeFromHash(); if (r) { S.view = r; S.confirmDel = null; render(); window.scrollTo(0, 0); }
});
render();
