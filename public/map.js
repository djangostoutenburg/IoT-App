import { beheerKleur } from './shared/kenmerk.js';
import { icon, html, put, share, toast } from './ui.js';
import { fmt, METRICS, TYPES } from './shared/types.js';
import { leesVorm } from './shared/vorm.js';
import { delenStand, maaivakken } from './shared/maaien.js';
import { DICHTBIJ, EIGEN, STANDEN, VER, bladeren, hoortBij, naastElkaar, schaal, trossen, wx, wy } from './shared/trossen.js';
import { vectorMap, pdok as live, bundled } from './kaart.js';
const L = window.L;
// Leaflet wil soms nog één keer tekenen op een kaart die net is weggehaald; dan is er geen doek meer.
const hertekenen = L.Canvas.prototype._redraw; L.Canvas.include({ _redraw() { if (this._ctx) hertekenen.call(this); else this._redrawRequest = null; } });
// Een iPhone heeft maar een vaste hoeveelheid geheugen voor tekenvlakken en ruimt oude pas laat op; is het vol, dan tekent hij niets meer. Dus geven we elk vlak meteen terug als het uit beeld gaat.
const weggooien = L.Canvas.prototype._destroyContainer; L.Canvas.include({ _destroyContainer() { const c = this._container; weggooien.call(this); c.width = c.height = 0; } });
L.GridLayer.addInitHook(function () { this.on('tileunload', ({ tile: t }) => { if (t instanceof HTMLCanvasElement) t.width = t.height = 0; }); });

// Op de schuine kaart is het vlak veel groter dan het scherm. Lijnen tekenen we dan alleen in het stuk dat je ziet.
const gebied = L.Renderer.prototype._update, schuifmee = L.Renderer.prototype._updateTransform, opDraai = K => { const e = K.prototype.getEvents; K.include({ getEvents() { return { ...e.call(this), draai: this._update }; } }); };
L.Renderer.include({
  _update() { gebied.call(this); const m = this._map; if (m.doos && this.options.padding >= 0) { const d = m.doos(150); this._bounds = L.bounds(m.containerPointToLayerPoint(d.min).round(), m.containerPointToLayerPoint(d.max).round()); } },
  _updateTransform(c, z) { if (this._map.doos && z === this._zoom && this.options.padding >= 0) L.DomUtil.setPosition(this._container, this._bounds.min); else schuifmee.call(this, c, z); },
}); opDraai(L.SVG); opDraai(L.Canvas);

const PRE = window.borPreview?.kaart && window.borPreview; let source; // de demo gebruikt gewoon de echte kaart
const PHOTO = 'https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg';

