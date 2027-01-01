// Waar een veegwagen kan rijden, volgens de BGT (Kadaster, open data): rijbaan, fietspad, parkeervak en plein. Niet over gras, stoep, water of door een huis.
// Onderweg tekenen we hiermee de echte straat. Het voorbeeld rijdt er zijn rit mee uit.
import { decode, walk } from './mvt.js';

const Z = 17, TEL = 2 ** Z, CEL = .5, R = Math.PI / 180;
export const WEG = 1, FIETS = 2, PARKEER = 3, PLEIN = 4, STOEP = 5, VERHARD = 6, ERF = 7, GROEN = 8, WATER = 9, HUIS = 10, SPOOR = 11;
const RANG = [SPOOR, ERF, GROEN, VERHARD, WATER, HUIS, STOEP, PLEIN, PARKEER, FIETS, WEG]; // wat later komt ligt erbovenop: een weg onder een gebouw of spoor door blijft een weg
function soort(laag, p) {
  if (laag === 'wegdeel') { const f = p.functie ?? ''; return /^rijbaan|woonerf|overweg|OV-baan|inrit/.test(f) ? WEG : f === 'fietspad' ? FIETS : f === 'parkeervlak' ? PARKEER : f === 'voetgangersgebied' ? PLEIN : /^voetpad/.test(f) ? STOEP : f === 'spoorbaan' ? SPOOR : 0; }
  return laag === 'begroeidterreindeel' || laag === 'ondersteunendwegdeel' ? GROEN : laag === 'onbegroeidterreindeel' ? /verhard/.test(p.fysiek_voorkomen ?? '') ? VERHARD : ERF : laag === 'waterdeel' ? WATER : laag === 'pand' ? HUIS : 0;
}

/** De kaartvakken van de BGT als vlakken in meters: { k: soort, groen: begroeid, ringen, doos }. m2(lat, lng) geeft de meters. */
export function bgtVakken(m2, haal = u => fetch(u).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status))) {
  const vakken = new Map(), lat = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / TEL))) / R, lng = x => x / TEL * 360 - 180, tx = ln => (ln + 180) / 360 * TEL, ty = la => (1 - Math.asinh(Math.tan(la * R)) / Math.PI) / 2 * TEL;
  function laad(a, b) {
    const s = a + '/' + b; if (vakken.has(s)) return vakken.get(s).p; const v = { l: null, p: null }; vakken.set(s, v); const [x0, y0] = m2(lat(b), lng(a)), [x1, y1] = m2(lat(b + 1), lng(a + 1)), adres = `https://api.pdok.nl/lv/bgt/ogc/v1/tiles/WebMercatorQuad/${Z}/${b}/${a}?f=mvt`;
    return v.p = haal(adres).catch(() => new Promise(k => setTimeout(k, 900)).then(() => haal(adres))).then(buf => {
      const uit = [], dingen = []; for (const [laag, l] of Object.entries(decode(new Uint8Array(buf)))) for (const o of l.items) { const wat = o.p.plus_type || o.p.type || ''; if (laag === 'openbareruimtelabel' && o.type === 1) { walk(o.geo, (u, w) => dingen.push({ naam: String(o.p.openbareruimtenaam ?? '').slice(0, 60), wat: o.p.openbareruimtetype ?? '', soort: 0, delen: [[[x0 + (x1 - x0) * u / l.extent, y0 + (y1 - y0) * w / l.extent]]] }), () => {}); continue; } if (o.type !== 3 || laag === 'scheiding') { if (['vegetatieobject', 'paal', 'put', 'bak', 'bord', 'straatmeubilair', 'scheiding', 'kast', 'mast'].includes(laag)) { const delen = [], p = (u, w) => [x0 + (x1 - x0) * u / l.extent, y0 + (y1 - y0) * w / l.extent]; walk(o.geo, (u, w) => delen.push([p(u, w)]), (u, w) => delen.at(-1).push(p(u, w))); dingen.push({ wat, soort: o.type, delen }); } continue; } const k = soort(laag, o.p); if (!k) continue; const ringen = [], doos = [Infinity, Infinity, -Infinity, -Infinity], p = (u, w) => { const q = [x0 + (x1 - x0) * u / l.extent, y0 + (y1 - y0) * w / l.extent]; doos[0] = Math.min(doos[0], q[0]); doos[1] = Math.min(doos[1], q[1]); doos[2] = Math.max(doos[2], q[0]); doos[3] = Math.max(doos[3], q[1]); return q; }; walk(o.geo, (u, w) => ringen.push([p(u, w)]), (u, w) => ringen.at(-1).push(p(u, w))); const hoog = +o.p.relatieve_hoogteligging || 0; uit.push({ k, groen: laag === 'begroeidterreindeel', stof: `${o.p.fysiek_voorkomen ?? ''} ${o.p.plus_fysiek_voorkomen ?? ''}`, spoor: o.p.functie === 'spoorbaan', hoog: hoog > 99 ? -1 : hoog, ringen, doos }); }
      v.l = uit; v.dingen = dingen; v.doos = [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)];
    }, () => { v.l = []; setTimeout(() => vakken.delete(s), 20000); });
  }
  const rond = ([a, b, c, d]) => { const uit = []; for (let x = Math.floor(tx(b)); x <= Math.floor(tx(d)); x++) for (let y = Math.floor(ty(c)); y <= Math.floor(ty(a)); y++) uit.push([x, y]); return uit; };
  return {
    /** doos: [lat, lng, lat, lng] van linksonder naar rechtsboven. Geeft de vlakken die er al zijn, en of er nog iets komt. */
    nu(doos) { const l = []; let wacht = false; for (const [x, y] of rond(doos)) { laad(x, y); const v = vakken.get(x + '/' + y); if (v?.l) l.push(...v.l); else wacht = true; } while (vakken.size > 40) vakken.delete(vakken.keys().next().value); return { l, wacht }; },
    /** Alles van één kaartvak, ook bomen, lantaarns en hekken. */
    rond, async vak(x, y) { const s = x + '/' + y; await laad(x, y); const v = vakken.get(s); if (v) { vakken.delete(s); vakken.set(s, v); } for (const [k, w] of vakken) { if (vakken.size <= 60) break; if (w.l) vakken.delete(k); } return v; },
    async haal(doos) { const r = rond(doos); await Promise.all(r.map(([x, y]) => laad(x, y))); return r.flatMap(([x, y]) => vakken.get(x + '/' + y)?.l ?? []); },
  };
}

