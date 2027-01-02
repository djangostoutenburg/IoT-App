// Tekent de kaart van Nederland uit lijnen in plaats van plaatjes. Daardoor is hij op elk zoomniveau
// en op elk scherm scherp. Bron: BRT Achtergrondkaart (PDOK) en het Nationaal Wegenbestand.
import { decode, walk } from './mvt.js';
import { alleenZicht } from './kantel.js';
const L = window.L;

const LEVELS = [7, 9, 11, 14]; // van deze niveaus halen we vakken; daartussen en daarboven schalen we
const FILL = { terreinvlak: { bos: '#c5dfb8', zand: '#fbf3c4', heide: '#e2bfd1', 'grasland: dras, moeras, riet': '#dcebcd', 'bebouwd gebied': '#e8e2ea', aanlegsteiger: '#b8b4b0', kassengebied: '#e6e9ee', steenglooing: '#c9c5c1' }, waterdeelvlak: { zee: '#9fd0ee', 'meer, plas': '#9fd0ee', waterloop: '#9fd0ee', droogvallend: '#b7dcf1' } };
const LAND = '#f8f6f2', SEA = '#9fd0ee';
//             vulling    rand      meters  minimaal aantal pixels
const ROAD = { straat: ['#ffffff', '#cfc8cc', 5.5, .9], 'lokale weg': ['#ffffff', '#bfb6ba', 6.5, 1.1], 'regionale weg': ['#fdf0a0', '#cdb86a', 8, 1.5], hoofdweg: ['#fbe27a', '#cfa437', 10, 1.9], autosnelweg: ['#f7c04a', '#cf8413', 13, 2.4] };
const LINES = { hekwerk: ['#b5b0ac', .8], muur: ['#a09a96', 1.2], geluidswering: ['#8f8a86', 1.6], aanlegsteiger: ['#a9a4a0', 1.6], hoogspanningsleiding: ['#b9b4c0', .8], stuw: ['#6f7c86', 2], sluisdeur: ['#6f7c86', 2], 'strekdam krib golfbreker': ['#a9a4a0', 2] };
const level = z => LEVELS.findLast(l => l <= Math.max(7, z >= 13 ? 14 : z));

/** Kaartvakken rechtstreeks van PDOK. */
export const pdok = {
  get: async (z, x, y) => { const r = await fetch(`https://api.pdok.nl/kadaster/brt-achtergrondkaart/ogc/v1/tiles/WebMercatorQuad/${z}/${y}/${x}?f=mvt`); if (r.status === 404 || r.status === 204) return null; if (!r.ok) throw Error('Kaart: ' + r.status); return new Uint8Array(await r.arrayBuffer()); },
  names: z => z >= 15 ? 16 : 14,
};
/** Kaartvakken uit meegeleverde bundels, voor het losse voorbeeld. */
export function bundled(names) {
  const have = new Map(names.map((n, i) => [n, i])), files = {}; // bestanden heten naar hun plek in de lijst
  return {
    get: async (z, x, y) => {
      const name = z < 11 ? 'basis' : [z, 13, 12, 11, 10, 9, 8].filter(g => g <= z).map(g => `${z}-${g}-${x >> (z - g)}-${y >> (z - g)}`).find(n => have.has(n));
      if (!name) return null;
      const file = await (files[name] ??= fetch(`k/${have.get(name)}.json`).then(r => { if (!r.ok) throw Error('Kaart: ' + r.status); return r.json(); }).catch(e => { delete files[name]; throw e; }));
      const s = file[`${z}-${x}-${y}`]; if (!s) return null;
      const raw = Uint8Array.from(atob(s), c => c.charCodeAt(0));
      return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    },
    names: () => 14,
  };
}

