import { TYPES, METRICS, fmt, violates } from './shared/types.js';
import { html, raw, icon } from './ui.js';

const RANGE = { temperature: [-10, 40], humidity: [0, 100], battery: [0, 100], co2: [400, 2000], noise: [30, 110] };
/** Schaal van een meter; schuift op als de waarde er buiten valt. */
export function scaleOf(type, metric, v) {
  let [lo, hi] = metric === TYPES[type].primary ? TYPES[type].scale : RANGE[metric] ?? [0, 100];
  if (v !== undefined) { while (v < lo) lo -= hi - lo; while (v > hi) hi += hi - lo; }
  return [lo, hi];
}
/** Deelt de schaal op in stukken: ok, warn of crit volgens de meldingsgrenzen. */
function zones(lo, hi, rules) {
  const cut = [...new Set([lo, ...rules.map(r => r.value).filter(v => v > lo && v < hi), hi])].sort((a, b) => a - b);
  return cut.slice(1).map((b, i) => { const a = cut[i], m = (a + b) / 2, hit = rules.filter(r => violates(r, m));
    return { a, b, s: hit.some(r => r.severity === 'crit') ? 'crit' : hit.length ? 'warn' : rules.length ? 'ok' : 'none' }; });
}
const label = v => Math.round(v).toLocaleString('nl-NL');
const point = (r, deg) => { const t = deg * Math.PI / 180; return [150 + r * Math.sin(t), 150 - r * Math.cos(t)]; };
const ring = (r1, r2, a, b) => {
  const big = b - a > 180 ? 1 : 0, p = [point(r2, a), point(r2, b), point(r1, b), point(r1, a)].map(q => q.map(n => n.toFixed(1)).join(' '));
  return `M${p[0]}A${r2} ${r2} 0 ${big} 1 ${p[1]}L${p[2]}A${r1} ${r1} 0 ${big} 0 ${p[3]}Z`;
};

const TIME = { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' };
const stamp = ts => typeof ts === 'string' ? ts : ts ? new Date(ts).toLocaleString('nl-NL', TIME) : '';
const bare = (m, v) => v === undefined ? '–' : v.toLocaleString('nl-NL', { minimumFractionDigits: METRICS[m].digits, maximumFractionDigits: METRICS[m].digits });

function dial(type, metric, v, rules, ts) {
  const [lo, hi] = scaleOf(type, metric, v), A = 142, at = x => -A + (x - lo) / (hi - lo) * 2 * A, n = 10;
  const arcs = zones(lo, hi, rules).map(z => `<path class="z ${z.s}" d="${ring(118, 142, at(z.a), at(z.b))}"/>`).join('');
  const line = (c, d, r1, r2) => { const [a, b] = point(r1, d), [x, y] = point(r2, d); return `<line class="${c}" x1="${a}" y1="${b}" x2="${x}" y2="${y}"/>`; };
  const ticks = Array.from({ length: n * 5 + 1 }, (_, i) => {
    const x = lo + (hi - lo) * i / n / 5, d = at(x); if (i % 5) return line('fine', d, 134, 143);
    const [tx, ty] = point(99, d); return `${line('cut', d, 117, 143)}<text x="${tx}" y="${ty + 4}" text-anchor="middle">${label(x)}</text>`; }).join('');
  const needle = v === undefined ? '' : `<path class="needle" transform="rotate(${at(v)} 150 150)" d="M150 68 157.500 154 150 166 142.500 154z"/>`;
  return raw(`<svg class="dial" viewBox="0 0 300 282" role="img" aria-label="${METRICS[metric].label} ${fmt(metric, v)}">${arcs}${ticks}${needle}
    <text class="val" x="150" y="204" text-anchor="middle">${bare(metric, v)}<tspan class="unit"> ${METRICS[metric].unit}</tspan></text><text class="stamp" x="150" y="224" text-anchor="middle">${stamp(ts)}</text></svg>`);
}

function thermo(type, metric, v, rules, ts) {
  const [lo, hi] = scaleOf(type, metric, v), T = 58, B = 338, y = x => B - (x - lo) / (hi - lo) * (B - T), n = 10, all = zones(lo, hi, rules);
  const z = all.map(q => `<rect class="z ${q.s === 'none' ? 'ok' : q.s}" x="178" y="${y(q.b)}" width="9" height="${y(q.a) - y(q.b)}"/>`).join('');
  const ticks = Array.from({ length: n + 1 }, (_, i) => { const x = lo + (hi - lo) * i / n; return `<line class="tick" x1="187" x2="193" y1="${y(x)}" y2="${y(x)}"/><text x="198" y="${y(x) + 5}">${label(x)}</text>`; }).join('');
  const s = all.find(q => v >= q.a && v <= q.b)?.s ?? 'none', txt = fmt(metric, v), h = v === undefined ? 0 : y(v);
  const flag = v === undefined ? '' : `<line class="dash" x1="152" x2="178" y1="${h}" y2="${h}"/><line class="reach ${s}" x1="172" x2="256" y1="${h}" y2="${h}"/><rect class="pill ${s}" x="252" y="${h - 11}" width="62" height="22" rx="11"/><text class="pilltext ${s}" x="283" y="${h + 4.500}" text-anchor="middle">${txt}</text>
    <rect class="flag ${s}" x="0" y="${h - 23}" width="153" height="46" rx="23"/><text class="flagtext ${s}" x="16" y="${h - 4}">${txt}</text><text class="flagtext ${s}" x="16" y="${h + 13}">${stamp(ts)}</text>`;
  return raw(`<svg class="dial thermo" viewBox="0 0 318 404" role="img" aria-label="${METRICS[metric].label} ${txt}"><rect class="tube" x="143" y="4" width="94" height="394" rx="47"/>${z}<line class="axisline" x1="187" x2="187" y1="${T}" y2="${B}"/>${ticks}<text class="val" x="187" y="366" text-anchor="middle">${METRICS[metric].unit}</text>${flag}</svg>`);
}
export const meter = (type, metric, v, rules, ts) => (metric === 'temperature' ? thermo : dial)(type, metric, v, rules, ts);

/** Kader om een onderdeel. Het slotje opent de bewerkstand: verplaatsen en verbergen. */
export const widget = (id, title, body, cls = '', tools = '') => html`<section class="widget ${cls}" id="w-${id}" data-w="${id}"><header><h2>${title}</h2>${tools}
  <span class="editing"><button class="iconbtn" data-act="shift" data-v="-1" aria-label="${title} naar voren">${icon('left', 18)}</button><button class="iconbtn" data-act="shift" data-v="1" aria-label="${title} naar achteren">${icon('right', 18)}</button><button class="iconbtn" data-act="hide" aria-label="${title} verbergen">${icon('x', 18)}</button></span>
  <button class="iconbtn" data-act="max" aria-label="${title} vergroten">${icon('expand', 18)}</button><button class="iconbtn lock" data-act="edit" aria-label="Indeling aanpassen">${icon('lock', 17)}</button></header><div class="body" id="b-${id}">${body}</div></section>`;
