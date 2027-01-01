import { TAKEN, TYPES, fmt, heeftCode } from './shared/types.js';
import { STAAT, primair } from './shared/beurt.js';
import { NIVEAU, beheerNaam, maatTekst, vinkNamen } from './shared/kenmerk.js';
import { dagVan, tussenDagen } from './shared/plan.js';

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
  // Het algemene symbool: een boom, een lantaarn en een bank op straat.
  asset: '<path d="M7.500 21v-7M7.500 3.500a4.500 4.500 0 0 1 3.700 7A3.500 3.500 0 0 1 9 14H6a3.500 3.500 0 0 1-2.200-3.500 4.500 4.500 0 0 1 3.700-7zM13 16h8.500M14 16v5M20.500 16v5M13.500 12.500h7.500M3 21h18.500"/>',
  container: '<path d="M8 13V5.500A1.500 1.500 0 0 1 9.500 4h5A1.500 1.500 0 0 1 16 5.500V13M10.500 7.500h3M3 13h18M5 13v7h14v-7M9 16.500h6"/>',
  hond: '<path d="M6 21v-9M18 21v-7M6 12 3.500 9.500 5 5l2.500-1.500L9 5.500h2.500V8L9 9l1 3h8l2.500-3M6 16h12"/>',
  plantvak: '<path d="M3 20h18M12 20v-9M12 14c-4 0-5.500-2-5.500-5C10 9 12 11 12 14zM12 11c0-4 2-6 5.500-6 0 4-2 6-5.500 6zM5.500 20v-4M18.500 20v-5"/>',
  haag: '<path d="M3 20V9a3 3 0 0 1 5-2 3.500 3.500 0 0 1 6 0 3.500 3.500 0 0 1 7 2v11zM8 11v.01M13 10v.01M17 13v.01M10 15v.01M6 16v.01M15 17v.01" />',
  gras: '<path d="M2.500 20h19M6 20c0-5-1-8-3-10M6 20c0-4 .500-6 2-8M12 20c0-7-1-11-3-14M12 20c0-6 .700-9 3-12M18 20c0-4-.500-7-2-9M18 20c0-4 1-7 3-9"/>',
  bloembak: '<path d="M5 14h14l-1.500 7h-11zM12 14V9M8 14v-2.500M16 14v-2.500"/><circle cx="12" cy="6" r="2.500"/><circle cx="7" cy="9.500" r="1.800"/><circle cx="17" cy="9.500" r="1.800"/>',
  speeltoestel: '<path d="M4 21V5M9 21V5M4 8.500h5M4 12.500h5M4 16.500h5M9 8c6 0 5 10.500 12 10.500M9 12c4 0 4 9 12 9"/>',
  zandbak: '<path d="M3 20V13h18v7zM6 13c2-4 7-4 9 0M15 9l4-6M17.500 2l3 2M3 16.500h18"/>',
  sport: '<path d="M4 21V4M20 21V4M4 6h16M9 6v5M15 6v5M7.500 11h3M13.500 11h3"/>',
  veld: '<path d="M3 5h18v14H3zM12 5v14M3 9.500h3v5H3M21 9.500h-3v5h3"/><circle cx="12" cy="12" r="2.500"/>',
  bank: '<path d="M3 14h18M4.500 6.500h15M4.500 10h15M6 6.500V14M18 6.500V14M5.500 14v6M18.500 14v6"/>',
  picknick: '<path d="M5 7h14M9 7 6 20M15 7l3 13M2.500 13.500h19"/>',
  fontein: '<path d="M5 21h9M9.500 21V8M9.500 8H13a3 3 0 0 1 3 3M6.500 8h3M9.500 5v3M16 14v.01M16 17v.01M16 20v.01"/>',
  toilet: '<circle cx="7" cy="4.500" r="1.800"/><circle cx="17" cy="4.500" r="1.800"/><path d="M5 9h4v6H5zM6 15v6M8 15v6M17 9l-2.500 7h5zM16 16v5M18 16v5M12 3v18"/>',
  kunst: '<path d="M7 21h10v-3.500H7zM9.500 17.500c-1-4 5.500-4.500 4.500-9.500M14.500 17.500c1-4-5.500-4.500-4.500-9.500"/><circle cx="12" cy="5.300" r="2.500"/>',
  info: '<path d="M4 4h16v11H4zM7 15v6M17 15v6M12 7v.01M12 9.500V12"/>',
  licht: '<path d="M7 21V6a3 3 0 0 1 3-3h5M4.500 21h5M13 3h6l1 4h-8zM14 10l-1 2.500M18 10l1 2.500M16 10v3"/>',
  verkeersbord: '<circle cx="12" cy="8" r="5.500"/><path d="M12 13.500V21M9 8h6M9.500 21h5"/>',
  verkeerslicht: '<path d="M8 3h8v14H8zM12 17v4M12 6v.01M12 10v.01M12 14v.01" /><circle cx="12" cy="6" r="1"/><circle cx="12" cy="10" r="1"/><circle cx="12" cy="14" r="1"/>',
  paal: '<path d="M9 21V6a3 3 0 0 1 6 0v15zM9 9h6M9 12.500h6M5 21h14"/>',
  hek: '<path d="M5 21V6l2-2 2 2v15zM15 21V6l2-2 2 2v15zM2.500 10H5M9 10h6M19 10h2.500M2.500 16H5M9 16h6M19 16h2.500"/>',
  fiets: '<circle cx="6" cy="16" r="3.500"/><circle cx="18" cy="16" r="3.500"/><path d="M6 16 9.500 9h6L18 16M9.500 9l3 7H6M12.500 16l3-7M8 7h3M15.500 9 15 6h2.500"/>',
  abri: '<path d="M2.500 6 4 4h17v2.500H2.500zM5 6.500V21M15 6.500V21M5 16h7M7 16v3M11 16v3M20 6.500V21M18.500 9.500h3v4h-3z"/>',
  laadpaal: '<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M2.500 21h13M9.500 7 7.500 11h3l-2 4M14 12h2a1.500 1.500 0 0 1 1.500 1.500V17a1.500 1.500 0 0 0 3 0V9.500L18 7"/>',
  pad: '<path d="M8 3 3 21M16 3l5 18M12 4v3M12 10.500v3M12 17v3.500"/>',
  strooi: '<path d="M3 10h18l-1.500 11h-15zM3 10l2-4h14l2 4M12 13.500v5M9.800 14.800l4.400 2.400M14.200 14.800l-4.400 2.400"/>',
  put: '<path d="M4 4h16v16H4zM8 8v8M12 8v8M16 8v8"/>',
  brug: '<path d="M2 14h20M4 14V8M20 14V8M4 8c4 5 12 5 16 0M8 14v-3M12 14v-2.300M16 14v-3M6 14v5M18 14v5M9 19c1-1.500 2-1.500 3 0s2 1.500 3 0"/>',
  vijver: '<path d="M3 13c1.500-1.500 3-1.500 4.500 0s3 1.500 4.500 0 3-1.500 4.500 0 3 1.500 4.500 0M3 18c1.500-1.500 3-1.500 4.500 0s3 1.500 4.500 0 3-1.500 4.500 0 3 1.500 4.500 0M14 9c0-4 2-6 6-6 0 4-2 6-6 6zM14 9l3-3"/>',
  brandkraan: '<path d="M8 21V9a4 4 0 0 1 8 0v12M6 21h12M6.500 9h11M12 5V3M8 13H5v3h3M16 13h3v3h-3"/><circle cx="12" cy="14" r="1.500"/>',
  aed: '<path d="M12 20.500C6 16 3 12.500 3 9a4.500 4.500 0 0 1 9-1 4.500 4.500 0 0 1 9 1c0 3.500-3 7-9 11.500zM13 8.500 10.500 12h3L11 15.500"/>',
  overig: '<path d="m12 3 8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/>',
  bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
  tree: '<path d="M12 21v-9M12 15l4-3M12 3a5.5 5.5 0 0 1 5 7.500A4 4 0 0 1 15 17H9a4 4 0 0 1-2-6.500A5.500 5.500 0 0 1 12 3z"/>',
  climate: '<path d="M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0zM12 9v8"/>',
  air: '<path d="M3 9h11a3 3 0 1 0-3-3M3 13h15a3 3 0 1 1-3 3M3 17h7a2 2 0 1 1-2 2"/>',
  water: '<path d="M12 3s6 6.500 6 11a6 6 0 0 1-12 0c0-4.500 6-11 6-11zM9 15a3 3 0 0 0 3 3"/>',
  energy: '<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>',
  map: '<path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>',
  list: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  route: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7"/>',
  monitor: '<rect x="3" y="4.500" width="18" height="12" rx="2"/><path d="M9 20h6M12 16.500V20"/>',
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  expand: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M4 4l5 5M20 4l-5 5M20 20l-5-5M4 20l5-5"/>',
  menu: '<path d="M4 6h16M4 12h10M4 18h16M20 9l-3 3 3 3"/>',
  down: '<path d="m7 10 5 5 5-5"/>', pin: '<path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.500"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.700-4.700"/>',
  filter: '<path d="M4 5h16l-6.500 7.500V19l-3-1.500v-5z"/>',
  klus: '<rect x="5" y="4.500" width="14" height="16" rx="2.500"/><path d="M9 4.500V3h6v1.500M8.500 13l2.500 2.500 4.500-5"/>',
  kaartje: '<rect x="3" y="5.500" width="18" height="13" rx="2.500"/><path d="M3 10h18M7 14.500h4"/>',
  bedrijf: '<path d="M4 21V5l9-2v18M13 9l7 2v10M2.500 21h19M7.500 8h2M7.500 12h2M7.500 16h2M16.500 14h.5M16.500 17.500h.5"/>',
  wis: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>', veeg: '<path d="M19.500 3.500 12.800 10.200"/><path d="M10 8.600l5.400 5.400c-1 3.800-4 6.300-8.900 6.500L3.500 17.500c.2-4.900 2.700-7.900 6.500-8.900z"/><path d="M7 14.500l-2 2M10 16.500l-2 2.500"/>', gebied: '<path d="M6 6.500 17.500 5l1.500 11.500L8 19z"/><circle cx="6" cy="6.500" r="2" fill="currentColor"/><circle cx="17.500" cy="5" r="2" fill="currentColor"/><circle cx="19" cy="16.500" r="2" fill="currentColor"/><circle cx="8" cy="19" r="2" fill="currentColor"/>',
  koppel: '<path d="M10 14a4 4 0 0 0 5.700 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3A4 4 0 0 0 11 18.700l1-1"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5zM3 12.500l9 5 9-5M3 17l9 5 9-5"/>',
  left: '<path d="M19 12H5M11 6l-6 6 6 6"/>', right: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  pauze: '<path d="M8.500 5v14M15.500 5v14"/>', speel: '<path d="M8 5.200v13.600L18.500 12z"/>', vooruit: '<path d="M5 6v12l7.500-6zM12.500 6v12l7.500-6z"/>',
  ticket: '<path d="M12 3a9 9 0 1 0 9 9 9 9 0 0 0-9-9z"/><path d="M12 8.500a3.500 3.500 0 1 0 3.500 3.500A3.500 3.500 0 0 0 12 8.500zM5.600 5.600l3.900 3.900M14.500 14.500l3.900 3.900M18.400 5.600l-3.900 3.900M9.500 14.500l-3.900 3.900"/>',
  postin: '<path d="M3 13l3-8h12l3 8v6H3zM3 13h5l1.500 3h5L16 13h5"/>', postuit: '<path d="M4 14v6h16v-6M12 15V4M7.500 8.500 12 4l4.500 4.500"/>', stuur: '<path d="M21 3 3 10.500l7 3.500 3.500 7zM10 14l5-5"/>', archief: '<path d="M3 4h18v5H3zM5 9v11h14V9M10 13h4"/>', vlag: '<path d="M5 21V4M5 4.500c4-2 7 2 13.500 0L16 9.500l2.500 5C12 16.500 9 12.500 5 14.500"/>',
  pen: '<path d="M4 20l1-4.500L16.500 4 20 7.500 8.500 19zM14 6.500l3.500 3.500"/>', antwoord: '<path d="M10 5 4 11l6 6M4 11h9a7 7 0 0 1 7 7v1"/>', allen: '<path d="M7 6l-5 5 5 5M12 6l-5 5 5 5M7 11h7a7 7 0 0 1 7 7v1"/>', door: '<path d="m14 5 6 6-6 6M20 11h-9a7 7 0 0 0-7 7v1"/>', undo: '<path d="M8 4 4 8l4 4M4 8h10a5.500 5.500 0 0 1 0 11H8"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.500"/><path d="m4 7.500 8 6 8-6"/>', bel: '<path d="M6.500 3.500h3l1.500 4-2 1.500a11 11 0 0 0 6 6l1.500-2 4 1.500v3a2 2 0 0 1-2.200 2A17 17 0 0 1 4.500 5.700a2 2 0 0 1 2-2.200z"/>',
  eye: '<path d="M2 12s3.500-6 10-6 10 6 10 6-3.500 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.500"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4l2-2M20 20v-5h-5"/>',
  target: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>', clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  ster: '<path d="M12 3.500l2.600 5.300 5.900.900-4.250 4.100 1 5.800L12 16.900l-5.250 2.700 1-5.800L3.500 9.700l5.900-.9z"/>', play: '<path d="M7 4.500v15l12-7.500z"/>',
  keur: '<path d="M9 4H5v17h14V4h-4M9 2.500h6V6H9zM8.500 13.500l2.500 2.500 5-5"/>', calendar: '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/>', copy: '<path d="M8 8h12v12H8zM4 16V4h12"/>',
  chart: '<path d="M4 20V4M4 20h16M8.500 16v-5M13 16V7M17.500 16v-7"/>',
  back: '<path d="m15 5-7 7 7 7"/>', next: '<path d="m9 5 7 7-7 7"/>', check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>', home: '<path d="M4 11 12 4l8 7v9h-5.500v-5.500h-5V20H4z"/>', phone: '<path d="M7 3h10v18H7zM11 18h2"/>',
  let: '<path d="M12 4 2.500 20h19zM12 10v4.500M12 17.300v.01"/>', foto: '<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.500"/>', print: '<path d="M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z"/>',
  laag: '<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/>',
  nfc: '<path d="M6 9a6 6 0 0 1 0 6M10.500 6.500a11 11 0 0 1 0 11M15 4a16 16 0 0 1 0 16"/>',
  qr: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2M20 14v2M14 20h2M18 18h2v2"/>', mensen: '<circle cx="12" cy="8" r="3.500"/><path d="M5 20c0-4 3-6.500 7-6.500s7 2.500 7 6.500"/>', accu: '<path d="M3 8h15v8H3zM21 11v2M6 11v2M9 11v2"/>',
  dots: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.500"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="m6 6 12 12M18 6 6 18"/>',
};
// Gevulde symbolen voor menu en tabbladen
const F = {
  bestand: '<path d="M5 2h9l6 6v14H5zM13 3.500V9h5.500z" fill-rule="evenodd"/><path d="M11.200 12h1.600v4l1.600-1.500 1 1.100-3.400 3.200-3.400-3.200 1-1.100 1.600 1.500z" fill="#fff"/>',
  grid: '<path d="M3 3h5v5H3zM9.500 3h5v5h-5zM16 3h5v5h-5zM3 9.500h5v5H3zM9.500 9.500h5v5h-5zM16 9.500h5v5h-5zM3 16h5v5H3zM9.500 16h5v5h-5zM16 16h5v5h-5z"/>',
  bell: '<path d="M12 2a6.500 6.500 0 0 0-6.500 6.500V14L3 17.500V19h18v-1.500L18.500 14V8.500A6.500 6.500 0 0 0 12 2zM9.500 20h5a2.500 2.500 0 0 1-5 0z"/>',
  folder: '<path d="M2.500 4.500h7l2 2.500h10v12.500h-19z"/>', folderopen: '<path d="M2.500 4.500h7l2 2.500h8v2.500H6L2.500 17zM6.800 11H23l-3 8.500H3.500z"/>',
  lock: '<path fill-rule="evenodd" d="M7 10V7.500a5 5 0 0 1 10 0V10h2v11H5V10zm2 0h6V7.500a3 3 0 0 0-6 0z"/>',
  kompas: '<path d="m12 3 4 9H8z" fill="currentColor"/><path d="m12 21-4-9h8z" fill="#c3ccc6" stroke="#c3ccc6"/>', volume: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z"/><path d="M15.500 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>', stil: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z"/><path d="m16 9.500 5 5M21 9.500l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  nav: '<path d="M21 3 3 11l7.500 2.500L13 21z"/>', caret: '<path d="M6 9h12l-6 7z"/>',
};
export const icon = (n, size = 20) => new Html(F[n] ? `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${F[n]}</svg>` : `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`);

