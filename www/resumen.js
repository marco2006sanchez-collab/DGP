// Textos de la bitácora y del "Resumen del día".
// Lo usan la app DGP (motherboard) y las apps de cada negocio, para que todos digan lo mismo.

export const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
export const NEG_NOMBRE = { finca: "Finca", tuche: "Tuche", parqueos: "Parqueo", vinos: "Vinos" };

export const num = v => { const n = parseFloat(String(v == null ? "" : v).replace(/\s/g, "").replace(",", ".")); return isFinite(n) ? n : 0; };
export const money = n => { n = Number(n) || 0; return (n < 0 ? "−" : "") + "₡" + Math.round(Math.abs(n)).toLocaleString("es-CR"); };
export const fdate = f => { if (!f) return ""; const p = String(f).split("-"); return Number(p[2]) + " " + (MESES[Number(p[1]) - 1] || "").slice(0, 3); };
export const hora = t => { const d = new Date(t); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
export const ymd = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
export function diaLargo(key) { const [y, m, d] = key.split("-").map(Number); const x = new Date(y, m - 1, d); return DIAS[x.getDay()] + " " + d + " de " + MESES[m - 1] + " " + y; }
export function rangoDia(key) { const [y, m, d] = key.split("-").map(Number); const a = new Date(y, m - 1, d).getTime(); return [a, new Date(y, m - 1, d + 1).getTime()]; }
export function moverDia(key, n) { const [y, m, d] = key.split("-").map(Number); return ymd(new Date(y, m - 1, d + n)); }

const nn = v => v && typeof v === "object" && "_n" in v ? v._n : Array.isArray(v) ? v.length : 0;
const lastOf = v => v && typeof v === "object" && "_u" in v ? v._u : Array.isArray(v) ? v[v.length - 1] : null;
const plural = (u, n) => u && n !== 1 ? ({ quintal: "quintales", "galón": "galones" }[u] || u + "s") : (u || "");
export const aniTxt = a => a ? "#" + (a.arete || "?") + (a.nombre ? " " + a.nombre : "") : "un animal";
const mesDe = k => MESES[Number(String(k).slice(5, 7)) - 1] || k;

// a = línea de la bitácora; look(col, id) = buscar otro registro del mismo negocio (para poner nombres)
export function textoActividad(a, look) {
  look = look || (() => null);
  const d = a.d || {}, p = a.p || {}, x = a.op === "borrado" ? p : d, nuevo = a.op === "nuevo", borr = a.op === "borrado";
  const foto = !borr && d.foto && d.foto !== p.foto ? " (con foto)" : "";
  switch (a.neg + "/" + a.col) {
    case "finca/animales": {
      if (nuevo) return "Agregó animal " + aniTxt(d) + (d.categoria ? " (" + d.categoria + ")" : "") + foto;
      if (borr) return "Borró animal " + aniTxt(p);
      if (d.estado !== p.estado && d.estado === "muerto") return "Murió " + aniTxt(d) + (d.causa ? " · " + d.causa : "");
      if (d.estado !== p.estado && d.estado === "vendido") return "Vendido " + aniTxt(d);
      if (d.estado !== p.estado && d.estado === "activo") return "Volvió a activo " + aniTxt(d);
      if (nn(d.pesos) > nn(p.pesos)) { const w = lastOf(d.pesos) || {}; return "Pesó " + aniTxt(d) + ": " + num(w.lb) + " kg"; }
      if (nn(d.sanidad) > nn(p.sanidad)) { const v = lastOf(d.sanidad) || {}; return (v.tipo || "Tratamiento") + " a " + aniTxt(d) + (v.producto ? ": " + v.producto : ""); }
      if (d.fechaMonta && d.fechaMonta !== p.fechaMonta) return "Monta de " + aniTxt(d) + (d.partoEsperado ? " · parto esperado " + fdate(d.partoEsperado) : "");
      if (p.partoEsperado && !d.partoEsperado) return "Parto de " + aniTxt(d);
      if (nn(d.pesos) < nn(p.pesos)) return "Borró un pesaje de " + aniTxt(d);
      if (nn(d.sanidad) < nn(p.sanidad)) return "Borró una vacuna o tratamiento de " + aniTxt(d);
      return "Editó los datos de " + aniTxt(d) + foto;
    }
    case "finca/leche": return (nuevo ? "Ordeño: " : borr ? "Borró ordeño de " : "Corrigió ordeño: ") + num(x.litros) + " L" + (x.vacaId ? " · " + aniTxt(look("animales", x.vacaId)) : "") + (x.fecha ? " · " + fdate(x.fecha) : "") + foto;
    case "finca/alimentos": return (nuevo ? "Nuevo producto en bodega: " : borr ? "Borró de bodega: " : "Editó producto: ") + (x.nombre || "");
    case "finca/almov": {
      const al = look("alimentos", x.alimentoId) || {}, q = num(x.cantidad), un = plural(al.unidad, q), nom = al.nombre || "un producto";
      if (borr) return "Borró un registro de bodega: " + q + " " + un + " de " + nom;
      return (x.tipo === "consumo" ? "Consumo: " : "Llegó a bodega: ") + q + " " + un + " de " + nom + (x.consumidor ? " · " + x.consumidor : "") + (x.nota ? " · " + x.nota : "") + foto;
    }
    case "finca/cultivos": return (nuevo ? "Nuevo cultivo: " : borr ? "Borró cultivo: " : "Editó cultivo: ") + (x.nombre || "") + (x.etapa && !borr ? " · " + x.etapa : "");
    case "finca/tareas": return (nuevo ? "Nuevo recordatorio: " : borr ? "Terminó / quitó recordatorio: " : "Cambió recordatorio: ") + (x.texto || "") + (x.fecha && !borr ? " · para " + fdate(x.fecha) : "");
    case "finca/notas": return (nuevo ? "Nota: " : borr ? "Borró nota: " : "Editó nota: ") + String(x.texto || "").slice(0, 160) + foto;
    case "tuche/facturas": {
      const tot = x.tipo === "hora" ? num(x.horas) * num(x.tarifa) : num(x.monto);
      if (!nuevo && !borr && nn(d.pagos) > nn(p.pagos)) return "Abono a factura de " + (d.cliente || "") + ": " + money(num((lastOf(d.pagos) || {}).monto));
      return (nuevo ? "Factura: " : borr ? "Borró factura: " : "Cambió factura: ") + (x.cliente || "Sin cliente") + (x.tipo === "hora" ? " · " + num(x.horas) + " h" : "") + " · " + money(tot) + foto;
    }
    case "tuche/gastos": return (nuevo ? "Gasto: " : borr ? "Borró gasto: " : "Cambió gasto: ") + (x.cat || "Gasto") + " · " + money(num(x.monto)) + (x.nota ? " · " + x.nota : "") + foto;
    case "parqueos/movimientos": {
      const pl = String(x.placa || "").toUpperCase();
      if (nuevo) return "Entró " + pl + " · " + hora(d.entrada);
      if (borr) return "Borró registro de " + pl;
      if (d.estado === "fuera" && p.estado !== "fuera") return "Salió " + pl + " · " + hora(d.salida) + (d.entrada ? " (estuvo " + duracion(d.salida - d.entrada) + ")" : "");
      return "Cambió registro de " + pl;
    }
    case "vinos/movimientos": {
      const v = x.vino || "vino", c = num(x.cant);
      if (borr) return "Borró un movimiento de bodega: " + c + " × " + v;
      if (x.tipo === "salida") return "Salida de bodega: " + c + " × " + v + (x.destino ? " → " + x.destino : "") + (x.recibe ? " (recibe " + x.recibe + ")" : "");
      if (x.tipo === "entrada") return "Entrada a bodega: " + c + " × " + v + (x.nota ? " · " + x.nota : "");
      if (x.tipo === "devolucion") return "Devolvió de oficina a bodega: " + c + " × " + v;
      if (x.tipo === "inicial") return "Inventario inicial: " + c + " × " + v;
      if (x.tipo === "ajuste") return "Ajuste por conteo: " + v + " (bodega " + (num(x.dB) > 0 ? "+" : "") + num(x.dB) + ", oficina " + (num(x.dO) > 0 ? "+" : "") + num(x.dO) + ")" + (x.nota ? " · " + x.nota : "");
      return "Movimiento de bodega: " + c + " × " + v;
    }
    case "vinos/ventas": {
      const quien = x.cliente || "cliente de contado", bot = nn(x.items);
      if (nuevo) return "Venta " + (x.credito ? "a crédito" : "de contado" + (x.metodo ? " (" + x.metodo + ")" : "")) + ": " + quien + " · " + money(num(x.total)) + (x.credito && x.vence ? " · cobrar el " + fdate(x.vence) : "") + (x.fotoId ? " (con foto)" : "");
      if (borr) return "Anuló venta: " + quien + " · " + money(num(x.total));
      if (nn(d.abonos) > nn(p.abonos)) { const a = lastOf(d.abonos) || {}; return "Cobró abono: " + quien + " · " + money(num(a.monto)) + (a.metodo ? " (" + a.metodo + ")" : "") + (a.fotoId ? " (con foto)" : ""); }
      return "Cambió venta: " + quien + (bot ? "" : "");
    }
    case "vinos/gastos": return (nuevo ? "Gasto: " : borr ? "Borró gasto: " : "Cambió gasto: ") + (x.cat || "Gasto") + " · " + money(num(x.monto)) + (x.desc ? " · " + x.desc : "") + (!borr && d.fotoId ? " (con factura)" : "");
    case "vinos/vinos": return (nuevo ? "Vino nuevo: " : borr ? "Borró vino: " : "Editó vino: ") + (x.nombre || "") + (!borr && x.precio ? " · precio " + money(num(x.precio)) : "");
    case "vinos/clientes": return (nuevo ? "Cliente nuevo: " : borr ? "Borró cliente: " : "Editó cliente: ") + (x.nombre || "") + (!borr && num(x.limite) ? " · límite " + money(num(x.limite)) : "");
    case "vinos/conteos": {
      if (nuevo) { const it = lastOf(x.items); return "Conteo físico de " + String(x.lugar || "bodega").toLowerCase() + ": " + nn(x.items) + " vinos contados" + (it ? "" : ""); }
      if (x.estado === "aplicado" && p.estado !== "aplicado") return "Aplicó el conteo físico de " + String(x.lugar || "bodega").toLowerCase();
      if (x.estado === "descartado" && p.estado !== "descartado") return "Descartó un conteo físico";
      return "Cambió un conteo físico";
    }
    case "vinos/cierres": return "Cierre de caja: esperaba " + money(num(x.esperado)) + " en efectivo, entregó " + money(num(x.entregado)) + (num(x.diferencia) ? " · diferencia " + money(num(x.diferencia)) : " · cuadró") + (x.recibe ? " · a " + x.recibe : "");
    case "parqueos/clientes": {
      if (nuevo) return "Nuevo cliente mensual: " + (d.nombre || "") + " · campo " + (d.campo || "");
      if (borr) return "Borró cliente mensual: " + (p.nombre || "");
      const kd = Object.keys(d.pagos || {}), kp = Object.keys(p.pagos || {});
      const add = kd.filter(k => !kp.includes(k)), del = kp.filter(k => !kd.includes(k));
      if (add.length) return "Comprobante de pago: " + (d.nombre || "") + " · " + add.map(mesDe).join(", ");
      if (del.length) return "Quitó un pago de " + (d.nombre || "") + " · " + del.map(mesDe).join(", ");
      return "Editó cliente mensual: " + (d.nombre || "");
    }
  }
  return (nuevo ? "Anotó algo nuevo" : borr ? "Borró algo" : "Cambió algo") + " en " + a.col;
}
export function duracion(ms) { const m = Math.max(0, Math.round(ms / 60000)); return m < 60 ? m + " min" : Math.floor(m / 60) + " h " + (m % 60) + " min"; }

// Números del día sacados de la bitácora (solo lo nuevo de ese día)
export function totalesDia(lineas) {
  const t = { leche: 0, ordenos: 0, facturas: 0, facturado: 0, gastos: 0, gastado: 0, entradas: 0, salidas: 0, pagosMens: 0, ventas: 0, vendido: 0, cobrado: 0, botSalida: 0 };
  lineas.forEach(a => {
    const d = a.d || {}, p = a.p || {}, k = a.neg + "/" + a.col;
    if (k === "finca/leche" && a.op === "nuevo") { t.leche += num(d.litros); t.ordenos++; }
    if (k === "tuche/facturas" && a.op === "nuevo") { t.facturas++; t.facturado += d.tipo === "hora" ? num(d.horas) * num(d.tarifa) : num(d.monto); }
    if (k === "tuche/gastos" && a.op === "nuevo") { t.gastos++; t.gastado += num(d.monto); }
    if (k === "parqueos/movimientos" && a.op === "nuevo") t.entradas++;
    if (k === "parqueos/movimientos" && a.op === "cambio" && d.estado === "fuera" && p.estado !== "fuera") t.salidas++;
    if (k === "vinos/ventas" && a.op === "nuevo") { t.ventas++; t.vendido += num(d.total); }
    if (k === "vinos/ventas" && a.op === "cambio" && nn(d.abonos) > nn(p.abonos)) t.cobrado += num((lastOf(d.abonos) || {}).monto);
    if (k === "vinos/gastos" && a.op === "nuevo") { t.gastos++; t.gastado += num(d.monto); }
    if (k === "vinos/movimientos" && a.op === "nuevo" && d.tipo === "salida") t.botSalida += num(d.cant);
    if (k === "parqueos/clientes" && a.op === "cambio") t.pagosMens += Object.keys(d.pagos || {}).filter(x => !Object.keys(p.pagos || {}).includes(x)).length;
  });
  return t;
}
export function lineaTotales(neg, t) {
  const r = [];
  if (neg === "finca" && t.ordenos) r.push("Leche: " + (Math.round(t.leche * 10) / 10) + " L en " + t.ordenos + " ordeño" + (t.ordenos > 1 ? "s" : ""));
  if (neg === "tuche") { if (t.facturas) r.push("Facturas: " + t.facturas + " · " + money(t.facturado)); if (t.gastos) r.push("Gastos: " + t.gastos + " · " + money(t.gastado)); }
  if (neg === "vinos") { if (t.ventas) r.push("Ventas: " + t.ventas + " · " + money(t.vendido)); if (t.cobrado) r.push("Cobros de crédito: " + money(t.cobrado)); if (t.botSalida) r.push("Salieron de bodega: " + t.botSalida + " botellas"); if (t.gastos) r.push("Gastos: " + t.gastos + " · " + money(t.gastado)); }
  if (neg === "parqueos") { if (t.entradas || t.salidas) r.push("Carros: " + t.entradas + " entraron · " + t.salidas + " salieron"); if (t.pagosMens) r.push("Comprobantes de mensuales: " + t.pagosMens); }
  return r;
}

// Texto para copiar y pegar en WhatsApp
export function resumenNegocio(neg, dia, lineas, txt) {
  const ls = lineas.slice().sort((a, b) => (a.t || 0) - (b.t || 0));
  let s = "*" + (NEG_NOMBRE[neg] || neg) + "*\n";
  const tot = lineaTotales(neg, totalesDia(ls));
  if (tot.length) s += tot.map(x => "  " + x).join("\n") + "\n";
  if (!ls.length) return s + "  No se anotó nada.\n";
  const porQuien = {};
  ls.forEach(a => { (porQuien[a.nombre || "Sin nombre"] = porQuien[a.nombre || "Sin nombre"] || []).push(a); });
  Object.entries(porQuien).forEach(([q, xs]) => { s += "  _" + q + "_ (" + xs.length + ")\n" + xs.map(a => "  • " + hora(a.t) + " " + txt(a)).join("\n") + "\n"; });
  return s;
}