/** Afstand tot de dichtstbijzijnde plek waar aan(i) geldt, in vakjes in het kwadraat (Felzenszwalb en Huttenlocher). */
export function afstand(b, h, aan) {
  const ver = new Float32Array(b * h), n = Math.max(b, h), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1); for (let i = 0; i < ver.length; i++) ver[i] = aan(i) ? 0 : 1e9;
  const rij = (begin, stap, m) => { for (let i = 0; i < m; i++) f[i] = ver[begin + i * stap]; let k = 0; v[0] = 0; z[0] = -1e18; z[1] = 1e18; for (let q = 1; q < m; q++) { let s; do { s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); } while (s <= z[k] && --k >= 0); k++; v[k] = q; z[k] = s; z[k + 1] = 1e18; } k = 0; for (let q = 0; q < m; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + f[v[k]]; } for (let i = 0; i < m; i++) ver[begin + i * stap] = d[i]; };
  for (let x = 0; x < b; x++) rij(x, b, h); for (let y = 0; y < h; y++) rij(y * b, 1, b); return ver;
}

/** Wat er ligt, in een ruitjesvel van cel bij cel meter. */
export function rooster([x0, y0, x1, y1], vlakken, cel = CEL) {
  const b = Math.ceil((x1 - x0) / cel), h = Math.ceil((y1 - y0) / cel), wat = new Uint8Array(b * h);
  const vul = (ringen, f) => { let onder = Infinity, boven = -Infinity; for (const r of ringen) for (const p of r) { onder = Math.min(onder, p[1]); boven = Math.max(boven, p[1]); } for (let j = Math.max(0, Math.floor((onder - y0) / cel)); j <= Math.min(h - 1, Math.ceil((boven - y0) / cel)); j++) { const y = y0 + (j + .5) * cel, s = []; for (const r of ringen) for (let i = 0, k = r.length - 1; i < r.length; k = i++) { const p = r[i], q = r[k]; if (p[1] > y !== q[1] > y) s.push((q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]) + p[0]); } s.sort((a, c) => a - c); for (let i = 0; i + 1 < s.length; i += 2) for (let x = Math.max(0, Math.ceil((s[i] - x0) / cel - .5)), e = Math.min(b - 1, Math.floor((s[i + 1] - x0) / cel - .5)); x <= e; x++) f(j * b + x); } };
  for (const k of RANG) for (const v of vlakken) if (v.k === k && v.doos[2] > x0 && v.doos[0] < x1 && v.doos[3] > y0 && v.doos[1] < y1) vul(v.ringen, i => { wat[i] = k; }); return { x0, y0, b, h, cel, wat, vul, op: (x, y) => { const i = Math.floor((x - x0) / cel), j = Math.floor((y - y0) / cel); return i < 0 || j < 0 || i >= b || j >= h ? 0 : wat[j * b + i]; } };
}
const rijdbaar = k => k >= WEG && k <= PLEIN;

