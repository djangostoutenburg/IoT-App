import { TYPES, fmt } from './shared/types.js';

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
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  expand: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M4 4l5 5M20 4l-5 5M20 20l-5-5M4 20l5-5"/>',
  menu: '<path d="M4 6h16M4 12h10M4 18h16M20 9l-3 3 3 3"/>',
  down: '<path d="m7 10 5 5 5-5"/>', pin: '<path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.500"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.700-4.700"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5zM3 12.500l9 5 9-5M3 17l9 5 9-5"/>',
  left: '<path d="M19 12H5M11 6l-6 6 6 6"/>', right: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  eye: '<path d="M2 12s3.500-6 10-6 10 6 10 6-3.500 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.500"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4l2-2M20 20v-5h-5"/>',
  target: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>', clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  calendar: '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/>', copy: '<path d="M8 8h12v12H8zM4 16V4h12"/>',
  chart: '<path d="M4 20V4M4 20h16M8.500 16v-5M13 16V7M17.500 16v-7"/>',
  back: '<path d="m15 5-7 7 7 7"/>', next: '<path d="m9 5 7 7-7 7"/>', check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>', home: '<path d="M4 11 12 4l8 7v9h-5.500v-5.500h-5V20H4z"/>', phone: '<path d="M7 3h10v18H7zM11 18h2"/>',
  let: '<path d="M12 4 2.500 20h19zM12 10v4.500M12 17.300v.01"/>', foto: '<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.500"/>', print: '<path d="M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z"/>',
  qr: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2M20 14v2M14 20h2M18 18h2v2"/>', mensen: '<circle cx="12" cy="8" r="3.500"/><path d="M5 20c0-4 3-6.500 7-6.500s7 2.500 7 6.500"/>', accu: '<path d="M3 8h15v8H3zM21 11v2M6 11v2M9 11v2"/>',
  dots: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.500"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="m6 6 12 12M18 6 6 18"/>',
};
// Gevulde symbolen voor menu en tabbladen
const F = {
  grid: '<path d="M3 3h5v5H3zM9.500 3h5v5h-5zM16 3h5v5h-5zM3 9.500h5v5H3zM9.500 9.500h5v5h-5zM16 9.500h5v5h-5zM3 16h5v5H3zM9.500 16h5v5h-5zM16 16h5v5h-5z"/>',
  bell: '<path d="M12 2a6.500 6.500 0 0 0-6.500 6.500V14L3 17.500V19h18v-1.500L18.500 14V8.500A6.500 6.500 0 0 0 12 2zM9.500 20h5a2.500 2.500 0 0 1-5 0z"/>',
  folder: '<path d="M2.500 4.500h7l2 2.500h10v12.500h-19z"/>', folderopen: '<path d="M2.500 4.500h7l2 2.500h8v2.500H6L2.500 17zM6.800 11H23l-3 8.500H3.500z"/>',
  lock: '<path fill-rule="evenodd" d="M7 10V7.500a5 5 0 0 1 10 0V10h2v11H5V10zm2 0h6V7.500a3 3 0 0 0-6 0z"/>',
  kompas: '<path d="m12 3 4 9H8z" fill="currentColor"/><path d="m12 21-4-9h8z" fill="#c3ccc6" stroke="#c3ccc6"/>', volume: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11"/>', stil: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5"/>',
  nav: '<path d="M21 3 3 11l7.500 2.500L13 21z"/>', caret: '<path d="M6 9h12l-6 7z"/>',
};
export const icon = (n, size = 20) => new Html(F[n] ? `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${F[n]}</svg>` : `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`);

export const STATUS = { crit: 'Vol', warn: 'Bijna vol', new: 'Leert nog', ok: 'In orde' };
const ANDERS = { crit: 'Dringend', warn: 'Let op', offline: 'Geen signaal', new: 'Nog geen meting', ok: 'In orde' };
export const statusNaam = (s, type = 'bin') => (type === 'bin' && STATUS[s]) || ANDERS[s];
export const badge = (s, type) => html`<span class="badge ${s}">${statusNaam(s, type)}</span>`;
/** De stand zoals mensen hem lezen. Een schatting staat er als schatting. */
export const stand = d => d.value === undefined ? '' : d.gemeld || (d.ingevuld && d.value === 100) ? 'Vol' : d.geschat ? d.value < 2.5 ? 'Leeg' : `± ${Math.round(d.value / 5) * 5}%` : fmt(TYPES[d.type].primary, d.value);
/** Waar die stand vandaan komt. */
export const herkomst = d => d.gemeld ? `Gemeld als vol, ${ago(d.gemeld)}` : d.value === undefined ? d.type !== 'bin' ? 'Nog geen meting' : d.geleegd ? `Leert nog: ${d.nodig} keer legen te gaan` : 'Nog niet geleegd' : d.geschat ? d.per_dag == null ? `${d.ingevuld ? `Ingevuld ${ago(d.ingevuld)}` : `Geleegd ${ago(d.geleegd)}`}. Voorspelt na nog ${d.nodig} keer legen` : d.ingevuld ? `Geschat, ingevuld ${ago(d.ingevuld)}` : `Geschat, geleegd ${ago(d.geleegd)}` : `Gemeten ${ago(d.last_seen)}`;
/** Een prullenbak die vol loopt. */
export const bak = (v, status, cls = '') => {
  const y = 44 - Math.max(0, Math.min(100, v ?? 0)) * .33;
  return raw(`<svg class="bak ${status} ${cls}" viewBox="0 0 40 48" aria-hidden="true"><path class="wand" d="M6 11h28l-2.600 31a3 3 0 0 1-3 2.700H11.600a3 3 0 0 1-3-2.700z"/>
    <rect class="peil" x="5" y="${y.toFixed(1)}" width="30" height="${(44.6 - y).toFixed(1)}"/><path class="buiten" fill-rule="evenodd" d="M0 0h40v48H0zM6 11l2.600 31a3 3 0 0 0 3 2.700h16.800a3 3 0 0 0 3-2.700L34 11z"/>
    <path class="rand" d="M6 11h28l-2.600 31a3 3 0 0 1-3 2.700H11.600a3 3 0 0 1-3-2.700z"/><path class="deksel" d="M4 5.500h32a1.500 1.500 0 0 1 1.500 1.500v2.500h-35V7A1.500 1.500 0 0 1 4 5.500zM15 2.500h10v3H15z"/></svg>`);
};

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
