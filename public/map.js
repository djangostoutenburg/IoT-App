import { icon, html, put, share, opDag } from './ui.js';
import { fmt, METRICS, TYPES } from './shared/types.js';
import { leesVorm } from './shared/vorm.js';
import { maaivakken } from './shared/maaien.js';
import { vectorMap, pdok as live, bundled } from './kaart.js';
const L = window.L;

const PRE = window.borPreview; let source;
const PHOTO = 'https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg';

/** Kaart van het Kadaster. all(): punten voor de knop "alles in beeld". */
export function makeMap(el, state, { all, pad, zoom = 'topleft', zoek, bgt, filter } = {}) {
  const map = L.map(el, { zoomControl: false, fadeAnimation: false, minZoom: 7, maxZoom: 21, maxBounds: PRE && [[50.3, 2.6], [54, 7.8]] }), pdok = state.tiles === 'pdok';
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
  if (zoek && pdok && !PRE) { // PDOK kent alleen Nederland, en de proefversie mag niet naar buiten
    const c = L.control({ position: 'topright' });
    c.onAdd = () => { const box = L.DomUtil.create('div', 'leaflet-bar'), b = L.DomUtil.create('button', 'mapbtn', box); L.DomEvent.disableClickPropagation(box); b.type = 'button'; b.title = 'Zoek een straat of adres'; b.setAttribute('aria-label', b.title); put(b, icon('search', 21)); b.onclick = () => zoek(); return box; };
    c.addTo(map);
  }
  if (filter) {
    const c = L.control({ position: 'topright' });
    c.onAdd = () => { const box = L.DomUtil.create('div', 'leaflet-bar'), b = L.DomUtil.create('button', 'mapbtn', box); L.DomEvent.disableClickPropagation(box); b.type = 'button'; b.dataset.knop = 'filter'; b.title = 'Lagen kiezen'; b.setAttribute('aria-label', b.title); put(b, icon('filter', 21)); b.onclick = () => filter(); return box; };
    c.addTo(map);
  }
  if (bgt && pdok && !PRE) {
    const c = L.control({ position: 'topright' });
    c.onAdd = () => { const box = L.DomUtil.create('div', 'leaflet-bar'), b = L.DomUtil.create('button', 'mapbtn', box); L.DomEvent.disableClickPropagation(box); b.type = 'button'; b.title = 'Assets kiezen uit de BGT'; b.setAttribute('aria-label', b.title); put(b, icon('layers', 21)); b.onclick = () => bgt(); return box; };
    c.addTo(map);
  }
  const ro = new ResizeObserver(() => map.invalidateSize()); ro.observe(el);
  map.on('unload', () => { ro.disconnect(); map._animatingZoom = false; }); // anders loopt een zoombeweging door op een gesloten kaart
  return map;
}

/** Tekent een vlak of lijn. Geeft null als de vorm niet te lezen is. */
export function vormLaag(v, stijl, meer) {
  const g = leesVorm(v); if (!g) return null; const van = s => g.filter(d => d.soort === s), o = s => ({ bubblingMouseEvents: false, ...stijl(s), ...meer }), V = van('V'), l = van('L');
  const lagen = [V.length && L.polygon(V.map(d => d.ringen), o('V')), l.length && L.polyline(l.map(d => d.ringen[0]), o('L')), ...van('P').map(d => L.circleMarker(d.ringen[0][0], o('P')))].filter(Boolean);
  return lagen.length > 1 ? L.featureGroup(lagen) : lagen[0];
}
const kleurVan = d => d.status === 'fris' ? '#6fae12' : d.status === 'crit' ? '#c81e1e' : d.status === 'warn' ? '#d97a00' : d.type === 'vijver' ? '#1668b8' : ['brug', 'hek'].includes(d.type) ? '#475569' : '#15803d';
const vormStijl = d => s => s === 'P' ? { radius: 7, color: '#fff', weight: 2, fillColor: kleurVan(d), fillOpacity: 1 } : { color: kleurVan(d), weight: s === 'V' ? 2.5 : 6, fillOpacity: d.status === 'fris' ? .6 : .3, opacity: .95 };

