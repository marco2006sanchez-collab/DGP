// Carga semanal de Vino de Dios: baja los reportes de Facture CR y los sube a la DGP.
// Se usa desde una pestaña de facture.cr con la sesión de Facture abierta:
//   const m = await import("https://marco2006sanchez-collab.github.io/DGP/web/cargar-facture.js?v=" + Date.now());
//   await m.cargar();
// Solo LEE Facture (descarga reportes). En la DGP escribe imports/filas de apps/vinos,
// igual que si alguien subiera los Excel desde la app.
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, setDoc, getDoc, getDocs, deleteDoc, collection, query, where } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "../config.js";

const app = getApps().find(a => a.name === "dgp-carga") || initializeApp(firebaseConfig, "dgp-carga");
const auth = getAuth(app), db = getFirestore(app);
const QUIEN = "marco";
const usuario = () => new Promise(res => { const u = onAuthStateChanged(auth, x => { u(); res(x); }); });

/* ---------- Leer el Excel (xlsx) ---------- */
async function leerXlsx(buf) {
  const b = new Uint8Array(buf), dv = new DataView(buf); let e = b.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("Facture no devolvió un Excel");
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const files = {};
  for (let i = 0; i < n; i++) {
    const meth = dv.getUint16(p + 10, true), cs = dv.getUint32(p + 20, true), fl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(b.slice(p + 46, p + 46 + fl)); const lfl = dv.getUint16(off + 26, true), lxl = dv.getUint16(off + 28, true);
    const data = b.slice(off + 30 + lfl + lxl, off + 30 + lfl + lxl + cs);
    files[name] = meth === 0 ? new TextDecoder().decode(data) : await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
    p += 46 + fl + xl + cl;
  }
  const P = new DOMParser();
  const ss = files["xl/sharedStrings.xml"] ? [...P.parseFromString(files["xl/sharedStrings.xml"], "text/xml").getElementsByTagName("si")].map(x => x.textContent) : [];
  const d = P.parseFromString(files["xl/worksheets/sheet1.xml"], "text/xml"); const rows = [];
  for (const r of d.getElementsByTagName("row")) {
    const row = [];
    for (const c of r.getElementsByTagName("c")) {
      let ci = 0; for (const ch of c.getAttribute("r").replace(/\d+/, "")) ci = ci * 26 + ch.charCodeAt(0) - 64;
      const v = c.getElementsByTagName("v")[0]; let val = v ? v.textContent : (c.textContent || ""); if (c.getAttribute("t") === "s") val = ss[+val];
      row[ci - 1] = val;
    }
    rows.push(Array.from(row, x => x ?? ""));
  }
  return rows;
}
async function bajar(u) {
  const r = await fetch(u, { credentials: "include" });
  if (r.url.includes("/login")) throw new Error("La sesión de Facture está cerrada");
  const buf = await r.arrayBuffer(); const h = new Uint8Array(buf.slice(0, 2));
  if (h[0] === 0x50 && h[1] === 0x4b) return leerXlsx(buf);
  const t = new TextDecoder().decode(buf).replace(/\\\//g, "/");
  const m = t.match(/exports\/excel\.php\?id=[0-9a-f]+/);
  if (!m) throw new Error(/login|iniciar sesi/i.test(t) ? "La sesión de Facture está cerrada" : "Facture no devolvió el reporte");
  return leerXlsx(await (await fetch("https://facture.cr/app/" + m[0], { credentials: "include" })).arrayBuffer());
}

/* ---------- Direcciones de los 4 reportes (las mismas que usa Facture al tocar "Excel") ---------- */
const pad = n => String(n).padStart(2, "0");
const urlVentas = (d1, d2) => "https://facture.cr/app/modules/ventas/excel_ventas.php?datepicker=" + encodeURIComponent(d1 + " 12:00 AM") + "&datepicker2=" + encodeURIComponent(d2 + " 11:59 PM") + "&detalle=&num_carga_camion=&product=&estado_proforma=1&num_fact=&tipo_orden=1&agrupacion=sin_agrupar&orden=fecha_desc&tipo_pago=0&cliente=&ref_num=&internal_number=&filtro_apartado=todos&filter_ruta=n&filtro_bodega=&filtro_estado_doc%5B%5D=0&filtro_estado_doc%5B%5D=1&filtro_estado_doc%5B%5D=2&filtro_estado_doc%5B%5D=3&filtro_estado_doc%5B%5D=5&filtro_fe_type%5B%5D=0&filtro_fe_type%5B%5D=1&filtro_fe_type%5B%5D=4&name_worker=&name_creator=&name_client_seller=&total_mayor_a=&total_menor_a=&excludeClient=false&soloSinCaja=0&tipo_de_documentos%5B%5D=contado&tipo_de_documentos%5B%5D=credito&tipo_de_documentos%5B%5D=devolucion&tipo_de_documentos%5B%5D=devolucion_financiera&tipo_de_documentos%5B%5D=debitos&estado_credito_multiple%5B%5D=pendiente&estado_credito_multiple%5B%5D=pagado&estado_credito_multiple%5B%5D=aldia&nc_rel_filter=todas&soloNotasRelacionadas=0&filter_province=0&filter_canton=0&filter_district=0";
const urlVendidos = (a, b) => "https://facture.cr/app/modules/productos/bin/lista_prods_vendidos.php?date_from_average=" + encodeURIComponent(b + "T00:00:00-06:00") + "&date_to_average=" + encodeURIComponent(b + "T23:59:00-06:00") + "&date_from=" + encodeURIComponent(a + "T00:00:00-06:00") + "&date_to=" + encodeURIComponent(b + "T23:59:00-06:00") + "&use_average_dates=false&finder_supplier=&show_0_products=false&show_components_products=false&include_subsequent_ncs=true&pv_currency=CRC&finder_client=&finder_product=&finder_prod_id_inventory=0&ruta=0&type_search=1&finder_seller=&group_by=0&excel=1&finder_bill=&optionHeaders=1&warehouse=0&type_bills%5B%5D=0";
const URL_INV = "https://facture.cr/app/modules/productos/excel_products.php?agrupar_por_bodega=true";
const URL_CXC = "https://facture.cr/app/modules/finanzas/excel_cuentas_cobrar.php?clients_searched=0&cliente=&fecha_desde=&fecha_hasta=&tipo=1&provincia=&canton=&distrito=&finder_seller=&finder_bill=&id_ruta%5B%5D=n&type_doc=0&abonados=false&no_abonos=false&currency_filter=ALL&interest_filter=any&interest_threshold=0&dataToExport%5B%5D=cliente&dataToExport%5B%5D=total_factura&dataToExport%5B%5D=total_abonado&dataToExport%5B%5D=saldo_adeudado&dataToExport%5B%5D=fecha&dataToExport%5B%5D=num_factura&dataToExport%5B%5D=interes_adeudado&dataToExport%5B%5D=total_adeudado&dataToExport%5B%5D=vendedor&dataToExport%5B%5D=ruta&dataToExport%5B%5D=fecha_vencimiento&dataToExport%5B%5D=estado&dataToExport%5B%5D=no_vencido&dataToExport%5B%5D=days_30&dataToExport%5B%5D=days_60&dataToExport%5B%5D=days_90&dataToExport%5B%5D=plus_days_90&dataToExport%5B%5D=detail_bill&mostrar_encabezado=1";

/* ---------- Ordenar los datos (mismas reglas que la app Vino de Dios) ---------- */
const sinTilde = s => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
const TIPOS = {
  ventas: { fecha: { req: 1, k: ["fecha"] }, doc: { k: ["# factura", "factura"] }, cliente: { k: ["cliente", "entidad"] }, total: { req: 1, k: ["total", "monto"] }, neto: { k: ["total sin iva", "sin iva"] }, pago: { k: ["condicion"] } },
  vendidos: { producto: { req: 1, k: ["descripcion de producto"] }, codigo: { k: ["codigo de producto"] }, categoria: { k: ["categoria"] }, cant: { req: 1, k: ["cantidad vendida"] }, total: { req: 1, k: ["precio total"] } },
  inventario: { producto: { req: 1, k: ["descripcion"] }, codigo: { k: ["codigo"] }, existencia: { req: 1, k: ["inventario"] }, costo: { k: ["precio de costo"] }, precio: { k: ["precio de venta"] }, iva: { k: ["% iva"] }, bodega: { k: ["bodega"] }, dias: { k: ["dias sin venta"] } },
  cobrar: { cliente: { req: 1, k: ["cliente"] }, doc: { k: ["# factura"] }, fecha: { k: ["fecha"] }, vence: { k: ["fecha de vencimiento"] }, total: { k: ["total factura"] }, saldo: { req: 1, k: ["saldo adeudado"] } }
};
const NUMS = ["cant", "total", "neto", "costo", "existencia", "precio", "saldo", "iva", "dias"];
const MIN_P = new Set(["de", "del", "la", "las", "el", "los", "y", "e", "en", "s.a.", "sa", "srl"]);
const titulo = s => s.toLowerCase().split(" ").map((w, i) => i && MIN_P.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
const limpiaCli = s => { let t = String(s || "").replace(/^\s*\d+\s*\/\s*/, "").replace(/\s+/g, " ").trim(); const i = t.lastIndexOf(" - "); if (i > 0 && t.length - i > 5) t = t.slice(i + 3); return t === t.toUpperCase() ? titulo(t) : t; };
function toFecha(v) {
  const s = String(v ?? "").trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  if ((m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/))) { let y = +m[3]; if (y < 100) y += 2000; return `${y}-${pad(m[2])}-${pad(m[1])}`; }
  return "";
}
function ordenar(tipo, rows) {
  const C = TIPOS[tipo]; const todas = Object.values(C).flatMap(c => c.k);
  let hi = 0, best = 0;
  rows.slice(0, 20).forEach((r, i) => { const s = r.filter(c => typeof c === "string" && c.trim() && todas.some(w => sinTilde(c).includes(w))).length; if (s > best) { best = s; hi = i; } });
  const H = (rows[hi] || []).map(String); const map = {}, usado = new Set();
  for (const [c, def] of Object.entries(C)) {
    let j = -1;
    for (const w of def.k) { j = H.findIndex((h, x) => !usado.has(x) && sinTilde(h) === w); if (j >= 0) break; }
    if (j < 0) for (const w of def.k) { j = H.findIndex((h, x) => !usado.has(x) && sinTilde(h).includes(w) && !/^detalles? en/.test(sinTilde(h))); if (j >= 0) break; }
    if (j >= 0) { map[c] = j; usado.add(j); }
  }
  const faltan = Object.entries(C).filter(([c, d]) => d.req && map[c] == null).map(([c]) => c);
  if (faltan.length) throw new Error(`El reporte de ${tipo} de Facture cambió de formato (no encuentro: ${faltan.join(", ")})`);
  const out = [];
  for (const r of rows.slice(hi + 1)) {
    if (!r || !r.some(c => String(c).trim())) continue; const o = {};
    for (const c of Object.keys(C)) {
      if (map[c] == null) continue; const v = r[map[c]];
      if (c === "fecha" || c === "vence") o[c] = toFecha(v);
      else if (NUMS.includes(c)) { const n = parseFloat(String(v).replace(/,/g, "")); if (!isNaN(n)) o[c] = Math.round(n * 100) / 100; }
      else { let x = c === "cliente" ? limpiaCli(v) : String(v ?? "").trim().replace(/\s+/g, " "); if (c === "producto" && x === x.toUpperCase() && /[A-Z]/.test(x)) x = titulo(x); o[c] = x.slice(0, 120); }
    }
    if (Object.entries(C).some(([c, d]) => d.req && (o[c] === undefined || o[c] === ""))) continue;
    if (/^total/i.test(sinTilde(o.producto || o.cliente || ""))) continue;
    for (const x in o) if (o[x] === "") delete o[x];
    out.push(o);
  }
  return out;
}

/* ---------- Guardar en la DGP (mismo formato que "Subir Excel") ---------- */
async function guardar(id, tipo, archivo, filas, desde, hasta) {
  const viejas = await getDocs(query(collection(db, "apps/vinos/filas"), where("imp", "==", id)));
  let k = 0;
  for (let a = 0; a < filas.length || k === 0;) {
    let n = Math.min(400, filas.length - a);
    while (n > 20 && JSON.stringify(filas.slice(a, a + n)).length > 180000) n = Math.floor(n / 2);
    await setDoc(doc(db, `apps/vinos/filas/${id}_${k}`), { imp: id, tipo, k, rows: filas.slice(a, a + n) });
    a += n; k++; if (!filas.length) break;
  }
  for (const d of viejas.docs) if ((d.data().k ?? 0) >= k) await deleteDoc(d.ref);
  await setDoc(doc(db, `apps/vinos/imports/${id}`), { tipo, archivo, quien: QUIEN, creado: Date.now(), filas: filas.length, desde: desde || "", hasta: hasta || "", estado: "listo" });
}
async function borrarViejo(id) {
  const s = await getDocs(query(collection(db, "apps/vinos/filas"), where("imp", "==", id)));
  for (const d of s.docs) await deleteDoc(d.ref);
  const i = doc(db, `apps/vinos/imports/${id}`); if ((await getDoc(i)).exists()) await deleteDoc(i);
}

/* ---------- Entrar a la DGP (una sola vez; la sesión queda guardada en este Chrome) ---------- */
function cuadroEntrar() {
  document.getElementById("dgpBox")?.remove();
  const d = document.createElement("div"); d.id = "dgpBox";
  d.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;font-family:system-ui";
  d.innerHTML = '<form style="background:#fff;color:#222;padding:28px;border-radius:14px;width:340px;display:flex;flex-direction:column;gap:12px"><b style="font-size:20px;color:#7b1e3a">Entrar a la DGP</b><span style="font-size:14px">Para subir los reportes de Vino de Dios cada lunes. Entra con <b>tu</b> cuenta de la DGP (la que tiene acceso a Vino de Dios). No cambia nada en Facture.</span><input id="dgpE" type="email" placeholder="Correo" autocomplete="username" style="padding:10px;font-size:16px;border:1px solid #bbb;border-radius:8px"><input id="dgpP" type="password" placeholder="Contraseña" autocomplete="current-password" style="padding:10px;font-size:16px;border:1px solid #bbb;border-radius:8px"><button style="padding:12px;font-size:16px;background:#7b1e3a;color:#fff;border:0;border-radius:8px">Entrar</button><button type="button" id="dgpX" style="padding:8px;font-size:14px;background:none;border:0;color:#555">Cerrar</button><span id="dgpMsg" style="font-size:14px"></span></form>';
  document.body.appendChild(d);
  d.querySelector("#dgpX").onclick = () => d.remove();
  d.querySelector("form").addEventListener("submit", async ev => {
    ev.preventDefault(); const m = d.querySelector("#dgpMsg"); m.style.color = "#222"; m.textContent = "Entrando…";
    try {
      await signInWithEmailAndPassword(auth, d.querySelector("#dgpE").value.trim(), d.querySelector("#dgpP").value);
      d.querySelector("#dgpP").value = "";
      try { await getDoc(doc(db, "apps/vinos/config/pins")); } catch (e) { await signOut(auth); throw Object.assign(new Error("sin-acceso"), { code: "sin-acceso" }); }
      m.style.color = "green"; m.textContent = "Listo, ya entraste. Avísale a Claude en el chat."; setTimeout(() => d.remove(), 2500);
    } catch (e) {
      d.querySelector("#dgpP").value = ""; m.style.color = "#a00";
      m.textContent = e.code === "sin-acceso" ? "Esa cuenta no tiene acceso a Vino de Dios. Pídele a Carlos que te lo dé en Usuarios." : e.code === "auth/invalid-credential" ? "Correo o contraseña incorrectos." : "No se pudo: " + (e.code || e.message);
    }
  });
}
export async function sesion() { const u = await usuario(); return u ? u.email : null; }
export function entrar() { cuadroEntrar(); return "cuadro abierto"; }
export async function salir() { await signOut(auth); return "sesión cerrada"; }

/* ---------- La carga completa ---------- */
// Sube: Ventas y Productos vendidos del mes en curso (del 1 a hoy); en las primeras dos semanas del mes también
// cierra el mes anterior completo; y la foto de hoy de Inventario por bodega y Cuentas por cobrar.
export async function cargar({ hoy = new Date(), cerrarAnterior } = {}) {
  if (!location.hostname.endsWith("facture.cr")) throw new Error("Abre esto desde una pestaña de facture.cr");
  if (typeof DecompressionStream === "undefined") throw new Error("Este navegador es muy viejo para leer Excel");
  const u = await usuario();
  if (!u) { cuadroEntrar(); return { estado: "falta-entrar", mensaje: "Hay que entrar a la DGP en el cuadro que apareció." }; }
  try { await getDoc(doc(db, "apps/vinos/config/pins")); } catch (e) { return { estado: "sin-acceso", mensaje: `La cuenta ${u.email} no tiene acceso a Vino de Dios en la DGP.` }; }

  const y = hoy.getFullYear(), m = hoy.getMonth() + 1, d = hoy.getDate();
  const meses = [[y, m, d]];
  if (cerrarAnterior ?? d <= 14) { const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1; meses.unshift([py, pm, new Date(py, pm, 0).getDate()]); }
  const res = [];
  for (const [yy, mm, hasta] of meses) {
    const a = `${yy}-${pad(mm)}-01`, b = `${yy}-${pad(mm)}-${pad(hasta)}`, mk = `${yy}-${pad(mm)}`;
    const ventas = ordenar("ventas", await bajar(urlVentas(`01/${pad(mm)}/${yy}`, `${pad(hasta)}/${pad(mm)}/${yy}`)));
    await guardar(`fv-${mk}`, "ventas", `Reporte de ventas ${mk}.xlsx`, ventas, a, b);
    const vend = ordenar("vendidos", await bajar(urlVendidos(a, b)));
    await guardar(`fp-${mk}`, "vendidos", `Productos vendidos ${mk}.xlsx`, vend, a, b);
    if (yy === 2026) { await borrarViejo(`factureventas${pad(mm)}`); await borrarViejo(`facturevend${pad(mm)}`); }
    res.push({ mes: mk, hasta: b, facturas: ventas.length, vendido: Math.round(ventas.reduce((s, r) => s + (r.total || 0), 0)), botellas: vend.reduce((s, r) => s + (r.cant || 0), 0) });
  }
  const inv = ordenar("inventario", await bajar(URL_INV));
  const hoyStr = `${y}-${pad(m)}-${pad(d)}`;
  await guardar("factureinventario", "inventario", `Inventario por bodega ${hoyStr}.xlsx`, inv, "", "");
  const cxc = ordenar("cobrar", await bajar(URL_CXC));
  const f = cxc.map(r => r.fecha).filter(Boolean).sort();
  await guardar("facturecobrar", "cobrar", `Cuentas por cobrar ${hoyStr}.xlsx`, cxc, f[0], f[f.length - 1]);
  return {
    estado: "listo", cuenta: u.email, meses: res,
    bodega: Math.round(inv.reduce((s, r) => s + (r.existencia || 0), 0)),
    porCobrar: Math.round(cxc.reduce((s, r) => s + (r.saldo || 0), 0)), facturasPorCobrar: cxc.length
  };
}