/** Bewaart gelezen vakken, met voor elke soort één tekenpad. */
function store(source) {
  const have = new Map();
  const read = async (z, x, y) => {
    const bytes = await source.get(z, x, y); if (!bytes?.length) return null;
    const t = { paths: {}, labels: [] };
    for (const [name, l] of Object.entries(decode(bytes))) {
      const k = 1 / l.extent;
      for (const f of l.items) {
        const kind = f.p.v ?? f.p.vistext ?? '', label = f.p.n ?? f.p.label ?? f.p.naam;
        if (name === 'annotaties' || name === 'straatnamen' || name === 'straten' || name === 'waterlabellijn') {
          const lines = []; walk(f.geo, (px, py) => lines.push([px * k, py * k]), (px, py) => lines.at(-1).push(px * k, py * k));
          if (label) t.labels.push({ layer: name, kind, text: String(label), size: f.p.s ?? f.p.size, lines });
        } else if (f.type > 1) {
          const p = (t.paths[name] ??= {})[kind] ??= new Path2D();
          walk(f.geo, (px, py) => p.moveTo(px * k, py * k), (px, py) => p.lineTo(px * k, py * k), () => p.closePath());
        }
      }
    }
    return t;
  };
  return (z, x, y) => {
    const key = `${z}/${x}/${y}`; let p = have.get(key);
    if (p) have.delete(key); else { p = read(z, x, y); p.catch(() => have.delete(key)); }
    have.set(key, p); if (have.size > 400) have.delete(have.keys().next().value);
    return p;
  };
}
/** Alle vakken van een niveau binnen een gebied in wereldpixels. Ontbreekt er één, dan het grovere vak eronder. */
async function area(get, z, lv, x0, y0, x1, y1, fallback = true) {
  const w = 256 * 2 ** (z - lv), n = 2 ** lv, jobs = [];
  for (let x = Math.max(0, Math.floor(x0 / w)); x <= Math.min(n - 1, Math.floor((x1 - .01) / w)); x++) for (let y = Math.max(0, Math.floor(y0 / w)); y <= Math.min(n - 1, Math.floor((y1 - .01) / w)); y++) jobs.push((async () => {
    const box = { cx: x * w, cy: y * w, cw: w };
    for (let l = lv; l !== undefined; l = fallback ? LEVELS.findLast(i => i < l) : undefined) {
      const d = lv - l, t = await get(l, x >> d, y >> d);
      if (t) return { t, l, x: (x >> d) * w * 2 ** d, y: (y >> d) * w * 2 ** d, w: w * 2 ** d, ...box };
    }
  })());
  return (await Promise.all(jobs)).filter(Boolean);
}

function paint(ctx, tiles, z, ox, oy, dpr) {
  const px = m => m * 2 ** z / 96400; // meters naar pixels, op de breedte van Nederland
  const each = (layer, f) => {
    for (const q of tiles) {
      const p = q.t.paths[layer]; if (!p) continue;
      ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, -ox * dpr, -oy * dpr);
      ctx.beginPath(); ctx.rect(q.cx, q.cy, q.cw, q.cw); ctx.clip();
      ctx.translate(q.x, q.y); ctx.scale(q.w, q.w);
      f(p, 1 / q.w, q); ctx.restore();
    }
  };
  const fill = (path, c) => { ctx.fillStyle = c; ctx.fill(path); };
  const line = (path, c, w, dash = []) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.setLineDash(dash); ctx.stroke(path); };
  ctx.lineJoin = ctx.lineCap = 'round';
  each('nederland', p => { for (const k in p) fill(p[k], k === '(zee)water' ? SEA : LAND); });
  each('terreinvlak', p => { for (const k in p) { const c = FILL.terreinvlak[k] ?? FILL.terreinvlak[k.split(':')[0]]; if (c) fill(p[k], c); } });
  each('waterdeelvlak', p => { for (const k in p) if (FILL.waterdeelvlak[k]) fill(p[k], FILL.waterdeelvlak[k]); });
  if (z >= 14) each('waterdeellijn', (p, u) => { for (const k in p) line(p[k], SEA, u * Math.max(z < 15 ? .5 : .8, px(k.includes('3-6') ? 4.5 : 1.6))); });
  if (z >= 15) each('inrichtingselementlijn', (p, u) => { for (const k in p) if (LINES[k]) line(p[k], LINES[k][0], u * LINES[k][1]); });
  if (z >= 14) each('gebouwvlak', (p, u) => { for (const k in p) { fill(p[k], z < 16 ? '#e9e3e1' : '#e3ddda'); if (z >= 16) line(p[k], '#b9afac', u * (z > 17 ? 1.2 : .8)); } });
  each('registratiefgebiedlijn', (p, u) => { for (const k in p) if (k !== 'land/grens (NL)') line(p[k], '#9c8fa6', u * (k[0] === 'l' ? 1.6 : 1), [u * 7, u * 4]); });
  const roads = (tunnel, f) => each('wegdeellijn', (p, u) => { for (const base in ROAD) for (const k in p) if (k.startsWith(base) && k.includes('tunnel') === tunnel) { const s = ROAD[base], ramp = k.includes('oprit') ? .6 : 1; f(p[k], u, s, Math.max(s[3] * (z < 9 ? .55 : z < 11 ? .75 : z < 14 ? .9 : 1.2), px(s[2])) * ramp, base); } });
  const edge = z >= 17 ? 2 : z >= 13 ? 1.4 : 1;
  ctx.lineCap = 'butt';
  roads(true, (p, u, s, w) => line(p, '#d8d3d6', u * w, [u * 6, u * 4]));
  ctx.lineCap = 'round';
  roads(false, (p, u, s, w, base) => { if (z >= 13 || base !== 'straat') line(p, s[1], u * (w + edge)); });
  roads(false, (p, u, s, w) => line(p, s[0], u * w));
  ctx.lineCap = 'butt';
  each('spoorbaandeellijn', (p, u) => { for (const k in p) { const w = u * Math.max(z < 11 ? 1 : 2, px(k === 'tram' ? 1.5 : 2.6)); if (k.includes('tunnel')) line(p[k], '#aaa5a5', w, [u * 5, u * 5]); else { line(p[k], '#7d7878', w); if (z >= 12 && k !== 'tram') line(p[k], '#ffffff', w * .55, [u * 9, u * 9]); } } });
}

