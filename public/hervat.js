// Sluit de telefoon de app midden in een rit (te weinig geheugen, een telefoontje), dan gaat de rit vanzelf verder als de app weer opent. Alleen op dit toestel, en niet in de demo.
const K = 'bor-onderweg', VERS = 20 * 6e4, DEMO = !!window.borPreview;
const lees = () => { try { return JSON.parse(localStorage.getItem(K)); } catch { return null; } }, schrijf = v => { try { v ? localStorage.setItem(K, JSON.stringify(v)) : localStorage.removeItem(K); } catch { /* dan alleen voor nu */ } };
let bron = null, wie = null, rest = null;
const tik = () => { if (!bron) return; const v = bron(); if (v) schrijf({ ...v, hash: location.hash, wie, t: Date.now() }); else { bron = null; schrijf(null); } };
/** f geeft wat er nodig is om verder te gaan, of null als er niet meer wordt gereden. */
export function onderweg(f) { if (DEMO) return; bron = f; tik(); }
/** Bij het openen van de app. Was er net nog een rit bezig, dan gaat de app daarheen terug. */
export function hervat(ik) {
  wie = ik; if (DEMO) return; const v = lees(); rest = null; if (!v || v.wie !== ik || !(Date.now() - v.t < VERS) || !/^#(navigeer|veegroutes)-/.test(v.hash)) return schrijf(null);
  if (!location.hash && v.rijdt) { history.replaceState(null, '', '#kaart'); history.pushState(null, '', v.hash); } if (location.hash === v.hash) rest = v; else schrijf(null);
}
/** Wat er van de vorige keer klaarstaat voor dit scherm. Eén keer. */
export function verder() { const v = rest; rest = null; return v?.hash === location.hash ? v : null; }
if (!DEMO) { setInterval(tik, 3000); document.addEventListener('visibilitychange', tik); addEventListener('pagehide', tik); }
