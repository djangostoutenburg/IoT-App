// De kaart van achter de wagen: jouw richting boven, en een beetje gekanteld, zodat je vooruit kijkt over de weg. Voor vegen en voor de navigatie.
const rad = Math.PI / 180, L = globalThis.L;
export const SCHUIN = 32, diep = H => Math.max(900, H * 1.45); // graden, en hoe ver het oog van de kaart staat: hoger is vlakker
/** Van een punt op het scherm (x naar rechts, y omhoog, vanaf de wagen) naar de platte kaart eronder. */
export function plat(x, y, a, P) { const s = Math.sin(a * rad), v = y * P / Math.max(P * .15, P * Math.cos(a * rad) - y * s); return [x * (P + v * s) / P, v]; }
/** Hoe ver de kaart rond de wagen moet doorlopen, hoe hij ook draait. Bij het navigeren van een ronde ligt bovenin een waas over de verte en op de computer staat links het paneel: daar hoeft geen kaart onder, en dat scheelt de helft aan tekenwerk. heel: toch alles, tot bovenaan. */
export function straal(cx, cy, W, H, a = SCHUIN, P = diep(H), heel = false) { return Math.ceil(Math.max(...[[W - cx, heel ? cy : cy * .88], [cx, heel ? cy : cy * .45], [Math.max(cx, W - cx), cy - H]].map(([x, y]) => Math.hypot(...plat(x, y, a, P))))); }
export const stand = (a, P, hoek, groot) => `perspective(${P.toFixed(0)}px) rotateX(${a.toFixed(2)}deg) rotate(${hoek.toFixed(2)}deg) scale(${groot.toFixed(4)})`;
/** Een tekenlaag die op de schuine kaart alleen het zichtbare stuk tekent, en dat scherper: de kaart staat daar vergroot. Plat is het een gewone laag. */
export function scherpDoek(opties) {
  const tel = matchMedia('(pointer: coarse)').matches, gewoon = L.Canvas.prototype._update;
  const Doek = L.Canvas.extend({ _update() { const map = this._map; if (!map.doos) return gewoon.call(this); if (map._animatingZoom && this._bounds) return; L.Renderer.prototype._update.call(this); const d = map.doos(150), b = this._bounds = L.bounds(map.containerPointToLayerPoint(d.min).round(), map.containerPointToLayerPoint(d.max).round()), c = this._container, s = b.getSize(), m = Math.min(4, (window.devicePixelRatio || 1) * 1.9, Math.sqrt((tel ? 8e6 : 15e6) / (s.x * s.y))); L.DomUtil.setPosition(c, b.min); c.width = m * s.x; c.height = m * s.y; c.style.width = s.x + 'px'; c.style.height = s.y + 'px'; this._ctx.scale(m, m); this._ctx.translate(-b.min.x, -b.min.y); this.fire('update'); },
    _updateTransform(c, z) { if (this._map.doos && z === this._zoom) L.DomUtil.setPosition(this._container, this._bounds.min); else L.Canvas.prototype._updateTransform.call(this, c, z); } }); // anders schuift de laag weg bij het wisselen van hoogte
  return new Doek(opties);
}
/** Wat zie je van de schuine kaart? st(): { r, hoek, groot, P, zijkant, voor, achter }, in beeldpunten vanaf de wagen. klein: de kleinste vergroting. */
export function kijkvak(st, klein) {
  return {
    /** Is dit punt van de kaart (vanaf de wagen) te zien, met rand eromheen? Zo tekenen en bewaren we geen stukken die toch buiten beeld liggen. */
    zicht(x, y, rand) { const { hoek, groot, P, zijkant, voor, achter } = st(), h = -hoek * rad, X = (x * Math.cos(h) + y * Math.sin(h)) * groot, Y = (x * Math.sin(h) - y * Math.cos(h)) * groot, m = rand * groot; return Y < voor + m && Y > -achter - m && Math.abs(X) < zijkant * (P + Math.max(0, Y) * Math.sin(SCHUIN * rad)) / P + m; },
    /** Het stuk kaart dat je ziet, als rechthoek. Wat daarbuiten ligt tekenen we niet: zo kan de rest veel scherper. */
    doos(rand) { const { r, hoek, P, zijkant, voor, achter } = st(), h = hoek * rad, b = (P + voor * Math.sin(SCHUIN * rad)) / P * zijkant, B = L.bounds([[-b, voor], [b, voor], [-zijkant, -achter], [zijkant, -achter]].map(([X, Y]) => { const x = X / klein, y = -Y / klein; return L.point(r + x * Math.cos(h) + y * Math.sin(h), r - x * Math.sin(h) + y * Math.cos(h)); })); return L.bounds(B.min.subtract([rand, rand]), B.max.add([rand, rand])); },
  };
}
/** Hoe ver je kijkt: opzij, vooruit en achteruit. */
export const reikt = (cx, cy, W, H, P) => ({ zijkant: Math.max(cx, W - cx), voor: plat(0, cy, SCHUIN, P)[1], achter: -plat(0, cy - H, SCHUIN, P)[1] });
/** bij, weg: hoeveel beeldpunten buiten beeld een vak erbij komt en weer weg mag. Een laag met losse vakken die op de schuine kaart alleen bewaart wat je ziet. Een iPhone heeft maar weinig geheugen voor tekenvlakken: is het vol, dan start hij de hele app opnieuw op. Nieuwe vakken komen er eerder bij dan ze weggaan, anders knippert de rand. */
export const alleenZicht = (bij, weg = bij) => ({
  _ziet(c, rand) { const map = this._map, s = this.getTileSize().x, p = L.point(c.x + .5, c.y + .5).multiplyBy(s).subtract(map.getPixelOrigin()).add(map._getMapPanePos()).subtract(map.getSize().divideBy(2)); return map.zicht(p.x, p.y, s * .71 + rand); },
  _isValidTile(c) { return L.GridLayer.prototype._isValidTile.call(this, c) && (!this._map.zicht || this._ziet(c, bij)); },
  _update(c) { const map = this._map; if (!map) return; if (map.zicht) for (const t of Object.values(this._tiles)) if (t.coords.z === this._tileZoom && !this._ziet(t.coords, weg)) t.current = false; L.GridLayer.prototype._update.call(this, c); if (map.zicht) { for (const t of Object.values(this._tiles)) if (t.coords.z === this._tileZoom && !this._ziet(t.coords, weg)) t.current = false; this._pruneTiles(); } },
});
const GREEP = ['dragging', 'touchZoom', 'scrollWheelZoom', 'doubleClickZoom'];

