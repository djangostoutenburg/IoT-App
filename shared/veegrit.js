// Eén doorlopende veegrit, zoals een chauffeur hem rijdt: de straat uit over de rechterkant, omkeren, terug over de andere kant, en over de weg door naar de volgende straat.
// Het voorbeeld in de demo rijdt hem na, op de kaart en in het 3D-beeld. Het voorbeeldspoor (scripts/demo-spoor.mjs) is dezelfde rit, tot halverwege.
import { teHard } from './spoor.js';
import { WEGEN } from './veeg.js';

const M = 111195, rad = Math.PI / 180, ver = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const naast = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return [a[0] + dx * t, a[1] + dy * t, t]; };
const hoek = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))) / rad;
const langs = P => { const A = [0]; for (let i = 1; i < P.length; i++) A.push(A[i - 1] + ver(P[i], P[i - 1])); return A; };

/** Alle straten en wegen als één net van losse stukken. Een lijn van de route wordt geknipt waar een andere weg erop uitkomt. */
function maakNet(lijnen, wegen, xy, h, vlak) {
  const C = 20, cel = v => Math.floor(v / C), sl = (x, y) => x * 1e6 + y, vak = new Map(), L = [];
  const bij = (P, o, vast = o, kant = 0) => { if (P.length > 1) { const A = langs(P); if (A.at(-1) > .3) L.push({ P, A, o, vast, kant, knip: [] }); } };
  for (const o of lijnen) bij(o.lijn.map(p => xy(p[0], p[1])), o); const k = [Infinity, Infinity, -Infinity, -Infinity]; for (const l of L) for (const [x, y] of l.P) { k[0] = Math.min(k[0], x); k[1] = Math.min(k[1], y); k[2] = Math.max(k[2], x); k[3] = Math.max(k[3], y); }
  for (const e of wegen) { if (['VV', 'VDV', 'VDF', 'CADO', 'RP'].includes(e.baan) || +e.klas <= 2) continue; const P = e.pts.map(([a, b]) => xy(b, a)); if (P.some(([x, y]) => x > k[0] - 150 && x < k[2] + 150 && y > k[1] - 150 && y < k[3] + 150)) bij(P, null, null, e.richting === 'H' ? 1 : e.richting === 'T' ? -1 : 0); }
  const eerst = L.length; bij([h, [h[0] + .31, h[1]]], null, true); // waar de wagen staat, ook midden in een straat
  L.forEach((l, n) => l.P.slice(1).forEach((b, i) => { const a = l.P[i]; for (let x = cel(Math.min(a[0], b[0])); x <= cel(Math.max(a[0], b[0])); x++) for (let y = cel(Math.min(a[1], b[1])); y <= cel(Math.max(a[1], b[1])); y++) { const s = sl(x, y); vak.has(s) ? vak.get(s).push([n, i]) : vak.set(s, [[n, i]]); } }));
  const punten = [], stukken = [], knoop = (l, s, p) => { const oud = l.knip.find(q => Math.abs(q.s - s) < .6); if (oud) return oud.n; punten.push(p); l.knip.push({ s, n: punten.length - 1 }); return punten.length - 1; };
  const los = []; for (const l of L) { l.a = knoop(l, 0, l.P[0]); l.b = knoop(l, l.A.at(-1), l.P.at(-1)); }
  L.forEach((l, n) => { for (const [p, hier] of [[l.P[0], l.a], [l.P.at(-1), l.b]]) {
    const best = new Map(); for (let x = cel(p[0]) - 1; x <= cel(p[0]) + 1; x++) for (let y = cel(p[1]) - 1; y <= cel(p[1]) + 1; y++) for (const [m, i] of vak.get(sl(x, y)) ?? []) { if (m === n) continue; const q = L[m], [a, b, t] = naast(p, q.P[i], q.P[i + 1]), d = ver(p, [a, b]); if (d < (best.get(m)?.d ?? 18)) best.set(m, { d, s: q.A[i] + (q.A[i + 1] - q.A[i]) * t, p: [a, b] }); }
    const lijst = [...best].sort((a, b) => a[1].d - b[1].d), dicht = lijst.filter(([, u]) => u.d < 3.2), straat = lijst.find(([m]) => !L[m].o); // vlakbij: aan elkaar. Anders het dichtstbijzijnde, want je rijdt er zo heen.
    for (const [m, u] of new Map([...dicht, ...(l.vast && !dicht.length ? lijst.slice(0, 2) : []), ...(l.vast && straat ? [straat] : [])])) { const daar = knoop(L[m], u.s, u.p); if (daar !== hier) los.push([hier, daar]); }
  } });
  /** Hoeveel zwaarder een verbinding telt: gewoon over de weg is 1, over een fietspad iets meer, en over de stoep, door het gras of langs een huis rijdt hij liever een heel stuk om. */
  const zwaar = P => { if (!vlak) return 1; let som = 0, n = 0; for (let i = 1; i < P.length; i++) { const d = ver(P[i - 1], P[i]), m = Math.max(1, Math.ceil(d)); for (let j = 0; j < m; j++) { const t = (j + .5) / m, x = P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, y = P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t, k = vlak.soort(x, y); som += (d / m) * (k === 1 ? 1 : k === 2 || k === 3 ? 1.6 : vlak.mag(x, y) ? 2 : k === 5 || k === 6 ? 6 : k === 10 ? 80 : 25); n += d / m; } } return n ? som / n : 1; };
  const uit = punten.map(() => []), zet = (a, b, P, o, van, tot, kant = 0) => { const len = langs(P).at(-1), e = { a, b, P, o, van, tot, len, duur: o ? len : len * zwaar(P) }; stukken.push(e); for (const mee of [true, false]) { const Q = mee ? P : [...P].reverse(), r = (i, j) => { const d = ver(Q[i], Q[j]) || 1; return [(Q[j][0] - Q[i][0]) / d, (Q[j][1] - Q[i][1]) / d]; }, op = { e, mee, a: mee ? a : b, b: mee ? b : a, P: Q, len, in: r(0, 1), uit: r(Q.length - 2, Q.length - 1), nog: 0, kost: e.duur * (kant && kant > 0 !== mee ? 4 : 1) }; e[mee ? 'heen' : 'terug'] = op; uit[op.a].push(op); } };
  for (const l of L) { l.knip.sort((a, b) => a.s - b.s); for (let i = 1; i < l.knip.length; i++) { const a = l.knip[i - 1], b = l.knip[i], P = [punten[a.n], ...l.P.filter((_, j) => l.A[j] > a.s + .05 && l.A[j] < b.s - .05), punten[b.n]]; if (ver(P[0], P.at(-1)) > .01 || P.length > 2) zet(a.n, b.n, P, l.o, a.s, b.s, l.kant); } }
  const heb = new Set(); for (const [a, b] of los) { const s = Math.min(a, b) + '/' + Math.max(a, b); if (heb.has(s)) continue; heb.add(s); if (ver(punten[a], punten[b]) > .01) zet(a, b, [punten[a], punten[b]], null); else { const p = [punten[a][0] + .01, punten[a][1]]; zet(a, b, [punten[a], p], null); } }
  return { punten, stukken, uit, hier: L[eerst].a };
}

