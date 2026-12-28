// Het 3D-plaatje van een asset: een wit plaatje met een dichte holte voor een NFC-tag. Daar bovenop, 0,6 mm hoog, het zwart: een rand met tekst en een NFC-logo erin uitgespaard, en de QR-code.
// Alles zit in één STL. De kleur hangt af van de hoogte, dus elke printer kan het: één keer van filament wisselen.
// Rekent alleen, zonder scherm, zodat de tests het kunnen nameten. Alle maten in mm, x naar rechts en y omhoog als je ervoor staat, t is de diepte vanaf het wit.
import earcut from './vendor/earcut.js';

/** De maten. Alle hoogtes zijn een veelvoud van een laag van 0,2 mm. qy is het midden van de QR-code; boven en onder zijn de vakken voor tekst: [midden y, breed, hoog]. */
export const MAAT = { b: 50, h: 65, dik: 3, qr: 33.35, qy: 1, vlak: 43, vlakhoek: 3.5, boven: [27.5, 31, 7], onder: [-26.5, 31, 9.4], letter: .2, zwart: .6, voor: .8, holte: 1.2, hoek: 7, schuin: .6, gat: 3.4, kop: 6.4, gatrand: 5.6 };
const { b: B, h: H, dik: T, qr: Q } = MAAT, GATEN = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [x * (B / 2 - MAAT.gatrand), y * (H / 2 - MAAT.gatrand)]);
const rond = v => Math.round(v * 1e4) / 1e4;

const cirkel = (x, y, r, n = 48) => Array.from({ length: n }, (_, i) => [x + r * Math.cos(i / n * 2 * Math.PI), y + r * Math.sin(i / n * 2 * Math.PI)]);
const vak = ([x0, y0, x1, y1]) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** Een rechthoek met ronde hoeken rond (0, y). */
function ronde(b, h, r, y0 = 0) {
  const uit = []; for (const [x, y, a] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= 12; i++) { const w = (a + i / 12) * Math.PI / 2; uit.push([x * (b / 2 - r) + r * Math.cos(w), y0 + y * (h / 2 - r) + r * Math.sin(w)]); } return uit;
}
/** De buitenrand, aan de voorkant iets afgeschuind zodat je er geen grip op krijgt. */
const rand = t => { const d = Math.max(0, MAAT.schuin - t); return ronde(B - 2 * d, H - 2 * d, MAAT.hoek - d); };
/** Een schroefgat met een verzonken kop. */
const gaten = t => GATEN.map(([x, y]) => cirkel(x, y, Math.max(MAAT.gat / 2, MAAT.kop / 2 - t)));

