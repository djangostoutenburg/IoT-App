import { TYPES, METRICS, fmt, violates } from './shared/types.js';
import { html, raw, icon } from './ui.js';

const RANGE = { temperature: [-10, 40], humidity: [0, 100], battery: [0, 100], co2: [400, 2000], noise: [30, 110] };
/** Schaal van een meter; schuift op als de waarde er buiten valt. */
export function scaleOf(type, metric, v) {
  let [lo, hi] = metric === TYPES[type].primary ? TYPES[type].scale : RANGE[metric] ?? [0, 100];
  const step = (hi - lo) / 5;
  if (v !== undefined) { while (v < lo) lo -= step; while (v > hi) hi += step; }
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

export function dial(type, metric, v, rules) {
  const [lo, hi] = scaleOf(type, metric, v), A = 135, at = x => -A + (x - lo) / (hi - lo) * 2 * A, n = 10;
  const arcs = zones(lo, hi, rules).map(z => `<path class="z ${z.s}" d="${ring(116, 140, at(z.a), at(z.b))}"/>`).join('');
  const ticks = Array.from({ length: n + 1 }, (_, i) => { const x = lo + (hi - lo) * i / n, d = at(x), [tx, ty] = point(97, d), [a, b] = point(116, d), [c, e] = point(140, d);
    return `<line class="cut" x1="${a}" y1="${b}" x2="${c}" y2="${e}"/><text x="${tx}" y="${ty + 5}" text-anchor="middle">${label(x)}</text>`; }).join('');
  const needle = v === undefined ? '' : `<path class="needle" transform="rotate(${at(v)} 150 150)" d="M150 66 157 150a7 7 0 0 1-14 0z"/>`;
  return raw(`<svg class="dial" viewBox="0 0 300 268" role="img" aria-label="${METRICS[metric].label} ${fmt(metric, v)}">${arcs}${ticks}${needle}
    <text class="val" x="150" y="215" text-anchor="middle">${fmt(metric, v)}</text></svg>`);
}

export function thermo(type, metric, v, rules) {
  const [lo, hi] = scaleOf(type, metric, v), T = 34, B = 236, y = x => B - (x - lo) / (hi - lo) * (B - T), n = 10;
  const z = zones(lo, hi, rules).map(q => `<rect class="z ${q.s}" x="137" y="${y(q.b)}" width="9" height="${y(q.a) - y(q.b)}"/>`).join('');
  const ticks = Array.from({ length: n + 1 }, (_, i) => { const x = lo + (hi - lo) * i / n; return `<line class="tick" x1="146" x2="153" y1="${y(x)}" y2="${y(x)}"/><text x="159" y="${y(x) + 5}">${label(x)}</text>`; }).join('');
  const s = zones(lo, hi, rules).find(q => v >= q.a && v <= q.b)?.s ?? 'none', txt = fmt(metric, v);
  const flag = v === undefined ? '' : `<line class="flagline" x1="104" x2="146" y1="${y(v)}" y2="${y(v)}"/><rect class="flag ${s}" x="14" y="${y(v) - 17}" width="92" height="34" rx="17"/><text class="flagtext ${s}" x="60" y="${y(v) + 7}" text-anchor="middle">${txt}</text>`;
  return raw(`<svg class="dial" viewBox="8 0 210 268" role="img" aria-label="${METRICS[metric].label} ${txt}"><rect class="tube" x="116" y="6" width="82" height="256" rx="41"/>${z}${ticks}${flag}</svg>`);
}
export const meter = (type, metric, v, rules) => (metric === 'temperature' ? thermo : dial)(type, metric, v, rules);

/** Taartdiagram. parts: [{key, label, n, color}] */
export function pie(parts, act) {
  const total = parts.reduce((s, p) => s + p.n, 0);
  if (!total) return html`<p class="empty">Nog geen apparaten.</p>`;
  let a = 0;
  const slices = parts.filter(p => p.n).map(p => {
    const b = a + p.n / total * 360, m = (a + b) / 2, share = p.n / total, [tx, ty] = point(88, m);
    const d = share > 0.999 ? 'M150 14a136 136 0 1 1-.01 0Z' : `M150 150L${point(136, a).join(' ')}A136 136 0 ${b - a > 180 ? 1 : 0} 1 ${point(136, b).join(' ')}Z`;
    a = b;
    return `<g><title>${p.label}: ${p.n} van ${total}</title><path d="${d}" style="fill:${p.color}"/>${share >= 0.08 ? `<text x="${share > 0.999 ? 150 : tx}" y="${(share > 0.999 ? 150 : ty) + 8}" text-anchor="middle" style="fill:${p.ink ?? '#fff'}">${Math.round(share * 100)}%</text>` : ''}</g>`;
  }).join('');
  return html`<div class="pie">${raw(`<svg viewBox="0 0 300 300" role="img" aria-label="${parts.filter(p => p.n).map(p => `${p.label} ${p.n}`).join(', ')}">${slices}</svg>`)}
    <ul>${parts.filter(p => p.n).map(p => html`<li><button data-act="${act}" data-v="${p.key}"><i style="background:${p.color}"></i>${p.label}<b>${p.n}</b></button></li>`)}</ul></div>`;
}
export const widget = (id, title, body, cls = '', tools = '') => html`<section class="widget ${cls}" id="w-${id}"><header><h2>${title}</h2>${tools}<button class="iconbtn" data-act="max" aria-label="${title} vergroten">${icon('expand', 18)}</button></header><div class="body" id="b-${id}">${body}</div></section>`;
