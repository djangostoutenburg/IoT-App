import { icon, html, put } from './ui.js';
import { fmt, TYPES } from './shared/types.js';
const L = window.L;

const PRE = window.borPreview;
const PHOTO = 'https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg';

/** Kaart van het Kadaster. all(): punten voor de knop "alles in beeld". */
export function makeMap(el, state, { all } = {}) {
  const map = L.map(el, { zoomControl: false, maxZoom: 18 }), pdok = state.tiles.includes('pdok.nl');
  // Leaflet geeft de kaart focus bij het indrukken; zonder dit verspringt het scherm en mist de klik.
  el.focus = () => HTMLElement.prototype.focus.call(el, { preventScroll: true });
  map.attributionControl.setPrefix(false).addAttribution(pdok ? 'Kaart: PDOK, Kadaster (CC BY 4.0)' : '© OpenStreetMap contributors');
  L.control.zoom({ position: 'topleft', zoomInTitle: 'Inzoomen', zoomOutTitle: 'Uitzoomen' }).addTo(map);
  map.setView([state.at.lat, state.at.lng], PRE && !state.devices.length ? 11 : 14); // het voorbeeld heeft alleen rond sensoren detail
  const base = PRE ? packed(map) : L.tileLayer(state.tiles, { maxZoom: 19 }).addTo(map), bar = L.control({ position: 'topright' });
  bar.onAdd = () => {
    const box = L.DomUtil.create('div', 'leaflet-bar'); L.DomEvent.disableClickPropagation(box);
    const btn = (ic, label, f) => { const b = L.DomUtil.create('button', 'mapbtn', box); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); put(b, icon(ic, 19)); b.onclick = () => f(b); };
    if (all) btn('target', 'Alle plekken in beeld', () => fit(map, all()));
    if (pdok && !PRE) { let photo; btn('map', 'Luchtfoto aan of uit', b => { if (photo) { photo.remove(); photo = null; base.addTo(map); } else { photo = L.tileLayer(PHOTO, { maxZoom: 19 }).addTo(map); base.remove(); } b.setAttribute('aria-pressed', !!photo); }); }
    return box;
  };
  if (all || !PRE && pdok) bar.addTo(map);
  const ro = new ResizeObserver(() => map.invalidateSize()); ro.observe(el);
  map.on('unload', () => ro.disconnect());
  return map;
}

/** Het losse voorbeeld mag geen kaartserver aanroepen en heeft de kaartdelen bij zich, als vakken van 4x4. */
const bundles = {};
function packed(map) {
  const have = PRE.map.tiles, key = (l, c) => `${l._getZoomForUrl()}-${c.x}-${c.y}`;
  const Part = L.GridLayer.extend({
    _getZoomForUrl() { return this._tileZoom; },
    _isValidTile(c) { return L.GridLayer.prototype._isValidTile.call(this, c) && Object.hasOwn(have, key(this, c)); },
    createTile(c, done) {
      const img = document.createElement('img'), k = key(this, c), name = have[k]; img.alt = '';
      bundles[name] ??= fetch(`map/${name}.json`).then(r => r.json());
      bundles[name].then(b => { img.onload = () => done(null, img); img.src = 'data:image/webp;base64,' + b[k]; }).catch(e => { delete bundles[name]; done(e, img); });
      return img;
    },
  });
  // Buiten de sensoren is er geen detailkaart; daar blijft de laag eronder vergroot zichtbaar.
  for (const z of [10, 13, 15, 16, 17]) new Part({ tileSize: 1024, maxNativeZoom: z, minZoom: { 10: 7, 13: 11, 15: 14 }[z] ?? z, maxZoom: 18, zIndex: z }).addTo(map);
  map.setMaxBounds(PRE.map.bounds).setMinZoom(7);
}

const Z = { crit: 400, warn: 300, offline: 200, new: 150, ok: 0 };
export function markers(map, onClick) {
  const have = new Map();
  return (list, showValue) => {
    const ids = new Set(list.map(d => d.id));
    for (const [id, m] of have) if (!ids.has(id)) { m.remove(); have.delete(id); }
    for (const d of list) {
      const content = String(html`<span class="pin ${d.status}" data-pin="${d.id}"><svg width="34" height="44" viewBox="0 0 34 44" aria-hidden="true"><path d="M17 1C8 1 1 8 1 17c0 11 16 26 16 26s16-15 16-26C33 8 26 1 17 1z"/><circle cx="17" cy="17" r="11"/></svg>${icon(d.type, 16)}${showValue && html`<b>${fmt(TYPES[d.type].primary, d.value)}</b>`}</span>`);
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

export function fit(map, pts, pad = 26, maxZoom = 15) {
  map.invalidateSize({ pan: false });
  if (pts.length) map.fitBounds(L.latLngBounds(pts.map(p => [p.lat, p.lng])), { padding: [pad, pad], maxZoom, animate: false });
}
/** Kaart met alle projecten, met hun naam erbij. */
export function projectPins(map, list, onClick) {
  for (const p of list) L.marker([p.lat, p.lng], { title: p.name, icon: L.divIcon({ className: 'pinwrap', html: String(html`<span class="tag${p.now ? ' now' : ''}">${p.name}</span>`), iconSize: [0, 0] }) }).addTo(map).on('click', () => onClick(p.id));
}
export function drawRoute(map, depot, stops, onClick) {
  const g = L.layerGroup().addTo(map), line = [depot, ...stops, depot].map(p => [p.lat, p.lng]);
  L.polyline(line, { className: 'm-route', interactive: false }).addTo(g);
  L.marker([depot.lat, depot.lng], { icon: L.divIcon({ className: 'pinwrap', html: '<span class="depot">Start</span>', iconSize: [0, 0] }) }).addTo(g);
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