export const STATUS = { crit: 'Vol', warn: 'Bijna vol', new: 'Leert nog', ok: 'In orde' };
const ANDERS = { crit: 'Dringend', warn: 'Let op', offline: 'Geen signaal', new: 'Nog geen meting', ok: 'In orde' };
const BEURT = { crit: 'Nu aan de beurt', warn: 'Bijna aan de beurt', new: 'Nieuw', ok: 'In orde' };
/** Voor een lijst met van alles: gelijke namen voor elke soort. */
export const ALGEMEEN = { crit: 'Nu doen', warn: 'Binnenkort', ok: 'In orde', new: 'Nieuw' };
/** d: de asset, of alleen de soort. */
export const statusNaam = (s, d = 'bin') => (d.beurt && BEURT[s]) || ((d.type ?? d) === 'bin' && STATUS[s]) || ANDERS[s];
export const badge = (s, d) => html`<span class="badge ${s}">${statusNaam(s, d)}</span>`;
/** Een termijn in dagen, zoals mensen hem zeggen. */
export const termijn = n => { const [v, een, meer] = n >= 700 || n % 365 === 0 && n ? [n / 365, 'jaar', 'jaar'] : n >= 60 || Math.abs(n - 30) < 2 ? [n / 30.4, 'maand', 'maanden'] : n >= 14 ? [n / 7, 'week', 'weken'] : [n, 'dag', 'dagen'], r = Math.round(v); return `${r} ${r === 1 ? een : meer}`; };
/** Hoe vaak iets moet gebeuren. */
export const elke = n => ({ 1: 'elke dag', 7: 'elke week', 30: 'elke maand', 182: 'elk half jaar', 365: 'elk jaar' })[n] ?? `elke ${termijn(n)}`;
const middernacht = t => new Date(t).setHours(0, 0, 0, 0);
/** Hoeveel dagen tot de volgende beurt; negatief is te laat. */
export const nogDagen = d => Math.round((middernacht(d.eta) - middernacht(Date.now())) / 864e5);
export const taak = d => TAKEN[d.beurt.taak][0];
/** Moet dit binnen zoveel dagen gebeuren? Een bak telt mee als hij (bijna) vol is of morgen vol raakt; een lege bak legen heeft geen zin. */
export const aanBeurt = (d, dagen) => d.plan ? tussenDagen(dagVan(Date.now()), d.plan.dag) <= dagen : d.beurt ? !!d.beurt.dagen && (!d.eta || nogDagen(d) <= dagen) : d.type === 'bin' && (d.status === 'crit' || d.status === 'warn' || !!d.eta && nogDagen(d) <= Math.min(1, dagen));
/** Wat je over een asset hebt vastgelegd, als [naam, waarde]. */
export function feiten(d) {
  const c = d.config, t = TYPES[d.type], b = d.beurt;
  return [['Soort', t.label], ...(b ? [['Taak', b.dagen ? `${taak(d)}, ${elke(b.dagen)}` : taak(d)], ['Laatste keer', b.vorige ? ago(b.vorige) : 'nog niet'], ['Volgende keer', d.eta && new Date(d.eta).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })]] : []), ['Gepland op', d.plan && new Date(d.plan.dag + 'T12:00').toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'long' }) + (d.plan.voor_naam ? `, ${d.plan.voor_naam}` : '')],
    ['Soort beheer', beheerNaam(d.type, c)], ['Kwaliteit', NIVEAU[c.niveau]], ['Let op', vinkNamen(d.type, c).join(', ')], ['Uitvoerder', c.uitvoerder], ['Bestek', c.bestek], ['Maat', maatTekst(c.vorm)], ['Staat', STAAT[c.staat]], ['Nummer', c.nummer], [t.merk ?? 'Merk of type', c.merk], [t.groep === 'groen' ? 'Geplant in' : 'Geplaatst in', c.jaar], ['Notitie', c.notitie], ['NFC-tag', heeftCode(d.type) && d.nfc && 'Gekoppeld'], ['Samengevoegd', c.bgt?.includes(' ') && `${c.bgt.split(' ').length} delen uit de BGT`], ['QR-code', heeftCode(d.type) && d.blok && 'Geblokkeerd']].filter(x => x[1]);
}
const beurtStand = d => { if (!d.eta) return ''; const n = nogDagen(d); return n < 0 ? `${termijn(-n)} te laat` : n === 0 ? 'Vandaag' : n === 1 ? 'Morgen' : termijn(n); };
const beurtHerkomst = d => d.beurt.taak === 'geen' ? (d.beurt.vorige ? `Laatst bezocht ${ago(d.beurt.vorige)}` : 'Alleen bijhouden') : `${taak(d)}, ${d.beurt.vorige ? `laatst ${ago(d.beurt.vorige)}` : 'nog niet gedaan'}`;
/** De stand zoals mensen hem lezen. Een schatting staat er als schatting. */
export const stand = d => d.beurt ? beurtStand(d) : d.value === undefined ? '' : d.gemeld || (d.ingevuld && d.value === 100) ? 'Vol' : d.geschat ? d.value < 2.5 ? 'Leeg' : `± ${Math.round(d.value / 5) * 5}%` : fmt(TYPES[d.type].primary, d.value);
/** Dezelfde stand voor op het scherm: het teken ± en % klein, zodat het getal eruit springt. kaal: zonder ±, als er al bij staat dat het geschat is. */
export const cijfer = (d, kaal) => { const m = !d.beurt && /^(± )?(\d+)%$/.exec(stand(d)); return m ? html`<bdi class="cijfer">${m[1] && !kaal && html`<em class="ca">±</em>`}${m[2]}<em>%</em></bdi>` : stand(d); };
/** In één woord waar de stand vandaan komt. */
export const bron = d => d.beurt || d.value === undefined ? '' : d.gemeld ? 'gemeld' : !d.geschat ? 'gemeten' : d.per_dag != null ? 'geschat' : d.ingevuld ? 'ingevuld' : 'geleegd';
/** Waar die stand vandaan komt. */
export const herkomst = d => d.beurt ? beurtHerkomst(d) : d.gemeld ? `Gemeld als vol, ${ago(d.gemeld)}` : d.value === undefined ? d.type !== 'bin' ? 'Nog geen meting' : d.geleegd ? `Leert nog: ${d.nodig} keer legen te gaan` : 'Nog niet geleegd' : d.geschat ? d.per_dag == null ? `${d.ingevuld ? `Ingevuld ${ago(d.ingevuld)}` : `Geleegd ${ago(d.geleegd)}`}. Voorspelt na nog ${d.nodig} keer legen` : d.ingevuld ? `Geschat, ingevuld ${ago(d.ingevuld)}` : `Geschat, geleegd ${ago(d.geleegd)}` : `Gemeten ${ago(d.last_seen)}`;
/** Een prullenbak die vol loopt. */
export const bak = (v, status, cls = '') => {
  const y = 44 - Math.max(0, Math.min(100, v ?? 0)) * .33;
  return raw(`<svg class="bak ${status} ${cls}" viewBox="0 0 40 48" aria-hidden="true"><path class="wand" d="M6 11h28l-2.600 31a3 3 0 0 1-3 2.700H11.600a3 3 0 0 1-3-2.700z"/>
    <rect class="peil" x="5" y="${y.toFixed(1)}" width="30" height="${(44.6 - y).toFixed(1)}"/><path class="buiten" fill-rule="evenodd" d="M0 0h40v48H0zM6 11l2.600 31a3 3 0 0 0 3 2.700h16.800a3 3 0 0 0 3-2.700L34 11z"/>
    <path class="rand" d="M6 11h28l-2.600 31a3 3 0 0 1-3 2.700H11.600a3 3 0 0 1-3-2.700z"/><path class="deksel" d="M4 5.500h32a1.500 1.500 0 0 1 1.500 1.500v2.500h-35V7A1.500 1.500 0 0 1 4 5.500zM15 2.500h10v3H15z"/></svg>`);
};

