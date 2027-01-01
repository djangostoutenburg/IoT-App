// De lijnen langs de stoeprand voor onderweg. Ze komen uit de echte vorm van de weg (BGT): overal even ver van de rand, dus één doorlopende lijn die netjes de hoek om gaat.
import { afstand, rooster, WEG } from './rijvlak.js';

const CEL = .4, N = 1;
/** Waar de waarde in het ruitjesveld precies op iso ligt, als doorlopende lijnen. De hoge kant ligt links. Geeft [{ p: [[x, y]], dicht }]. */
export function hoogtelijn(v, b, h, iso) {
  // Elk punt ligt op een zijde van een ruitje: liggend (2 * i) of staand (2 * i + 1). van wijst van punt naar punt.
  const van = new Map(), naar = new Set(), plek = k => { const i = k >> 1, x = i % b, y = Math.floor(i / b), a = v[i], c = v[k & 1 ? i + b : i + 1], f = (iso - a) / (c - a || 1e-9); return k & 1 ? [x, y + f] : [x + f, y]; }, zet = (a, c) => { van.set(a, c); naar.add(c); };
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < b - 1; x++) {
    const i = y * b + x, s = (v[i] > iso ? 1 : 0) | (v[i + 1] > iso ? 2 : 0) | (v[i + b + 1] > iso ? 4 : 0) | (v[i + b] > iso ? 8 : 0); if (!s || s === 15) continue; const O = 2 * i, B = 2 * (i + b), L = 2 * i + 1, D = 2 * (i + 1) + 1;
    if (s === 5) { zet(O, L); zet(B, D); } else if (s === 10) { zet(D, O); zet(L, B); } else { const [p, q] = { 1: [O, L], 2: [D, O], 3: [D, L], 4: [B, D], 6: [B, O], 7: [B, L], 8: [L, B], 9: [O, B], 11: [D, B], 12: [L, D], 13: [O, D], 14: [L, O] }[s]; zet(p, q); }
  }
  const uit = [], loop = k => { const begin = k, p = [plek(k)]; for (;;) { const n = van.get(k); if (n === undefined) return uit.push({ p, dicht: false }); van.delete(k); if (n === begin) return uit.push({ p, dicht: true }); p.push(plek(n)); k = n; } };
  for (const k of [...van.keys()]) if (!naar.has(k)) loop(k); while (van.size) loop(van.keys().next().value); return uit;
}
/** Punten op gelijke afstand, en daarna rond gemaakt: geen hoekjes of trapjes. */
export function vloeiend(p, dicht, stap = N, n = 3) {
  if (dicht) p = [...p, p[0]]; let lang = 0; const s = p.map((q, i) => lang += i ? Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), m = Math.max(2, Math.round(lang / stap)); let l = [], j = 0;
  for (let i = 0; i <= m - (dicht ? 1 : 0); i++) { const t = lang * i / m; while (j < s.length - 2 && s[j + 1] < t) j++; const f = Math.min(1, (t - s[j]) / (s[j + 1] - s[j] || 1)); l.push([p[j][0] + (p[j + 1][0] - p[j][0]) * f, p[j][1] + (p[j + 1][1] - p[j][1]) * f]); }
  const L = l.length; for (let k = 0; k < 2; k++) l = l.map((q, i) => { const r = dicht ? Math.min(n, L >> 2) : Math.min(n, i, L - 1 - i); let x = 0, y = 0, w = 0; for (let a = -r; a <= r; a++) { const c = l[(i + a + L) % L], g = r + 1 - Math.abs(a); x += c[0] * g; y += c[1] * g; w += g; } return [x / w, y / w]; }); return l;
}
/**
 * doos: [x0, y0, x1, y1] in meters. vlakken: uit bgtVakken. eigen: de ringen van de route zelf. lijnen: [{ p: [[x, y]], b: breedte, twee: links en rechts apart }].
 * Geeft de stukken lijn achter elkaar: p [x, y, …], o welke straat, s hoe ver in die straat, kant 1 rechts of -1 links, eind: waar elk stuk ophoudt, dicht: of het een rondje is. De stoep ligt steeds rechts.
 */
