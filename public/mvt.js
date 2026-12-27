// Leest kaartvakken in het open Mapbox Vector Tile-formaat, zoals PDOK ze levert.
const text = new TextDecoder();
function fields(b, i, end, f) {
  const int = () => { let r = 0, m = 1, c; do { c = b[i++]; r += (c & 127) * m; m *= 128; } while (c > 127); return r; };
  while (i < end) {
    const k = int(), w = k & 7;
    if (w === 0) f(k >> 3, int());
    else if (w === 2) { const n = int(); f(k >> 3, i, i += n); }
    else { const n = w === 1 ? 8 : 4; f(k >> 3, i, i += n); }
  }
}
const ints = (b, i, end) => { const out = []; while (i < end) { let r = 0, s = 0, c; do { c = b[i++]; r |= (c & 127) << s; s += 7; } while (c > 127); out.push(r >>> 0); } return out; };
const str = (b, i, e) => text.decode(b.subarray(i, e));
function value(b, i, e) {
  let v; const d = new DataView(b.buffer, b.byteOffset);
  fields(b, i, e, (n, x, y) => { v = n === 1 ? str(b, x, y) : n === 2 ? d.getFloat32(x, true) : n === 3 ? d.getFloat64(x, true) : n === 6 ? (x % 2 ? -(x + 1) / 2 : x / 2) : x; });
  return v;
}
/** Geeft { laagnaam: { extent, items: [{ type, p: eigenschappen, geo: getallen }] } } */
export function decode(b) {
  const out = {};
  fields(b, 0, b.length, (n, i, e) => {
    if (n !== 3) return;
    const l = { extent: 4096, items: [] }, keys = [], vals = [], feats = []; let name;
    fields(b, i, e, (k, x, y) => { if (k === 1) name = str(b, x, y); else if (k === 2) feats.push([x, y]); else if (k === 3) keys.push(str(b, x, y)); else if (k === 4) vals.push(value(b, x, y)); else if (k === 5) l.extent = x; });
    for (const [x, y] of feats) {
      const f = { type: 0, p: {}, geo: [] };
      fields(b, x, y, (k, s, t) => { if (k === 2) { const a = ints(b, s, t); for (let j = 0; j < a.length; j += 2) f.p[keys[a[j]]] = vals[a[j + 1]]; } else if (k === 3) f.type = s; else if (k === 4) f.geo = ints(b, s, t); });
      l.items.push(f);
    }
    out[name] = l;
  });
  return out;
}
/** Loopt langs de punten van een vorm: move(x, y), line(x, y) en close(). */
export function walk(geo, move, line, close) {
  let x = 0, y = 0;
  for (let i = 0; i < geo.length;) {
    const c = geo[i++], n = c >> 3, op = c & 7;
    if (op === 7) { close?.(); continue; }
    for (let j = 0; j < n; j++) { x += (geo[i] >> 1) ^ -(geo[i] & 1); y += (geo[i + 1] >> 1) ^ -(geo[i + 1] & 1); i += 2; (op === 1 ? move : line)(x, y); }
  }
}
