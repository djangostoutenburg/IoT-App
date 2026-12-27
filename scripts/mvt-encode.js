// Schrijft Mapbox Vector Tiles, zo klein mogelijk: vormen van dezelfde soort worden één onderdeel.
import { walk } from '../public/mvt.js';
const zz = n => (n << 1) ^ (n >> 31), utf = s => [...Buffer.from(s)];
const v = (o, n) => { while (n > 127) { o.push(n % 128 | 128); n = Math.floor(n / 128); } o.push(n); };
const block = (o, tag, b) => { v(o, tag << 3 | 2); v(o, b.length); for (const x of b) o.push(x); };
/** Vormen als lijsten punten: [{ pts: [x, y, …], closed }] */
export function rings(geo, q = 1) {
  const out = []; let r;
  const add = (x, y) => { x = Math.round(x / q); y = Math.round(y / q); const n = r.pts.length; if (n && r.pts[n - 2] === x && r.pts[n - 1] === y) return; r.pts.push(x, y); };
  walk(geo, (x, y) => { out.push(r = { pts: [], closed: false }); add(x, y); }, add, () => { r.closed = true; });
  return out;
}
/** Haalt punten weg die op minder dan tol van de rechte lijn liggen. */
function thin(p, tol) {
  const n = p.length / 2; if (n < 3) return p;
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const st = [[0, n - 1]];
  while (st.length) {
    const [a, b] = st.pop(), ax = p[2 * a], ay = p[2 * a + 1], dx = p[2 * b] - ax, dy = p[2 * b + 1] - ay, len = dx * dx + dy * dy; let far = 0, at = -1;
    for (let i = a + 1; i < b; i++) { const x = p[2 * i] - ax, y = p[2 * i + 1] - ay, t = len ? Math.max(0, Math.min(1, (x * dx + y * dy) / len)) : 0, d = (x - t * dx) ** 2 + (y - t * dy) ** 2; if (d > far) { far = d; at = i; } }
    if (far > tol * tol) { keep[at] = 1; st.push([a, at], [at, b]); }
  }
  return p.filter((_, i) => keep[i >> 1]);
}
function geometry(list, type) {
  const g = []; let cx = 0, cy = 0; const pt = (x, y) => { g.push(zz(x - cx), zz(y - cy)); cx = x; cy = y; };
  for (const { pts } of list) { g.push(9); pt(pts[0], pts[1]); if (type === 1) continue; if (pts.length > 2) { g.push((pts.length / 2 - 1) << 3 | 2); for (let i = 2; i < pts.length; i += 2) pt(pts[i], pts[i + 1]); } if (type === 3) g.push(15); }
  return g;
}
/** layers: { naam: [{ type, p, shapes }] } */
export function encode(layers, extent, tol = 0) {
  const out = [];
  for (const [name, items] of Object.entries(layers)) {
    const l = [], keys = [], vals = [], groups = new Map();
    for (const f of items) { const k = f.type + JSON.stringify(f.p); if (!groups.has(k)) groups.set(k, { ...f, shapes: [] }); groups.get(k).shapes.push(...f.shapes); }
    block(l, 1, utf(name)); let any = false;
    for (const f of groups.values()) {
      const min = { 1: 2, 2: 4, 3: 6 }[f.type], shapes = f.shapes.map(s => ({ pts: tol && f.type > 1 ? thin(s.pts, tol) : s.pts })).filter(s => s.pts.length >= min);
      if (!shapes.length) continue; any = true;
      const b = [], tags = [], geo = [];
      for (const [k, x] of Object.entries(f.p)) { let i = keys.indexOf(k); if (i < 0) i = keys.push(k) - 1; let j = vals.indexOf(x); if (j < 0) j = vals.push(x) - 1; v(tags, i); v(tags, j); }
      block(b, 2, tags); v(b, 24); v(b, f.type); for (const n of geometry(shapes, f.type)) v(geo, n >>> 0); block(b, 4, geo); block(l, 2, b);
    }
    if (!any) continue;
    for (const k of keys) block(l, 3, utf(k));
    for (const x of vals) { const b = []; if (typeof x === 'string') block(b, 1, utf(x)); else { v(b, 40); v(b, Math.round(x)); } block(l, 4, b); }
    v(l, 40); v(l, extent); v(l, 120); v(l, 2); block(out, 3, l);
  }
  return Uint8Array.from(out);
}