export function stoeplijnen([x0, y0, x1, y1], vlakken, eigen, lijnen, ver = 1.15) {
  x0 = Math.floor(x0 / CEL) * CEL; y0 = Math.floor(y0 / CEL) * CEL; const { b, h, wat, vul } = rooster([x0, y0, x1, y1], vlakken, CEL), mag = new Uint8Array(b * h); for (let i = 0; i < wat.length; i++) mag[i] = wat[i] === WEG ? 1 : 0; const mijn = eigen.length ? new Uint8Array(b * h) : null; for (const r of eigen) vul(r, i => { mag[i] = 1; mijn[i] = 1; });
  /** Ligt dit op een weg van de route? De rijbaan naast een fietspad hoort er niet bij. */
  const erbij = (x, y) => { if (!mijn) return true; const i = Math.floor((x - x0) / CEL), j = Math.floor((y - y0) / CEL); return [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([p, q]) => mijn[(j + q) * b + i + p]); };
  const d = afstand(b, h, i => !mag[i]); for (let i = 0; i < d.length; i++) d[i] = mag[i] ? (Math.sqrt(d[i]) - .5) * CEL : 0;
  const G = 20, vak = new Map(), wijd = Math.max(0, ...lijnen.map(o => o.b / 2)) + 7; lijnen.forEach((o, k) => { if (!o.twee) return; let s = 0; for (let i = 1; i < o.p.length; i++) { const a = o.p[i - 1], c = o.p[i], l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l < .01) continue; const t = { k, a, dx: (c[0] - a[0]) / l, dy: (c[1] - a[1]) / l, l, s, eerst: i === 1, laatst: i === o.p.length - 1, r: o.b / 2 + 2.4 }; for (let x = Math.floor((Math.min(a[0], c[0]) - wijd) / G); x <= (Math.max(a[0], c[0]) + wijd) / G; x++) for (let y = Math.floor((Math.min(a[1], c[1]) - wijd) / G); y <= (Math.max(a[1], c[1]) + wijd) / G; y++) { const n = x + '/' + y; vak.has(n) ? vak.get(n).push(t) : vak.set(n, [t]); } s += l; } });
  const bij = (x, y, dx, dy) => { // de stoep ligt rechts van deze lijn: je veegt hem als je met de lijn mee rijdt, ook bij een middenberm
    let uit = null, best = 1e9; for (const t of vak.get(Math.floor(x / G) + '/' + Math.floor(y / G)) ?? []) { const u = (x - t.a[0]) * t.dx + (y - t.a[1]) * t.dy, v = Math.max(0, Math.min(t.l, u)), e = Math.hypot(x - t.a[0] - t.dx * v, y - t.a[1] - t.dy * v), zij = (x - t.a[0]) * t.dy - (y - t.a[1]) * t.dx, mee = t.dx * dx + t.dy * dy, scheef = Math.abs(mee) < .5 ? 2.5 : 0; if (e > t.r + (Math.abs(mee) > .8 && u > -1 && u < t.l + 1 ? 4 : 0) || e + scheef >= best) continue; best = e + scheef; uit = { o: t.k, s: t.s + v, kant: (Math.abs(mee) > .35 ? mee : zij) >= 0 ? 1 : -1 }; } return uit; };
  const p = [], o = [], s = [], kant = [], eind = [], rond = [];
  for (const q of hoogtelijn(d, b, h, ver)) {
    if (q.p.length * CEL < (q.dicht ? 22 : 9)) continue; // om een klein eilandje hoeft geen rondje
    const l = vloeiend(q.p.map(([x, y]) => [x0 + (x + .5) * CEL, y0 + (y + .5) * CEL]), q.dicht), n = l.length, w = l.map((c, i) => { const a = l[i ? i - 1 : q.dicht ? n - 1 : 0], e = l[i < n - 1 ? i + 1 : q.dicht ? 0 : i], m = Math.hypot(e[0] - a[0], e[1] - a[1]) || 1; return erbij(...c) ? bij(...c, (e[0] - a[0]) / m, (e[1] - a[1]) / m) : null; });
    // Een gaatje van een paar meter hoort er gewoon bij. Daarna elk stuk dat aan de route ligt.
    for (let i = 0; i < n; i++) if (!w[i]) { let j = i; while (j < n && !w[j]) j++; if (i && j < n && j - i <= 4) for (let k = i; k < j; k++) w[k] = w[i - 1]; i = j; }
    let begin = 0; if (q.dicht) { begin = w.findIndex(a => !a); } const heel = begin < 0, orde = l.map((_, i) => (i + Math.max(0, begin)) % n); let run = []; const klaar = () => { if (run.length >= 5) { for (const i of run) { p.push(...l[i]); o.push(w[i].o); s.push(w[i].s); kant.push(w[i].kant); } eind.push(o.length); rond.push(heel ? 1 : 0); } run = []; }; for (const i of orde) w[i] ? run.push(i) : klaar(); klaar();
  }
  return { p: new Float32Array(p), o: new Int32Array(o), s: new Float32Array(s), kant: new Int8Array(kant), eind: new Int32Array(eind), rond: new Uint8Array(rond) };
}
export const OPZIJ = 1.1; // hoever het midden van de wagen naast de goot rijdt, in meters
/**
 * De borstel zit rechts. Rijdt de wagen van a naar b ([x, y]), dan wordt alleen de goot schoon waar hij langs komt: de dichtstbijzijnde rechts, die dezelfde kant op loopt, en nooit verder dan b.
 * punten: { x, y, dx, dy, kant, g (nummer van de goot), schoon }. tot: hoe ver rechts de goot mag liggen. vorig: wat de vorige aanroep teruggaf, zodat er in een bocht geen gaatjes vallen. Geeft { i, n }: n is hoeveel er schoon werd.
 */
