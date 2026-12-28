import { icon, html, put, share } from './ui.js';
import { fmt, METRICS, TYPES } from './shared/types.js';
import { vectorMap, pdok as live, bundled } from './kaart.js';
const L = window.L;

const PRE = window.borPreview; let source;
const PHOTO = 'https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg';

/** Kaart van het Kadaster. all(): punten voor de knop "alles in beeld". */
export function makeMap(el, state, { all, pad, zoom = 'topleft' } = {}) {
  const map = L.map(el, { zoomControl: false, minZoom: 7, maxZoom: 21, maxBounds: PRE && [[50.3, 2.6], [54, 7.8]] }), pdok = state.tiles === 'pdok';
  // Leaflet geeft de kaart focus bij het indrukken; zonder dit verspringt het scherm en mist de klik.
  el.focus = () => HTMLElement.prototype.focus.call(el, { preventScroll: true });
  map.attributionControl.setPrefix(false).addAttribution(pdok ? 'Kaart: Kadaster, PDOK (CC BY 4.0)' : '© OpenStreetMap contributors');
  L.control.zoom({ position: zoom, zoomInTitle: 'Inzoomen', zoomOutTitle: 'Uitzoomen' }).addTo(map);
  map.setView([state.at.lat, state.at.lng], 14);
  const base = pdok ? vectorMap(map, PRE ? source ??= bundled(PRE.kaart) : live) : L.tileLayer(state.tiles, { maxNativeZoom: 19, maxZoom: 21 }).addTo(map), bar = L.control({ position: 'topright' });
  bar.onAdd = () => {
    const box = L.DomUtil.create('div', 'leaflet-bar'); L.DomEvent.disableClickPropagation(box);
    const btn = (ic, label, f) => { const b = L.DomUtil.create('button', 'mapbtn', box); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); put(b, icon(ic, 19)); b.onclick = () => f(b); };
    if (all) btn('target', 'Alle plekken in beeld', () => fit(map, all(), pad?.(), 16));
    if (pdok && !PRE) { let photo; btn('map', 'Luchtfoto aan of uit', b => { if (photo) { photo.remove(); photo = null; base.addTo(map); } else { photo = L.tileLayer(PHOTO, { maxNativeZoom: 21, maxZoom: 21, detectRetina: true }).addTo(map); base.remove(); } b.setAttribute('aria-pressed', !!photo); }); }
    return box;
  };
  if (all || !PRE && pdok) bar.addTo(map);
  const ro = new ResizeObserver(() => map.invalidateSize()); ro.observe(el);
  map.on('unload', () => { ro.disconnect(); map._animatingZoom = false; }); // anders loopt een zoombeweging door op een gesloten kaart
  return map;
}

const Z = { crit: 400, warn: 300, offline: 200, new: 150, ok: 0 };
export function markers(map, onClick) {
  const have = new Map();
  return (list, showValue) => {
    const ids = new Set(list.map(d => d.id));
    for (const [id, m] of have) if (!ids.has(id)) { m.remove(); have.delete(id); }
    for (const d of list) {
      const pct = d.value !== undefined && METRICS[TYPES[d.type].primary].unit === '%', rond = pct && d.status !== 'offline' && showValue;
      const content = String(html`<span class="ring ${d.status}" data-pin="${d.id}" style="--v:${share(d.type, d.value) * 100}%"><span>${rond ? html`${icon(d.type, 14)}${Math.round(d.value)}` : icon(d.type, 18)}</span>${showValue && !rond && d.value !== undefined && html`<b>${fmt(TYPES[d.type].primary, d.value)}</b>`}</span>`);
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
  if (pts.length) map.fitBounds(L.latLngBounds(pts.map(p => [p.lat, p.lng])), { ...(pad.paddingTopLeft ? pad : { padding: [pad, pad] }), maxZoom, animate: false });
}
/** Kaart met alle projecten, met hun naam erbij. */
export function projectPins(map, list, onClick) {
  for (const p of list) L.marker([p.lat, p.lng], { title: p.name, icon: L.divIcon({ className: 'pinwrap', html: String(html`<span class="tag${p.now ? ' now' : ''}">${p.name}</span>`), iconSize: [0, 0] }) }).addTo(map).on('click', () => onClick(p.id));
}
/** Een ronde: de lijn over de weg, het begin en de genummerde stops. ik: het begin is je eigen plek. */
export function drawRoute(map, start, lijn, stops, ik, onClick) {
  const g = L.layerGroup().addTo(map), merk = (p, h, o) => L.marker([p.lat, p.lng], { ...o, icon: L.divIcon({ className: 'pinwrap', html: h, iconSize: [0, 0] }) }).addTo(g);
  if (lijn.length) for (const className of ['m-rand', 'm-ronde']) L.polyline(lijn, { className, interactive: false }).addTo(g);
  merk(start, ik ? '<span class="nik"></span>' : '<span class="depot">Start</span>', { interactive: false, zIndexOffset: 500 });
  stops.forEach((s, i) => merk(s, `<span class="stop ${s.status}">${i + 1}</span>`, { title: s.name, zIndexOffset: 400 - i }).on('click', () => onClick(s.id)));
  return g;
}
export function pickPoint(map, at, cb) {
  const m = L.marker([at.lat, at.lng], { draggable: true, icon: L.divIcon({ className: 'pinwrap', html: '<span class="stop pick"></span>', iconSize: [0, 0] }) }).addTo(map);
  const set = p => { m.setLatLng(p); cb({ lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6) }); };
  m.on('dragend', () => set(m.getLatLng())); map.on('click', e => set(e.latlng));
  return set;
}

/** Houdt --rand gelijk aan de kleur die het meest voorkomt langs de bovenrand van de kaart. Het vlak achter de klok neemt die over. */
export function randkleur(map) {
  const klein = Object.assign(document.createElement('canvas'), { width: 48, height: 1 }), ctx = klein.getContext('2d', { willReadFrequently: true }); let wekker;
  const kijk = () => {
    const vak = map.getContainer().getBoundingClientRect(), doeken = [...map.getPane('tilePane').querySelectorAll('canvas')].map(c => [c, c.getBoundingClientRect()]).filter(([c, r]) => c.width && r.top <= vak.top + 1 && r.bottom > vak.top + 1 && r.right > vak.left && r.left < vak.right);
    if (!doeken.length) return map.getPane('tilePane').querySelector('img') && zet('#3c463f'); // luchtfoto
    ctx.clearRect(0, 0, 48, 1); ctx.imageSmoothingEnabled = false;
    for (const [c, r] of doeken) { const k = 48 / vak.width; ctx.drawImage(c, 0, (vak.top + 1 - r.top) / r.height * c.height, c.width, 1, (r.left - vak.left) * k, 0, r.width * k, 1); }
    const p = ctx.getImageData(0, 0, 48, 1).data, tel = new Map();
    for (let i = 0; i < p.length; i += 4) if (p[i + 3] > 250) { const kl = `rgb(${p[i]},${p[i + 1]},${p[i + 2]})`; tel.set(kl, (tel.get(kl) ?? 0) + 1); }
    const top = [...tel].sort((a, b) => b[1] - a[1])[0]; if (top) zet(top[0]);
  };
  const zet = k => document.documentElement.style.setProperty('--rand', k), straks = () => { clearTimeout(wekker); wekker = setTimeout(kijk, 120); };
  const volg = l => l instanceof L.GridLayer && l.on('load tileload', straks);
  map.eachLayer(volg); map.on('layeradd', e => { volg(e.layer); straks(); }); map.on('moveend resize', straks); map.on('unload', () => clearTimeout(wekker));
}
