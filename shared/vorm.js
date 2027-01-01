// De vorm van een asset die geen gewoon punt is, zoals een grasveld, een haag of een paar vlakken samen. Bewaard als korte tekst: delen met een ! ertussen.
// Elk deel begint met V (vlak), L (lijn) of P (punt), daarna per ring de punten, ring na ring met een spatie ertussen.
const MAX = 4000, SAMEN = 25e4, GOED = /^[VLP][?-~ ]{2,}(![VLP][?-~ ]{2,})*$/;
export const isVorm = (v, max = SAMEN) => typeof v === 'string' && v.length <= max && GOED.test(v);
/** Alleen vlakken, geen lijnen of punten. */
export const isVlak = (v, max) => isVorm(v, max) && v.split('!').every(d => d[0] === 'V') && leesVorm(v, max).every(d => d.ringen[0].length > 2 && d.ringen.every(r => r.every(([a, b]) => Math.abs(a) <= 90 && Math.abs(b) <= 180)));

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
/** Maakt de tekst van een lijst delen { soort, ringen: [[[lng, lat], …], …] }. Grote vormen worden iets grover tot ze passen. */
function schrijf(delen, max) {
  for (let grens = .15; grens < 400; grens *= 1.6) {
    const s = delen.map(({ soort, ringen }) => {
      const uit = soort === 'V' ? ringen.map(r => rechter([...r, r[0]], grens).slice(0, -1)).filter(r => r.length > 2) : ringen.map(r => rechter(r, grens));
      return uit.length ? soort + uit.map(pak).join(' ') : null;
    }).filter(Boolean).join('!');
    if (s.length <= max) return s || null;
  }
  return null;
}
/** Van GeoJSON naar de korte tekst, of null als het een punt is. */
export function vormVan(g) {
  const vlak = g.type.endsWith('Polygon'), c = g.type.startsWith('Multi') ? g.coordinates[0] : g.coordinates; if (!vlak && !g.type.endsWith('LineString')) return null;
  return schrijf([vlak ? { soort: 'V', ringen: c.map(r => r.slice(0, -1)) } : { soort: 'L', ringen: [c] }], MAX);
}
/** Alle vlakken uit GeoJSON, zoals een wijk of gemeente die uit een paar stukken bestaat. */
export const vlakkenUit = (g, max = 14000) => schrijf((g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates]).map(c => ({ soort: 'V', ringen: c.map(r => r.slice(0, -1)) })), max);
/** Terug naar een lijst delen { soort, ringen: [[[lat, lng], …], …] }, of null. */
export const leesVorm = (v, max) => isVorm(v, max) ? v.split('!').map(d => ({ soort: d[0], ringen: d.slice(1).split(' ').filter(Boolean).map(open) })) : null;
const onthoud = new Map();
/** Alle losse delen van een vorm: [{ k, i, nr, soort, vorm }]. k is een korte vaste code, zodat de app per deel kan bewaren wanneer het gedaan is. i: de plek in de vorm; nr telt per soort. */
export function delenVan(v) {
  let l = onthoud.get(v); if (l) return l; if (!isVorm(v)) return []; const uit = new Map(), tel = {};
  v.split('!').forEach((d, i) => { let h = 2166136261; for (let j = 0; j < d.length; j++) h = Math.imul(h ^ d.charCodeAt(j), 16777619); const k = (h >>> 0).toString(36); if (!uit.has(k)) uit.set(k, { k, i, nr: tel[d[0]] = (tel[d[0]] ?? 0) + 1, soort: d[0], vorm: d }); });
  l = [...uit.values()]; if (onthoud.size > 3000) onthoud.clear(); onthoud.set(v, l); return l;
}
/** Alleen de vlakken, zoals de vakken van een grasveld: [{ k, vorm }]. */
export const vakkenVan = v => delenVan(v).filter(d => d.soort === 'V').map(({ k, vorm }) => ({ k, vorm }));
/** Voegt dingen { lat, lng, vorm } samen tot één vorm. */
export const samen = l => schrijf(l.flatMap(o => (leesVorm(o.vorm) ?? [{ soort: 'P', ringen: [[[o.lat, o.lng]]] }]).map(d => ({ soort: d.soort, ringen: d.ringen.map(r => r.map(([a, b]) => [b, a])) }))), SAMEN);
/** Ligt dit punt [lat, lng] binnen deze ring? */
export const binnenRing = (ring, [y, x]) => { let in_ = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [c, d] = ring[j]; if (a > y !== c > y && x < (d - b) * (y - a) / (c - a) + b) in_ = !in_; } return in_; };
/** Hoort dit ding { lat, lng, vorm } bij een getekend gebied? Ja als zijn midden erin ligt, of minstens de helft van zijn hoeken. */
export function inGebied(ring, o) { if (binnenRing(ring, [o.lat, o.lng])) return true; const l = leesVorm(o.vorm)?.flatMap(d => d.ringen[0]) ?? []; return l.length > 0 && l.filter(p => binnenRing(ring, p)).length >= l.length / 2; }
/** Ligt dit punt bij de vorm? Ruim genomen: binnen het kader. */
export function bijVorm(v, p) { const l = leesVorm(v)?.flatMap(d => d.ringen[0]); if (!l?.length) return false; const s = i => l.map(q => q[i]), in_ = (w, a) => w >= Math.min(...a) - 2e-5 && w <= Math.max(...a) + 2e-5; return in_(p.lat, s(0)) && in_(p.lng, s(1)); }
