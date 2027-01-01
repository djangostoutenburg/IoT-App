// De gebouwen van Nederland in 3D (3D Basisvoorziening, Kadaster, open data), rond één plek. Draait in een eigen werker, zodat het beeld niet hapert.
// Het antwoord: per vak een lijst punten [x, y, hoogte boven de grond, toevalsgetal per gebouw, hoogte van het gebouw] in meters vanaf het vertrekpunt, en de driehoeken.
import { MeshoptDecoder } from './vendor/meshopt.js';

const BRON = 'https://api.pdok.nl/kadaster/3d-basisvoorziening/ogc/v1/collections/gebouwen/3dtiles?f=json', rad = Math.PI / 180, A = 6378137, E2 = .00669437999014;
const keer = (a, b) => { const c = new Float64Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) c[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k]; return c; };
const EEN = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], OPSTAAN = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
/** Van de aardbol naar plat: oost, noord, omhoog in meters vanaf deze plek (in radialen). */
function plat(lat, lng) { const [s, c, S, C] = [Math.sin(lng), Math.cos(lng), Math.sin(lat), Math.cos(lat)], N = A / Math.sqrt(1 - E2 * S * S), p = [N * C * c, N * C * s, N * (1 - E2) * S], m = [[-s, c, 0], [-S * c, -S * s, C], [C * c, C * s, S]], uit = new Float64Array(16); m.forEach((r, i) => { r.forEach((v, j) => { uit[j * 4 + i] = v; }); uit[12 + i] = -r.reduce((t, v, j) => t + v * p[j], 0); }); uit[15] = 1; return uit; }
/** De vakken binnen r meter van een plek: [[adres, matrix, [west, zuid, oost, noord] in radialen], …] */
export async function vakken(lat, lng, r, json) {
  const dy = r / A, dx = dy / Math.cos(lat * rad), [y, x] = [lat * rad, lng * rad], uit = [];
  const loop = async (n, basis, m) => { const g = n.boundingVolume?.region; if (!g || g[0] > x + dx || g[2] < x - dx || g[1] > y + dy || g[3] < y - dy) return; if (n.transform) m = keer(m, n.transform); const u = n.content?.uri; if (u) { const a = new URL(u, basis).href; if (/\.json/.test(u)) await loop((await json(a)).root, a, m); else if (!n.children?.length) uit.push([a, m, g]); } await Promise.all((n.children ?? []).map(k => loop(k, basis, m))); };
  await loop((await json(BRON)).root, BRON, EEN); return uit;
}
/** Pakt één vak uit. begin: [lat, lng] van het vertrekpunt. */
export function pakUit(buf, [, mat, g], begin) {
  const d = new DataView(buf), jl = d.getUint32(12, true), J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl))), bin = 20 + jl + 8, bak = new Map();
  const zicht = i => { if (bak.has(i)) return bak.get(i); const v = J.bufferViews[i], c = v.extensions?.EXT_meshopt_compression; let uit; if (c) { uit = new Uint8Array(c.count * c.byteStride); MeshoptDecoder.decodeGltfBuffer(uit, c.count, c.byteStride, new Uint8Array(buf, bin + (c.byteOffset ?? 0), c.byteLength), c.mode, c.filter ?? 'NONE'); uit = { b: uit, stap: c.byteStride }; } else uit = { b: new Uint8Array(buf.slice(bin + (v.byteOffset ?? 0), bin + (v.byteOffset ?? 0) + v.byteLength)), stap: v.byteStride }; bak.set(i, uit); return uit; };
  const SOORT = { 5120: [Int8Array, 127], 5121: [Uint8Array, 255], 5122: [Int16Array, 32767], 5123: [Uint16Array, 65535], 5125: [Uint32Array, 1], 5126: [Float32Array, 1] }, N = { SCALAR: 1, VEC3: 3 };
  const lees = i => { const a = J.accessors[i], v = zicht(a.bufferView), [T, max] = SOORT[a.componentType], n = N[a.type], f = new T(v.b.buffer), stap = v.stap ? v.stap / T.BYTES_PER_ELEMENT : n, van = (a.byteOffset ?? 0) / T.BYTES_PER_ELEMENT; return { n: a.count, op: (k, j = 0) => a.normalized ? f[van + k * stap + j] / max : f[van + k * stap + j] }; };
  const mid = [(g[1] + g[3]) / 2, (g[0] + g[2]) / 2], schuif = meters(mid[0] / rad, mid[1] / rad, begin), naar = keer(keer(plat(...mid), mat), OPSTAAN), uit = [];
  for (const k of J.nodes) { if (k.mesh === undefined) continue; const m = keer(naar, k.matrix ?? EEN);
    for (const p of J.meshes[k.mesh].primitives) {
      const P = lees(p.attributes.POSITION), F = p.attributes._FEATURE_ID_0 === undefined ? null : lees(p.attributes._FEATURE_ID_0), I = lees(p.indices), punt = new Float32Array(P.n * 5), laag = new Map(), hoog = new Map();
      for (let i = 0; i < P.n; i++) { const [a, b, c] = [P.op(i, 0), P.op(i, 1), P.op(i, 2)], f = F ? F.op(i) : 0, z = m[2] * a + m[6] * b + m[10] * c + m[14]; punt[i * 5] = m[0] * a + m[4] * b + m[8] * c + m[12] + schuif[0]; punt[i * 5 + 1] = m[1] * a + m[5] * b + m[9] * c + m[13] + schuif[1]; punt[i * 5 + 2] = z; punt[i * 5 + 3] = f; if (!(laag.get(f) <= z)) laag.set(f, z); if (!(hoog.get(f) >= z)) hoog.set(f, z); }
      for (let i = 0; i < P.n; i++) { const f = punt[i * 5 + 3], l = laag.get(f); punt[i * 5 + 2] -= l; punt[i * 5 + 4] = hoog.get(f) - l; punt[i * 5 + 3] = (f * .61803398875 + .137) % 1; }
      if (Math.max(...[...hoog].map(([f, h]) => h - laag.get(f))) < .5) continue; // de vloeren zie je niet
      const rij = new Uint32Array(I.n); for (let i = 0; i < I.n; i++) rij[i] = I.op(i); uit.push({ punt, rij });
    } } return uit;
}
/** Plat in meters, op dezelfde manier als de tegels van de kaart. */
export function meters(lat, lng, [la, ln]) { const k = Math.cos(la * rad) * A, y = v => Math.asinh(Math.tan(v * rad)); return [(lng - ln) * rad * k, (y(lat) - y(la)) * k]; }

if (typeof WorkerGlobalScope !== 'undefined') {
  const gehad = new Set(), lijst = new Map(), json = u => lijst.get(u) ?? lijst.set(u, fetch(u).then(r => { if (!r.ok) throw Error(r.status); return r.json(); }).catch(e => { lijst.delete(u); throw e; })).get(u);
  self.onmessage = async ({ data: { plek, begin, r } }) => { try { for (const v of await vakken(...plek, r, json)) { if (gehad.has(v[0])) continue; gehad.add(v[0]); try { const a = await fetch(v[0]); if (!a.ok) throw Error(a.status); for (const q of pakUit(await a.arrayBuffer(), v, begin)) self.postMessage(q, [q.punt.buffer, q.rij.buffer]); } catch { gehad.delete(v[0]); } } } catch { /* geen internet: dan zonder gebouwen, straks opnieuw */ } self.postMessage(null); };
}