// Tijdens het rijden tekenen we de vakken om de beurt, een paar milliseconden per beeld. Zo hapert de kaart niet als er een hele rij bij komt.
const wachtrij = []; let bezig = false;
function werk() { const t = performance.now(); do wachtrij.shift()(); while (wachtrij.length && performance.now() - t < 5); if (bezig = wachtrij.length > 0) straks(); }
const straks = () => document.hidden ? setTimeout(werk, 30) : requestAnimationFrame(werk);
const opBeurt = f => { wachtrij.push(f); if (!bezig) { bezig = true; straks(); } };

export const Ground = L.GridLayer.extend({
  ...alleenZicht(110, 230),
  // Ook tijdens het vegen bijladen, en alvast een rand (vooruit, in pixels) buiten beeld.
  options: { tileSize: 512, maxZoom: 21, updateWhenZooming: false, updateWhenIdle: false, updateInterval: 100, keepBuffer: 2, vooruit: 200 },
  initialize(get, o) { this.get = get; L.setOptions(this, o); },
  _getTiledPixelBounds(center) { const b = L.GridLayer.prototype._getTiledPixelBounds.call(this, center), v = this.options.vooruit; return L.bounds(b.min.subtract([v, v]), b.max.add([v, v])); },
  createTile(c, done) {
    const el = document.createElement('canvas'), dpr = this.options.scherp ?? Math.min(this._map?.draai === undefined ? 3 : this._map.grof ?? 2, Math.max(1, window.devicePixelRatio || 1)), s = this.options.tileSize, z = c.z;
    el.width = el.height = s * dpr;
    area(this.get, z, level(z - (this.options.grover ?? 0)), c.x * s, c.y * s, (c.x + 1) * s, (c.y + 1) * s)
      .then(t => { const teken = () => { const ctx = el.width && el.getContext('2d'); if (ctx) paint(ctx, t, z, c.x * s, c.y * s, dpr); done(null, el); }; this._map?.rijdt ? opBeurt(teken) : teken(); }).catch(e => done(e, el));
    return el;
  },
});