/** In welke volgorde: steeds het dichtstbijzijnde stuk dat nog moet, over de weg gemeten. Rechtdoor gaat voor, omkeren kost tijd. Een heel klein stukje neemt hij alleen mee als hij er toch langs komt. */
function volgorde(net, koers) {
  const { uit, stukken } = net, tel = new Set(); for (const e of stukken) for (const r of [e.heen, e.terug]) if (r.nog > 0) tel.add(r);
  const draai = (v, n) => { if (!v) return 0; if (v.len < 1.5 || n.len < 1.5) return v.e === n.e ? 30 : 0; const h = hoek(v.uit, n.in); return h > 150 ? 30 : h > 35 ? 5 : 0; }, rit = []; let nu = koers && { len: 9, uit: koers, e: {} }, knoop = net.hier;
  const klaar = r => { if (r.een) { for (const q of [r.e.heen, r.e.terug]) { q.nog = 0; tel.delete(q); } } else if (--r.nog <= 0) tel.delete(r); };
  while (tel.size) {
    const kost = new Map(), van = new Map(), hoop = [], erin = (r, k, v) => { if (k >= (kost.get(r) ?? Infinity)) return; kost.set(r, k); van.set(r, v); let i = hoop.push([k, r]) - 1; while (i && hoop[(i - 1) >> 1][0] > hoop[i][0]) { const j = (i - 1) >> 1; [hoop[i], hoop[j]] = [hoop[j], hoop[i]]; i = j; } };
    const eruit = () => { const t = hoop[0], l = hoop.pop(); if (hoop.length) { hoop[0] = l; for (let i = 0; ;) { let j = 2 * i + 1; if (j >= hoop.length) break; if (j + 1 < hoop.length && hoop[j + 1][0] < hoop[j][0]) j++; if (hoop[j][0] >= hoop[i][0]) break; [hoop[i], hoop[j]] = [hoop[j], hoop[i]]; i = j; } } return t; };
    // Wat je aan één kant hebt gedaan maak je graag af; vandaar de korting op de andere kant en op dezelfde straat.
    const kop = v => { for (let n = 0; v && v !== nu && v.len < 1.5 && n < 6; n++) v = van.get(v) ?? nu; return v; }, begin = (r, v, k) => k + draai(kop(v), r) + (r.nog > 0 ? -(r.e.o && nu?.e.o?.straat === r.e.o.straat ? 6 : 0) : 0); for (const r of uit[knoop]) erin(r, begin(r, nu, 0), null);
    let doel = null; while (hoop.length) { const [k, r] = eruit(); if (k > kost.get(r)) continue; if (r.nog > 0 && (!r.klein || k < 25)) { doel = r; break; } for (const n of uit[r.b]) erin(n, begin(n, r, Math.max(0, k) + r.kost), r); }
    if (!doel) break; const pad = []; for (let r = doel; r; r = van.get(r)) pad.unshift(r); for (const r of pad) rit.push({ r, veegt: r === doel }); klaar(doel); nu = kop(doel); knoop = doel.b;
  }
  return { rit, over: [...tel].filter(r => !r.klein).length };
}

