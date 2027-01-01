// Het spoor van een veegwagen: waar hij reed en hoe hard. Daaruit volgt welke kant van welke straat schoon is.
// Iemand rijdt rechts, dus wie met de lijn mee rijdt doet de rechterkant en wie terugkomt de linkerkant. Een rijbaan is pas klaar als allebei de kanten zijn gedaan.
// De chauffeur en het kantoor rekenen het allebei uit hetzelfde spoor uit en zien dus hetzelfde.
import { GENOEG, WEGEN, keren } from './veeg.js';

const M = 111195, rad = Math.PI / 180, STAP = 3, HAP = 7, GAT = 15; // meter tussen de meetpunten op een straat, meter per hapje spoor, seconden zonder gps
const BIJNA = .6;
export const MAX_SPOOR = 600000, BEWAAR_SPOOR = 90 * 864e5;
/** Sneller dan dit (in meter per seconde) is rijden en geen vegen. */
export const teHard = m => Math.max(m.kmu * 1.5, m.kmu + 4) / 3.6;

/* ---------- als tekst ---------- */
const plus = n => { n = n < 0 ? -2 * n - 1 : 2 * n; let s = ''; do { const r = n % 32; n = Math.floor(n / 32); s += String.fromCharCode((n ? r + 32 : r) + 63); } while (n); return s; };
/** punten: [[lat, lng, seconden sinds het begin], …] */
export function pakSpoor(punten) { let a = 0, b = 0, c = 0, s = ''; for (const [la, ln, t] of punten) { const x = Math.round(la * 1e5), y = Math.round(ln * 1e5), z = Math.round(t); s += plus(x - a) + plus(y - b) + plus(z - c); [a, b, c] = [x, y, z]; } return s; }
export function leesSpoor(s) { const uit = [], nu = [0, 0, 0]; let i = 0, k = 0, v = 0, f = 1; for (; i < (s ?? '').length; i++) { const n = s.charCodeAt(i) - 63; v += (n & 31) * f; if (n & 32) { f *= 32; continue; } nu[k] += v % 2 ? -(v + 1) / 2 : v / 2; v = 0; f = 1; if (++k === 3) { uit.push([nu[0] / 1e5, nu[1] / 1e5, nu[2]]); k = 0; } } return uit; }
export const isSpoor = s => typeof s === 'string' && s.length <= MAX_SPOOR && /^[?-~]*$/.test(s);

/* ---------- welke kant is schoon ---------- */
/**
 * lijnen: wat er op de kaart staat ({ lijn: [[lat, lng]], q: [stukken, met nummer i], straat }). m: de machine. klaar: nummers van stukken die al schoon zijn.
 * punt(lat, lng, t) voegt een plek toe (t in seconden) en geeft { nieuw: [nummers net schoon], lijnen: Set van lijnen die veranderden }.
 */