/** De knop naar je eigen plek: springt erheen en laat een blauwe stip meelopen. Sta je er al, dan brengt nog een tik alles weer in beeld. */
function naarMij(map, alles, pad) {
  let plek = null, ruw = Infinity, wacht = null, volg = false, stip, kring, knop; const los = () => { volg = false; knop?.setAttribute('aria-pressed', false); }, stop = () => { if (wacht !== null) navigator.geolocation.clearWatch(wacht); wacht = null; }, hoort = () => document.hidden && stop();
  const spring = () => fit(map, [plek], pad?.(), ruw > 150 ? 16 : 18);
  function gps({ coords: c }) {
    const eerst = !plek, beter = ruw > 60 && c.accuracy < ruw / 2; plek = { lat: c.latitude, lng: c.longitude }; ruw = c.accuracy; knop.classList.remove('zoekt');
    if (!stip) { kring = L.circle(plek, { radius: ruw, interactive: false, stroke: false, fillColor: '#1a5fd0', fillOpacity: .13 }).addTo(map); stip = L.marker(plek, { interactive: false, keyboard: false, zIndexOffset: 3000, icon: L.divIcon({ className: 'pinwrap', html: '<span class="nik"></span>', iconSize: [0, 0] }) }).addTo(map); }
    stip.setLatLng(plek); kring.setLatLng(plek).setRadius(ruw); if (volg && (eerst || beter)) spring();
  }
  map.on('dragstart', los); map.on('unload', () => { stop(); document.removeEventListener('visibilitychange', hoort); }); document.addEventListener('visibilitychange', hoort);
  return b => {
    knop = b; if (!navigator.geolocation) return toast('Dit apparaat kan je locatie niet bepalen'); if (volg) { los(); return plek && alles(); }
    volg = true; b.setAttribute('aria-pressed', true); if (plek) spring(); else b.classList.add('zoekt');
    wacht ??= navigator.geolocation.watchPosition(gps, e => { if (plek && e.code !== 1) return; b.classList.remove('zoekt'); los(); stop(); toast(e.code === 1 ? 'MijnBOR mag je locatie niet gebruiken. Sta locatie toe bij de instellingen van je telefoon of browser' : 'Je locatie is niet gevonden. Probeer het buiten of met wifi aan'); }, { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 });
  };
}
/** Kaart van het Kadaster. all(): punten voor de knop "alles in beeld". */
export function makeMap(el, state, { all, pad, zoom = 'topleft', zoek, bgt, filter, wis } = {}) {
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
    const alles = () => fit(map, all(), pad?.(), 16); if (all) PRE ? btn('target', 'Alle plekken in beeld', alles) : btn('target', 'Naar mijn locatie', naarMij(map, alles, pad));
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
  if (wis) {
    const c = L.control({ position: 'topright' });
    c.onAdd = () => { const box = L.DomUtil.create('div', 'leaflet-bar'), b = L.DomUtil.create('button', 'mapbtn', box); L.DomEvent.disableClickPropagation(box); b.type = 'button'; b.dataset.knop = 'wis'; b.title = 'Veranderen of verwijderen met een gebied'; b.setAttribute('aria-label', b.title); put(b, icon('gebied', 21)); b.onclick = () => wis(); return box; };
    c.addTo(map);
  }
  const ro = new ResizeObserver(() => map.invalidateSize()); ro.observe(el);
  map.on('unload', () => { ro.disconnect(); map._animatingZoom = false; }); // anders loopt een zoombeweging door op een gesloten kaart
  return map;
}