/** Verzamelt driehoeken. kant zet (x, y, t) om naar het printbed. */
function net(kant) {
  const p = [], d = [];
  return { p, d, punt: (x, y, t) => p.push(kant(x, y, t).map(rond)) - 1, drie: (a, b, c) => d.push([a, b, c]) };
}
/** Een plak tussen diepte t0 en t1. vorm(t) geeft de ringen: eerst de buitenrand, dan de gaten; bij elke t evenveel punten. */
function plak(m, t0, t1, vorm) {
  const vlak = t => { // earcut slaat punten over die precies op één lijn liggen. Een onzichtbaar kleine verschuiving voorkomt dat, anders blijft er een kier.
    const r = vorm(t), echt = r.flat(), plat = echt.map(([x, y], i) => [x + Math.sin(i * 7.3) * 2e-5, y + Math.cos(i * 5.1) * 2e-5]), los = []; let n = 0; for (const g of r.slice(0, -1)) los.push(n += g.length);
    return { r, i: echt.map(([x, y]) => m.punt(x, y, t)), dek: earcut(plat.flat(), los), plat };
  };
  const v = vlak(t0), a = vlak(t1), tegen = (q, [i, j, k]) => (q[j][0] - q[i][0]) * (q[k][1] - q[i][1]) - (q[j][1] - q[i][1]) * (q[k][0] - q[i][0]) > 0;
  for (const [w, voor] of [[v, true], [a, false]]) for (let k = 0; k < w.dek.length; k += 3) { const d = w.dek.slice(k, k + 3); if (tegen(w.plat, d) !== voor) d.reverse(); m.drie(...d.map(i => w.i[i])); }
  let s = 0;
  for (const [nr, ring] of v.r.entries()) {
    const n = ring.length, op = ring.reduce((o, [x, y], i) => o + x * ring[(i + 1) % n][1] - ring[(i + 1) % n][0] * y, 0) > 0;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, [p, q] = op === (nr === 0) ? [s + i, s + j] : [s + j, s + i]; m.drie(v.i[p], a.i[p], a.i[q]); m.drie(v.i[p], a.i[q], v.i[q]); }
    s += n;
  }
}
/** Een blokjespatroon tussen t0 en t1. vol(k, r) zegt of een vakje erbij hoort. Vakjes die elkaar alleen met een punt raken, delen geen hoek: anders is het model niet dicht. */
function blokjes(m, xs, ys, t0, t1, vol) {
  const nk = xs.length - 1, nr = ys.length - 1, op = (k, r) => k >= 0 && r >= 0 && k < nk && r < nr && vol(k, r), hoeken = new Map();
  const hoek = (k, r, vk, vr, achter) => { // (k, r) is een kruispunt, (vk, vr) het vakje dat het gebruikt
    const schuin = op(k - 1, r - 1) === op(k, r) && op(k - 1, r) === op(k, r - 1) && op(k, r) !== op(k - 1, r), s = `${k},${r},${achter},${schuin ? vk : ''}`;
    let i = hoeken.get(s); const d = schuin ? .01 : 0; // een STL kent geen losse hoeken, dus zet ze een haartje uit elkaar
    if (i === undefined) hoeken.set(s, i = m.punt(xs[k] + (vk < k ? -d : d), ys[r] + (vr < r ? -d : d), achter ? t1 : t0)); return i;
  };
  for (let r = 0; r < nr; r++) for (let k = 0; k < nk; k++) {
    if (!op(k, r)) continue; const h = [[k, r], [k + 1, r], [k + 1, r + 1], [k, r + 1]], v = h.map(([a, b]) => hoek(a, b, k, r, false)), a = h.map(([c, b]) => hoek(c, b, k, r, true));
    m.drie(v[0], v[1], v[2]); m.drie(v[0], v[2], v[3]); m.drie(a[0], a[2], a[1]); m.drie(a[0], a[3], a[2]);
    for (const [i, dk, dr] of [[0, 0, -1], [1, 1, 0], [2, 0, 1], [3, -1, 0]]) if (!op(k + dk, r + dr)) { const j = (i + 1) % 4; m.drie(v[i], a[i], a[j]); m.drie(v[i], a[j], v[j]); }
  }
}
/** Een patroon van rijen (van boven naar beneden) rond (0, y), met vakjes van s mm. */
function veld(rijen, s, y) {
  const n = rijen.length, b = rijen[0].length, reeks = (m, k) => Array.from({ length: k + 1 }, (_, i) => rond(m + (i - k / 2) * s)); return { xs: reeks(0, b), ys: reeks(y, n), vol: (k, r) => !!rijen[n - 1 - r][k] };
}
const LOOP = .2; // zoveel loopt een patroon door in het vlak eromheen, dan zit alles aan elkaar
const venster = ({ xs, ys }) => vak([xs[0] - LOOP, ys[0] - LOOP, xs.at(-1) + LOOP, ys.at(-1) + LOOP]);
/** Alles wat in een patroon juist niet gevuld is, met een randje eromheen. */
function omgekeerd(m, { xs, ys, vol }, t0, t1) {
  const n = xs.length - 1, h = ys.length - 1, X = [xs[0] - 2 * LOOP, ...xs, xs.at(-1) + 2 * LOOP], Y = [ys[0] - 2 * LOOP, ...ys, ys.at(-1) + 2 * LOOP]; blokjes(m, X, Y, t0, t1, (k, r) => !(k > 0 && r > 0 && k <= n && r <= h && vol(k - 1, r - 1)));
}
/**
 * Bouwt het plaatje, met de voorkant naar boven. qr is een vierkant van 0 en 1; boven en onder zijn rijen met 1 waar het wit moet blijven. tag is de middellijn van de NFC-tag.
 * Geeft { wit, zwart } als { p: punten, d: driehoeken }, de hoogte waarop de holte dichtgaat (stop) en die waar het zwart begint (wissel).
 */
export function plaatje({ qr, boven, onder, tag = 25 }) {
  const kant = (x, y, t) => [x + B / 2, y + H / 2, T - t], wit = net(kant), zwart = net(kant), v0 = -MAAT.zwart, h0 = MAAT.voor, h1 = rond(h0 + MAAT.holte), ver = rond(v0 + (MAAT.kop - MAAT.gat) / 2);
  const code = veld(qr, Q / qr.length, MAAT.qy), tekst = [[boven, MAAT.boven[0]], [onder, MAAT.onder[0]]].map(([r, y]) => veld(r, MAAT.letter, y)), holte = cirkel(0, MAAT.qy, tag / 2 + .5, 72), kader = ronde(MAAT.vlak, MAAT.vlak, MAAT.vlakhoek, MAAT.qy);
  const laag = (m, extra, ...t) => { for (let i = 1; i < t.length; i++) plak(m, t[i - 1], t[i], d => [rand(d - v0), ...gaten(d - v0), ...extra]); };
  laag(zwart, [kader, ...tekst.map(venster)], v0, 0); for (const x of tekst) omgekeerd(zwart, x, v0, 0); blokjes(zwart, code.xs, code.ys, v0, 0, code.vol);
  laag(wit, [], 0, h0); laag(wit, [holte], h0, ver, h1); laag(wit, [], h1, T);
  return { wit, zwart, stop: rond(T - h0), wissel: T };
}
/** Schuift een deel over het printbed. */
export const schuif = ({ p, d }, [dx, dy]) => ({ d, p: p.map(([x, y, z]) => [rond(x + dx), rond(y + dy), z]) });
/** Alles samen in één STL. Elk printprogramma kan dit lezen. */
export function stl(...delen) {
  const aantal = delen.reduce((s, { d }) => s + d.length, 0), b = new DataView(new ArrayBuffer(84 + 50 * aantal)); b.setUint32(80, aantal, true); let n = -1;
  for (const { p, d } of delen) for (const t of d) {
    n++; const [q, r, s] = t.map(i => p[i]);
    const u = r.map((v, i) => v - q[i]), w = s.map((v, i) => v - q[i]), k = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], m = Math.hypot(...k) || 1;
    [...k.map(v => v / m), ...q, ...r, ...s].forEach((v, i) => b.setFloat32(84 + n * 50 + i * 4, v, true));
  }
  return new Blob([b.buffer], { type: 'model/stl' });
}
