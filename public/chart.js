import { METRICS, fmt } from './shared/types.js';
import { html, raw, put, $, icon, when, nl } from './ui.js';

const LINE = ['#7a5af0', '#00a5c4'], TEXT = ['#6242d6', '#00748a'];
const T = 14, B = 26;
let teller = 0;
const nice = (lo, hi) => {
  const r = (hi - lo || 1) / 4, mag = 10 ** Math.floor(Math.log10(r)), step = [1, 2, 5, 10].find(s => s * mag >= r) * mag;
  lo = Math.floor(lo / step + 1e-9) * step; hi = Math.ceil(hi / step - 1e-9) * step; if (hi <= lo) hi = lo + step;
  return { lo, hi, step, ticks: Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step) };
};
/** Knipt een reeks waar metingen ontbreken, zodat een gat ook als gat zichtbaar is. */
export function runs(pts) {
  if (pts.length < 3) return pts.length ? [pts] : [];
  const gaps = pts.slice(1).map((p, i) => p.ts - pts[i].ts).sort((a, b) => a - b), max = gaps[Math.floor(gaps.length / 2)] * 3.5;
  return pts.reduce((l, p, i) => { if (!i || p.ts - pts[i - 1].ts > max) l.push([]); l.at(-1).push(p); return l; }, []);
}

/** Verloop van één of twee meetwaarden, elk met een eigen as, plus een schuifbalk om in te zoomen.
 *  series: [{metric, name, pts}], limits: [{value, label}] bij de eerste reeks. */