/** doos: [x, y, x, y] in meters. vlakken: uit bgtVakken. eigen: ringen van de route zelf, daar mag hij altijd. */
export const rijvlak = (doos, vlakken, eigen) => vanVel(velVan(doos, vlakken, eigen));
/** De gegevens van een rijvlak: kan in een werker worden gemaakt en doorgegeven. */
export function velVan(doos, vlakken, eigen = []) {
  const { x0, y0, b, h, wat, vul } = rooster(doos, vlakken), mag = new Uint8Array(b * h); for (let i = 0; i < wat.length; i++) mag[i] = rijdbaar(wat[i]) ? 1 : 0; for (const r of eigen) vul(r, i => { mag[i] = 1; });
  const erin = afstand(b, h, i => !mag[i]), eruit = afstand(b, h, i => mag[i]), ver = new Float32Array(b * h); for (let i = 0; i < ver.length; i++) ver[i] = (mag[i] ? Math.sqrt(erin[i]) - .5 : .5 - Math.sqrt(eruit[i])) * CEL;
  return { x0, y0, b, h, wat, mag, ver };
}
export function vanVel({ x0, y0, b, h, wat, mag, ver }) {
  const erop = (x, y) => x > x0 + 1 && y > y0 + 1 && x < x0 + b * CEL - 1 && y < y0 + h * CEL - 1, plek = (x, y) => Math.floor((y - y0) / CEL) * b + Math.floor((x - x0) / CEL);
  /** Meters tot de rand van de weg; onder nul is ernaast. */
  const ruimte = (x, y) => { if (!erop(x, y)) return -1e3; const u = (x - x0) / CEL - .5, v = (y - y0) / CEL - .5, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = j * b + i; return (ver[k] * (1 - f) + ver[k + 1] * f) * (1 - g) + (ver[k + b] * (1 - f) + ver[k + b + 1] * f) * g; };
  return {
    ruimte, soort: (x, y) => erop(x, y) ? wat[plek(x, y)] : 0, mag: (x, y) => erop(x, y) && !!mag[plek(x, y)],
    /** De dichtstbijzijnde plek waar de wagen past (ruim: meters tot de rand). Is de weg daar te smal, dan het midden. Geeft [x, y], of null als er binnen max meter geen weg is. */
    duw(x, y, ruim = 1.25, max = 14) {
      if (ruimte(x, y) < -max) return null; let best = null, bs = -Infinity; for (let n = 0; n < 14; n++) { const s = ruimte(x, y); if (s > bs) { bs = s; best = [x, y]; } if (s >= ruim) break; const gx = ruimte(x + .5, y) - ruimte(x - .5, y), gy = ruimte(x, y + .5) - ruimte(x, y - .5), g = Math.hypot(gx, gy); if (g < .12) break; const stap = Math.max(.1, Math.min(ruim - s, s < 0 ? .3 - s : .5)); x += gx / g * stap; y += gy / g * stap; } return bs > 0 ? best : null;
    },
  };
}
