// Van een vlak (een stuk weg in de BGT) naar de lijn door het midden, zodat een weg eruitziet als een route en niet als een lapje.
// Hoe: punten langs de rand, driehoeken ertussen, en door het midden van die driehoeken loopt de lijn. Korte zijtakjes naar de hoeken gaan eraf.
const M = 111195, rad = Math.PI / 180, ver = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const erin = (ringen, x, y) => { let in_ = false; for (const r of ringen) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [a, b] = r[i], [c, d] = r[j]; if (b > y !== d > y && x < (c - a) * (y - b) / (d - b) + a) in_ = !in_; } return in_; };

function driehoeken(p) {
  const n = p.length, xs = p.map(q => q[0]), ys = p.map(q => q[1]), mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2, g = 40 * (Math.max(Math.max(...xs) - mx, Math.max(...ys) - my) + 1), P = [...p, [mx - g, my - g], [mx + g, my - g], [mx, my + g]];
  const cirkel = (a, b, c) => { const [ax, ay] = P[a], bx = P[b][0] - ax, by = P[b][1] - ay, cx = P[c][0] - ax, cy = P[c][1] - ay, d = 2 * (bx * cy - by * cx) || 1e-12, x = (cy * (bx * bx + by * by) - by * (cx * cx + cy * cy)) / d, y = (bx * (cx * cx + cy * cy) - cx * (bx * bx + by * by)) / d; return { a, b, c, x: ax + x, y: ay + y, r: x * x + y * y }; };
  // Van links naar rechts: een driehoek waar de lijn voorbij is, verandert niet meer.
  let open = [cirkel(n, n + 1, n + 2)]; const klaar = [], rij = p.map((_, i) => i).sort((a, b) => p[a][0] - p[b][0]);
  for (const i of rij) {
    const [x, y] = P[i], rand = new Map(), blijft = [];
    for (const t of open) { const dx = x - t.x; if (dx > 0 && dx * dx > t.r) { klaar.push(t); continue; } if (dx * dx + (y - t.y) ** 2 >= t.r) { blijft.push(t); continue; } for (const [u, v] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]]) { const k = u < v ? u * 1e4 + v : v * 1e4 + u; rand.has(k) ? rand.set(k, null) : rand.set(k, [u, v]); } }
    for (const e of rand.values()) if (e) blijft.push(cirkel(e[0], e[1], i)); open = blijft;
  }
  return [...klaar, ...open].filter(t => t.a < n && t.b < n && t.c < n);
}