export function plot(el, series, { limits = [], keep = {} } = {}) {
  series = series.filter(s => s.pts.length > 1).map((s, i) => ({ ...s, i, id: s.metric }));
  if (!series.length) return put(el, html`<p class="empty">Nog te weinig metingen voor een grafiek.</p>`);
  const t0 = Math.min(...series.map(s => s.pts[0].ts)), t1 = Math.max(...series.map(s => s.pts.at(-1).ts));
  const knip = 'knip' + ++teller; // elke grafiek een eigen uitsnede
  keep.off ??= new Set(); keep.win ??= [0, 1];
  put(el, html`<div class="legend">${series.map(s => html`<button type="button" data-s="${s.id}" aria-pressed="${!keep.off.has(s.id)}"><span class="eye">${icon('eye', 18)}</span><i style="background:${LINE[s.i]}"></i><span><b>${METRICS[s.metric].label}</b><small>${s.name}</small></span></button>`)}</div>
    <div class="area"></div><div class="brush"><svg preserveAspectRatio="none" viewBox="0 0 1000 100" aria-hidden="true">${raw(runs(series[0].pts).map(r => { const v = series[0].pts.map(p => p.value), lo = Math.min(...v), d = Math.max(...v) - lo || 1;
      return `<path d="${r.map((p, k) => `${k ? 'L' : 'M'}${((p.ts - t0) / (t1 - t0) * 1000).toFixed(1)} ${(88 - (p.value - lo) / d * 76).toFixed(1)}`).join('')}"/>`; }).join(''))}</svg>
      <div class="win"></div>${['Begin', 'Einde'].map((l, i) => html`<button type="button" class="grip" role="slider" data-g="${i}" aria-label="${l} van de getoonde periode" aria-valuemin="0" aria-valuemax="100"></button>`)}</div>`);
  const area = $('.area', el), brush = $('.brush', el), win = $('.win', el), grips = [...el.querySelectorAll('.grip')];

  function draw() {
    const on = series.filter(s => !keep.off.has(s.id)), W = Math.max(200, area.clientWidth), H = Math.max(170, area.clientHeight);
    const a = t0 + keep.win[0] * (t1 - t0), b = t0 + keep.win[1] * (t1 - t0);
    const L = on.some(s => s.i === 0) ? 56 : 14, R = on.some(s => s.i === 1) ? 56 : 14, x = t => L + (t - a) / (b - a) * (W - L - R);
    let out = `<defs><clipPath id="${knip}"><rect x="${L}" y="0" width="${W - L - R}" height="${H}"/></clipPath></defs>`; const ys = {};
    for (const s of on) {
      const seen = s.pts.filter(p => p.ts >= a && p.ts <= b), use = seen.length ? seen : s.pts, v = use.map(p => p.value);
      let lo = Math.min(...v), hi = Math.max(...v); const pad = (hi - lo) * .08;
      const near = s.i ? [] : limits.filter(l => l.value <= hi + (hi - lo + 1) && l.value >= lo - (hi - lo + 1));
      for (const l of near) { lo = Math.min(lo, l.value); hi = Math.max(hi, l.value); }
      if (s.metric === 'battery') { lo = 0; hi = 100; }
      const n = nice(lo, hi + (hi > 99 && METRICS[s.metric].unit === '%' ? 0 : pad)), y = ys[s.id] = q => T + (1 - (q - n.lo) / (n.hi - n.lo)) * (H - T - B);
      const left = s.i === 0, ax = left ? L : W - R, m = METRICS[s.metric], d = n.step < 1 ? 1 : 0;
      if (left || on.length === 1) out += n.ticks.map(q => `<line class="gridline" x1="${L}" x2="${W - R}" y1="${y(q)}" y2="${y(q)}"/>`).join('');
      out += `<g style="fill:${TEXT[s.i]};stroke:${LINE[s.i]}"><line x1="${ax}" x2="${ax}" y1="${T}" y2="${H - B}"/>${n.ticks.map(q => `<line x1="${ax}" x2="${ax + (left ? -6 : 6)}" y1="${y(q)}" y2="${y(q)}"/><text x="${ax + (left ? -9 : 9)}" y="${y(q) + 4}" text-anchor="${left ? 'end' : 'start'}">${nl(q, d)}</text>`).join('')}
        <text class="axis" transform="translate(${left ? 12 : W - 6} ${(T + H - B) / 2}) rotate(-90)" text-anchor="middle">${m.label} [${m.unit}]</text></g>`;
      out += runs(s.pts).map(r => { const p = r.map((q, k) => `${k ? 'L' : 'M'}${x(q.ts).toFixed(1)} ${y(q.value).toFixed(1)}`).join('');
        return `<g clip-path="url(#${knip})"><path d="${p}L${x(r.at(-1).ts)} ${H - B}L${x(r[0].ts)} ${H - B}Z" style="fill:${LINE[s.i]};opacity:.13"/><path d="${p}" style="fill:none;stroke:${LINE[s.i]};stroke-width:2;stroke-linejoin:round"/></g>`; }).join('');
      const roomy = near.sort((p, q) => q.value - p.value).filter((l, k) => !k || y(l.value) - y(near[k - 1].value) > 15);
      for (const l of near) out += `<line class="limit" x1="${L}" x2="${W - R}" y1="${y(l.value)}" y2="${y(l.value)}"/>${roomy.includes(l) ? `<text class="limitlabel" x="${W - R - 4}" y="${y(l.value) - 5}" text-anchor="end">${l.label}</text>` : ''}`;
    }
    const n = W > 560 ? 5 : W > 360 ? 3 : 2, long = b - a > 36 * 3600e3;
    out += Array.from({ length: n + 1 }, (_, i) => { const t = a + (b - a) * i / n;
      return `<line class="gridtick" x1="${x(t)}" x2="${x(t)}" y1="${H - B}" y2="${H - B + 5}"/><text x="${x(t)}" y="${H - 5}" text-anchor="${i === 0 ? 'start' : i === n ? 'end' : 'middle'}">${new Date(t).toLocaleString('nl-NL', long ? { day: 'numeric', month: 'short' } : { hour: '2-digit', minute: '2-digit' })}</text>`; }).join('');
    area.innerHTML = `<svg class="chart" width="${W}" height="${H}" role="img" aria-label="Verloop van ${on.map(s => METRICS[s.metric].label.toLowerCase()).join(' en ') || 'niets'}">${out}<line class="cross" y1="${T}" y2="${H - B}" visibility="hidden"/></svg><div class="tip" hidden></div>`;
    win.style.left = keep.win[0] * 100 + '%'; win.style.right = (1 - keep.win[1]) * 100 + '%';
    grips.forEach((g, i) => { g.style.left = keep.win[i] * 100 + '%'; g.setAttribute('aria-valuenow', Math.round(keep.win[i] * 100)); g.setAttribute('aria-valuetext', when(i ? b : a)); });
    const svg = $('svg', area), cross = $('.cross', area), tip = $('.tip', area);
    svg.onpointermove = e => {
      if (!on.length) return;
      const t = a + (e.clientX - svg.getBoundingClientRect().left - L) / (W - L - R) * (b - a), near = on.map(s => s.pts.reduce((p, q) => Math.abs(q.ts - t) < Math.abs(p.ts - t) ? q : p)), px = x(near[0].ts);
      if (px < L - 1 || px > W - R + 1) return;
      cross.setAttribute('x1', px); cross.setAttribute('x2', px); cross.setAttribute('visibility', 'visible');
      put(tip, html`${when(near[0].ts)}${on.map((s, k) => html`<br><i style="background:${LINE[s.i]}"></i><b>${fmt(s.metric, near[k].value)}</b>`)}`); tip.hidden = false;
      tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, px > W / 2 ? px - tip.offsetWidth - 12 : px + 12)) + 'px';
    };
    svg.onpointerleave = () => { cross.setAttribute('visibility', 'hidden'); tip.hidden = true; };
  }
  el.querySelectorAll('[data-s]').forEach(b => { b.onclick = () => { const k = b.dataset.s, off = keep.off; off.has(k) ? off.delete(k) : off.add(k); b.setAttribute('aria-pressed', !off.has(k)); draw(); }; });
  const MIN = .04, move = (i, v) => { keep.win[i] = i ? Math.min(1, Math.max(keep.win[0] + MIN, v)) : Math.max(0, Math.min(keep.win[1] - MIN, v)); draw(); };
  const drag = (node, f) => { node.onpointerdown = e => {
    e.preventDefault(); node.focus?.(); node.setPointerCapture(e.pointerId); const w = brush.clientWidth, x0 = e.clientX, from = [...keep.win];
    node.onpointermove = q => f((q.clientX - x0) / w, from); node.onpointerup = node.onpointercancel = () => { node.onpointermove = null; };
  }; };
  grips.forEach((g, i) => { drag(g, (d, from) => move(i, from[i] + d)); g.onkeydown = e => { const s = { ArrowLeft: -.02, ArrowRight: .02 }[e.key]; if (s) { e.preventDefault(); move(i, keep.win[i] + s); } }; });
  drag(win, (d, [p, q]) => { d = Math.max(-p, Math.min(1 - q, d)); keep.win = [p + d, q + d]; draw(); });
  draw();
  return draw;
}