/** Van losse stukken naar een vloeiende lijn: rechts houden, bochten rond, en bij omkeren een echte bocht. Geeft [x, y, veegt] om de meter. */
function vloeiend(rit) {
  const delen = []; let nu = null; for (const { r, veegt } of rit) { const o = r.e.o, rij = o ? WEGEN[o.q[0].s].rij : r.len > 4, b = o ? Math.max(...o.q.map(q => q.b)) : 5, opzij = rij ? Math.max(.9, Math.min(2.4, b / 2 - 1.5)) : .35; let v = nu?.P.at(-1); if (v && nu.P.length > 1) { const w = nu.P.findLast(p => ver(p, v) > 1) ?? nu.P[0], d = ver(w, v) || 1, lang = r.P.find(p => ver(p, r.P[0]) > 1), e = lang ? ver(r.P[0], lang) : 1; if (lang && hoek([(v[0] - w[0]) / d, (v[1] - w[1]) / d], [(lang[0] - r.P[0][0]) / e, (lang[1] - r.P[0][1]) / e]) > 150) nu = null; } if (!nu) delen.push(nu = { P: [] }); r.P.forEach((p, i) => { if (i || !nu.P.length) nu.P.push([p[0], p[1], veegt ? 1 : 0, opzij]); }); }
  const uit = [], punt = (x, y, w) => { const v = uit.at(-1); if (v && ver(v, [x, y]) < .05) return; uit.push([x, y, w]); };
  for (const { P } of delen) {
    const A = langs(P), tot = A.at(-1), n = Math.max(1, Math.round(tot)), S = []; let k = 1; for (let i = 0; i <= n; i++) { const s = tot * i / n; while (k < P.length - 1 && A[k] < s) k++; const a = P[k - 1], b = P[k], t = (s - A[k - 1]) / (A[k] - A[k - 1] || 1); S.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, b[2], b[3]]); }
    const glad = (Q, w) => Q.map((q, i) => { const m = Math.min(w, i, Q.length - 1 - i); if (!m) return q; let x = 0, y = 0, z = 0; for (let j = i - m; j <= i + m; j++) { x += Q[j][0]; y += Q[j][1]; z += Q[j][3]; } return [x / (2 * m + 1), y / (2 * m + 1), q[2], z / (2 * m + 1)]; }), Z = glad(S, 3);
    const O = glad(Z.map((q, i) => { const a = Z[Math.max(0, i - 3)], b = Z[Math.min(Z.length - 1, i + 3)], d = ver(a, b) || 1; return [q[0] + (b[1] - a[1]) / d * q[3], q[1] - (b[0] - a[0]) / d * q[3], q[2], q[3]]; }), 2);
    if (uit.length > 1 && O.length > 1) { // omkeren: een stukje door, rond en terug
      const a = uit.at(-1), v = uit[Math.max(0, uit.length - 4)], b = O[0], z = O[Math.min(3, O.length - 1)], d = ver(v, a) || 1, e = ver(b, z) || 1, h = 5, breed = Math.max(0, 1.6 - ver(a, b)) * 1.2, va = [(a[0] - v[0]) / d, (a[1] - v[1]) / d], vb = [(z[0] - b[0]) / e, (z[1] - b[1]) / e], c = [a[0] + va[0] * h + va[1] * breed, a[1] + va[1] * h - va[0] * breed], f = [b[0] - vb[0] * h + vb[1] * breed, b[1] - vb[1] * h - vb[0] * breed];
      const m = Math.ceil((ver(a, c) + ver(c, f) + ver(f, b)) * .8); for (let i = 1; i < m; i++) { const t = i / m, u = 1 - t, [p, q, r, s] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; punt(p * a[0] + q * c[0] + r * f[0] + s * b[0], p * a[1] + q * c[1] + r * f[1] + s * b[1], 2); }
    }
    for (const q of O) punt(q[0], q[1], q[2]);
  }
  // Een paar meter tussen twee stukken: dan blijven de borstels gewoon aan.
  for (let i = 0; i < uit.length; i++) if (!uit[i][2]) { let j = i; while (j < uit.length && !uit[j][2]) j++; if (i && j < uit.length && j - i < 14) for (let m = i; m < j; m++) uit[m][2] = 1; i = j; } return uit;
}