/**
 * map: de Leaflet-kaart in #map. el: het scherm eromheen. plaats(): [x, y, breedte, hoogte] waar de wagen op het scherm staat. los(): wordt geroepen als iemand de kaart zelf versleept.
 * beeld(p, koers, t, veegt, wens): één beeld van de rit. wens: hoe dichtbij, mag tussen twee niveaus in liggen. uit(): weer plat met het noorden boven.
 */
export function achterna(map, el, { plaats, los, zoom = 19, soort = '', rustig = .4, scheefst = 50 }) {
  const RIJDT = 1.55, // hoeveel de kaart minstens vergroot staat
    vlak = map.getContainer(), wagen = document.createElement('div'); wagen.className = 'kwagen ' + soort; wagen.hidden = true; wagen.innerHTML = '<i></i>'; vlak.after(wagen); const gewoon = map.mouseEventToContainerPoint;
  let aan = false, groot = RIJDT, hoek = 0, a = 0, P = 1000, r = 0, zijkant = 0, voor = 0, achter = 0, maatOud = '', vorig = 0, bij = null, gemeld = 0, getekend = 0, namen = 0, gezet = 999, gezetG = 1, doeken = [];
  function maat() {
    const [cx, cy, W, H] = plaats(), k = [cx, cy, W, H].map(Math.round).join(); if (k === maatOud) return; maatOud = k; P = diep(H); r = Math.ceil(straal(cx, cy, W, H, SCHUIN, P, true) / RIJDT) + 8; ({ zijkant, voor, achter } = reikt(cx, cy, W, H, P)); Object.assign(vlak.style, { inset: 'auto', left: cx - r + 'px', top: cy - r + 'px', width: 2 * r + 'px', height: 2 * r + 'px' }); wagen.style.left = cx + 'px'; wagen.style.top = cy + 'px'; const c = map.getCenter(); map.invalidateSize({ pan: false, animate: false }); map.setView(c, map.getZoom(), { animate: false }); bij = null;
  }
  /** Een tik op de schuine kaart hoort bij het punt dat je onder je vinger ziet. */
  const tik = e => { const [cx, cy] = plaats(), b = el.getBoundingClientRect(), [x, y] = plat(e.clientX - b.left - cx, cy - (e.clientY - b.top), a, P), h = -hoek * rad, g = map.schaal || 1, [u, v] = [x / g, -y / g]; return L.point(r + u * Math.cos(h) - v * Math.sin(h), r + u * Math.sin(h) + v * Math.cos(h)); };
  const { zicht, doos } = kijkvak(() => ({ r, hoek, groot, P, zijkant, voor, achter }), RIJDT);
  function uit() {
    if (!aan) return; aan = false; maatOud = ''; map.mouseEventToContainerPoint = gewoon; delete map.draai; delete map.schaal; delete map.zicht; delete map.doos; vlak.classList.remove('draait'); vlak.removeAttribute('style'); wagen.hidden = true; for (const [d, p] of doeken) d.options.padding = p; doeken = []; el.style.setProperty('--draai', '0deg'); el.style.setProperty('--klein', 1); const c = map.getCenter(); map.stop(); map.invalidateSize({ pan: false, animate: false }); map.setView(c, Math.min(18, map.getZoom()), { animate: false }); GREEP.forEach(g => map[g]?.enable()); map.fire('draai'); map.fire('kantel');
  }
  let greep = null; vlak.addEventListener('pointerdown', e => { greep = aan ? [e.clientX, e.clientY] : null; }); vlak.addEventListener('pointermove', e => { if (greep && aan && Math.hypot(e.clientX - greep[0], e.clientY - greep[1]) > 10) { greep = null; uit(); los(); } });
  return {
    uit, maat: () => aan && maat(), get aan() { return aan; },
    beeld(p, koers, t, veegt, wens = zoom) {
      if (!aan) { aan = true; hoek = koers === null ? 0 : -koers; a = 0; vorig = t; gezet = 999; getekend = 999; map.draai = 0; map.schaal = groot; map.zicht = zicht; map.doos = doos; map.mouseEventToContainerPoint = tik; map.stop(); GREEP.forEach(g => map[g]?.disable()); map.eachLayer(l => { if (l instanceof L.Canvas && l.options.padding > .06) { doeken.push([l, l.options.padding]); l.options.padding = .06; } }); map.setView(p, zoom, { animate: false }); maat(); vlak.classList.add('draait'); wagen.hidden = false; map.fire('kantel'); } // kleinere tekenvlakken: een telefoon kan geen hele grote aan
      const dt = Math.min(.1, Math.max(0, (t - vorig) / 1000)); vorig = t; let d = koers === null ? 0 : ((-koers - hoek + 540) % 360 + 360) % 360 - 180; hoek += d * (1 - Math.exp(-dt / rustig)); a += (SCHUIN - a) * (1 - Math.exp(-dt / .35)); if (SCHUIN - a < .05) a = SCHUIN;
      // Van hoogte wisselen zonder sprong: de kaart gaat een niveau op of neer en de vergroting vangt dat op.
      if (vlak.dataset.hoogte !== String(wens)) vlak.dataset.hoogte = wens; const z = map.getZoom(), hop = n => { groot *= 2 ** -n; bij = null; map.setView(p, z + n, { animate: false }); }; if (z > wens + .1) hop(-1); else if (wens >= z + 1 && groot > RIJDT * 1.96) hop(1);
      groot += (RIJDT * 2 ** Math.max(0, wens - map.getZoom()) - groot) * (1 - Math.exp(-dt / .9)); map.schaal = groot; vlak.style.transform = stand(a, P, hoek, groot); map.draai = hoek * rad; if (Math.abs(hoek - gezet) > .4 || Math.abs(groot - gezetG) > .01) { gezet = hoek; gezetG = groot; el.style.setProperty('--draai', hoek.toFixed(1) + 'deg'); el.style.setProperty('--klein', (1 / groot).toFixed(3)); }
      const scheef = koers === null ? 0 : ((koers + hoek + 540) % 360 + 360) % 360 - 180; wagen.firstChild.style.transform = `rotate(${Math.max(-scheefst, Math.min(scheefst, scheef)).toFixed(1)}deg)`; wagen.classList.toggle('veegt', !!veegt);
      if (!map._animatingZoom) { const q = map.project(p, map.getZoom()).subtract(map.getPixelOrigin()); L.DomUtil.setPosition(map._mapPane, L.point(r, r).subtract(q)); if (t - gemeld > 120) { gemeld = t; map.fire('move'); } if (!bij) bij = q; else if (q.distanceTo(bij) > 60) { bij = q; map.fire('moveend'); } }
      const s = Math.abs(hoek - getekend); if (s > 14 && t - namen > 350 || s > 4 && t - namen > 800) { getekend = hoek; namen = t; map.fire('draai'); }
    },
  };
}
