import { TYPES, METRICS, fmt } from './shared/types.js';

class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const part = v => v == null || v === false ? '' : Array.isArray(v) ? v.map(part).join('') : v instanceof Html ? v.s : esc(v);
/** Sjabloon dat alle ingevoegde waarden ontsnapt, behalve andere html`…`-stukken. */
export const html = (s, ...v) => new Html(s.reduce((o, t, i) => o + part(v[i - 1]) + t));
export const put = (el, h) => { el.innerHTML = part(h); return el; };
export const raw = s => new Html(s);
/** Vernieuwt alleen bij verschil en houdt de toetsenbordfocus en schuifstand vast. */
export function renew(el, h) {
  const s = part(h); if (el.shown === s) return;
  const f = el.contains(document.activeElement) && document.activeElement.dataset, x = el.scrollLeft;
  el.innerHTML = el.shown = s; el.scrollLeft = x;
  if (f?.act) [...el.querySelectorAll('[data-act]')].find(e => e.dataset.act === f.act && e.dataset.id === f.id && e.dataset.v === f.v)?.focus({ preventScroll: true });
}
export const $ = (s, el = document) => el.querySelector(s);

const P = {
  bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
  tree: '<path d="M12 21v-9M12 15l4-3M12 3a5.5 5.5 0 0 1 5 7.500A4 4 0 0 1 15 17H9a4 4 0 0 1-2-6.500A5.500 5.500 0 0 1 12 3z"/>',
  climate: '<path d="M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0zM12 9v8"/>',
  air: '<path d="M3 9h11a3 3 0 1 0-3-3M3 13h15a3 3 0 1 1-3 3M3 17h7a2 2 0 1 1-2 2"/>',
  water: '<path d="M12 3s6 6.500 6 11a6 6 0 0 1-12 0c0-4.500 6-11 6-11zM9 15a3 3 0 0 0 3 3"/>',
  energy: '<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>',
  map: '<path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>',
  list: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  route: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>',
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  expand: '<path d="M14 4h6v6M20 4l-6 6M10 20H4v-6M4 20l6-6"/>',
  menu: '<path d="M4 6h16M4 12h10M4 18h16M20 9l-3 3 3 3"/>',
  down: '<path d="m7 10 5 5 5-5"/>', pin: '<path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.500"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.700-4.700"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="m6 6 12 12M18 6 6 18"/>',
};
export const icon = (n, size = 20) => new Html(`<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`);

export const STATUS = { crit: 'Kritiek', warn: 'Let op', offline: 'Geen signaal', new: 'Wacht op meting', ok: 'In orde' };
export const badge = s => html`<span class="badge ${s}">${STATUS[s]}</span>`;

export const share = (type, v) => { const [a, b] = TYPES[type].scale; return Math.max(0, Math.min(1, ((v ?? a) - a) / (b - a))); };
export const mini = d => html`<span class="mini ${d.status}"><i style="height:${share(d.type, d.value) * 100}%"></i></span>`;

const units = [[864e5, 'dag', 'dagen'], [3600e3, 'uur', 'uur'], [60e3, 'min', 'min']];
const span = ms => { for (const [u, one, many] of units) if (ms >= u) { const n = Math.round(ms / u); return `${n} ${n === 1 ? one : many}`; } return 'minder dan een minuut'; };
export const ago = ts => ts ? (Date.now() - ts < 60e3 ? 'zojuist' : span(Date.now() - ts) + ' geleden') : 'nog nooit';
export const until = ts => ts <= Date.now() ? 'nu' : 'over ' + span(ts - Date.now());
export const when = ts => new Date(ts).toLocaleString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const nl = (n, d = 0) => n.toLocaleString('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d });

let timer;
export function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(timer); timer = setTimeout(() => t.classList.remove('on'), 4000);
}

/** Lijngrafiek met één as, aanwijslijn en uitleesvak. limits: [{value, label}] */
export function lineChart(el, points, { metric, height = 180, limits = [], span: long = false }) {
  if (points.length < 2) return put(el, html`<p class="empty">Nog te weinig metingen voor een grafiek.</p>`);
  const W = Math.max(130, el.clientWidth), H = height, L = 38, R = 14, T = 12, B = 24, m = METRICS[metric];
  let lo = Math.min(...points.map(p => p.value)), hi = Math.max(...points.map(p => p.value));
  const near = limits.filter(l => l.value <= hi + (hi - lo + 1) && l.value >= lo - (hi - lo + 1));
  for (const l of near) { lo = Math.min(lo, l.value); hi = Math.max(hi, l.value); }
  const raw = (hi - lo || 1) / 3, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].find(s => s * mag >= raw) * mag;
  lo = Math.floor(lo / step) * step; hi = Math.ceil((hi + 1e-9) / step) * step;
  const t0 = points[0].ts, t1 = points.at(-1).ts;
  const x = t => L + (t - t0) / (t1 - t0) * (W - L - R), y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.ts).toFixed(1)} ${y(p.value).toFixed(1)}`).join('');
  const ticks = []; for (let v = lo; v <= hi + step / 2; v += step) ticks.push(v);
  const n = W > 420 ? 4 : W > 190 ? 2 : 1, times = Array.from({ length: n + 1 }, (_, i) => t0 + (t1 - t0) * i / n);
  const tl = t => new Date(t).toLocaleString('nl-NL', long ? { day: 'numeric', month: 'short' } : { hour: '2-digit', minute: '2-digit' });
  const end = points.at(-1);
  el.innerHTML = `<svg width="${W}" height="${H}" class="chart" role="img" aria-label="${esc(m.label)}, laatste waarde ${esc(fmt(metric, end.value))}">
    ${ticks.map(v => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${nl(v, step < 1 ? 1 : 0)}</text>`).join('')}
    ${times.map((t, i) => `<text x="${x(t)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === n ? 'end' : 'middle'}">${esc(tl(t))}</text>`).join('')}
    <path class="area" d="${path}L${x(t1)} ${H - B}L${L} ${H - B}Z"/>
    ${near.map(l => `<line class="limit" x1="${L}" x2="${W - R}" y1="${y(l.value)}" y2="${y(l.value)}"/><text class="limitlabel" x="${W - R}" y="${y(l.value) - 5}" text-anchor="end">${esc(l.label)}</text>`).join('')}
    <path class="line" d="${path}"/><circle class="dot" cx="${x(end.ts)}" cy="${y(end.value)}" r="4.500"/>
    <g class="cross" visibility="hidden"><line y1="${T}" y2="${H - B}"/><circle class="dot" r="4.500"/></g></svg><div class="tip" hidden></div>`;
  const svg = $('svg', el), cross = $('.cross', el), tip = $('.tip', el);
  svg.onpointermove = e => {
    const t = t0 + (e.clientX - svg.getBoundingClientRect().left - L) / (W - L - R) * (t1 - t0);
    const p = points.reduce((a, b) => Math.abs(b.ts - t) < Math.abs(a.ts - t) ? b : a), px = x(p.ts);
    cross.setAttribute('visibility', 'visible');
    $('line', cross).setAttribute('x1', px); $('line', cross).setAttribute('x2', px);
    $('circle', cross).setAttribute('cx', px); $('circle', cross).setAttribute('cy', y(p.value));
    put(tip, html`<b>${fmt(metric, p.value)}</b> ${when(p.ts)}`); tip.hidden = false;
    tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, px - tip.offsetWidth / 2)) + 'px';
  };
  svg.onpointerleave = () => { cross.setAttribute('visibility', 'hidden'); tip.hidden = true; };
}
