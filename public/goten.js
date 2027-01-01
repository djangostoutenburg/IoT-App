// Onderweg bij het vegen: de echte straat op de kaart, met links en rechts een stippellijn in de goot. Achter de borstel wordt de stippellijn rechts van de wagen groen.
import { spoorLijnen } from './shared/spoor.js';
import { borstel, inGoot, meters } from './stoeplijn.js';
const L = window.L, VERS = 35, VER = 190, TEL = matchMedia('(pointer: coarse)').matches, NOG = '#56636e', SCHOON = '#25a52c';

/** lijnen: wat er op de kaart staat. v: de volger uit spoor.js. plek(p, koers, t, veegt) geeft terug waar de wagen op de kaart hoort: met de borstel in de goot. verf(): de kleuren opnieuw. */
export function goten(map, lijnen, v, machine) {
  const M = meters(lijnen[0].lijn[0]), werker = new Worker(new URL('./veeggrond.js', import.meta.url), { type: 'module' }), wacht = new Map(); let nr = 0, op = null, punten = [], stukken = [], strepen = [], vegen = [], was = '', schuif = [0, 0], vorig = 0, dood = false, gehad = 0, hier = null, eerder = null, nu = null, los = true, tel = 0;
  werker.postMessage({ begin: lijnen[0].lijn[0], lijnen: lijnen.map(o => { const k = v.kanten(o); return { lijn: o.lijn, q: o.q, twee: k.twee, lang: k.lang }; }) });
  map.createPane('veeggrond').style.cssText = 'z-index:300;pointer-events:none'; map.createPane('goten').style.cssText = 'z-index:349;pointer-events:none';
  const Grond = L.GridLayer.extend({ createTile(c, klaar) { const el = document.createElement('canvas'), dpr = TEL ? 3 : Math.max(3, Math.min(4, Math.ceil((window.devicePixelRatio || 1) * 1.9))), s = 256; el.width = el.height = s * dpr; const id = ++nr; wacht.set(id, beeld => { if (beeld) { if (el.width) el.getContext('2d')?.drawImage(beeld, 0, 0); beeld.close(); } klaar(null, el); }); werker.postMessage({ tegel: { id, x: c.x, y: c.y, z: c.z, s, dpr } }); return el; },
    // Alleen de vakken die je ziet, met een rand eromheen voor in de bocht: dat scheelt een iPhone veel geheugen.
    _isValidTile(c) { if (!L.GridLayer.prototype._isValidTile.call(this, c)) return false; if (!map.zicht) return false; const p = L.point(c.x + .5, c.y + .5).multiplyBy(256).subtract(map.getPixelOrigin()).add(map._getMapPanePos()).subtract(map.getSize().divideBy(2)); return map.zicht(p.x, p.y, 230); },
    _update(c) { if (map.zicht) for (const t of Object.values(this._tiles)) if (t.coords.z === this._tileZoom && !this._isValidTile(t.coords)) t.current = false; L.GridLayer.prototype._update.call(this, c); if (map.zicht) this._pruneTiles(); } }), grond = new Grond({ tileSize: 256, pane: 'veeggrond', minZoom: 17, maxZoom: 21, updateWhenIdle: false, updateWhenZooming: false, updateInterval: 120, keepBuffer: 1 }).addTo(map);
  // Zelf bepalen hoe fijn dit doek is: de kaart staat vergroot, en een iPhone weigert een te groot doek.
  const Doek = L.Canvas.extend({ _update() { if (map._animatingZoom && this._bounds) return; L.Renderer.prototype._update.call(this); if (map.doos) { const d = map.doos(150); this._bounds = L.bounds(map.containerPointToLayerPoint(d.min).round(), map.containerPointToLayerPoint(d.max).round()); } const b = this._bounds, c = this._container, s = b.getSize(), m = map.zicht ? Math.min(4, (window.devicePixelRatio || 1) * 1.9, Math.sqrt((TEL ? 9e6 : 15e6) / (s.x * s.y))) : .1; L.DomUtil.setPosition(c, b.min); c.width = m * s.x; c.height = m * s.y; c.style.width = s.x + 'px'; c.style.height = s.y + 'px'; this._ctx.scale(m, m); this._ctx.translate(-b.min.x, -b.min.y); this.fire('update'); } });
  const doek = new Doek({ pane: 'goten', padding: .06 }); doek.options.interactive = false; const lijn = (color, weight) => L.polyline([], { renderer: doek, pane: 'goten', interactive: false, smoothFactor: 0, color, weight, opacity: 1, lineCap: 'round' }).addTo(map), nog = lijn(NOG, 3.1), schoon = lijn(SCHOON, 4.4);
  map.grof = 1; map.on('kantel', klein); const opnieuw = () => doek._map && doek._update(); map.on('draai', opnieuw); // onder de echte straat ligt de gewone kaart alleen als vangnet
  werker.onmessage = ({ data: d }) => { if (dood) return; if (d.tegel) { wacht.get(d.tegel)?.(d.beeld); wacht.delete(d.tegel); } else leg(d.goten); };
  function leg(l) {
    punten = []; gehad = 0; eerder = nu = null; stukken = l; strepen = []; for (const [nr, g] of l.entries()) { const n = g.p.length, i0 = punten.length; g.p.forEach(([x, y], i) => { const a = g.p[i ? i - 1 : g.rond ? n - 1 : 0], b = g.p[i < n - 1 ? i + 1 : g.rond ? 0 : i], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; punten.push({ x, y, o: lijnen[g.o[i]], s: g.s[i], kant: g.kant[i], dx: (b[0] - a[0]) / d, dy: (b[1] - a[1]) / d, g: nr, schoon: 0 }); }); for (let i = 0; i + 1 < n; i += 3) strepen.push({ m: i0 + i + 1, p: g.p.slice(i, i + 3).map(p => M.terug(...p)) }); }
    nog.setLatLngs(strepen.map(s => s.p)); vegen.forEach((b, i) => { const a = vegen[i - 1]; if (!a || b[2] || Math.abs(b[0] - op[0]) > VER || Math.abs(b[1] - op[1]) > VER) nu = null; else nu = borstel(punten, a, b, 4, 2, nu); }); was = ''; verf(); map.getContainer().classList.toggle('goten', strepen.length > 0); klein(); map.getContainer().dataset.goten = strepen.length;
  }
  /** De lijnen door het midden zijn nu onzichtbaar: dan hoeven ze ook geen geheugen te kosten. Ligt de kaart weer plat, dan staan ze er meteen weer. */
  function klein() { if (map.draai !== undefined && strepen.length) map.eachLayer(l => { if (l instanceof L.Canvas && ['wegen', 'wegrand', 'kanten'].includes(l.options.pane) && l.options.padding > -.4) { l.options.padding = -.48; l._update(); } }); }
  /** Waar eerder is gereden, uit het bewaarde spoor. Het nieuwste stukje wacht tot de wagen op het scherm er voorbij is: anders loopt het groen voor hem uit. Te snel gereden telt niet. */
  function spoor() {
    if (!op) return; const S = v.spoor; for (; gehad < S.length; gehad++) { if (!gehad) continue; const p = S[gehad - 1], q = S[gehad], a = M.m2(...p), b = M.m2(...q); if (hier && S.length - gehad <= 5 && (hier[0] - b[0]) * (b[0] - a[0]) + (hier[1] - b[1]) * (b[1] - a[1]) < Math.hypot(b[0] - a[0], b[1] - a[1])) break;
      if (Math.min(Math.abs(a[0] - op[0]), Math.abs(b[0] - op[0])) > VER || Math.min(Math.abs(a[1] - op[1]), Math.abs(b[1] - op[1])) > VER || spoorLijnen([p, q], machine)[0]?.hard !== false) { eerder = null; continue; } eerder = borstel(punten, a, b, 7, 1, eerder); }
  }
  /** Groen is alleen waar de borstel echt langs kwam. Een hele straat in één keer groen kan alleen als iemand hem zelf heeft afgevinkt. */
  function verf() {
    if (!punten.length) return; spoor();
    const bak = new Map(), klaar = punten.map(q => { let k = bak.get(q.o); if (!k) bak.set(q.o, k = v.kanten(q.o)); return k.hand || q.schoon > 0 && (k.per < 2 || (q.kant > 0 ? k.R : k.L).some(([a, b]) => q.s >= a && q.s <= b)); });
    const ver = q => !hier || Math.hypot(q.x - hier[0], q.y - hier[1]) > 10;
    let i0 = 0; for (const { p, rond } of stukken) { const n = p.length; for (let j = 0; j < n;) { let e = j; while (e < n && klaar[i0 + e] === klaar[i0 + j]) e++; const deel = punten.slice(i0 + j, i0 + e), wis = klaar[i0 + j] ? e - j < 4 && deel.every(q => q.schoon < 2) : e - j < 5 && deel.every(ver); if (wis && (j || rond) && (e < n || rond) && n > 20) klaar.fill(!klaar[i0 + j], i0 + j, i0 + e); j = e; } i0 += n; } // losse vlekjes en gaatjes, maar nooit vlak bij de wagen
    const l = strepen.filter(s => klaar[s.m]), k = l.map(s => s.m).join(); if (k === was) return; was = k; schoon.setLatLngs(l.map(s => s.p)); map.getContainer().dataset.groen = l.length;
  }
  return {
    verf, weg() { dood = true; map.off('kantel', klein); map.off('draai', opnieuw); delete map.grof; werker.terminate(); },
    plek(p, koers, t, veegt) {
      const [x, y] = M.m2(...p); if (!op || Math.hypot(x - op[0], y - op[1]) > VERS) { op = [x, y]; werker.postMessage({ bij: op }); } if (koers === null) return M.terug(x + schuif[0], y + schuif[1]);
      const fx = Math.sin(koers * Math.PI / 180), fy = Math.cos(koers * Math.PI / 180), wil = veegt ? inGoot(punten, x, y, fx, fy) : [0, 0];
      const f = 1 - Math.exp(-Math.min(.1, Math.max(0, (t - vorig) / 1000)) / .6); vorig = t; schuif = [schuif[0] + (wil[0] - schuif[0]) * f, schuif[1] + (wil[1] - schuif[1]) * f]; const a = x + schuif[0], b = y + schuif[1];
const was = hier; hier = [a, b]; // vegen: elk punt waar de borstel was, en of daar een nieuw stuk begint
      if (!veegt) nu = null, los = true; else { const l = vegen.at(-1), d = l ? Math.hypot(a - l[0], b - l[1]) : 99; if (los || d > 12) { los = false; nu = null; vegen.push([a, b, true]); } else if (d > .5) { vegen.push([a, b, false]); nu = borstel(punten, l, hier, 4, 2, nu); if (nu.n) verf(); } } if (!was || Math.hypot(a - was[0], b - was[1]) > .01 && ++tel % 30 === 0) verf(); return M.terug(a, b);
    },
  };
}
