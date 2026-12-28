// Het 3D-plaatje van een asset: een donker plaatje met witte tekst en een NFC-logo, een wit vlak met de QR-code en binnenin een dichte holte voor een NFC-tag.
// Rekent alleen, zonder scherm, zodat de tests het kunnen nameten. Alle maten in mm, x naar rechts en y omhoog als je ervoor staat, t is de diepte vanaf de voorkant.
import earcut from './vendor/earcut.js';

/** De maten. Alle dieptes zijn een veelvoud van een laag van 0,2 mm. qy is het midden van de QR-code; boven en onder zijn de vakken voor tekst: [midden y, breed, hoog]. */
export const MAAT = { b: 62, h: 88, dik: 3.6, qr: 42.9, qy: 2, vlak: 54, vlakhoek: 4, boven: [36.4, 40.6, 9], onder: [-34, 40.6, 13], letter: .2, zwart: .8, bobbel: .6, voor: 1.2, holte: 1.2, hoek: 8, schuin: .6, gat: 3.4, kop: 6.4, gatrand: 6.3 };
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
 * Bouwt het plaatje. qr is een vierkant van 0 en 1; boven en onder zijn rijen met 1 waar het wit moet worden. tag is de middellijn van de NFC-tag.
 * vlak: twee kleuren tegelijk, met de voorkant op het printbed. Anders ligt het zwart er bovenop en wissel je één keer van filament.
 * Geeft { wit, zwart } als { p: punten, d: driehoeken } en waar de printer moet stoppen.
 */
export function plaatje({ qr, boven, onder, vlak = true, tag = 25 }) {
  const kant = vlak ? (x, y, t) => [B / 2 - x, y + H / 2, t] : (x, y, t) => [x + B / 2, y + H / 2, T - t], wit = net(kant), zwart = net(kant);
  const v0 = vlak ? 0 : -MAAT.bobbel, v1 = vlak ? MAAT.zwart : 0, h0 = MAAT.voor, h1 = h0 + MAAT.holte, code = veld(qr, Q / qr.length, MAAT.qy), tekst = [[boven, MAAT.boven[0]], [onder, MAAT.onder[0]]].map(([r, y]) => veld(r, MAAT.letter, y));
  const holte = cirkel(0, MAAT.qy, tag / 2 + .5, 72), kader = ronde(MAAT.vlak, MAAT.vlak, MAAT.vlakhoek, MAAT.qy), laag = (m, extra, ...t) => { for (let i = 1; i < t.length; i++) plak(m, t[i - 1], t[i], d => [rand(d - v0), ...gaten(d - v0), ...extra]); };
  laag(zwart, [kader, ...tekst.map(venster)], ...new Set([v0, v0 + MAAT.schuin, v1])); for (const x of tekst) omgekeerd(zwart, x, v0, v1); blokjes(zwart, code.xs, code.ys, v0, v1, code.vol);
  if (vlak) { plak(wit, v0, v1, () => [kader, venster(code)]); omgekeerd(wit, code, v0, v1); for (const x of tekst) blokjes(wit, x.xs, x.ys, v0, v1, x.vol); }
  const ver = rond(v0 + (MAAT.kop - MAAT.gat) / 2), stap = (a, b) => ver > a && ver < b ? [a, ver, b] : [a, b];
  laag(wit, [], ...stap(v1, h0)); laag(wit, [holte], ...stap(h0, h1)); laag(wit, [], h1, T);
  return { wit, zwart, stop: rond(vlak ? h1 : T - h0), wissel: vlak ? null : T };
}

/* ---------- 3MF: een zip met het model ---------- */
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
async function pers(b) { try { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); } catch { return null; } } // een oude telefoon: dan zonder inpakken
async function zip(bestanden) {
  const uit = [], lijst = []; let plek = 0;
  for (const [naam, tekst] of bestanden) {
    const n = new TextEncoder().encode(naam), b = new TextEncoder().encode(tekst), klein = await pers(b), d = klein ?? b, k = new DataView(new ArrayBuffer(26));
    [[0, 20], [4, klein ? 8 : 0], [8, 33], [22, n.length]].forEach(([o, v]) => k.setUint16(o, v, true)); [[10, crc(b)], [14, d.length], [18, b.length]].forEach(([o, v]) => k.setUint32(o, v, true)); const kop = new Uint8Array(k.buffer);
    const eind = new DataView(new ArrayBuffer(14)); eind.setUint32(10, plek, true); lijst.push(Uint8Array.of(80, 75, 1, 2, 20, 0), kop, new Uint8Array(eind.buffer), n);
    uit.push(Uint8Array.of(80, 75, 3, 4), kop, n, d); plek += 30 + n.length + d.length;
  }
  const lang = lijst.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, bestanden.length, true); e.setUint16(10, bestanden.length, true); e.setUint32(12, lang, true); e.setUint32(16, plek, true);
  return new Blob([...uit, ...lijst, new Uint8Array(e.buffer)], { type: 'model/3mf' });
}
/** Een STL van één deel. Elk printprogramma kan dit lezen. Wit en zwart hebben dezelfde plek, dus samen geladen passen ze op elkaar. */
export function stl({ p, d }) {
  const b = new DataView(new ArrayBuffer(84 + 50 * d.length)); b.setUint32(80, d.length, true);
  for (const [n, t] of d.entries()) {
    const [q, r, s] = t.map(i => p[i]), u = r.map((v, i) => v - q[i]), w = s.map((v, i) => v - q[i]), k = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...k) || 1;
    [...k.map(v => v / l), ...q, ...r, ...s].forEach((v, i) => b.setFloat32(84 + n * 50 + i * 4, v, true));
  }
  return new Blob([b.buffer], { type: 'model/stl' });
}
/** Een 3MF voor PrusaSlicer: beide delen in één net, met in een eigen bestandje welke driehoeken bij welk deel en welke printkop horen. Gewone 3MF-onderdelen legt PrusaSlicer los naast elkaar. */
export function drieMf({ wit, zwart, wissel }) {
  const p = [...wit.p, ...zwart.p], d = [...wit.d, ...zwart.d.map(t => t.map(i => i + wit.p.length))], n = wit.d.length;
  const volume = (naam, kop, a, b) => `<volume firstid="${a}" lastid="${b}"><metadata type="volume" key="name" value="${naam}"/><metadata type="volume" key="volume_type" value="ModelPart"/>${wissel ? '' : `<metadata type="volume" key="extruder" value="${kop}"/>`}</volume>`;
  return zip([['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'],
    ['3D/3dmodel.model', `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="nl" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><object id="1" name="Plaatje" type="model"><mesh><vertices>${p.map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join('')}</vertices><triangles>${d.map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join('')}</triangles></mesh></object></resources><build><item objectid="1"/></build></model>`],
    ['Metadata/Slic3r_PE_model.config', `<?xml version="1.0" encoding="UTF-8"?><config><object id="1" instances_count="1"><metadata type="object" key="name" value="Plaatje"/>${volume('Wit', 1, 0, n - 1)}${volume('Zwart', 2, n, d.length - 1)}</object></config>`]]);
}