/** Houdt de rit op de weg: elk punt schuift naar waar de wagen past, en daarna wordt de lijn weer vloeiend. Geeft weer een punt om de meter. */
function opDeWeg(P, vlak) {
  let Q = P; const pas = (q, ruim) => { const u = vlak.duw(q[0], q[1], ruim); return u ? [u[0], u[1], q[2]] : q; };
  const glad = (Q, w) => Q.map((q, i) => { const m = Math.min(w, i, Q.length - 1 - i); if (!m) return q; let x = 0, y = 0; for (let j = i - m; j <= i + m; j++) { x += Q[j][0]; y += Q[j][1]; } return [x / (2 * m + 1), y / (2 * m + 1), q[2]]; });
  const meter = Q => { const uit = [Q[0]]; for (let i = 1; i < Q.length; i++) { const a = uit.at(-1), b = Q[i], d = ver(a, b); if (d < .45 && i < Q.length - 1) continue; const n = Math.max(1, Math.round(d)); for (let j = 1; j <= n; j++) uit.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n, b[2]]); } return uit; };
  for (let r = 0; r < 5; r++) Q = meter(glad(Q.map(q => pas(q, 1.35)), 2)); return meter(glad(Q.map(q => pas(q, 1.25)), 1));
}

/** Van lat en lng naar meters vanaf dit punt, en terug. */
export function plat([y0, x0]) { const kx = Math.cos(y0 * rad) * M; return { xy: (a, b) => [(b - x0) * kx, (a - y0) * M], terug: (x, y) => [y / M + y0, x / kx + x0] }; }
/** Het stuk land waar de rit over gaat, met ruimte eromheen: [lat, lng, lat, lng]. */
export const gebiedVan = lijnen => { const d = [Infinity, Infinity, -Infinity, -Infinity]; for (const o of lijnen) for (const [a, b] of o.lijn) { d[0] = Math.min(d[0], a); d[1] = Math.min(d[1], b); d[2] = Math.max(d[2], a); d[3] = Math.max(d[3], b); } return [d[0] - .0014, d[1] - .0022, d[2] + .0014, d[3] + .0022]; };

