// Bolletjes op de kaart: assets die bij deze zoom te dicht op elkaar staan, worden samen één tros. Hoe verder je inzoomt, hoe verder een tros
// uit elkaar valt. De boom wordt één keer uitgerekend van dichtbij (21) naar ver weg (7), dus schuiven en zoomen kost daarna bijna niets.
export const VER = 7, DICHTBIJ = 21;
/** Volgorde van de standen in een tros: het dringendst vooraan. */
export const STANDEN = ['crit', 'warn', 'offline', 'new', 'ok'];
/** Plek op de wereldkaart, van 0 tot 1. Keer 256 × 2^zoom zijn het beeldpunten. */
export const wx = lng => (lng + 180) / 360;
export const wy = lat => { const s = Math.sin(lat * Math.PI / 180); return .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
export const schaal = z => 256 * 2 ** z;
/** Zo dicht bij elkaar (in beeldpunten) gaan assets samen. Helemaal ingezoomd alleen nog wat echt op dezelfde plek staat. */
const straal = z => z >= 21 ? 16 : z >= 20 ? 24 : z >= 19 ? 32 : z >= 17 ? 46 : z >= 15 ? 68 : 92;
/** Een vlak of lijn die op het scherm groter is dan dit, staat er zelf en hoeft geen icoon of tros. */
export const ZELF = 26;
/** Zo groot op het scherm krijgt een vlak altijd zijn eigen knop, ook als er een ander vlak met hetzelfde midden ligt: alle grasvelden en alle plantvakken van één wijk. */
export const EIGEN = 90, PLAATS = 54;

function samen(l, z) {
  const r = straal(z) / schaal(z), vakken = new Map(), sleutel = (i, j) => i * 67108864 + j, uit = [], klaar = new Uint8Array(l.length);
  l.forEach((k, i) => { const s = sleutel(Math.floor(k.x / r), Math.floor(k.y / r)), v = vakken.get(s); if (v) v.push(i); else vakken.set(s, [i]); });
  for (let i = 0; i < l.length; i++) {
    if (klaar[i]) continue; klaar[i] = 1; const a = l[i], ci = Math.floor(a.x / r), cj = Math.floor(a.y / r); let kids = null;
    for (let p = -1; p < 2; p++) for (let q = -1; q < 2; q++) for (const j of vakken.get(sleutel(ci + p, cj + q)) ?? []) if (!klaar[j] && (l[j].x - a.x) ** 2 + (l[j].y - a.y) ** 2 < r * r) { klaar[j] = 1; (kids ??= [a]).push(l[j]); }
    if (!kids) { uit.push(a); continue; }
    const t = { id: `t${z}-${a.id}`, x: 0, y: 0, n: 0, s: [0, 0, 0, 0, 0], soort: a.soort, kids, z, op: null };
    for (const k of kids) { k.op = t; t.n += k.n; t.x += k.x * k.n; t.y += k.y * k.n; k.s.forEach((v, m) => { t.s[m] += v; }); if (k.soort !== t.soort) t.soort = ''; }
    t.x /= t.n; t.y /= t.n; uit.push(t);
  }
  return uit;
}
/** Per zoom: k zijn de losse assets en trossen, los zijn de vlakken die groot genoeg zijn om zelf te laten zien. grootte(d): de maat van de vorm in wereldmaat, of 0. zelf: hoe groot een vlak op het scherm moet zijn om los te staan. */
export function trossen(l, grootte = () => 0, zelf = ZELF) {
  const blad = l.map(d => { const i = STANDEN.indexOf(d.status), s = [0, 0, 0, 0, 0]; s[i < 0 ? 4 : i] = 1; return { id: 'a' + d.id, d, x: wx(d.lng), y: wy(d.lat), n: 1, s, soort: d.type, g: grootte(d), op: null }; }), zoom = [];
  let k = blad.filter(b => !b.g), vlak = blad.filter(b => b.g);
  for (let z = DICHTBIJ; z >= VER; z--) {
    const p = schaal(z), los = []; for (const b of vlak) (b.g * p > zelf ? los : k).push(b);
    vlak = los; zoom[z] = { k: k = samen(k, z), los };
  }
  return zoom;
}
/** Legt de losse knoppen naast elkaar en naast de trossen, met steeds dezelfde uitkomst. Geeft per knop die opschuift de nieuwe plek. */
export function naastElkaar({ k, los }, z) {
  const r = PLAATS / schaal(z), vak = new Map(), sl = (i, j) => i * 67108864 + j, uit = new Map(), zet = (x, y) => { const s = sl(Math.floor(x / r), Math.floor(y / r)), v = vak.get(s); v ? v.push([x, y]) : vak.set(s, [[x, y]]); };
  const vrij = (x, y) => { const i = Math.floor(x / r), j = Math.floor(y / r); for (let p = -1; p < 2; p++) for (let q = -1; q < 2; q++) for (const [a, b] of vak.get(sl(i + p, j + q)) ?? []) if (Math.hypot(a - x, b - y) < r * .98) return false; return true; };
  for (const t of k) zet(t.x, t.y);
  for (const t of los) { let x = t.x, y = t.y; if (!vrij(x, y)) zoek: for (let ring = 1; ring < 4; ring++) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [.75, .75], [-.75, .75], [.75, -.75], [-.75, -.75]]) if (vrij(t.x + a * ring * r, t.y + b * ring * r)) { x = t.x + a * ring * r; y = t.y + b * ring * r; break zoek; } zet(x, y); if (x !== t.x || y !== t.y) uit.set(t, { x, y }); }
  return uit;
}
/** Alle assets in een tros. */
export function bladeren(t, uit = []) { if (t.d) uit.push(t.d); else t.kids.forEach(k => bladeren(k, uit)); return uit; }
/** De tros (of asset) uit deze verzameling waar dit onderdeel bij hoort. */
export function hoortBij(t, inBeeld) { for (let o = t; o; o = o.op) if (inBeeld.has(o)) return o; return null; }