export const share = d => { const [a, b] = d.beurt ? [0, 100] : TYPES[d.type].scale; return Math.max(0, Math.min(1, ((d.value ?? a) - a) / (b - a))); };
/** De meetwaarde van deze asset in tekst. */
export const waarde = d => fmt(primair(d), d.value);
export const mini = d => html`<span class="mini ${d.status}"><i style="height:${share(d) * 100}%"></i></span>`;

const units = [[365 * 864e5, 'jaar', 'jaar'], [30.4 * 864e5, 'maand', 'maanden'], [864e5, 'dag', 'dagen'], [3600e3, 'uur', 'uur'], [60e3, 'min', 'min']];
const span = ms => { for (const [u, one, many] of units) if (ms >= u) { const n = Math.round(ms / u); return `${n} ${n === 1 ? one : many}`; } return 'minder dan een minuut'; };
export const ago = ts => ts ? (Date.now() - ts < 60e3 ? 'zojuist' : span(Date.now() - ts) + ' geleden') : 'nog nooit';
export const until = ts => ts <= Date.now() ? 'nu' : 'over ' + span(ts - Date.now());
/** Een dag zoals je hem zegt: vandaag 14:32, gisteren 9:10, of wo 12 dec. */
export const opDag = ts => { const d = new Date(ts), n = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ts).setHours(0, 0, 0, 0)) / 864e5), u = d.toLocaleTimeString('nl-NL', { hour: 'numeric', minute: '2-digit' }); return n === 0 ? `vandaag ${u}` : n === 1 ? `gisteren ${u}` : d.toLocaleDateString('nl-NL', { ...(n < 7 && { weekday: 'short' }), day: 'numeric', month: 'short', ...(n > 300 && { year: 'numeric' }) }); };
export const when = ts => new Date(ts).toLocaleString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const nl = (n, d = 0) => n.toLocaleString('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d });

let timer;
export function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(timer); timer = setTimeout(() => t.classList.remove('on'), 4000);
}

