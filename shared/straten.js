// Legt de stukken weg van een veegroute op de lijnen van het Nationaal Wegenbestand: dezelfde lijnen als de navigatie. Eén straat is dan één lijn.
// Een straat weet welke stukken erbij horen; wat het wegenbestand niet kent (parkeerterreinen, de meeste stoepen) komt terug als rest.
const M = 111195, rad = Math.PI / 180, STAP = 3, ver = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const SOORT = { w: 'rvz', g: 'r', e: 'rz', b: 'rb', f: 'f', v: 'vz', z: 'vzr', t: 'v' }, baan = c => c === 'FP' ? 'f' : c === 'VP' || c === 'VDT' ? 'v' : c === 'VZ' ? 'z' : c === 'BUS' ? 'b' : ['VV', 'VDV', 'VDF', 'CADO', 'RP'].includes(c) ? '' : 'r';
const naast = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return [a[0] + dx * t, a[1] + dy * t]; };
/** Afstand tot een vlak; 0 is erin. */
function tot(R, p) { let in_ = false, d = Infinity; for (const r of R) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if (a[1] > p[1] !== b[1] > p[1] && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) in_ = !in_; d = Math.min(d, ver(p, naast(p, a, b))); } return in_ ? 0 : d; }

/** l: de stukken ({ s, l, b, ringen }). wegen: uit wegennet() ({ a, b, pts: [[lng, lat]], baan, naam }). Geeft { lijnen: [{ lijn: [[lat, lng]], q: [stukken hier], straat: [alle stukken van deze straat], naam }], rest: [stukken] }. */
export function straten(l, wegen) {
  if (!l.length) return { lijnen: [], rest: [] };
  const [y0, x0] = l[0].ringen[0][0], kx = Math.cos(y0 * rad) * M, C = 25, cel = v => Math.floor(v / C), sl = (x, y) => x * 1e6 + y, vak = new Map(), mx = (x, y) => [(x - x0) * kx, (y - y0) * M];
  const R = l.map(q => q.ringen.map(r => r.map(([a, b]) => mx(b, a)))), K = R.map(([r]) => { const k = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, y] of r) { k[0] = Math.min(k[0], x); k[1] = Math.min(k[1], y); k[2] = Math.max(k[2], x); k[3] = Math.max(k[3], y); } return k; });
  K.forEach((k, i) => { if (SOORT[l[i].s]) for (let x = cel(k[0] - 3); x <= cel(k[2] + 3); x++) for (let y = cel(k[1] - 3); y <= cel(k[3] + 3); y++) { const s = sl(x, y); vak.has(s) ? vak.get(s).push(i) : vak.set(s, [i]); } });
  // Loop elke weg af en kijk om de paar meter op welk stuk je staat.
  const ritten = [], over = [], gewicht = l.map(() => new Map()), lengte = l.map(() => 0);
  for (const e of wegen) {
    const g = baan(e.baan); if (!g) continue; const P = e.pts.map(p => mx(...p)); if (!P.some(p => vak.has(sl(cel(p[0]), cel(p[1])))) && P.length < 2) continue;
    const A = [0]; for (let i = 1; i < P.length; i++) A.push(A[i - 1] + ver(P[i], P[i - 1])); const len = A.at(-1); if (len < .5) continue; const n = Math.max(1, Math.round(len / STAP)), ds = len / n, bij = []; let k = 1, raak = 0;
    const op = s => { while (k < P.length - 1 && A[k] < s) k++; while (k > 1 && A[k - 1] > s) k--; const t = (s - A[k - 1]) / (A[k] - A[k - 1] || 1); return [P[k - 1][0] + (P[k][0] - P[k - 1][0]) * t, P[k - 1][1] + (P[k][1] - P[k - 1][1]) * t]; }, grens = g === 'f' || g === 'v' ? 1.8 : 2.5;
    for (let i = 0; i < n; i++) { const p = op((i + .5) * ds), u = []; for (const j of vak.get(sl(cel(p[0]), cel(p[1]))) ?? []) { const c = K[j]; if (!SOORT[l[j].s].includes(g) || p[0] < c[0] - 3 || p[0] > c[2] + 3 || p[1] < c[1] - 3 || p[1] > c[3] + 3) continue; const d = tot(R[j], p); if (d < grens) u.push([j, d ? 1 : 3]); } bij.push(u); if (u.length) raak++; }
    const weg = { e, g, P, A, len, n, ds, op, bij }; if (!raak) { over.push(weg); continue; }
    // Kleine gaten (een kruising, een drempel) horen erbij; een zijstraat die alleen de hoofdweg raakt niet.
    for (let i = 0; i < n;) { if (!bij[i].length) { i++; continue; } let j = i, gat = 0, m = i; while (j < n && gat * ds <= 27) { if (bij[j].length) { m = j; gat = 0; } else gat++; j++; } const a = i, b = m + 1, lang = (b - a) * ds; i = b; if (lang < 11 && lang < len * .6) continue; const r = { ...weg, i0: a * ds < 13 ? 0 : a, i1: (n - b) * ds < 13 ? n : b, eigen: null }; for (let s = a; s < b; s++) for (const [q, w] of bij[s]) { gewicht[q].set(r, (gewicht[q].get(r) ?? 0) + w); lengte[q] += ds; } ritten.push(r); }
  }
  for (const r of ritten) r.eigen = Array.from({ length: r.n }, () => new Set());
  const rest = [], rv = new Map(); for (const r of ritten) for (let i = r.i0; i < r.i1; i++) { const p = r.op((i + .5) * r.ds), s = sl(cel(p[0]), cel(p[1])); rv.has(s) ? rv.get(s).push([r, i, p]) : rv.set(s, [[r, i, p]]); }
  l.forEach((q, i) => {
    const G = gewicht[i]; if (G.size) { const r = [...G].reduce((a, b) => b[1] > a[1] ? b : a)[0]; for (let s = r.i0; s < r.i1; s++) if (r.bij[s].some(([j]) => j === i)) r.eigen[s].add(i); if (lengte[i] < q.l * .35 && q.l > 25) rest.push(q); return; }
    // Niet op een lijn, maar wel er pal naast: de andere baan van dezelfde weg, of een hoekje van de kruising.
    const g = SOORT[q.s]; if (!g || !ritten.length) return void rest.push(q); const ruim = q.b / 2 + (g.includes('r') ? 7 : 3), ring = R[i][0], sp = Math.max(1, Math.floor(ring.length / 8)), punten = ring.filter((_, k) => k % sp === 0), tel = new Map();
    for (const p of punten) { const best = new Map(); for (let x = cel(p[0]) - 1; x <= cel(p[0]) + 1; x++) for (let y = cel(p[1]) - 1; y <= cel(p[1]) + 1; y++) for (const [r, s, w] of rv.get(sl(x, y)) ?? []) { if (!g.includes(r.g)) continue; const d = ver(p, w); if (d < ruim + q.b / 2 && d < (best.get(r)?.[0] ?? Infinity)) best.set(r, [d, s]); } for (const [r, [d, s]] of best) (tel.get(r) ?? tel.set(r, []).get(r)).push([d, s]); }
    const kan = [...tel].filter(([, v]) => v.length >= punten.length * .85).sort((a, b) => a[1].reduce((s, v) => s + v[0], 0) / a[1].length - b[1].reduce((s, v) => s + v[0], 0) / b[1].length)[0]; if (!kan) return void rest.push(q);
    const s = kan[1].map(v => v[1]); for (let k = Math.min(...s); k <= Math.max(...s); k++) kan[0].eigen[k].add(i);
  });
  const lijnen = [], knoop = new Map(), stuk = (r, a, b) => [r.op(a), ...r.P.filter((_, i) => r.A[i] > a + .01 && r.A[i] < b - .01), r.op(b)].map(([x, y]) => [y / M + y0, x / kx + x0]);
  for (const r of ritten) {
    if (!r.eigen.some(s => s.size)) for (let s = r.i0; s < r.i1; s++) for (const [j] of r.bij[s]) r.eigen[s].add(j); // een kort verbindingsstukje kijkt mee met de weg waar het op ligt
    const S = r.eigen.slice(r.i0, r.i1), alles = [...new Set(S.flatMap(s => [...s]))]; let vorig = S.find(s => s.size); S.forEach((s, i) => { if (s.size) vorig = s; else S[i] = vorig; });
    const sleutel = s => [...s].sort((a, b) => a - b).join(); for (let i = 0; i < S.length;) { let j = i + 1; const k = sleutel(S[i]); while (j < S.length && sleutel(S[j]) === k) j++; lijnen.push({ lijn: stuk(r, (r.i0 + i) * r.ds, (r.i0 + j) * r.ds), q: [...S[i]].map(n => l[n]), straat: alles.map(n => l[n]), naam: r.e.naam }); i = j; }
    if (r.i0 === 0) knoop.set(r.e.a, S[0]); if (r.i1 === r.n) knoop.set(r.e.b, S.at(-1));
  }
  // Het wegenbestand knipt kruisingen soms in heel korte wegen. Ligt er aan beide kanten een lijn, dan loopt die door.
  for (const r of over) if (r.len < 25 && knoop.has(r.e.a) && knoop.has(r.e.b) && r.g === 'r') { const q = [...knoop.get(r.e.a)].map(n => l[n]); lijnen.push({ lijn: stuk(r, 0, r.len), q, straat: q, naam: r.e.naam }); }
  return { lijnen, rest };
}