/** Tekent een vlak of lijn. Geeft null als de vorm niet te lezen is. */
export function vormLaag(v, stijl, meer) {
  const g = leesVorm(v); if (!g) return null; const van = s => g.filter(d => d.soort === s), o = s => ({ bubblingMouseEvents: false, ...stijl(s), ...meer }), V = van('V'), l = van('L');
  const lagen = [V.length && L.polygon(V.map(d => d.ringen), o('V')), l.length && L.polyline(l.map(d => d.ringen[0]), o('L')), ...van('P').map((d, _, l) => L.circleMarker(d.ringen[0][0], { ...o('P'), ...(l.length > 60 && { radius: 4, weight: 1 }) }))].filter(Boolean);
  return lagen.length > 1 ? L.featureGroup(lagen) : lagen[0];
}
/** Een laag die per tegel op een doekje tekent. Vlot, ook met duizenden vlakken, maar je kunt er niet op tikken. verf(c, plek, tegel) tekent; plek is { x, y, z }. */
export function kleurlaag(pane, verf, opties) {
  const Laag = L.GridLayer.extend({ createTile(plek) { const t = document.createElement('canvas'), r = Math.min(2, devicePixelRatio || 1); t.width = t.height = 256 * r; const c = t.getContext('2d'); c.scale(r, r); c.lineJoin = c.lineCap = 'round'; verf(c, plek, t); return t; } });
  const l = new Laag({ pane, updateWhenZooming: false, keepBuffer: 1, ...opties }); l.on('add', () => { l.getContainer().style.pointerEvents = 'none'; }); return l;
}
/** Tekent een vorm op zo'n doekje. Wat kleiner is dan een stipje, wordt een stipje. */
export function verfVorm(c, v, { x, y, z }, kleur, dekking = .45, rand = kleur) {
  const p = schaal(z), lijn = z > 15 ? 3 : 2;
  for (const d of leesVorm(v, 4e5) ?? []) {
    let a = 1e9, b = 1e9, e = -1e9, f = -1e9; c.beginPath();
    for (const r of d.ringen) { let px = 1e9, py = 1e9; r.forEach(([lat, lng], i) => { const u = wx(lng) * p - x * 256, w = wy(lat) * p - y * 256; a = Math.min(a, u); e = Math.max(e, u); b = Math.min(b, w); f = Math.max(f, w); if (!i) c.moveTo(u, w); else if (Math.abs(u - px) + Math.abs(w - py) > .7 || i === r.length - 1) c.lineTo(u, w); else return; px = u; py = w; }); if (d.soort === 'V') c.closePath(); }
    if (a > 260 || b > 260 || e < -4 || f < -4) continue; c.fillStyle = c.strokeStyle = kleur;
    if (d.soort === 'P' || (e - a < 2 && f - b < 2)) { c.fillRect((a + e) / 2 - 1.2, (b + f) / 2 - 1.2, 2.4, 2.4); continue; }
    if (d.soort === 'V') { c.globalAlpha = dekking; c.fill('evenodd'); c.globalAlpha = 1; c.lineWidth = z > 15 ? 1.4 : .7; c.strokeStyle = rand; } else c.lineWidth = lijn; c.stroke();
  }
}
const kleurVan = d => d.status === 'fris' ? '#6fae12' : d.status === 'crit' ? '#c81e1e' : d.status === 'warn' ? '#d97a00' : d.type === 'vijver' ? '#1668b8' : ['brug', 'hek'].includes(d.type) ? '#475569' : '#15803d';
/** De kleur van het soort beheer (gazon, extensief, bloemrijk ...), of die van een los deel. Net gedaan gaat even voor. */
const beheerVan = d => d.status === 'fris' ? undefined : beheerKleur(d.type, d.config?.beheer), vulVan = d => beheerVan(d) ?? kleurVan(d), laat = d => d.status === 'crit' || d.status === 'warn';
const deelVan = (d, q) => ({ ...d, status: q.stand ?? d.status, config: { ...d.config, beheer: (q.eigen ?? d.config.delen?.[q.k])?.beheer ?? d.config.beheer } });
const vormStijl = d => s => s === 'P' ? { radius: 7, color: '#fff', weight: 2, fillColor: vulVan(d), fillOpacity: 1 } : { color: s === 'V' && laat(d) ? kleurVan(d) : vulVan(d), fillColor: vulVan(d), weight: s === 'V' ? 2.5 : 6, fillOpacity: d.status === 'fris' ? .6 : beheerVan(d) ? .5 : .3, opacity: .95 };