/** Lange lijsten staan in stukken op het scherm: eerst 200, met een knop voor de rest. */
export const rijen = { n: 200 };
export const meerRijen = totaal => totaal > rijen.n && html`<div class="meerrijen"><button class="btn quiet" data-act="meerrijen">Toon meer, nog ${(totaal - rijen.n).toLocaleString('nl-NL')}</button></div>`;

/* ---------- terug: elke pagina in de geschiedenis heeft een volgnummer, zodat sluiten echt teruggaat en er geen pagina bovenop legt ---------- */
let blad = -1; const bladen = [];
/** Bij elke nieuwe pagina. Een pagina waar je naar teruggaat heeft zijn nummer al. */
export function merkBlad() { let n = history.state?.blad; if (!Number.isInteger(n)) { n = blad + 1; history.replaceState({ blad: n }, '', location.href); } blad = n; bladen[n] = location.hash; }
/** Zet een andere pagina op de plek van deze: de terugknop slaat deze dan over. */
export function vervang(hash) { if (location.hash === hash) return; history.replaceState(history.state, '', hash); setTimeout(() => dispatchEvent(new HashChangeEvent('hashchange'))); }
export const kanTerug = () => blad > 0;
/** Terug naar waar je vandaan kwam, of anders naar deze pagina. */
export const sluitNaar = hash => kanTerug() ? history.back() : vervang(hash);
/** Terug naar precies deze pagina als je daarvandaan (of via een pagina eronder) kwam, anders komt hij op de plek van deze. */
export function terugNaar(hash) { let i = blad - 1; while (i >= 0 && bladen[i] !== hash && bladen[i]?.startsWith(hash + '-')) i--; if (i >= 0 && bladen[i] === hash) history.go(i - blad); else vervang(hash); }
