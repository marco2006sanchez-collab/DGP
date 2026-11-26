// Link para instalar DGP y aviso cuando hay una versión nueva.
// GitHub publica cada versión en "Releases"; el link de abajo siempre baja la última.
import { VERSION, REPO } from "./version.js";

export const LINK_INSTALAR = REPO ? "https://github.com/" + REPO + "/releases/latest/download/DGP.apk" : "";
export const MI_VERSION = VERSION;

// Devuelve el número de la versión nueva, o 0 si la app ya está al día (o no se pudo revisar)
export async function versionNueva() {
  if (!REPO || !VERSION) return 0;
  const k = "dgp-ultima-version", hoy = new Date().toDateString();
  try {
    const c = JSON.parse(localStorage.getItem(k) || "null");
    if (c && c.dia === hoy) return c.v > VERSION ? c.v : 0;   // revisar una vez al día
  } catch (e) { }
  try {
    const r = await fetch("https://api.github.com/repos/" + REPO + "/releases/latest", { headers: { Accept: "application/vnd.github+json" } });
    if (!r.ok) return 0;
    const v = parseInt(String((await r.json()).tag_name || "").replace(/\D/g, ""), 10) || 0;
    try { localStorage.setItem(k, JSON.stringify({ dia: hoy, v })); } catch (e) { }
    return v > VERSION ? v : 0;
  } catch (e) { return 0; }
}