const Z = { crit: 400, warn: 300, offline: 200, new: 150, ok: 0 };
export function markers(map, onClick) {
  const have = new Map(), datums = L.layerGroup().addTo(map); let doek, straks; map.on('unload', () => cancelAnimationFrame(straks));
  /** Op elk grasveld dat groot genoeg in beeld is staat wanneer het gemaaid is. */
  function wanneer() {
    datums.clearLayers(); const z = map.getZoom(), b = map.getBounds(); let n = 0; if (z < 15 || map.rijdt) return;
    for (const m of have.values()) for (const v of m.vakken ?? []) {
      const k = v.laag.getBounds(); if (n > 80 || !b.intersects(k)) continue; const p = map.project(k.getNorthWest(), z), q = map.project(k.getSouthEast(), z); if (q.x - p.x < (m.vakken.length > 1 ? 92 : 74) || q.y - p.y < 26) continue; n++;
      const c = v.laag.getCenter?.() ?? k.getCenter(), pin = m.getElement()?.querySelector('.hot') && map.project(c, z).distanceTo(map.project(m.getLatLng(), z)) < 60, tekst = (m.vakken.length > 1 ? `Vak ${v.nr}: ` : q.x - p.x > 170 ? 'Gemaaid ' : '') + (v.ts ? opDag(v.ts) : 'nog niet'); // onder het gekozen icoon, niet eronder verstopt
      L.marker(c, { interactive: false, keyboard: false, zIndexOffset: -500, icon: L.divIcon({ className: 'pinwrap', iconSize: [0, 0], html: String(html`<span class="maaidag ${v.stand ?? ''} ${pin ? 'lager' : ''}">${v.stand === 'fris' && icon('check', 14)}${tekst}</span>`) }) }).addTo(datums);
    }
  }
  map.on('moveend', wanneer);
  /** Is het vlak zelf goed te zien, dan is het icoon niet nodig. Het komt terug als je uitzoomt of de asset kiest. */
  const icoon = m => { let groot = false; if (m.vorm) { const b = m.vorm.getBounds(), z = map.getZoom(), a = map.project(b.getNorthWest(), z), c = map.project(b.getSouthEast(), z); groot = Math.hypot(c.x - a.x, c.y - a.y) > 26; } m.getElement()?.classList.toggle('metvorm', groot); };
  map.on('zoomend', () => have.forEach(icoon));
  /** De vorm ligt in een eigen laag onder de icoontjes. */
  const vorm = (m, d) => {
    const v = d.config?.vorm, vakken = v ? maaivakken(d) : [], k = v && v + kleurVan(d) + vakken.map(q => q.stand + '' + q.ts); if (m.vk === k) return; m.vk = k; m.vorm?.remove(); m.vorm = m.vakken = null; if (!v) return;
    if (!doek) { map.createPane('vorm').style.zIndex = 390; doek = L.canvas({ pane: 'vorm', tolerance: 5, padding: .3 }); }
    // Een grasveld krijgt per vak de kleur van de laatste maaibeurt.
    if (vakken.length) { m.vakken = vakken.map(q => ({ ...q, laag: vormLaag(q.vorm, vormStijl({ ...d, status: q.stand ?? d.status }), { renderer: doek }) })); const rest = v.split('!').filter(q => q[0] !== 'V').join('!'); m.vorm = L.featureGroup([...m.vakken.map(q => q.laag), rest && vormLaag(rest, vormStijl(d), { renderer: doek })].filter(Boolean)); }
    else m.vorm = vormLaag(v, vormStijl(d), { renderer: doek });
    m.vorm?.addTo(map).on('click', () => onClick(d.id));
  };
  return (list, showValue) => {
    const ids = new Set(list.map(d => d.id));
    for (const [id, m] of have) if (!ids.has(id)) { m.remove(); m.vorm?.remove(); have.delete(id); }
    for (const d of list) {
      const pct = !d.beurt && d.value !== undefined && METRICS[TYPES[d.type].primary].unit === '%', rond = pct && d.status !== 'offline' && showValue;
      const content = String(html`<span class="ring ${d.status}" data-pin="${d.id}" style="--v:${share(d) * 100}%"><span>${rond ? html`${icon(d.type, 14)}${Math.round(d.value)}` : icon(d.type, 18)}</span>${showValue && !rond && !d.beurt && d.value !== undefined && html`<b>${fmt(TYPES[d.type].primary, d.value)}</b>`}</span>`);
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
      m.setLatLng([d.lat, d.lng]); vorm(m, d); icoon(m);
    }
    cancelAnimationFrame(straks); straks = requestAnimationFrame(() => map._loaded && map.getPane('mapPane') && wanneer());
  };
}

/** De vorm van één asset, alleen om te laten zien. */
export const toonVorm = (map, d) => d?.config.vorm && vormLaag(d.config.vorm, vormStijl({ ...d, status: 'ok' }), { interactive: false })?.addTo(map);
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

/** Het vlak achter de klok: licht zoals het land, en alleen blauw als er langs de hele bovenrand water ligt. Loopt mee tijdens het vegen. */
const LICHT = '#f8f6f2', WATER = [159, 208, 238];
export function randkleur(map) {
  const klein = Object.assign(document.createElement('canvas'), { width: 48, height: 1 }), ctx = klein.getContext('2d', { willReadFrequently: true }); let wekker, nat = false, nu;
  const zet = k => { if (k !== nu) document.documentElement.style.setProperty('--rand', nu = k); };
  const kijk = () => {
    wekker = null; if (map.rijdt) return zet(LICHT); // onderweg telt elke milliseconde
    const vak = map.getContainer().getBoundingClientRect(), pane = map.getPane('tilePane');
    if (pane.querySelector('img')) return zet('#3c463f'); // luchtfoto
    ctx.clearRect(0, 0, 48, 1); ctx.imageSmoothingEnabled = false;
    for (const c of pane.querySelectorAll('canvas')) {
      const r = c.getBoundingClientRect(), k = 48 / vak.width;
      if (c.width && r.top <= vak.top + 1 && r.bottom > vak.top + 1 && r.right > vak.left && r.left < vak.right) ctx.drawImage(c, 0, Math.floor((vak.top + 1 - r.top) / r.height * c.height), c.width, 1, (r.left - vak.left) * k, 0, r.width * k, 1);
    }
    const p = ctx.getImageData(0, 0, 48, 1).data; let n = 0, w = 0;
    for (let i = 0; i < p.length; i += 4) if (p[i + 3] > 250) { n++; if (WATER.every((v, j) => Math.abs(v - p[i + j]) < 6)) w++; }
    if (n > 24) { nat = w / n > (nat ? .88 : .94); zet(nat ? `rgb(${WATER})` : LICHT); }
  };
  const straks = () => { wekker ??= setTimeout(kijk, 110); }, volg = l => l instanceof L.GridLayer && l.on('load tileload', straks);
  map.eachLayer(volg); map.on('layeradd', e => { volg(e.layer); straks(); }); map.on('layerremove move moveend resize', straks); map.on('unload', () => clearTimeout(wekker));
}

