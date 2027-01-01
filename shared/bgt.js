// De BGT (Basisregistratie Grootschalige Topografie): de open basiskaart van alle gemeentes, via PDOK. Vertaalt objecten daaruit naar de soorten in deze app.
import { vormVan } from './vorm.js';

const BRON = 'https://api.pdok.nl/lv/bgt/ogc/v1/collections/', STEEN = ['afsluitpaal', 'poller', 'haltepaal'];
const plus = (laag, ...namen) => namen.map(n => [laag, { plus_type: n }]);
const groen = f => [['begroeidterreindeel', { fysiek_voorkomen: 'groenvoorziening' }, p => f(p.plus_fysiek_voorkomen)]];
/** Per soort: waar hij in de BGT staat. [laag, zoekwaarden, eventueel nog een zeef] */
export const BGT = {
  bin: plus('bak', 'afvalbak'), container: plus('bak', 'afval apart plaats', 'container'), tree: plus('vegetatieobject_punt', 'boom'),
  haag: [...plus('vegetatieobject_vlak', 'haag'), ...plus('vegetatieobject_lijn', 'haag')], gras: groen(v => v === 'gras- en kruidachtigen'), plantvak: groen(v => v && v !== 'gras- en kruidachtigen'), bloembak: plus('bak', 'bloembak'),
  speeltoestel: plus('straatmeubilair', 'speelvoorziening'), bank: plus('straatmeubilair', 'bank'), picknick: plus('straatmeubilair', 'picknicktafel'), toilet: plus('straatmeubilair', 'openbaar toilet'),
  kunst: plus('straatmeubilair', 'kunstobject', 'herdenkingsmonument'), info: plus('bord', 'informatiebord'), licht: [...plus('paal', 'lichtmast'), ...plus('straatmeubilair', 'lichtpunt')], verkeersbord: plus('bord', 'verkeersbord'),
  verkeerslicht: plus('paal', 'verkeersregelinstallatiepaal'), paal: plus('paal', ...STEEN), hek: [['scheiding_lijn', { type: 'hek' }]], fiets: plus('straatmeubilair', 'fietsenrek'), abri: plus('straatmeubilair', 'abri'), strooi: plus('bak', 'zand- / zoutbak'),
  put: plus('put', 'kolk'), brug: [['overbruggingsdeel', { type_overbruggingsdeel: 'dek' }, p => p.hoort_bij_typeoverbrugging === 'brug']], vijver: [['waterdeel', {}, p => p.type !== 'zee']], brandkraan: plus('put', 'brandkraan / -put'),
};
/** Soorten die in de BGT een vlak of lijn zijn en geen punt. */
export const VLAK = ['haag', 'gras', 'plantvak', 'hek', 'brug', 'vijver'];
export const isBgtId = v => typeof v === 'string' && /^[A-Z]\d{4}\.[0-9a-zA-Z-]{8,60}$/.test(v);
/** De nummers uit de BGT die bij een asset horen; bij een samengevoegde asset zijn dat er meer, met een spatie ertussen. */
export const bgtIds = d => d.config?.bgt?.split(' ') ?? [];
export const DELEN = 5000; // genoeg voor een hele wijk als één asset
export const isBgtLijst = v => typeof v === 'string' && v.length < 24e4 && v.split(' ').length <= DELEN && v.split(' ').every(isBgtId);

export const VAK = 16; // zoomstap van de vakken waarin we ophalen, ongeveer 370 meter breed
const N = 2 ** VAK, lng = x => x / N * 360 - 180, lat = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / N))) * 180 / Math.PI;
const uur = nu => new Date(Math.floor(nu / 36e5) * 36e5).toISOString().replace('.000', '');
/** De adressen voor één vak. Alleen wat er nu staat: zonder datetime geeft de BGT ook alles wat ooit is weggehaald. */
export function adressen(soort, x, y, nu = Date.now()) {
  return BGT[soort].map(([laag, zoek]) => `${BRON}${laag}/items?${new URLSearchParams({ f: 'json', limit: 1000, bbox: [lng(x), lat(y + 1), lng(x + 1), lat(y)].map(v => v.toFixed(6)).join(','), datetime: uur(nu), ...zoek })}`);
}
/** De adressen om één bekend object op te zoeken. */
export const adresVan = (soort, id, nu = Date.now()) => BGT[soort].map(([laag]) => `${BRON}${laag}/items?${new URLSearchParams({ f: 'json', lokaal_id: id, datetime: uur(nu) })}`);
/** Een punt dat zeker in het vlak ligt: het midden van het breedste stuk op halve hoogte. */
function inVlak(ringen) {
  const ys = ringen[0].map(p => p[1]), hoog = Math.max(...ys), laag = Math.min(...ys); let best = null;
  for (const deel of [.5, .37, .63]) {
    const y = laag + (hoog - laag) * deel, xs = [];
    for (const r of ringen) for (let i = 1; i < r.length; i++) { const [a, b] = [r[i - 1], r[i]]; if (a[1] > y !== b[1] > y) xs.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }
    xs.sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i += 2) if (!best || xs[i] - xs[i - 1] > best.w) best = { w: xs[i] - xs[i - 1], p: [(xs[i] + xs[i - 1]) / 2, y] };
  }
  return best?.p ?? ringen[0][0];
}
function opLijn(l) {
  const d = (a, b) => Math.hypot((b[0] - a[0]) * .62, b[1] - a[1]); let rest = l.slice(1).reduce((s, p, i) => s + d(l[i], p), 0) / 2;
  for (let i = 1; i < l.length; i++) { const s = d(l[i - 1], l[i]); if (s && rest <= s) return l[i - 1].map((v, k) => v + (l[i][k] - v) * rest / s); rest -= s; }
  return l[0];
}
export const punt = g => g.type === 'Point' ? g.coordinates : g.type === 'LineString' ? opLijn(g.coordinates) : g.type === 'Polygon' ? inVlak(g.coordinates) : g.type === 'MultiPoint' ? g.coordinates[0] : g.type === 'MultiLineString' ? opLijn(g.coordinates[0]) : g.type === 'MultiPolygon' ? inVlak(g.coordinates[0]) : null;
/** Maakt van het antwoord van PDOK een lijst { id, lat, lng, vorm }. deel is het volgnummer van het adres. */
export function objecten(soort, deel, antwoord) {
  const zeef = BGT[soort][deel][2], uit = [];
  for (const f of antwoord.features ?? []) {
    const p = f.properties; if (!isBgtId(p.lokaal_id) || p.eind_registratie || !f.geometry || zeef && !zeef(p)) continue;
    const c = punt(f.geometry), vorm = c && vormVan(f.geometry); if (c) uit.push({ id: p.lokaal_id, lat: +c[1].toFixed(6), lng: +c[0].toFixed(6), ...(vorm && { vorm }) });
  }
  return uit;
}