export function borstel(punten, a, b, tot, waarde = 1, vorig = null) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < .05) return { i: vorig?.i ?? -1, n: 0 }; const fx = (b[0] - a[0]) / l, fy = (b[1] - a[1]) / l, bij = [], m = Math.ceil(l / .5); let oud = vorig?.i ?? -1, n = 0;
  punten.forEach((q, i) => { const ex = q.x - a[0], ey = q.y - a[1], s = ex * fx + ey * fy, w = ex * fy - ey * fx; if (s > -1 && s <= l && (q.kant ? w > -2 && w < tot && q.dx * fx + q.dy * fy > .4 : Math.abs(w) < tot)) bij.push([i, s, Math.abs(w - (q.kant ? OPZIJ : 0))]); });
  const zet = i => { if (punten[i].schoon < waarde) { if (!punten[i].schoon) n++; punten[i].schoon = waarde; } };
  for (let k = 1; k <= m; k++) { const s = l * k / m; let best = -1, d = Infinity; for (const [i, t, w] of bij) { if (t > s || s - t > 1) continue; const e = w + (s - t) * .1 - (oud >= 0 && punten[oud].g === punten[i].g ? .6 : 0); if (e < d) { d = e; best = i; } } if (best < 0) continue; if (oud >= 0 && punten[oud].g === punten[best].g && Math.abs(oud - best) < 7) for (let i = Math.min(oud, best); i <= Math.max(oud, best); i++) zet(i); else zet(best); oud = best; }
  return { i: oud, n };
}
/** Hoeveel de wagen op het scherm opzij moet, zodat zijn borstel in de goot ligt: [x, y] in meters. */
export function inGoot(punten, x, y, fx, fy) {
  let d = 4.5, wil = [0, 0]; for (const q of punten) { const ex = q.x - x, ey = q.y - y; if (Math.abs(ex) > 5 || Math.abs(ey) > 5 || q.kant && q.dx * fx + q.dy * fy < .6) continue; const langs = ex * fx + ey * fy, opzij = ex * fy - ey * fx, w = q.kant ? OPZIJ : 0, e = Math.abs(opzij - w) + Math.abs(langs) * .7; if (e < d) { d = e; wil = [(opzij - w) * fy, -(opzij - w) * fx]; } } return wil;
}
/** Van [lat, lng] naar meters rond begin, in het vlak van de kaart: zo past alles precies op de kaartvakken. pixel(z): hoe je van meters naar beeldpunten op zoom z gaat, [schaal, x0, y0]. */
export function meters([la, ln]) {
  const X = l => (l + 180) / 360, Y = l => (1 - Math.asinh(Math.tan(l * Math.PI / 180)) / Math.PI) / 2, X0 = X(ln), Y0 = Y(la), K = 40075016.686 * Math.cos(la * Math.PI / 180);
  return { m2: (a, b) => [(X(b) - X0) * K, (Y0 - Y(a)) * K], terug: (x, y) => [Math.atan(Math.sinh(Math.PI * (1 - 2 * (Y0 - y / K)))) * 180 / Math.PI, (x / K + X0) * 360 - 180], pixel: z => { const W = 256 * 2 ** z; return [W / K, X0 * W, Y0 * W]; } };
}