/**
 * lijnen: wat er op de kaart staat. wegen: uit wegennet(), om van straat naar straat te rijden. v: de volger, die weet wat al schoon is. hier: [lat, lng] waar de wagen staat; vorig: waar hij net was, dan rijdt hij door in die richting. vlak: uit rijvlak(), in de meters van plat(lijnen[0].lijn[0]); zonder volgt hij alleen de lijnen.
 * Geeft { punten: [[lat, lng, seconden vanaf nu, wat]] (0 rijden, 1 vegen, 2 omkeren), veeg, los (meters), over: stukken waar hij niet kan komen }.
 */
export function veegrit(lijnen, wegen, m, v, hier = lijnen[0]?.lijn[0], vorig = null, vlak = null) {
  if (!lijnen.length) return { punten: [], veeg: 0, los: 0, over: 0 }; const { xy, terug } = plat(lijnen[0].lijn[0]), h = xy(...hier), net = maakNet(lijnen, wegen, xy, h, vlak), stand = new Map(lijnen.map(o => [o, v.kanten(o)]));
  // Voor een hoekje van een paar meter rijdt niemand terug.
  for (const e of net.stukken) { if (!e.o) continue; const k = stand.get(e.o); if (k.vol) continue; const open_ = (l, a0, b0) => b0 - a0 - l.reduce((s, [a, b]) => s + Math.max(0, Math.min(b, b0) - Math.max(a, a0)), 0), mist = l => { const d = open_(l, e.van, e.tot); return d > Math.max(1.5, e.len * .25) && (d > 12 || open_(l, 0, k.lang) > Math.min(12, k.lang * .6)); }, klein = [k.R, k.L, k.beide].every(l => open_(l, 0, k.lang) < 15 || l === (k.twee ? k.beide : k.R) || !k.twee && l === k.L); e.heen.klein = e.terug.klein = klein; if (k.twee) { if (mist(k.R)) e.heen.nog = k.per; if (mist(k.L)) e.terug.nog = k.per; } else if (mist(k.beide)) { e.heen.nog = e.terug.nog = 1; e.heen.een = e.terug.een = true; } }
  const w = vorig && xy(...vorig), d = w && ver(w, h), { rit, over } = volgorde(net, d > 1 && d < 60 ? [(h[0] - w[0]) / d, (h[1] - w[1]) / d] : null), los_ = vloeiend(rit), P = vlak && los_.length > 1 ? opDeWeg(los_, vlak) : los_; if (P.length < 2) return { punten: [], veeg: 0, los: 0, over };
  // Hoe hard: vegen op de snelheid van de machine, ertussen gewoon doorrijden (te snel om mee te tellen), rustig in bochten en met optrekken en remmen.
  const veegV = m.kmu / 3.6, rijV = Math.max(20 / 3.6, teHard(m) * 1.5), traagst = teHard(m) * 1.12, wil = P.map((p, i) => { const a = P[Math.max(0, i - 3)], b = P[Math.min(P.length - 1, i + 3)], u = ver(a, p) || 1, w = ver(p, b) || 1, bocht = i && i < P.length - 1 ? hoek([(p[0] - a[0]) / u, (p[1] - a[1]) / u], [(b[0] - p[0]) / w, (b[1] - p[1]) / w]) : 0; const druk = vlak && vlak.soort(p[0], p[1]) !== 1; return p[2] === 2 ? Math.min(veegV, 1.5) : p[2] ? veegV * (bocht > 25 ? .7 : 1) : druk ? traagst : Math.max(traagst, rijV * (1 - Math.min(.6, bocht / 70))); });
  for (let i = 1; i < wil.length; i++) wil[i] = Math.min(wil[i], Math.sqrt(wil[i - 1] ** 2 + 2 * 1.4 * ver(P[i], P[i - 1]))); for (let i = wil.length - 2; i >= 0; i--) wil[i] = Math.min(wil[i], Math.sqrt(wil[i + 1] ** 2 + 2 * 1.8 * ver(P[i], P[i + 1])));
  let t = 0, veeg = 0, los = 0; const punten = P.map((p, i) => { if (i) { const s = ver(p, P[i - 1]); t += s / Math.max(.5, (wil[i] + wil[i - 1]) / 2); if (p[2] === 1) veeg += s; else los += s; } return [...terug(p[0], p[1]), t, p[2]]; });
  return { punten, veeg, los, over };
}