/** Lijnen door het midden van dit vlak. ringen: [[[lat, lng], …], …], breed: geschatte breedte in meters. Geeft [[[lat, lng], …], …], nooit leeg. */
export function hartlijnen(ringen, breed) {
  const [y0, x0] = ringen[0][0], kx = Math.cos(y0 * rad) * M, groot = r => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2 > Math.min(25, Math.max(14, breed * breed * 1.2)); // een gat voor een boom of paal telt niet
  const R = ringen.map(r => r.map(([a, b]) => [(b - x0) * kx, (a - y0) * M])).filter((r, i) => !i || groot(r)), om = R.reduce((s, r) => s + r.reduce((t, q, i) => t + ver(q, r[(i + 1) % r.length]), 0), 0), b = Math.max(.6, breed);
  const stap = Math.max(.5, Math.min(4, b * .7), om / 420), P = []; let z = 1; const schud = () => ((z = z * 16807 % 2147483647) / 2147483647 - .5) * .004;
  for (const r of R) r.forEach((q, i) => { const w = r[(i + 1) % r.length], n = Math.max(1, Math.ceil(ver(q, w) / stap)); if (ver(q, w) > .01) for (let k = 0; k < n; k++) P.push([q[0] + (w[0] - q[0]) * k / n + schud(), q[1] + (w[1] - q[1]) * k / n + schud()]); });
  const terug = l => l.map(([x, y]) => [y / M + y0, x / kx + x0]), T = P.length > 2 ? driehoeken(P).filter(t => erin(R, (P[t.a][0] + P[t.b][0] + P[t.c][0]) / 3, (P[t.a][1] + P[t.b][1] + P[t.c][1]) / 3)) : [];
  // Het netje: het midden van elke zijde die twee driehoeken delen, en het midden van een driehoek waar drie kanten op gaan.
  const zij = new Map(); for (const t of T) { t.z = [[t.a, t.b], [t.b, t.c], [t.c, t.a]].map(([u, v]) => u < v ? u * 1e4 + v : v * 1e4 + u); for (const k of t.z) zij.set(k, (zij.get(k) ?? 0) + 1); }
  const pt = [], bij = [], nr = new Map(), punt = (p, w) => { pt.push({ p, w }); bij.push(new Set()); return pt.length - 1; }, mid = k => { if (!nr.has(k)) { const u = P[Math.floor(k / 1e4)], v = P[k % 1e4]; nr.set(k, punt([(u[0] + v[0]) / 2, (u[1] + v[1]) / 2], ver(u, v))); } return nr.get(k); }, vast = (i, j) => { bij[i].add(j); bij[j].add(i); };
  for (const t of T) { const in_ = t.z.filter(k => zij.get(k) === 2).map(mid); if (in_.length === 2) vast(...in_); else if (in_.length === 3) { const c = punt([(P[t.a][0] + P[t.b][0] + P[t.c][0]) / 3, (P[t.a][1] + P[t.b][1] + P[t.c][1]) / 3], Math.max(...in_.map(i => pt[i].w))); for (const i of in_) vast(i, c); } }
  const tak = i => { const l = [i]; let was = -1, nu = i, m = 0; for (;;) { const v = [...bij[nu]].find(j => j !== was); if (v === undefined) return { l, m, los: true }; m += ver(pt[nu].p, pt[v].p); l.push(v); was = nu; nu = v; if (bij[nu].size !== 2) return { l, m, los: bij[nu].size < 2 }; } };
  for (let ronde = 0; ronde < 12; ronde++) { const kort = pt.flatMap((_, i) => { if (bij[i].size !== 1) return []; const t = tak(i); return !t.los && t.m < Math.max(1.1 * pt[t.l.at(-1)].w, b) ? [t] : []; }); if (!kort.length) break;
    const over = new Set(pt.keys()); for (const t of kort) for (const i of t.l.slice(0, -1)) over.delete(i); if (![...over].some(i => [...bij[i]].some(j => over.has(j)))) break; for (const t of kort) for (const i of t.l.slice(0, -1)) { for (const j of bij[i]) bij[j].delete(i); bij[i].clear(); } }
  // Van knooppunt naar knooppunt.
  const uit = [], gehad = new Set(), K = (i, j) => i < j ? i + '/' + j : j + '/' + i, loop = (i, j) => { const l = [i, j]; gehad.add(K(i, j)); while (bij[l.at(-1)].size === 2) { const nu = l.at(-1), v = [...bij[nu]].find(k => !gehad.has(K(nu, k))); if (v === undefined) break; gehad.add(K(nu, v)); l.push(v); } uit.push(l); };
  for (const eind of [true, false]) pt.forEach((_, i) => { if (eind ? bij[i].size !== 2 && bij[i].size : bij[i].size === 2) for (const j of bij[i]) if (!gehad.has(K(i, j))) loop(i, j); });
  const lijnen = uit.map(l => { const q = glad(l.map(i => pt[i].p)); if (bij[l[0]].size === 1) q.unshift(...rek(q, R, b)); if (bij[l.at(-1)].size === 1) q.push(...rek([...q].reverse(), R, b)); return dun(q, .3); }), lang = lijnen.filter(l => l.length > 1 && l.reduce((s, q, i) => s + (i ? ver(q, l[i - 1]) : 0), 0) > .3);
  if (lang.length) return lang.map(terug);
  let best = [P[0] ?? [0, 0], P[1] ?? [0, 0]]; const r = R[0]; for (const u of r) for (const v of r) if (ver(u, v) > ver(...best)) best = [u, v]; return [terug(best)]; // een heel klein lapje: gewoon van punt naar punt
}
/** Strijkt het gezigzag van de driehoeken glad; begin en eind blijven liggen. */
function glad(l) { let q = l; for (let n = 0; n < 14; n++) q = q.map((p, i) => i && i < q.length - 1 ? [(q[i - 1][0] + 2 * p[0] + q[i + 1][0]) / 4, (q[i - 1][1] + 2 * p[1] + q[i + 1][1]) / 4] : p); return q; }
/** Trekt het begin van de lijn rechtdoor tot de rand van het vlak. */
function rek(l, R, b) {
  const a = l[0]; let i = 1, m = 0; while (i < l.length - 1 && (m += ver(l[i], l[i - 1])) < b * 1.5) i++; const d = ver(a, l[i]); if (d < .05) return []; const ux = (a[0] - l[i][0]) / d, uy = (a[1] - l[i][1]) / d; let t = b * 3;
  for (const r of R) r.forEach((p, k) => { const q = r[(k + 1) % r.length], ex = q[0] - p[0], ey = q[1] - p[1], det = ux * ey - uy * ex; if (Math.abs(det) < 1e-9) return; const s = ((p[0] - a[0]) * ey - (p[1] - a[1]) * ex) / det, w = ((p[0] - a[0]) * uy - (p[1] - a[1]) * ux) / det; if (s > 0 && s < t && w >= 0 && w <= 1) t = s; });
  return t < b * 3 ? [[a[0] + ux * t, a[1] + uy * t]] : [];
}
const naast = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return [a[0] + dx * t, a[1] + dy * t]; };
function dun(l, e) { if (l.length < 3) return l; let d = 0, k = 0; for (let i = 1; i < l.length - 1; i++) { const v = ver(l[i], naast(l[i], l[0], l.at(-1))); if (v > d) { d = v; k = i; } } return d <= e ? [l[0], l.at(-1)] : [...dun(l.slice(0, k + 1), e).slice(0, -1), ...dun(l.slice(k), e)]; }

