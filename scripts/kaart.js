// Haalt de vectorkaart van heel Nederland op voor het losse voorbeeld en bundelt hem in preview-kaart/.
// Bronnen: BRT Achtergrondkaart (PDOK, CC BY 4.0) en straatnamen uit het Nationaal Wegenbestand (Rijkswaterstaat, CC0).
// Gebruik: node scripts/kaart.js <werkmap> [halen|wegen|pakken]. Zonder derde woord alles achter elkaar. Hervat waar het stopte.
import { mkdirSync, existsSync, writeFileSync, readFileSync, readdirSync, renameSync, rmSync, createWriteStream } from 'node:fs';
import { gzipSync, gunzipSync, deflateRawSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { pipeline } from 'node:stream/promises';
import { decode } from '../public/mvt.js';
import { encode, rings } from './mvt-encode.js';

const [work = 'kaart-werk', only] = process.argv.slice(2), LEVELS = [7, 9, 11, 14], OUT = 'preview-kaart', MAX = 2.4e6;
const API = 'https://api.pdok.nl/kadaster/brt-achtergrondkaart/ogc/v1/tiles/WebMercatorQuad/', NWB = 'https://service.pdok.nl/rws/nationaal-wegenbestand-wegen/atom/downloads/nwb_wegen.gpkg';
const raw = (z, x, y) => `${work}/raw/${z}/${x}-${y}`, gpkg = work + '/nwb/nwb.gpkg', labels = work + '/straten.json';
const tileAt = (lat, lng, z) => { const n = 2 ** z; return [(lng + 180) / 360 * n, (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n]; };
const load = f => { const b = readFileSync(f); return b.length ? gunzipSync(b) : null; };

async function halen() {
  const get = async (z, x, y) => {
    const f = raw(z, x, y); if (existsSync(f)) return;
    for (let i = 0; ; i++) try {
      const r = await fetch(`${API}${z}/${y}/${x}?f=mvt`, { headers: { 'user-agent': 'bor-iot/0.1' }, signal: AbortSignal.timeout(20000) });
      if (r.status === 404 || r.status === 204) return writeFileSync(f, '');
      if (!r.ok) throw Error(r.status);
      writeFileSync(f + '.t', gzipSync(Buffer.from(await r.arrayBuffer()))); return renameSync(f + '.t', f);
    } catch (e) { if (i > 4) throw e; await new Promise(r => setTimeout(r, 800 * 2 ** i)); }
  };
  const run = async list => { let i = 0; await Promise.all(Array.from({ length: 10 }, async () => { while (i < list.length) await get(...list[i++]); })); };
  const box = z => { const [a, b] = tileAt(53.6, 3.2, z).map(Math.floor), [c, d] = tileAt(50.72, 7.25, z).map(Math.floor), l = []; for (let x = a; x <= c; x++) for (let y = b; y <= d; y++) l.push([z, x, y]); return l; };
  for (const z of [7, 9, 11, 12, 14]) mkdirSync(`${work}/raw/${z}`, { recursive: true });
  for (const z of [7, 9, 11, 12]) await run(box(z));
  const land = {}; // open zee en buitenland slaan we over op het fijnste niveau
  await run(box(14).filter(([, x, y]) => land[`${x >> 2}-${y >> 2}`] ??= !!load(raw(12, x >> 2, y >> 2))?.includes('wegdeellijn')));
  if (!existsSync(gpkg)) { mkdirSync(work + '/nwb', { recursive: true }); await pipeline((await fetch(NWB)).body, createWriteStream(gpkg + '.t')); renameSync(gpkg + '.t', gpkg); }
}

/** Rijksdriehoek naar lengte- en breedtegraad (benadering van Schreutelkamp en Strang van Hees, ongeveer een meter nauwkeurig). */
function rd(x, y) {
  const p = (x - 155000) * 1e-5, q = (y - 463000) * 1e-5, p2 = p * p, q2 = q * q;
  const lat = 3235.65389 * q - 32.58297 * p2 - .2475 * q2 - .84978 * p2 * q - .0655 * q2 * q - .01709 * p2 * q2 - .00738 * p + .0053 * p2 * p2 - .00039 * p2 * q2 * q + .00033 * p2 * p2 * q - .00012 * p * q;
  const lng = 5260.52916 * p + 105.94684 * p * q + 2.45656 * p * q2 - .81885 * p2 * p + .05594 * p * q2 * q - .05607 * p2 * p * q + .01199 * q - .00256 * p2 * p * q2 + .00128 * p * q2 * q2 + .00022 * q2 - .00022 * p2 + .00026 * p2 * p2 * p;
  return [52.1551744 + lat / 3600, 5.38720621 + lng / 3600];
}
function wegen() {
  const db = new DatabaseSync(gpkg, { readOnly: true }), { table_name: t, column_name: g } = db.prepare("SELECT table_name, column_name FROM gpkg_geometry_columns WHERE table_name LIKE '%wegvak%'").get();
  const tiles = {}; let n = 0;
  for (const r of db.prepare(`SELECT "${g}" g, stt_naam n FROM "${t}" WHERE stt_naam IS NOT NULL AND stt_naam <> ''`).iterate()) {
    const b = Buffer.from(r.g.buffer, r.g.byteOffset, r.g.byteLength), env = [0, 32, 48, 48, 64][b[3] >> 1 & 7]; let i = 8 + env;
    const one = () => {
      const le = b[i] === 1, u = () => { const v = le ? b.readUInt32LE(i) : b.readUInt32BE(i); i += 4; return v; }, d = () => { const v = le ? b.readDoubleLE(i) : b.readDoubleBE(i); i += 8; return v; };
      i++; const type = u(), dim = type >= 3000 ? 4 : type >= 1000 ? 3 : 2, count = u();
      if (type % 1000 === 5) { for (let k = 0; k < count; k++) one(); return; }
      const pts = [], hit = new Set();
      for (let k = 0; k < count; k++) { const [x, y] = tileAt(...rd(d(), d()), 14); for (let e = 2; e < dim; e++) d(); pts.push(x, y); hit.add(`${Math.floor(x)}-${Math.floor(y)}`); }
      for (const key of hit) { const [tx, ty] = key.split('-').map(Number), at = (tiles[key] ??= {}); (at[r.n] ??= []).push(pts.map((v, k) => Math.round((v - (k % 2 ? ty : tx)) * 4096))); }
    };
    one(); n++;
  }
  // Wegvakken lopen van kruising tot kruising; aan elkaar passen er langere namen op.
  for (const at of Object.values(tiles)) for (const name in at) {
    const todo = at[name], done = [];
    const start = l => l[0] + ',' + l[1], end = l => l.at(-2) + ',' + l.at(-1), turn = l => { const o = []; for (let i = l.length - 2; i >= 0; i -= 2) o.push(l[i], l[i + 1]); return o; };
    while (todo.length) {
      let l = todo.pop();
      for (let more = true; more;) { more = false; for (let i = 0; i < todo.length; i++) { const m = todo[i]; let j;
        if (start(m) === end(l)) j = l.concat(m.slice(2)); else if (end(m) === end(l)) j = l.concat(turn(m).slice(2)); else if (end(m) === start(l)) j = m.concat(l.slice(2)); else if (start(m) === start(l)) j = turn(m).concat(l.slice(2));
        if (j) { l = j; todo.splice(i, 1); more = true; break; } } }
      done.push(l);
    }
    at[name] = done;
  }
  const out = createWriteStream(labels); for (const [k, v] of Object.entries(tiles)) out.write(JSON.stringify([k, v]) + '\n'); out.end();
  console.log(n, 'wegvakken met naam,', Object.keys(tiles).length, 'vakken');
  return new Promise(r => out.on('finish', r));
}

const SKIP = new Set(['wegdeelvlak', 'inrichtingselementpunt', 'waterdeelvlak_label']);
function pakken() {
  const streets = new Map(); for (const l of readFileSync(labels, 'utf8').split('\n')) if (l) { const i = l.indexOf('",'); streets.set(l.slice(2, i), l.slice(i + 2, -1)); }
  rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT); let total = 0;
  const save = (name, tiles) => { const s = JSON.stringify(tiles).replaceAll('","', '",\n"'); total += s.length; writeFileSync(`${OUT}/${name}.json`, s); };
  const basis = {};
  for (const z of LEVELS) {
    const all = [];
    for (const f of readdirSync(`${work}/raw/${z}`)) {
      const b = load(`${work}/raw/${z}/${f}`); if (!b) continue; const [x, y] = f.split('-').map(Number), layers = {};
      for (const [name, l] of Object.entries(decode(new Uint8Array(b)))) if (!SKIP.has(name)) layers[name] = l.items.filter(i => !/BRT-A water|kilometrering/.test(i.p.vistext)).map(i => ({ type: i.type, p: { v: i.p.vistext ?? '', ...((i.p.label ?? i.p.naam) && { n: String(i.p.label ?? i.p.naam) }), ...(i.p.size && { s: i.p.size }) }, shapes: rings(i.geo) }));
      if (z === 14 && streets.has(f)) layers.straten = Object.entries(JSON.parse(streets.get(f))).map(([n, ls]) => ({ type: 2, p: { n }, shapes: ls.map(pts => ({ pts })) }));
      // Eén eenheid op niveau 14 is 37 centimeter.
      const s = deflateRawSync(encode(layers, 4096, 1), { level: 9 }).toString('base64'); if (z < 11) basis[`${z}-${x}-${y}`] = s; else all.push([x, y, s]);
    }
    if (z < 11) continue;
    const split = (list, g) => { // deelt een gebied op tot het bestand klein genoeg is
      const by = {}; for (const t of list) (by[`${z}-${g}-${t[0] >> (z - g)}-${t[1] >> (z - g)}`] ??= []).push(t);
      for (const [name, l] of Object.entries(by)) if (g < z - 1 && l.reduce((n, t) => n + t[2].length, 0) > MAX) split(l, g + 1); else save(name, Object.fromEntries(l.map(([x, y, s]) => [`${z}-${x}-${y}`, s])));
    };
    split(all, z === 11 ? 8 : 10);
  }
  save('basis', basis); console.log(readdirSync(OUT).length, 'bestanden,', Math.round(total / 1e6), 'MB');
}
for (const [name, f] of Object.entries({ halen, wegen, pakken })) if (!only || only === name) await f();
