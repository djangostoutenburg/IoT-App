// De vorm van een asset die geen punt is, zoals een grasveld of haag. Bewaard als korte tekst: V (vlak) of L (lijn), daarna per ring de punten, ring na ring met een spatie ertussen.
const MAX = 4000, GOED = /^[VL][?-~ ]{4,4000}$/;
export const isVorm = v => typeof v === 'string' && GOED.test(v);

const getal = v => { let n = v < 0 ? -2 * v - 1 : 2 * v, s = ''; while (n >= 32) { s += String.fromCharCode(n % 32 + 95); n = Math.floor(n / 32); } return s + String.fromCharCode(n + 63); };
const pak = ring => { let a = 0, b = 0; return ring.map(([lng, lat]) => { const y = Math.round(lat * 1e6), x = Math.round(lng * 1e6), s = getal(y - a) + getal(x - b); a = y; b = x; return s; }).join(''); };
function open(tekst) {
  const uit = []; let i = 0, y = 0, x = 0;
  const lees = () => { let n = 0, m = 1, c; do { c = tekst.charCodeAt(i++) - 63; n += (c & 31) * m; m *= 32; } while (c >= 32 && i < tekst.length); return n % 2 ? -(n + 1) / 2 : n / 2; };
  while (i < tekst.length) { y += lees(); x += lees(); uit.push([y / 1e6, x / 1e6]); }
  return uit;
}
/** Laat punten weg die minder dan grens meter van de lijn af liggen. */
function rechter(l, grens) {
  if (l.length < 3) return l; const kx = 111320 * Math.cos(l[0][1] * Math.PI / 180), P = l.map(p => [p[0] * kx, p[1] * 110574]), blijft = new Set([0, l.length - 1]), rij = [[0, l.length - 1]];
  while (rij.length) {
    const [a, b] = rij.pop(), [ax, ay] = P[a], dx = P[b][0] - ax, dy = P[b][1] - ay, q = dx * dx + dy * dy; let ver = grens, wie = 0;
    for (let i = a + 1; i < b; i++) { const t = q ? Math.max(0, Math.min(1, ((P[i][0] - ax) * dx + (P[i][1] - ay) * dy) / q)) : 0, d = Math.hypot(P[i][0] - ax - t * dx, P[i][1] - ay - t * dy); if (d > ver) { ver = d; wie = i; } }
    if (wie) { blijft.add(wie); rij.push([a, wie], [wie, b]); }
  }
  return l.filter((_, i) => blijft.has(i));
}
/** Van GeoJSON naar de korte tekst, of null als het een punt is. Grote vormen worden iets grover tot ze passen. */
export function vormVan(g) {
  const vlak = g.type.endsWith('Polygon'), c = g.type.startsWith('Multi') ? g.coordinates[0] : g.coordinates; if (!vlak && !g.type.endsWith('LineString')) return null;
  for (let grens = .15; grens < 60; grens *= 1.6) {
    const ringen = (vlak ? c.map(r => rechter(r, grens).slice(0, -1)).filter((r, i) => !i || r.length > 2) : [rechter(c, grens)]), s = (vlak ? 'V' : 'L') + ringen.map(pak).join(' ');
    if (s.length <= MAX) return ringen[0].length > (vlak ? 2 : 1) ? s : null;
  }
  return null;
}
/** Terug naar { vlak, ringen: [[[lat, lng], …], …] }, of null. */
export const leesVorm = v => isVorm(v) ? { vlak: v[0] === 'V', ringen: v.slice(1).split(' ').filter(Boolean).map(open) } : null;
/** Ligt dit punt bij de vorm? Ruim genomen: binnen het kader. */
export function bijVorm(v, p) { const l = leesVorm(v)?.ringen[0]; if (!l) return false; const s = i => l.map(q => q[i]), in_ = (w, a) => w >= Math.min(...a) - 2e-5 && w <= Math.max(...a) + 2e-5; return in_(p.lat, s(0)) && in_(p.lng, s(1)); }