const GROEP = { w: 1, g: 1, e: 1, b: 1, f: 1, v: 2, z: 2, t: 2 };
/** Maakt van losse lijnen één net: een eind dat bij een andere weg uitkomt, loopt door tot op die weg. Een kort breed stuk (drempel, kruising) verbindt de wegen die erop uitkomen. l: [{ s, b, l, ringen, hart }]. Geeft per stuk de lijnen om te tekenen. */
export function aansluiten(l) {
  const uit = new Map(); if (!l.length) return uit; const [y0, x0] = l[0].hart[0][0], kx = Math.cos(y0 * rad) * M, C = 25, vak = new Map(), naar = ([a, b]) => [(b - x0) * kx, (a - y0) * M], H = l.map(q => q.hart.map(r => r.map(naar))), cel = v => Math.floor(v / C), sl = (x, y) => x * 1e6 + y;
  H.forEach((h, i) => { if (GROEP[l[i].s]) h.forEach(r => r.forEach((p, k) => { if (!k) return; const o = r[k - 1]; for (let x = cel(Math.min(o[0], p[0])); x <= cel(Math.max(o[0], p[0])); x++) for (let y = cel(Math.min(o[1], p[1])); y <= cel(Math.max(o[1], p[1])); y++) { const s = sl(x, y); vak.has(s) ? vak.get(s).push([i, o, p]) : vak.set(s, [[i, o, p]]); } })); });
  // Korte brede stukken: welke einden van andere wegen liggen erin?
  const einden = new Map(), plat = l.map(q => (q.l < q.b * 2.6 || q.l < 12) && GROEP[q.s]); H.forEach((h, i) => { if (GROEP[l[i].s] && !plat[i]) for (const r of h) for (const p of [r[0], r.at(-1)]) { const s = sl(cel(p[0]), cel(p[1])); einden.has(s) ? einden.get(s).push([i, p]) : einden.set(s, [[i, p]]); } });
  const kruis = new Map(); l.forEach((q, i) => {
    if (!plat[i]) return; const R = q.ringen.map(r => r.map(naar)), xs = R[0].map(p => p[0]), ys = R[0].map(p => p[1]), in_ = [], a = [Math.min(...xs) - 1, Math.min(...ys) - 1], b = [Math.max(...xs) + 1, Math.max(...ys) + 1]; if (b[0] - a[0] > 60 || b[1] - a[1] > 60) return;
    for (let x = cel(a[0]); x <= cel(b[0]); x++) for (let y = cel(a[1]); y <= cel(b[1]); y++) for (const [j, p] of einden.get(sl(x, y)) ?? []) if (GROEP[l[j].s] === plat[i] && (erin(R, ...p) || R[0].some((u, k) => ver(p, naast(p, u, R[0][(k + 1) % R[0].length])) < .8)) && !in_.some(u => ver(u, p) < 1)) in_.push(p);
    if (in_.length < 2) return; const m = [in_.reduce((s, p) => s + p[0], 0) / in_.length, in_.reduce((s, p) => s + p[1], 0) / in_.length], t = r => r.map(([x, y]) => [y / M + y0, x / kx + x0]); kruis.set(i, in_.length === 2 ? [t(in_)] : in_.map(p => t([p, m])));
  });
  // Waar een lijn nu anders loopt, sluiten de andere daarop aan.
  if (kruis.size) { for (const [s, v] of vak) vak.set(s, v.filter(([i]) => !kruis.has(i))); for (const [i, h] of kruis) for (const r of h) { const [o, p] = r.map(naar); for (let x = cel(Math.min(o[0], p[0])); x <= cel(Math.max(o[0], p[0])); x++) for (let y = cel(Math.min(o[1], p[1])); y <= cel(Math.max(o[1], p[1])); y++) { const s = sl(x, y); vak.has(s) ? vak.get(s).push([i, o, p]) : vak.set(s, [[i, o, p]]); } } }
  const verder = (i, a, na) => {
    const g = GROEP[l[i].s]; if (!g) return null; let best = null, bd = Infinity; const gezien = l[i].b / 2 + 2, d0 = ver(a, na) || 1, ux = (a[0] - na[0]) / d0, uy = (a[1] - na[1]) / d0;
    for (let x = cel(a[0]) - 1; x <= cel(a[0]) + 1; x++) for (let y = cel(a[1]) - 1; y <= cel(a[1]) + 1; y++) for (const [j, o, p] of vak.get(sl(x, y)) ?? []) { if (j === i || GROEP[l[j].s] !== g) continue; const q = naast(a, o, p), d = ver(a, q); if (d >= bd || d > Math.min(12, l[j].b / 2 + gezien)) continue; if (d > 1.5 && ((q[0] - a[0]) * ux + (q[1] - a[1]) * uy) / d < .35) continue; bd = d; best = q; } // niet zijwaarts naar een weg die ernaast ligt
    return best && bd > .05 ? [best[1] / M + y0, best[0] / kx + x0] : null;
  };
  l.forEach((q, i) => { if (kruis.has(i)) return uit.set(q, kruis.get(i)); const eind = new Map(), S = p => p.join(); for (const r of q.hart) for (const p of [r[0], r.at(-1)]) eind.set(S(p), (eind.get(S(p)) ?? 0) + 1); uit.set(q, q.hart.map((r, n) => { const h = H[i][n], voor = eind.get(S(r[0])) === 1 && verder(i, h[0], h[1]), na = eind.get(S(r.at(-1))) === 1 && verder(i, h.at(-1), h.at(-2)); return voor || na ? [...voor ? [voor] : [], ...r, ...na ? [na] : []] : r; })); });
  return uit;
}

