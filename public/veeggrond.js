// Werker bij goten.js: tekent de echte straat uit de BGT (Kadaster, open data) en zoekt de goten langs de stoeprand. In een eigen werker, zodat de kaart nooit hapert.
import { bgtVakken, ERF, FIETS, GROEN, HUIS, PARKEER, PLEIN, SPOOR, STOEP, VERHARD, WATER, WEG } from './rijvlak.js';
import { meters, stoeplijnen, vloeiend } from './stoeplijn.js';
import { wegvorm } from './wegvorm.js';

const KLEUR = { [SPOOR]: ['#e4e0dc'], [ERF]: ['#f3f0ea'], [GROEN]: ['#d3e7c5'], [VERHARD]: ['#ebe6df'], [WATER]: ['#a3cff0'], [HUIS]: ['#ddd6d1', '#bfb5ae'], [STOEP]: ['#e6e1db'], [PLEIN]: ['#ece5da'], [PARKEER]: ['#d6dbdf', '#bcb5af'], [FIETS]: ['#f2c6b7', '#b3a29b'], [WEG]: ['#ffffff', '#aaa49f'] };
/** Tekent vlakken op ctx. S beeldpunten per meter, (x0, y0) linksboven in beeldpunten. Per soort eerst alle randen en dan alle vlakken: zo zie je geen naden waar twee stukken weg aansluiten. */
export function schilder(ctx, vlakken, bomen, [S, X, Y], x0, y0) {
  const pad = l => { ctx.beginPath(); for (const v of l) for (const r of v.ringen) { r.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](X + p[0] * S - x0, Y - p[1] * S - y0)); ctx.closePath(); } };
  ctx.lineJoin = 'round'; for (const k of [ERF, SPOOR, GROEN, VERHARD, WATER, HUIS, STOEP, PLEIN, PARKEER, FIETS, WEG]) { const l = vlakken.filter(v => v.k === k); if (!l.length) continue; const [vlak, rand] = KLEUR[k]; if (rand) { pad(l); ctx.strokeStyle = rand; ctx.lineWidth = Math.max(2, .3 * S); ctx.stroke(); } for (const v of l) { pad([v]); ctx.fillStyle = ctx.strokeStyle = vlak; ctx.lineWidth = .8; ctx.fill('evenodd'); ctx.stroke(); } }
  for (const [x, y] of bomen) { const a = X + x * S - x0, b = Y - y * S - y0; ctx.beginPath(); ctx.arc(a, b, 1.7 * S, 0, 7); ctx.fillStyle = '#8fc07a80'; ctx.fill(); ctx.beginPath(); ctx.arc(a, b, .3 * S, 0, 7); ctx.fillStyle = '#6d8f5c'; ctx.fill(); }
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  let M = null, bron = null, vorm = null, lijnen = [], dubbel = null, nr = 0, doek = null; const VER = 130, harten = new Map();
  const vakken = async (x0, y0, x1, y1) => { const a = M.terug(x0, y0), b = M.terug(x1, y1); return (await Promise.all(bron.rond([...a, ...b]).map(w => bron.vak(...w)))).filter(v => v?.l?.length); }, raakt = (d, x0, y0, x1, y1) => d[0] < x1 && d[2] > x0 && d[1] < y1 && d[3] > y0;
  const midden = (o, i) => { if (!harten.has(i)) { const h = vorm.hart(o); harten.set(i, h.length > 2 ? vloeiend(h.map(q => [q.x, q.y]), false, 1, 5) : []); } return harten.get(i); };
  onmessage = async ({ data: d }) => {
    if (d.begin) { M = meters(d.begin); bron = bgtVakken(M.m2); lijnen = d.lijnen; vorm = wegvorm(lijnen, p => M.m2(...p)); dubbel = new Set(lijnen.filter(o => o.twee).flatMap(o => o.q)); return; }
    if (d.tegel) {
      const { id, x, y, z, s, dpr } = d.tegel, P = M.pixel(z), [S, X, Y] = P, r = 3, doos = [(x * s - X) / S - r, (Y - (y + 1) * s) / S - r, ((x + 1) * s - X) / S + r, (Y - y * s) / S + r]; let beeld = null;
      try { const V = await vakken(...doos); let l = V.flatMap(v => v.l).filter(v => raakt(v.doos, ...doos)); if (!l.length) l = vorm.vlakken.filter(v => raakt(v.doos, ...doos)).map(v => ({ ...v, k: v.s === 'f' ? FIETS : WEG })); if (l.length) { if (!doek || doek.width !== s * dpr) doek = new OffscreenCanvas(s * dpr, s * dpr); const c = doek, ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); schilder(ctx, l, V.flatMap(v => v.dingen).filter(b => b.wat === 'boom' && b.soort === 1).map(b => b.delen[0][0]).filter(([a, b]) => a > doos[0] && a < doos[2] && b > doos[1] && b < doos[3]), P, x * s, y * s); beeld = c.transferToImageBitmap(); } } catch { /* een oud toestel: dan blijft de gewone kaart staan */ }
      return postMessage({ tegel: id, beeld }, beeld ? [beeld] : []);
    }
    const [x, y] = d.bij, n = ++nr, doos = [x - VER, y - VER, x + VER, y + VER], V = await vakken(...doos); if (n !== nr) return;
    const u = stoeplijnen(doos, V.flatMap(v => v.l), vorm.vlakken.filter(v => dubbel.has(v.q) && raakt(v.doos, ...doos)).map(v => v.ringen), lijnen.map(o => ({ p: o.lijn.map(p => M.m2(...p)), b: Math.max(...o.q.map(q => q.b)), twee: o.twee })), .6), goten = [];
    let i = 0; u.eind.forEach((e, k) => { const g = { p: [], o: [], s: [], kant: [], rond: !!u.rond[k] }; for (; i < e; i++) { g.p.push([u.p[i * 2], u.p[i * 2 + 1]]); g.o.push(u.o[i]); g.s.push(u.s[i]); g.kant.push(u.kant[i]); } goten.push(g); });
    // Een smal pad veeg je in één keer: daar loopt één lijn door het echte midden.
    lijnen.forEach((o, k) => { if (o.twee || !o.lijn.some(p => { const [a, b] = M.m2(...p); return Math.abs(a - x) < VER + 60 && Math.abs(b - y) < VER + 60; })) return; const p = midden(o, k); if (p.length > 2) goten.push({ p, o: p.map(() => k), s: p.map((_, j) => o.lang * j / (p.length - 1)), kant: p.map(() => 0), rond: false }); });
    postMessage({ goten, bij: d.bij });
  };
}