/** Alle namen op één doek boven de kaart, zodat ze nooit over elkaar of over een rand van een vak vallen. */
export const Names = L.Renderer.extend({
  options: { pane: 'names', padding: .25 },
  initialize(get, names) { this.get = get; this.names = names; L.Renderer.prototype.initialize.call(this, {}); },
  onAdd(map) { if (!map.getPane('names')) { const p = map.createPane('names'); p.style.zIndex = 350; p.style.pointerEvents = 'none'; } return L.Renderer.prototype.onAdd.call(this, map); },
  _initContainer() { this._container = document.createElement('canvas'); this._container.setAttribute('aria-hidden', 'true'); },
  _destroyContainer() { this.run = 0; this._container.remove(); this._container.width = 0; delete this._container; },
  _update() {
    if (this._map._animatingZoom && this._bounds) return;
    this.options.padding = this._map.draai === undefined ? .25 : .07; // een gedraaide kaart is al groter dan het scherm
    L.Renderer.prototype._update.call(this); // bepaalt het gebied
    if (this._map.doos) { const d = this._map.doos(120), m = this._map; this._bounds = L.bounds(m.containerPointToLayerPoint(d.min).round(), m.containerPointToLayerPoint(d.max).round()); }
    const map = this._map, z = map.getZoom(), run = this.run = (this.run || 0) + 1, b = this._bounds, size = b.getSize(), o = map.getPixelOrigin().add(b.min), x1 = o.x + size.x, y1 = o.y + size.y;
    if (this.z !== z) { this.z = z; this._container.width = 0; } // namen van het vorige niveau staan verkeerd
    const lv = level(z), nl = this.names(z), water = Math.min(11, lv);
    const pick = (l, layers, fb) => area(this.get, z, l, o.x, o.y, x1, y1, fb).then(ts => ts.flatMap(q => q.t.labels.filter(a => layers.includes(a.layer)).map(a => ({ ...a, q }))));
    Promise.all([pick(lv, ['annotaties'], true), z >= 14 ? pick(nl, ['straatnamen', 'straten'], false) : [], z >= 8 ? pick(water, ['waterlabellijn'], false) : []]).then(all => {
      if (run !== this.run || !this._container) return;
      const groot = map.schaal ?? 1, el = this._container, dpr = Math.min(map.doos ? 4 : 3, Math.max(1, window.devicePixelRatio || 1) * groot, Math.sqrt((map.draai === undefined ? 14e6 : map.doos && !matchMedia('(pointer: coarse)').matches ? 15e6 : 8e6) / (size.x * size.y))); // iPhones weigeren een groter doek
      el.width = size.x * dpr; el.height = size.y * dpr; el.style.width = size.x + 'px'; el.style.height = size.y + 'px';
      L.DomUtil.setPosition(el, b.min);
      const ctx = el.getContext('2d'); if (!ctx) return; ctx.setTransform(dpr / groot, 0, 0, dpr / groot, 0, 0);
      names(ctx, all.flat(), z, o, size.multiplyBy(groot), map.draai ?? 0, groot);
    }).catch(() => {});
  },
  _updatePaths() {},
});

