// Onderweg bij het vegen: de echte straat op de kaart, met links en rechts een stippellijn in de goot. Achter de borstel wordt de stippellijn rechts van de wagen groen.
import { spoorLijnen } from './shared/spoor.js';
import { meters, rechtsVan } from './stoeplijn.js';
const L = window.L, VERS = 35, NOG = '#56636e', SCHOON = '#25a52c', OPZIJ = 1.1; // hoever de wagen naast de goot rijdt, in meters

/** lijnen: wat er op de kaart staat. v: de volger uit spoor.js. plek(p, koers, t, veegt) geeft terug waar de wagen op de kaart hoort: met de borstel in de goot. verf(): de kleuren opnieuw. */
export function goten(map, lijnen, v, machine) {
  const M = meters(lijnen[0].lijn[0]), werker = new Worker(new URL('./veeggrond.js', import.meta.url), { type: 'module' }), wacht = new Map(); let nr = 0, op = null, punten = [], stukken = [], strepen = [], vegen = [], was = '', schuif = [0, 0], vorig = 0, dood = false, gehad = 0;
  werker.postMessage({ begin: lijnen[0].lijn[0], lijnen: lijnen.map(o => { const k = v.kanten(o); return { lijn: o.lijn, q: o.q, twee: k.twee, lang: k.lang }; }) });
  map.createPane('veeggrond').style.cssText = 'z-index:300;pointer-events:none'; map.createPane('goten').style.cssText = 'z-index:349;pointer-events:none';
  const Grond = L.GridLayer.extend({ createTile(c, klaar) { const el = document.createElement('canvas'), dpr = Math.min(2, Math.ceil(window.devicePixelRatio || 1)), s = 512; el.width = el.height = s * dpr; const id = ++nr; wacht.set(id, beeld => { if (beeld) { el.getContext('2d').drawImage(beeld, 0, 0); beeld.close(); } klaar(null, el); }); werker.postMessage({ tegel: { id, x: c.x, y: c.y, z: c.z, s, dpr } }); return el; } }), grond = new Grond({ tileSize: 512, pane: 'veeggrond', minZoom: 17, maxZoom: 21, updateWhenIdle: false, updateWhenZooming: false, updateInterval: 120, keepBuffer: 1 }).addTo(map);
  const doek = L.canvas({ pane: 'goten', padding: .06 }); doek.options.interactive = false; const lijn = (color, weight) => L.polyline([], { renderer: doek, pane: 'goten', interactive: false, smoothFactor: 0, color, weight, opacity: 1, lineCap: 'round' }).addTo(map), nog = lijn(NOG, 5), schoon = lijn(SCHOON, 7);
  werker.onmessage = ({ data: d }) => { if (dood) return; if (d.tegel) { wacht.get(d.tegel)?.(d.beeld); wacht.delete(d.tegel); } else leg(d.goten); };
  function leg(l) {
    punten = []; gehad = 0; stukken = l; strepen = []; for (const g of l) { const n = g.p.length, i0 = punten.length; g.p.forEach(([x, y], i) => { const a = g.p[i ? i - 1 : g.rond ? n - 1 : 0], b = g.p[i < n - 1 ? i + 1 : g.rond ? 0 : i], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; punten.push({ x, y, o: lijnen[g.o[i]], s: g.s[i], kant: g.kant[i], dx: (b[0] - a[0]) / d, dy: (b[1] - a[1]) / d, vers: false, langs: false }); }); for (let i = 0; i + 1 < n; i += 3) strepen.push({ m: i0 + i + 1, p: g.p.slice(i, i + 3).map(p => M.terug(...p)) }); }
    nog.setLatLngs(strepen.map(s => s.p)); for (const b of vegen) raak(b); was = ''; verf(); map.getContainer().classList.toggle('goten', strepen.length > 0); map.getContainer().dataset.goten = strepen.length;
  }
  /** De borstel zit rechts: alleen de goot die met de wagen mee loopt wordt schoon. */
  function raak([x, y, fx, fy]) { let n = 0; for (const q of punten) if (!q.vers && Math.abs(q.x - x) < 2.4 && Math.abs(q.y - y) < 2.4 && (!q.kant || q.dx * fx + q.dy * fy > .3) && v.kanten(q.o).per < 2) { q.vers = true; n++; } return n; }
  /** Het stuk spoor dat er sinds de vorige keer bij kwam. Te snel gereden telt niet. */
  function spoor() { if (!op || v.spoor.length <= gehad) return; for (const { hard, punten: l } of spoorLijnen(v.spoor.slice(Math.max(0, gehad - 1)), machine)) if (!hard) for (let i = 1, a = M.m2(...l[0]); i < l.length; i++) { const b = M.m2(...l[i]); if (Math.min(Math.abs(a[0] - op[0]), Math.abs(b[0] - op[0])) < 150 && Math.min(Math.abs(a[1] - op[1]), Math.abs(b[1] - op[1])) < 150) rechtsVan(punten, a, b); a = b; } gehad = v.spoor.length; }
  function verf() {
    if (!punten.length) return; spoor();
    const bak = new Map(), klaar = punten.map(q => { let k = bak.get(q.o); if (!k) { k = v.kanten(q.o); if (q.o === v.nu.u?.o && k.R.length + k.L.length + k.beide.length) k.vol = false; bak.set(q.o, k); } return q.vers || k.vol || q.langs && (k.twee ? q.kant > 0 ? k.R : k.L : k.beide).some(([a, b]) => q.s >= a - 1 && q.s <= b + 1); }); // de straat waar je nu rijdt laat precies zien wat er geveegd is
    let i0 = 0; for (const { p, rond } of stukken) { const n = p.length; for (let j = 0; j < n;) { let e = j; while (e < n && klaar[i0 + e] === klaar[i0 + j]) e++; const groen = klaar[i0 + j]; if (e - j < (groen && !punten.slice(i0 + j, i0 + e).some(q => q.vers) ? 13 : 7) && (j || rond) && (e < n || rond) && n > 20) for (let k = j; k < e; k++) klaar[i0 + k] = !klaar[i0 + k]; j = e; } i0 += n; } // losse vlekjes op een kruising
    const l = strepen.filter(s => klaar[s.m]), k = l.map(s => s.m).join(); if (k === was) return; was = k; schoon.setLatLngs(l.map(s => s.p)); map.getContainer().dataset.groen = l.length;
  }
  return {
    verf, weg() { dood = true; werker.terminate(); },
    plek(p, koers, t, veegt) {
      const [x, y] = M.m2(...p); if (!op || Math.hypot(x - op[0], y - op[1]) > VERS) { op = [x, y]; werker.postMessage({ bij: op }); } if (koers === null) return M.terug(x + schuif[0], y + schuif[1]);
      const fx = Math.sin(koers * Math.PI / 180), fy = Math.cos(koers * Math.PI / 180); let d = 4.5, wil = [0, 0]; if (veegt) for (const q of punten) { const ex = q.x - x, ey = q.y - y; if (Math.abs(ex) > 5 || Math.abs(ey) > 5 || q.kant && q.dx * fx + q.dy * fy < .6) continue; const langs = ex * fx + ey * fy, opzij = ex * fy - ey * fx, w = q.kant ? OPZIJ : 0, e = Math.abs(opzij - w) + Math.abs(langs) * .7; if (e < d) { d = e; wil = [(opzij - w) * fy, -(opzij - w) * fx]; } }
      const f = 1 - Math.exp(-Math.min(.1, Math.max(0, (t - vorig) / 1000)) / .6); vorig = t; schuif = [schuif[0] + (wil[0] - schuif[0]) * f, schuif[1] + (wil[1] - schuif[1]) * f]; const a = x + schuif[0], b = y + schuif[1];
      if (veegt) { const l = vegen.at(-1); if (!l || Math.hypot(a - l[0], b - l[1]) > .6) { const s = [a, b, fx, fy]; vegen.push(s); while (vegen.length > 60) vegen.shift(); if (raak(s)) verf(); } } return M.terug(a, b);
    },
  };
}