export function volger(lijnen, m, klaar = new Set()) {
  const begin = lijnen[0]?.lijn[0] ?? [52, 5], kx = Math.cos(begin[0] * rad) * M, xy = (a, b) => [(b - begin[1]) * kx, (a - begin[0]) * M], C = 20, cel = v => Math.floor(v / C), sl = (x, y) => x * 1e6 + y, vak = new Map(), perStuk = new Map(), zelf = new Set(), grens = teHard(m);
  const U = lijnen.map(o => {
    const q = o.q.reduce((a, b) => b.l > a.l ? b : a), nodig = keren(q, m), twee = !!WEGEN[q.s].rij || nodig > 1, P = o.lijn.map(p => xy(...p)), lang = P.reduce((s, p, i) => s + (i ? Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]) : 0), 0), n = Math.max(1, Math.round(lang / STAP)), ds = lang / n, u = { o, twee, per: twee && nodig > 4 ? Math.ceil(nodig / 2) : 1, ruim: Math.min(11, Math.max(...o.q.map(v => v.b)) / 2 + 4.5), n, ds, lang, rijdt: q.s, R: new Uint8Array(n), L: new Uint8Array(n), tR: new Float64Array(n).fill(-1e9), tL: new Float64Array(n).fill(-1e9) };
    let k = 1, a = 0, stuk = P.length > 1 ? Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]) : 0; for (let i = 0; i < n; i++) { const s = (i + .5) * ds; while (k < P.length - 1 && a + stuk < s) { a += stuk; k++; stuk = Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); } const d = stuk || 1, f = Math.min(1, (s - a) / d), dx = (P[k][0] - P[k - 1][0]) / d, dy = (P[k][1] - P[k - 1][1]) / d, pt = { u, i, x: P[k - 1][0] + (P[k][0] - P[k - 1][0]) * f, y: P[k - 1][1] + (P[k][1] - P[k - 1][1]) * f, dx, dy }, c = sl(cel(pt.x), cel(pt.y)); vak.has(c) ? vak.get(c).push(pt) : vak.set(c, [pt]); }
    for (const v of o.q) perStuk.has(v.i) ? perStuk.get(v.i).push(u) : perStuk.set(v.i, [u]); return u;
  }), bij = new Map(U.map(u => [u.o, u]));
  const goed = (u, i) => u.twee ? u.R[i] >= u.per && u.L[i] >= u.per : u.R[i] + u.L[i] >= 1;
  /** Het dichtstbijzijnde punt op een straat die dezelfde kant op loopt als jij rijdt (dx, dy). Blijf je op dezelfde straat, dan telt dat mee: de gps zit er vaak een paar meter naast. */
  const zoek = (x, y, dx, dy, oud) => { let best = null, d = Infinity; for (let a = cel(x) - 1; a <= cel(x) + 1; a++) for (let b = cel(y) - 1; b <= cel(y) + 1; b++) for (const p of vak.get(sl(a, b)) ?? []) { const v = Math.hypot(p.x - x, p.y - y); if (v > p.u.ruim || dx !== undefined && Math.abs(p.dx * dx + p.dy * dy) < .7) continue; const w = v - (oud && p.u.o.straat === oud.o.straat ? 2.5 : 0); if (w < d) { d = w; best = p; } } return best; };
  let naspelen = false, anker = null, laatst = null, oud = null; const spoor = [], nu = { kant: null, u: null, hard: false, i: -1 };
  /** Eén keer langs dit punt. De borstel zit rechts: alleen de goot rechts van de wagen wordt schoon, hoe vaak je er ook langs rijdt. De linkerkant doe je op de terugweg. Meteen nog eens telt niet. */
  const langs = (u, i, mee, t) => { const [A, tA] = mee ? [u.R, u.tR] : [u.L, u.tL]; if (t - tA[i] < 25) return false; tA[i] = t; if (A[i] >= 9) return false; A[i]++; return true; };
  function hap(a, b) {
    const lang = Math.hypot(b.x - a.x, b.y - a.y), dx = (b.x - a.x) / lang, dy = (b.y - a.y) / lang, n = Math.max(1, Math.ceil(lang / 1.5)), geraakt = new Set(); nu.hard = lang / Math.max(.5, b.t - a.t) > grens; if (nu.hard) { oud = null; nu.u = null; nu.kant = null; return geraakt; }
    let vorig = null; for (let j = 0; j <= n; j++) { const p = zoek(a.x + dx * lang * j / n, a.y + dy * lang * j / n, dx, dy, oud); if (!p) { vorig = null; continue; } const mee = p.dx * dx + p.dy * dy > 0, t = a.t + (b.t - a.t) * j / n, v = vorig?.u === p.u && Math.abs(vorig.i - p.i) < 4 ? vorig.i : p.i; for (let i = Math.min(v, p.i); i <= Math.max(v, p.i); i++) if (langs(p.u, i, mee, t)) geraakt.add(p.u); vorig = p; oud = p.u; nu.u = p.u; nu.i = p.i; nu.kant = p.u.twee ? mee ? 'R' : 'L' : ''; } if (!vorig) { nu.u = null; nu.kant = null; } return geraakt;
  }
  const af = i => { let n = 0, g = 0; for (const u of perStuk.get(i) ?? []) for (let k = 0; k < u.n; k++) { n++; if (goed(u, k)) g++; } return n ? g / n : 0; };
  return {
    klaar, spoor, nu,
    punt(lat, lng, t, bewaar = true) {
      const [x, y] = xy(lat, lng), p = { x, y, t }, uit = { nieuw: [], lijnen: new Set(), bewaard: false }, erbij = () => { if (bewaar) { spoor.push([lat, lng, t]); uit.bewaard = true; } };
      if (!anker || t - laatst.t > GAT || t < laatst.t) { anker = laatst = p; oud = null; erbij(); return uit; } laatst = p; if (Math.hypot(x - anker.x, y - anker.y) < HAP) return uit;
      for (const u of hap(anker, p)) { uit.lijnen.add(u.o); for (const q of u.o.q) if ((naspelen ? !zelf.has(q.i) : !klaar.has(q.i)) && af(q.i) >= (naspelen ? BIJNA : GENOEG)) { zelf.add(q.i); if (!klaar.has(q.i) && af(q.i) >= GENOEG) { klaar.add(q.i); uit.nieuw.push(q.i); } } } anker = p; erbij(); return uit;
    },
    /** Nummers van stukken die zo goed als klaar zijn: er bleef alleen een hoekje over, bijvoorbeeld op een kruising. */
    bijna(deel = BIJNA) { const l = [...perStuk.keys()].filter(i => !klaar.has(i) && af(i) >= deel); for (const i of l) zelf.add(i); return l; },
    /** Een bewaard spoor nog eens naspelen. */
    speel(punten) { naspelen = true; for (const p of punten) this.punt(...p); naspelen = false; anker = null; oud = null; nu.u = null; nu.kant = null; nu.hard = false; },
    /** Even gestopt: het volgende punt hoort niet bij het vorige. */
    los() { anker = null; oud = null; nu.u = null; nu.kant = null; nu.hard = false; },
    /** De straat op deze plek, welke kant je ook op rijdt. */
    bij(p) { return zoek(...xy(...p))?.u.o ?? null; },
    /** Wat er schoon is op een lijn: per kant de stukken [van, tot] in meters langs de lijn. vol: klaar. hand: klaar omdat iemand hem afvinkte, niet omdat er geveegd is. */
    kanten(o) { const u = bij.get(o), uit = { twee: u.twee, per: u.per, lang: u.lang, R: [], L: [], beide: [] }; uit.vol = o.q.every(q => klaar.has(q.i)); uit.hand = uit.vol && o.q.some(q => !zelf.has(q.i)); const rij = (f, l) => { for (let i = 0; i < u.n; i++) if (f(i)) { let j = i; while (j < u.n && f(j)) j++; l.push([i * u.ds, j * u.ds]); i = j; } }; if (u.twee) { rij(i => u.R[i] >= u.per, uit.R); rij(i => u.L[i] >= u.per, uit.L); } else rij(i => goed(u, i), uit.beide); return uit; },
    /** Is op dit punt van de straat de andere kant ook al gedaan? */
    andere() { const u = nu.u; return !u || !u.twee || (nu.kant === 'R' ? u.L : u.R)[nu.i] >= u.per; },
    /** Hoeveel procent er is gedaan; één kant van een straat telt voor de helft. */
    deel() { let alle = 0, g = 0; for (const u of U) { alle += u.lang; if (u.o.q.every(q => klaar.has(q.i))) { g += u.lang; continue; } let n = 0; for (let i = 0; i < u.n; i++) n += u.twee ? (Math.min(u.R[i], u.per) + Math.min(u.L[i], u.per)) / u.per / 2 : goed(u, i) ? 1 : 0; g += u.lang * n / u.n; } return alle ? g / alle : 0; },
  };
}
/** Knipt een lijn [[lat, lng]] van a tot b meter. */
export function knip(lijn, a, b) {
  const kx = Math.cos(lijn[0][0] * rad) * M, uit = []; let s = 0; for (let i = 1; i < lijn.length; i++) { const [p, q] = [lijn[i - 1], lijn[i]], d = Math.hypot((q[1] - p[1]) * kx, (q[0] - p[0]) * M), op = m => [p[0] + (q[0] - p[0]) * (m - s) / d, p[1] + (q[1] - p[1]) * (m - s) / d]; if (d && s + d > a && s < b) { if (!uit.length) uit.push(op(Math.max(a, s))); uit.push(op(Math.min(b, s + d))); } s += d; } return uit;
}
/** Het spoor in losse lijnen: waar is geveegd en waar alleen gereden. */
export function spoorLijnen(punten, m) {
  const uit = []; let nu = null; for (let i = 1; i < punten.length; i++) { const [a, b] = [punten[i - 1], punten[i]], t = b[2] - a[2], d = Math.hypot((b[1] - a[1]) * Math.cos(a[0] * rad), b[0] - a[0]) * M; if (t > GAT * 4 || t < 0 || d > 250) { nu = null; continue; } const hard = d / Math.max(.5, t) > teHard(m); if (!nu || nu.hard !== hard) uit.push(nu = { hard, punten: [a.slice(0, 2)] }); nu.punten.push(b.slice(0, 2)); } return uit;
}