/* ---------- strak ---------- */
/** Trekt de lijnen recht per hele straat in plaats van per stukje: stukken die in elkaars verlengde liggen vormen samen één lijn, en daar gaan rechte stukken doorheen. l: als bij aansluiten. Geeft per stuk de lijnen. */
export function strakNet(l) {
  const net = aansluiten(l); if (!l.length) return net; const [y0, x0] = l[0].hart[0][0], kx = Math.cos(y0 * rad) * M, naar = ([a, b]) => [(b - x0) * kx, (a - y0) * M], terug = ([x, y]) => [y / M + y0, x / kx + x0], sl = (x, y) => x * 1e6 + y, los = { p: 1, i: 1 };
  // Alle lijnen, geknipt waar een andere lijn erop uitkomt.
  let R = l.flatMap((q, i) => net.get(q).map(r => ({ i, g: GROEP[q.s] ?? q.s, p: r.map(naar) }))); const C = 15, cel = v => Math.floor(v / C), vak = new Map();
  R.forEach((r, n) => r.p.forEach((p, k) => { if (!k) return; const o = r.p[k - 1]; for (let x = cel(Math.min(o[0], p[0]) - 1); x <= cel(Math.max(o[0], p[0]) + 1); x++) for (let y = cel(Math.min(o[1], p[1]) - 1); y <= cel(Math.max(o[1], p[1]) + 1); y++) { const s = sl(x, y); vak.has(s) ? vak.get(s).push([n, k]) : vak.set(s, [[n, k]]); } }));
  const knip = new Map(); R.forEach((r, n) => { for (const e of [r.p[0], r.p.at(-1)]) for (const [m, k] of vak.get(sl(cel(e[0]), cel(e[1]))) ?? []) { const o = R[m]; if (m === n || o.g !== r.g) continue; const q = naast(e, o.p[k - 1], o.p[k]); if (ver(q, e) < .9 && ver(q, o.p[0]) > 1 && ver(q, o.p.at(-1)) > 1) (knip.get(m) ?? knip.set(m, []).get(m)).push([k, ver(q, o.p[k - 1]), q]); } });
  R = R.flatMap((r, n) => { const w = knip.get(n)?.sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (!w) return [r]; const uit = []; let nu = [r.p[0]], k = 1; for (const [kk, , q] of w) { while (k < kk) nu.push(r.p[k++]); if (ver(q, nu[0]) < 1 && nu.length < 3) continue; nu.push(q); uit.push({ ...r, p: nu }); nu = [q]; } nu.push(...r.p.slice(k)); uit.push({ ...r, p: nu }); return uit; });
  // Knopen: einden die (bijna) op dezelfde plek liggen.
  const knopen = [], kv = new Map(), knoop = (p, g) => { const x = cel(p[0]), y = cel(p[1]); let b = null, d = 1.3; for (let a = x - 1; a <= x + 1; a++) for (let c = y - 1; c <= y + 1; c++) for (const k of kv.get(sl(a, c)) ?? []) if (k.g === g && ver(k.p, p) < d) { d = ver(k.p, p); b = k; } if (!b) { b = { p, g, e: new Set(), vast: null }; knopen.push(b); const s = sl(x, y); kv.has(s) ? kv.get(s).push(b) : kv.set(s, [b]); } return b; };
  for (const r of R) { r.a = knoop(r.p[0], r.g); r.b = knoop(r.p.at(-1), r.g); r.a.e.add(r); r.b.e.add(r); r.m = r.p.reduce((s, p, i) => s + (i ? ver(p, r.p[i - 1]) : 0), 0); }
  // Korte uitsteeksels weg. Blijft er van een stuk niets over, dan komt het straks op de lijn ernaast te liggen.
  const aan = new Set(R), weg = r => { aan.delete(r); r.a.e.delete(r); r.b.e.delete(r); };
  for (const r of R) if (r.a === r.b && r.m < 4) weg(r);
  for (let n = 0; n < 3; n++) { const kort = [...aan].filter(r => !los[r.g] && (r.a.e.size === 1) !== (r.b.e.size === 1) && (r.a.e.size === 1 ? r.b : r.a).e.size > 2 && r.m < Math.max(5, Math.min(11, l[r.i].b * 1.3))), set = new Set(kort); let k = 0; for (const r of kort) if ([...(r.a.e.size === 1 ? r.b : r.a).e].some(s => !set.has(s))) { weg(r); k++; } if (!k) break; }
  // Straten: bij elke knoop gaat een lijn door in de lijn die het meest rechtdoor loopt.
  const richting = (r, k) => { const p = r.a === k ? r.p : [...r.p].reverse(); let i = 1, m = ver(p[0], p[1]); while (i < p.length - 1 && m < 8) m += ver(p[i], p[++i]); const d = ver(p[0], p[i]) || 1; return [(p[i][0] - p[0][0]) / d, (p[i][1] - p[0][1]) / d]; }, door = new Map(), koppel = (k, r, s) => { (door.get(r) ?? door.set(r, new Map()).get(r)).set(k, s); };
  for (const k of knopen) { const e = [...k.e].filter(r => r.a !== r.b), d = e.map(r => richting(r, k)), paar = []; for (let i = 0; i < e.length; i++) for (let j = 0; j < i; j++) { const c = d[i][0] * d[j][0] + d[i][1] * d[j][1]; if (c < (e.length === 2 ? -.3 : -.8)) paar.push([c, e[i], e[j]]); } paar.sort((a, b) => a[0] - b[0]); const op = new Set(); for (const [, r, s] of paar) if (!op.has(r) && !op.has(s)) { op.add(r); op.add(s); koppel(k, r, s); koppel(k, s, r); } }
  const gehad = new Set(), straten = []; for (const r of aan) { if (gehad.has(r)) continue; let k = r.a, nu = r; const gezien = new Set([r]); for (;;) { const v = door.get(nu)?.get(k); if (!v || gezien.has(v)) break; gezien.add(v); nu = v; k = v.a === k ? v.b : v.a; } const rij = []; let van = k; for (;;) { gehad.add(nu); const na = nu.a === van ? nu.b : nu.a; rij.push({ r: nu, van, na }); const v = door.get(nu)?.get(na); if (!v || gehad.has(v)) break; nu = v; van = na; } straten.push({ rij, m: rij.reduce((s, o) => s + o.r.m, 0) }); }
  const klaar = l.map(() => []); straten.sort((a, b) => b.m - a.m);
  for (const { rij, m } of straten) {
    const P = [], merk = [0]; for (const { r, van } of rij) { const p = r.a === van ? r.p : [...r.p].reverse(); if (!P.length) P.push(p[0]); for (let i = 1; i < p.length; i++) { const n = Math.max(1, Math.ceil(ver(p[i - 1], p[i]) / 2)); for (let j = 1; j <= n; j++) P.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * j / n, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * j / n]); } merk.push(P.length - 1); }
    const eerst = rij[0].van, laatst = rij.at(-1).na, breed = rij.reduce((s, o) => s + l[o.r.i].b * o.r.m, 0) / (m || 1), L = recht(P, Math.max(.6, Math.min(1.6, breed * .26)), eerst.vast, laatst.vast); let [s0] = [{ k: 0, p: L[0], t: 0 }];
    rij.forEach(({ r, na }, n) => { const s1 = n === rij.length - 1 ? { k: L.length - 1, p: L.at(-1) } : vooruit(L, P[merk[n + 1]], s0), deel = [s0.p, ...L.slice(s0.k + 1, s1.k + (n === rij.length - 1 ? 0 : 1)), s1.p].filter((p, i, a) => !i || ver(p, a[i - 1]) > .02); klaar[r.i].push(deel.length > 1 ? deel : [s0.p, [s0.p[0] + .05, s0.p[1]]]); na.vast ??= s1.p; s0 = s1; }); eerst.vast ??= L[0];
  }
  // Stukken zonder eigen lijn: het deel van de weg ernaast dat erdoorheen loopt.
  const lv = new Map(); klaar.forEach((h, i) => h.forEach(r => r.forEach((p, k) => { if (!k) return; const o = r[k - 1]; for (let x = cel(Math.min(o[0], p[0])); x <= cel(Math.max(o[0], p[0])); x++) for (let y = cel(Math.min(o[1], p[1])); y <= cel(Math.max(o[1], p[1])); y++) { const s = sl(x, y); lv.has(s) ? lv.get(s).push([i, o, p]) : lv.set(s, [[i, o, p]]); } })));
  l.forEach((q, i) => { if (klaar[i].length) return; const h = net.get(q)[0].map(naar), c = h.reduce((a, p) => [a[0] + p[0] / h.length, a[1] + p[1] / h.length], [0, 0]); let best = null, d = 9; for (let x = cel(c[0]) - 1; x <= cel(c[0]) + 1; x++) for (let y = cel(c[1]) - 1; y <= cel(c[1]) + 1; y++) for (const [j, o, p] of lv.get(sl(x, y)) ?? []) { if ((GROEP[l[j].s] ?? l[j].s) !== (GROEP[q.s] ?? q.s)) continue; const t = naast(c, o, p), e = ver(t, c); if (e < d) { d = e; best = [t, o, p]; } } if (!best) return void klaar[i].push(h); const [t, o, p] = best, w = ver(o, p) || 1, half = Math.max(1, Math.min(q.b, q.l) / 2), u = [(p[0] - o[0]) / w, (p[1] - o[1]) / w]; klaar[i].push([naast([t[0] - u[0] * half, t[1] - u[1] * half], o, p), naast([t[0] + u[0] * half, t[1] + u[1] * half], o, p)]); });
  return new Map(l.map((q, i) => [q, klaar[i].map(r => r.map(terug))]));
}
/** Het punt op lijn L dat het dichtst bij p ligt, niet verder terug dan s0. */
function vooruit(L, p, s0) { let best = null, d = Infinity; for (let k = s0.k; k < L.length - 1; k++) { const q = naast(p, L[k], L[k + 1]), e = ver(p, q), t = ver(L[k], q); if (k === s0.k && t < s0.t) { const f = ver(p, s0.p); if (f < d) { d = f; best = s0; } continue; } if (e < d) { d = e; best = { k, p: q, t }; } } return best ?? s0; }
/** Rechte stukken door een rij punten, elk stuk zo goed mogelijk door het midden, met een kleine ronding in de bochten. */
function recht(P, tol, begin, eind) {
  if (begin) P = [begin, ...P.slice(1)]; if (eind) P = [...P.slice(0, -1), eind]; if (P.length < 3) return P;
  const knik = [0]; (function deel(a, b) { let d = 0, k = 0; for (let i = a + 1; i < b; i++) { const v = ver(P[i], naast(P[i], P[a], P[b])); if (v > d) { d = v; k = i; } } if (d > tol) { deel(a, k); deel(k, b); } else knik.push(b); })(0, P.length - 1);
  const lijn = (a, b) => { const r = P.slice(a, b + 1), n = r.length, mx = r.reduce((s, p) => s + p[0], 0) / n, my = r.reduce((s, p) => s + p[1], 0) / n; let xx = 0, yy = 0, xy = 0; for (const [x, y] of r) { xx += (x - mx) ** 2; yy += (y - my) ** 2; xy += (x - mx) * (y - my); } const h = Math.atan2(2 * xy, xx - yy) / 2; return [mx, my, Math.cos(h), Math.sin(h)]; }, op = (p, [x, y, u, v]) => { const t = (p[0] - x) * u + (p[1] - y) * v; return [x + u * t, y + v * t]; };
  const S = knik.slice(1).map((b, i) => lijn(knik[i], b)), H = knik.map((k, i) => { const p = P[k]; if (!i) return begin ?? op(p, S[0]); if (i === knik.length - 1) return eind ?? op(p, S.at(-1)); const a = S[i - 1], b = S[i], det = a[2] * b[3] - a[3] * b[2], m = [(op(p, a)[0] + op(p, b)[0]) / 2, (op(p, a)[1] + op(p, b)[1]) / 2]; if (Math.abs(det) < .12) return m; const t = ((b[0] - a[0]) * b[3] - (b[1] - a[1]) * b[2]) / det, q = [a[0] + a[2] * t, a[1] + a[3] * t]; return ver(q, p) < tol * 2.5 ? q : m; });
  let L = H; for (const max of [4, 1.5]) L = L.flatMap((p, i) => { if (!i || i === L.length - 1) return [p]; const a = L[i - 1], b = L[i + 1], f = (q, d = ver(p, q) || 1, t = Math.min(max, d * .3) / d) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; return [f(a), f(b)]; });
  return L;
}