const Z = { crit: 400, warn: 300, offline: 200, new: 150, ok: 0 }, TROSKLEUR = ['var(--crit)', '#e08a10', 'var(--off)', 'var(--violet)', 'var(--cobalt)'];
/** De maat van een vorm in wereldmaat, één keer uitgerekend per vorm. */
const maten = new Map(), maatVan = d => {
  const v = d.config?.vorm; if (!v) return 0; let g = maten.get(v); if (g !== undefined) return g;
  const p = leesVorm(v)?.flatMap(q => q.ringen[0]) ?? []; let a = 1, b = 1, c = 0, e = 0; for (const [lat, lng] of p) { const x = wx(lng), y = wy(lat); a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); e = Math.max(e, y); }
  g = p.length ? Math.hypot(c - a, e - b) : 0; if (maten.size > 60000) maten.clear(); maten.set(v, g); return g;
};
const kort = n => n < 10000 ? n.toLocaleString('nl-NL') : `${Math.floor(n / 1000)}k`, veel = (t, n) => `${n.toLocaleString('nl-NL')} ${n === 1 ? TYPES[t].label.toLowerCase() : TYPES[t].plural.toLowerCase()}`;
/** Een bolletje: het aantal, met een rand die laat zien hoe het met de assets erin gaat. Is alles dezelfde soort, dan staat het icoon erbij. */
function bolletje(t) {
  let p = 0; const rand = t.s.map((v, i) => { const van = p; p += v / t.n * 100; return v && `${TROSKLEUR[i]} ${van.toFixed(1)}% ${p.toFixed(1)}%`; }).filter(Boolean).join(','), let_ = t.s[0] + t.s[1], maat = Math.round(Math.min(84, 44 + Math.log10(t.n) * 10));
  return String(html`<span class="tros ${t.n > 99 && 'veel'}" style="--d:${maat}px;--rand:conic-gradient(${rand})"><span>${t.soort && icon(t.soort, 16)}<b>${kort(t.n)}</b></span>${let_ > 0 && let_ < t.n && html`<em class="${t.s[0] ? 'crit' : ''}">${kort(let_)}</em>`}</span>`);
}
/** Alle assets op de kaart. Tekent alleen wat in beeld is, en neemt samen wat te dicht op elkaar staat. Geeft een functie die de lijst zet; .kies(id) houdt één asset altijd los en groot. */
export function markers(map, onClick) {
  const have = new Map(), rustig = matchMedia('(prefers-reduced-motion: reduce)'), muis = matchMedia('(hover: hover)').matches;
  let doek, lijst = [], waarde = false, boom = trossen([]), gekozen = null, alles = false, uitTros = [], nu = null, kader = null, waaier = null, los = false;
  const plekken = new Map(), plekVan = z => plekken.get(z) ?? plekken.set(z, alles ? new Map() : naastElkaar(boom[z], z)).get(z); // per zoom: welke knop iets opschuift
  map.on('unload', () => { los = true; });
  /** Is het vlak zelf goed te zien, dan is het icoon niet nodig. Het komt terug als je uitzoomt of de asset kiest. */
  const icoon = m => { let groot = false; if (m.vorm) { const b = m.vorm.getBounds(), z = map.getZoom(), a = map.project(b.getNorthWest(), z), c = map.project(b.getSouthEast(), z); groot = Math.hypot(c.x - a.x, c.y - a.y) > 26; } m.getElement()?.classList.toggle('metvorm', groot); };
  map.on('zoomend', () => have.forEach(m => m.node.d && icoon(m)));
  /** De vorm ligt in een eigen laag onder de icoontjes. */
  const vorm = (m, d) => {
    const v = d.config?.vorm, delen = v ? delenStand(d) : [], vakken = delen.length ? delen : v ? maaivakken(d) : [], k = v && v + kleurVan(d) + vulVan(d) + vakken.map(q => q.stand + '' + q.ts + (q.eigen?.beheer ?? '')); if (m.vk === k) return; m.vk = k; m.vorm?.remove(); m.vorm = null; if (!v) return;
    if (!doek) { map.createPane('vorm').style.zIndex = 390; doek = L.canvas({ pane: 'vorm', tolerance: 5, padding: .3 }); }
    // Elk deel krijgt de kleur van de laatste beurt, en is apart aan te tikken.
    const klein = delen.length > 60 && { radius: 4, weight: 1 };
    m.vorm = vakken.length ? L.featureGroup(vakken.map(q => vormLaag(q.vorm, vormStijl(deelVan(d, q)), { renderer: doek, ...(q.soort === 'P' && klein) })?.on('click', () => onClick(d.id, delen.length ? q.k : undefined))).filter(Boolean)) : vormLaag(v, vormStijl(d), { renderer: doek })?.on('click', () => onClick(d.id));
    m.vorm?.addTo(map); keus?.bringToFront();
  };
  /** Het gekozen deel krijgt een duidelijke rand. */
  let keus = null, keusVorm = null; const kiesDeel = v => { if (v === keusVorm) return; keusVorm = v; keus?.remove(); keus = v && doek ? vormLaag(v, s => s === 'P' ? { radius: 9, color: '#0c3d20', weight: 3, fillColor: '#ffc21a', fillOpacity: 1 } : { color: '#eb9c00', weight: s === 'V' ? 4 : 9, fillColor: '#ffc21a', fillOpacity: .55 }, { renderer: doek, interactive: false }) : null; keus?.addTo(map); };
  /* Standaard is elk vlak een knop, net als de rest. Pas als je de knop indrukt zie je de vorm. Een bolletje laat de vormen zien die erin zitten, als het er niet te veel zijn. */
  const getoond = new Map(); let vast = null; // blijft te zien, ook als de asset niet gekozen is: je tekent er een gebied overheen
  function toonVlakken() {
    const wil = new Set(alles ? [] : [...uitTros, gekozen, vast].filter(id => id !== null)); for (const [id, o] of getoond) if (!wil.has(id)) { o.vorm?.remove(); getoond.delete(id); }
    for (const d of wil.size ? lijst : []) if (wil.has(d.id) && d.config?.vorm) { if (!getoond.has(d.id)) getoond.set(d.id, { id: 'a' + d.id }); vorm(getoond.get(d.id), d); }
  }
  /* Wil je alle vlakken altijd zien, en zit er een in een bolletje, dan blijft het toch gekleurd op de kaart staan. */
  let onder = null, onderWas = ''; const losOp = new Map(); // per zoom: wat al een eigen vorm op de kaart heeft
  const metVorm = () => lijst.filter(d => d.config?.vorm);
  function kleurOnder(anders) {
    const l = alles ? metVorm() : [], k = l.map(d => `${d.id}${kleurVan(d)}${vulVan(d)}${d.config.delen ? JSON.stringify(d.config.delen) : ''}${d.config.vorm.length}${maaivakken(d).map(q => q.stand).join('')}${d.config.vorm.slice(0, 24)}`).join(); if (k === onderWas && !(anders && onder)) return; onderWas = k; losOp.clear(); if (!l.length) { onder?.remove(); onder = null; return; }
    if (onder) return onder.redraw(); if (!map.getPane('vormonder')) map.createPane('vormonder').style.zIndex = 385;
    onder = kleurlaag('vormonder', (c, plek) => {
      const z = Math.min(DICHTBIJ, Math.max(VER, plek.z)), p = schaal(plek.z); if (!losOp.has(z)) losOp.set(z, new Set([...boom[z].k, ...boom[z].los].filter(t => t.d).map(t => t.d.id))); const los_ = losOp.get(z);
      for (const d of metVorm()) { if (los_.has(d.id)) continue; const g = maatVan(d) * p + 4, u = wx(d.lng) * p - plek.x * 256, w = wy(d.lat) * p - plek.y * 256; if (u + g < 0 || w + g < 0 || u - g > 256 || w - g > 256) continue;
        const verf = (v, e) => verfVorm(c, v, plek, vulVan(e), .45, laat(e) ? kleurVan(e) : vulVan(e)), vakken = maaivakken(d).length ? maaivakken(d) : d.config.delen ? delenStand(d) : []; if (!vakken.length) { verf(d.config.vorm, d); continue; } for (const q of vakken) verf(q.vorm, deelVan(d, q)); if (!maaivakken(d).length) continue; const rest = d.config.vorm.split('!').filter(q => q[0] !== 'V').join('!'); if (rest) verf(rest, d); }
    }, { minZoom: 11 }).addTo(map);
  }
  const niveau = () => Math.max(VER, Math.min(DICHTBIJ, Math.round(map.getZoom())));
  const pinHtml = d => {
    const pct = !d.beurt && d.value !== undefined && METRICS[TYPES[d.type].primary].unit === '%', rond = pct && d.status !== 'offline' && waarde;
    return String(html`<span class="ring ${d.status} ${beheerVan(d) && 'soort'}" data-pin="${d.id}" style="--v:${share(d) * 100}%${beheerVan(d) && `;--k:${beheerVan(d)}`}"><span>${rond ? html`${icon(d.type, 14)}${Math.round(d.value)}` : icon(d.type, 18)}</span>${waarde && !rond && !d.beurt && d.value !== undefined && html`<b>${fmt(TYPES[d.type].primary, d.value)}</b>`}</span>`);
  };
  /** Laat een pin of bolletje vanuit (of naar) een ander punt schuiven: zo valt een tros zichtbaar uit elkaar. */
  const schuif = (m, dx, dy, terug) => {
    const e = m.getElement()?.firstElementChild; if (!e?.animate) return null; const ver = { translate: `${dx}px ${dy}px`, scale: .35, opacity: 0 }, thuis = { translate: '0px 0px', scale: 1, opacity: 1 };
    return e.animate(terug ? [thuis, ver] : [ver, { opacity: 1, offset: .35 }, thuis], { duration: terug ? 200 : 340, easing: terug ? 'ease-in' : 'cubic-bezier(.2,.9,.25,1.08)', fill: terug ? 'forwards' : 'none' });
  };
  function zet(t, plek) {
    let m = have.get(t.id); const c = t.d ? pinHtml(t.d) : bolletje(t), naam = t.d ? t.d.name : `${t.n.toLocaleString('nl-NL')} assets, ${t.s[0] + t.s[1] ? `${(t.s[0] + t.s[1]).toLocaleString('nl-NL')} vragen aandacht` : 'alles in orde'}. Tik om in te zoomen`, ll = plek ?? (t.d ? [t.d.lat, t.d.lng] : map.unproject([t.x * schaal(20), t.y * schaal(20)], 20)), nieuw = !m;
    if (!m) {
      m = L.marker(ll, { icon: L.divIcon({ className: 'pinwrap', iconSize: [0, 0] }) }); m.on('click', () => m.node.d ? onClick(m.node.d.id) : opent(m.node)); m.addTo(map); have.set(t.id, m);
      if (!t.d && muis) m.bindTooltip(() => uitleg(m.node), { direction: 'top', className: 'trostip', offset: [0, -30], opacity: 1 });
    } else m.setLatLng(ll);
    m.node = t;
    if (m.content !== c || m.name !== naam) {
      m.content = c; m.name = naam; m.setIcon(L.divIcon({ className: 'pinwrap', html: c, iconSize: [0, 0] })).setZIndexOffset(t.d ? Z[t.d.status] : 500);
      const e = m.getElement(); if (e) { e.setAttribute('aria-label', naam); if (t.d) e.title = naam; }
    }
    if (t.d) { const ring = m.getElement()?.querySelector('.ring')?.classList; ring?.toggle('hot', t.d.id === gekozen); ring?.toggle('bijvorm', !alles && t.d.id === gekozen && !!t.d.config?.vorm); m.setZIndexOffset(t.d.id === gekozen ? 900 : Z[t.d.status]); if (alles) vorm(m, t.d); else if (m.vk) { m.vorm?.remove(); m.vk = m.vorm = null; } icoon(m); }
    return nieuw ? m : null;
  }
  const weg = (id, m) => { m.vorm?.remove(); m.remove(); if (have.get(id) === m) have.delete(id); };
  /** Wat er in een bolletje zit, voor wie er met de muis op staat. */
  function uitleg(t) {
    const per = {}; for (const d of bladeren(t)) per[d.type] = (per[d.type] ?? 0) + 1; const l = Object.entries(per).sort((a, b) => b[1] - a[1]), NAAM = ['aan de beurt', 'bijna aan de beurt', 'zonder verbinding', 'nog nieuw', 'in orde'];
    return String(html`<ul>${l.slice(0, 5).map(([k, n]) => html`<li>${icon(k, 17)}${veel(k, n)}</li>`)}${l.length > 5 && html`<li>en ${l.length - 5} andere soorten</li>`}</ul><p>${t.s.map((n, i) => n > 0 && html`<span><i style="background:${TROSKLEUR[i]}"></i>${n.toLocaleString('nl-NL')} ${NAAM[i]}</span>`)}</p>`);
  }
  /** Tik op een bolletje: vlieg erheen tot het uit elkaar valt. Staat alles op dezelfde plek, dan waaiert het uit. */
  function opent(t) {
    const v = bladeren(t).filter(d => d.config?.vorm); uitTros = v.length > 40 ? [] : v.map(d => d.id); toonVlakken();
    if (t.z >= DICHTBIJ || map.getZoom() >= DICHTBIJ) { waaier = waaier === t ? null : t; return teken(true); }
    const l = bladeren(t), k = L.latLngBounds(l.map(d => [d.lat, d.lng])), g = Math.max(...l.map(maatVan)), z = Math.min(DICHTBIJ, g && !alles ? Math.max(t.z + 1, Math.ceil(Math.log2(EIGEN * 1.01 / 256 / g))) : DICHTBIJ, Math.max(t.z + 1, Math.min(Math.round(map.getZoom()) + 3, map.getBoundsZoom(k, false, L.point(110, 150))))); // in stappen, zodat je de bolletjes uit elkaar ziet vallen
    if (rustig.matches) map.setView(k.getCenter(), z, { animate: false }); else map.flyTo(k.getCenter(), z, { duration: Math.min(1.1, .4 + (z - map.getZoom()) * .1) });
  }
  /** Zet precies neer wat bij deze zoom in beeld hoort. */
  function teken(alles) {
    if (los || !map._loaded) return; const z = niveau(), p = schaal(map.getZoom()), b = map.getBounds(), x0 = wx(b.getWest()), x1 = wx(b.getEast()), y0 = wy(b.getNorth()), y1 = wy(b.getSouth());
    if (!alles && nu === z && kader && x0 > kader[0] && x1 < kader[2] && y0 > kader[1] && y1 < kader[3]) return;
    const rx = (x1 - x0) * .3, ry = (y1 - y0) * .3; kader = [x0 - rx, y0 - ry, x1 + rx, y1 + ry]; if (waaier && nu !== z) waaier = null;
    const [a0, b0, a1, b1] = kader, ziet = (t, g = 0) => t.x + g > a0 && t.x - g < a1 && t.y + g > b0 && t.y - g < b1, zie = new Map(); let hier = false;
    for (const t of boom[z].k) if (ziet(t)) { zie.set(t.id, t); hier ||= t.d?.id === gekozen; } const op = plekVan(z); for (const t of boom[z].los) if (ziet(t, t.g)) { zie.set(t.id, t); hier ||= t.d.id === gekozen; }
    if (gekozen !== null && !hier) { const d = lijst.find(q => q.id === gekozen); if (d) { const t = { id: 'a' + d.id, d, x: wx(d.lng), y: wy(d.lat), n: 1, op: null }; if (ziet(t)) zie.set(t.id, t); } }
    // Staat alles op dezelfde plek, dan komen de assets in een kring om het bolletje te staan.
    const kring = new Map(); if (waaier && zie.has(waaier.id)) { const l = bladeren(waaier).slice(0, 40); l.forEach((d, i) => { const ring = Math.floor(i / 10), in_ = Math.min(10, l.length - ring * 10), h = i % 10 / in_ * 2 * Math.PI - Math.PI / 2 + ring * .3, r = 74 + ring * 58, t = { id: 'a' + d.id, d, op: waaier, x: waaier.x + Math.cos(h) * r / p, y: waaier.y + Math.sin(h) * r / p }; zie.set(t.id, t); kring.set(t.id, map.unproject([t.x * schaal(20), t.y * schaal(20)], 20)); }); }
    const eerder = new Set([...have.values()].map(m => m.node)), dezelfde = nu !== null && !rustig.matches && !document.hidden, straks_ = new Set(zie.values()), beweeg = dezelfde && zie.size < 260 && (nu !== z || kring.size > 0);
    for (const [id, m] of have) if (!zie.has(id)) {
      const doel = beweeg && !krimp && nu > z && hoortBij(m.node, straks_);
      if (doel) { have.delete(id); m.vorm?.remove(); m.off(); const g = schuif(m, (doel.x - m.node.x) * p, (doel.y - m.node.y) * p, true); if (g) g.onfinish = () => m.remove(); else m.remove(); } else weg(id, m);
    }
    for (const t of zie.values()) {
      const n = op.get(t), m = zet(t, kring.get(t.id) ?? (n && map.unproject([n.x * schaal(20), n.y * schaal(20)], 20))); if (!m || !beweeg) continue;
      const uit = (nu < z || kring.has(t.id)) && hoortBij(t, eerder); if (uit && uit !== t) schuif(m, (uit.x - t.x) * p, (uit.y - t.y) * p); else if (nu > z && t.kids) schuif(m, 0, 0);
    }
    nu = z;
  }
  // Uitzoomen: de bolletjes krimpen terwijl ze naar elkaar toe gaan, en daarna staat het grotere bolletje er.
  let krimp = false; const krimpt = aan => { krimp = aan; map.getPane('markerPane')?.classList.toggle('krimpt', aan); };
  map.on('zoomanim', e => { if (!rustig.matches && Math.round(e.zoom) < nu) krimpt(true); });
  map.on('zoom', () => { if (niveau() !== nu) teken(); }); map.on('move', () => teken()); map.on('zoomend moveend', () => { teken(); if (krimp) krimpt(false); }); map.on('click', () => { if (uitTros.length) { uitTros = []; toonVlakken(); } if (waaier) { waaier = null; teken(true); } });
  const zetLijst = (list, showValue, vlakken = false) => {
    const anders = vlakken !== alles || list.length !== lijst.length || list.some((d, i) => d !== lijst[i]); if (anders) { alles = vlakken; lijst = [...list]; boom = trossen(lijst, maatVan, alles ? undefined : EIGEN); plekken.clear(); waaier = null; losOp.clear(); }
    kleurOnder(anders); waarde = showValue; toonVlakken(); teken(true);
  };
  zetLijst.kies = id => { if (id === gekozen) return; gekozen = id; if (id !== null && !uitTros.includes(id)) uitTros = []; toonVlakken(); teken(true); };
  zetLijst.deel = kiesDeel; zetLijst.vast = id => { if (id === vast) return; vast = id; toonVlakken(); };
  return zetLijst;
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
/** Een lijn die niet op hele pixels wordt afgerond, want dat geeft kartels in bochten. */
const PANEEL = { straks: 335, route: 340 }; // onder de straatnamen (350), zodat die leesbaar blijven
const FijneLijn = L.Polyline.extend({ beforeAdd(map) { const p = this.options.pane; if (!map.getPane(p)) map.createPane(p).style.cssText = `z-index:${PANEEL[p]};pointer-events:none`; L.Polyline.prototype.beforeAdd.call(this, map); }, _projectLatlngs(l, uit, vak) {
  if (!(l[0] instanceof L.LatLng)) return l.forEach(q => this._projectLatlngs(q, uit, vak));
  const m = this._map, o = m.getPixelOrigin(); uit.push(l.map(q => { const p = m.project(q)._subtract(o); vak.extend(p); return p; }));
} });
export const fijneLijn = (l, o) => new FijneLijn(l, { smoothFactor: .3, pane: 'route', ...o });
/** Een ronde: de lijn over de weg, het begin en de genummerde stops. ik: het begin is je eigen plek. */
export function drawRoute(map, start, lijn, stops, ik, onClick) {
  const g = L.layerGroup().addTo(map), merk = (p, h, o) => L.marker([p.lat, p.lng], { ...o, icon: L.divIcon({ className: 'pinwrap', html: h, iconSize: [0, 0] }) }).addTo(g);
  if (lijn.length) for (const className of ['m-kant', 'm-weg']) fijneLijn(lijn, { className, interactive: false }).addTo(g);
  if (start) merk(start, ik ? '<span class="nik"></span>' : '<span class="depot">Start</span>', { interactive: false, zIndexOffset: 500 });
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

