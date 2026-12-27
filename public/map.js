import { icon, html, share, $ } from './ui.js';
import { fmt, TYPES } from './shared/types.js';
const L = window.L;

export function makeMap(el, state, opts = {}) {
  const map = L.map(el, { zoomControl: false, zoomSnap: 0.25, attributionControl: true, ...opts });
  map.attributionControl.setPrefix(false);
  L.control.zoom({ position: 'bottomright', zoomInTitle: 'Inzoomen', zoomOutTitle: 'Uitzoomen' }).addTo(map);
  map.setView([state.org.lat, state.org.lng], 14);
  if (state.org.demo || window.borPreview) cityLayer(map);
  else L.tileLayer(state.tiles, { maxZoom: 19, attribution: state.tiles.includes('pdok.nl') ? 'Kaart: PDOK, Kadaster (CC BY 4.0)' : '© OpenStreetMap contributors' }).addTo(map);
  const ro = new ResizeObserver(() => map.invalidateSize()); ro.observe(el);
  map.on('unload', () => ro.disconnect());
  return map;
}

let city;
/** Ingebouwde kaart van de demostad, getekend in de kleuren van de app. */
async function cityLayer(map) {
  city ??= fetch('data/utrecht.json').then(r => r.json());
  const c = await city.catch(() => null);
  if (!c || !map.getContainer().isConnected) return;
  const flip = a => typeof a[0] === 'number' ? [a[1], a[0]] : a.map(flip);
  map.createPane('city').style.zIndex = 250; // onder routes en markeringen
  const r = L.svg({ padding: 0.6, pane: 'city' }), o = className => ({ renderer: r, pane: 'city', className, interactive: false, smoothFactor: 0.6 });
  L.polygon(flip(c.park), o('m-park')).addTo(map);
  L.polygon(flip(c.water), o('m-water')).addTo(map);
  L.polyline(flip(c.rail), o('m-rail')).addTo(map);
  L.polyline(flip(c.minor), o('m-minor')).addTo(map);
  L.polyline(flip(c.major), o('m-major')).addTo(map);
  map.attributionControl.addAttribution('© OpenStreetMap contributors, Overture Maps');
  // Niet verder uitzoomen dan de getekende kaart: anders zie je de randen.
  const box = L.latLngBounds([c.bbox[1], c.bbox[0]], [c.bbox[3], c.bbox[2]]);
  map.setMaxBounds(box).setMinZoom(map.getBoundsZoom(box, true));
  const w = () => map.getContainer().style.setProperty('--road', 2 ** (map.getZoom() - 14.5));
  map.on('zoomend', w); w();
}

const Z = { crit: 400, warn: 300, offline: 200, new: 150, ok: 0 };
export function markers(map, onClick) {
  const have = new Map();
  return (list, showValue) => {
    const ids = new Set(list.map(d => d.id));
    for (const [id, m] of have) if (!ids.has(id)) { m.remove(); have.delete(id); }
    for (const d of list) {
      const content = String(html`<span class="pin ${d.status}" data-pin="${d.id}">${icon(d.type, 16)}${showValue
        ? html`<b>${fmt(TYPES[d.type].primary, d.value)}</b>` : html`<span class="bar"><i style="height:${share(d.type, d.value) * 100}%"></i></span>`}</span>`);
      let m = have.get(d.id);
      if (!m) {
        m = L.marker([d.lat, d.lng], { icon: L.divIcon({ className: 'pinwrap', iconSize: [0, 0] }) }).addTo(map).on('click', () => onClick(d.id));
        have.set(d.id, m);
      }
      if (m.content !== content || m.name !== d.name) {
        m.content = content; m.name = d.name;
        m.setIcon(L.divIcon({ className: 'pinwrap', html: content, iconSize: [0, 0] })).setZIndexOffset(Z[d.status]);
        const e = m.getElement(); if (e) { e.setAttribute('aria-label', d.name); e.title = d.name; }
      }
      m.setLatLng([d.lat, d.lng]);
    }
  };
}

export function fit(map, pts, pad = 26) {
  map.invalidateSize({ pan: false });
  if (pts.length) map.fitBounds(L.latLngBounds(pts.map(p => [p.lat, p.lng])), { padding: [pad, pad], maxZoom: 16, animate: false });
}
export function drawRoute(map, depot, stops, onClick) {
  const g = L.layerGroup().addTo(map), line = [depot, ...stops, depot].map(p => [p.lat, p.lng]);
  L.polyline(line, { className: 'm-route', interactive: false }).addTo(g);
  L.marker([depot.lat, depot.lng], { icon: L.divIcon({ className: 'pinwrap', html: '<span class="pin depot"><b>Start</b></span>', iconSize: [0, 0] }) }).addTo(g);
  stops.forEach((s, i) => L.marker([s.lat, s.lng], { title: s.name, icon: L.divIcon({ className: 'pinwrap', html: `<span class="stop ${s.status}">${i + 1}</span>`, iconSize: [0, 0] }) })
    .on('click', () => onClick(s.id)).addTo(g));
  return g;
}
export function pickPoint(map, at, cb) {
  const m = L.marker([at.lat, at.lng], { draggable: true, icon: L.divIcon({ className: 'pinwrap', html: '<span class="stop pick"></span>', iconSize: [0, 0] }) }).addTo(map);
  const set = p => { m.setLatLng(p); cb({ lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6) }); };
  m.on('dragend', () => set(m.getLatLng())); map.on('click', e => set(e.latlng));
  return set;
}