const FONT = "'Public Sans', system-ui, sans-serif";
/** draai: hoek waarmee de hele kaart gedraaid op het scherm staat; namen blijven rechtop. groot: hoeveel de kaart is vergroot; namen blijven even groot. */
function names(ctx, list, z, o, size, draai, groot) {
  const cells = new Map(), used = new Map();
  const free = (boxes, claim) => { // botst een van deze vierkantjes met iets wat er al staat?
    for (const [x, y, r] of boxes) for (let i = Math.floor((x - r) / 40); i <= Math.floor((x + r) / 40); i++) for (let j = Math.floor((y - r) / 40); j <= Math.floor((y + r) / 40); j++) {
      const k = i * 10000 + j; if (claim) (cells.get(k) ?? cells.set(k, []).get(k)).push([x, y, r]); else if (cells.get(k)?.some(([a, b, q]) => Math.abs(a - x) < q + r && Math.abs(b - y) < q + r)) return false;
    }
    return true;
  };
  const far = (id, x, y, d) => (used.get(id) ?? []).every(([a, b]) => Math.hypot(a - x, b - y) > d);
  const put = (a, x, y, angle, w, h, draw, gap) => {
    const n = Math.max(1, Math.ceil(w / h)), boxes = Array.from({ length: n }, (_, i) => { const t = ((i + .5) / n - .5) * w; return [x + Math.cos(angle) * t, y + Math.sin(angle) * t, h / 2 + 1]; });
    if (!far(a.text, x, y, gap) || !free(boxes)) return;
    free(boxes, true); (used.get(a.text) ?? used.set(a.text, []).get(a.text)).push([x, y]);
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle); draw(); ctx.restore();
  };
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const write = (text, color, halo = 'rgba(255,255,255,.92)', wide = 3.5) => { ctx.strokeStyle = halo; ctx.lineWidth = wide; ctx.strokeText(text, 0, 0); ctx.fillStyle = color; ctx.fillText(text, 0, 0); };
  const X = (a, v) => (a.q.x + v * a.q.w - o.x) * groot, Y = (a, v) => (a.q.y + v * a.q.w - o.y) * groot;
  const inside = a => (a.q.w === a.q.cw) || [[a.q.x + a.lines[0][0] * a.q.w, a.q.cx], [a.q.y + a.lines[0][1] * a.q.w, a.q.cy]].every(([v, c]) => v >= c && v < c + a.q.cw);
  const points = list.filter(a => a.layer === 'annotaties' && a.lines.length && inside(a)), road = /^[AN]-wegnummers/;
  for (const a of points.filter(a => a.kind === 'plaatsnamen').sort((a, b) => (b.size || 0) - (a.size || 0))) for (const [x, y] of a.lines) {
    const px = Math.min(22, (a.size || 9) * 1.35 + Math.max(0, z - 11) * .8); ctx.font = `600 ${px}px ${FONT}`;
    put(a, X(a, x), Y(a, y), -draai, ctx.measureText(a.text).width + 6, px + 4, () => write(a.text, '#1d2a22'), 60);
  }
  for (const a of points.filter(a => road.test(a.kind))) for (const [x, y] of a.lines) {
    ctx.font = `600 11px ${FONT}`; const w = ctx.measureText(a.text).width + 9, A = a.kind[0] === 'A';
    put(a, X(a, x), Y(a, y), -draai, w + 4, 18, () => { ctx.fillStyle = A ? '#c62b1f' : '#f4cf3a'; ctx.beginPath(); ctx.roundRect(-w / 2, -8, w, 16, 3); ctx.fill(); ctx.fillStyle = A ? '#fff' : '#2b2500'; ctx.fillText(a.text, 0, .5); }, 180);
  }
  if (z < 18) for (const a of points.filter(a => /^(wijk|buurt|sluis)namen/.test(a.kind) || a.kind === 'deltawerken')) for (const [x, y] of a.lines) {
    const px = Math.min(16, 12 + Math.max(0, z - 14)); ctx.font = `500 ${px}px ${FONT}`;
    put(a, X(a, x), Y(a, y), -draai, ctx.measureText(a.text).width + 6, px + 4, () => write(a.text, '#5b5563'), 120);
  }
  const along = (items, font, color, h, gap) => {
    ctx.font = font; const widths = {};
    for (const a of items) for (const l of a.lines) {
      const w = widths[a.text] ??= ctx.measureText(a.text).width + 8, p = [], d = [0];
      for (let i = 0; i < l.length; i += 2) { p.push([X(a, l[i]), Y(a, l[i + 1])]); if (i) d.push(d.at(-1) + Math.hypot(p.at(-1)[0] - p.at(-2)[0], p.at(-1)[1] - p.at(-2)[1])); }
      const len = d.at(-1); if (len < w * .9) continue;
      const at = s => { let i = 1; while (i < d.length - 1 && d[i] < s) i++; const t = (s - d[i - 1]) / (d[i] - d[i - 1] || 1); return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t]; };
      const room = len - w, n = Math.max(0, Math.floor(room / Math.max(gap / 2, 60))), tries = room <= 0 ? [len / 2] : Array.from({ length: Math.min(n, 400) + 1 }, (_, i) => n ? w / 2 + room * i / n : len / 2).sort((q, r) => Math.abs(q - len / 2) - Math.abs(r - len / 2));
      for (const s of tries) {
        const [x, y] = at(s); if (x < 0 || y < 0 || x > size.x || y > size.y) continue;
        const e = at(Math.max(0, s - w / 2)), f = at(Math.min(len, s + w / 2)), dx = f[0] - e[0], dy = f[1] - e[1];
        const mx = (e[0] + f[0]) / 2, my = (e[1] + f[1]) / 2; if (Math.hypot(dx, dy) < w * .88 || Math.hypot(mx - x, my - y) > h * .45) continue; // te bochtig
        let r = Math.atan2(dy, dx); if (Math.cos(r + draai) < 0) r += Math.PI; // nooit op de kop
        put(a, (x + mx) / 2, (y + my) / 2, r, w, h, () => write(a.text, color, undefined, 3), gap);
      }
    }
  };
  along(list.filter(a => a.layer === 'waterlabellijn'), `italic 500 ${z >= 15 ? 13 : 12}px ${FONT}`, '#1c6ea8', 17, 420);
  const own = list.some(a => a.layer === 'straten'), px = z >= 18 ? 14 : z >= 16 ? 12.5 : 11.5;
  along(list.filter(a => a.layer === (own && z >= 15 ? 'straten' : 'straatnamen')), `500 ${px}px ${FONT}`, '#3c363b', px + 4, z >= 17 ? 380 : 300);
}

export function vectorMap(map, source) {
  const get = store(source), g = L.layerGroup([new Ground(get, { tileSize: 2048, scherp: .375, grover: 2, vooruit: 700, keepBuffer: 1, zIndex: 0 }), new Ground(get, { zIndex: 1 }), new Names(get, source.names)]);
  document.fonts?.load(`500 12px ${FONT}`).then(() => g.eachLayer(l => l instanceof Names && l._map && l._update()));
  map.on('draai', () => g.eachLayer(l => l instanceof Names && l._map && l._update()));
  return g.addTo(map);
}
