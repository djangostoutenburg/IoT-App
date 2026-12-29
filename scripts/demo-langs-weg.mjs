// Schuift de plekken van de demo naar de kant van de dichtste weg, zodat de navigatie tot bij de asset rijdt. Vlakken blijven liggen. Draai dit na demo-plekken.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { PLEKKEN } from '../public/demo-plekken.js';
import { dichtsteWeg, meter, wegennet, zoekRoute } from '../shared/weg.js';
const net = wegennet(), F = 'public/demo-plekken.js', KANT = 7, uit = PLEKKEN.map(p => [...p]); let n = 0;
for (const p of uit) {
  if (p[3]) continue; const w = await dichtsteWeg(net, { lat: p[1], lng: p[2] }, 'auto'); if (!w || w.ver < KANT + 2) continue;
  const kx = Math.cos(p[1] * Math.PI / 180), vrij = q => uit.every(o => o === p || meter([o[2], o[1]], q) > 14), l = [];
  for (let i = 1; i < w.e.pts.length; i++) { // beide kanten van de weg, om de twee meter
    const a = w.e.pts[i - 1], b = w.e.pts[i], len = meter(a, b); if (len < 1) continue; const dx = (b[0] - a[0]) * kx / len, dy = (b[1] - a[1]) / len;
    for (let s = 0; s <= len; s += 2) for (const k of [1, -1]) { const t = s / len, q = [a[0] + (b[0] - a[0]) * t - k * dy * KANT / kx, a[1] + (b[1] - a[1]) * t + k * dx * KANT]; l.push([meter(q, [p[2], p[1]]), q]); }
  }
  const q = l.sort((a, b) => a[0] - b[0]).find(x => vrij(x[1]))?.[1]; if (q) { p[1] = +q[1].toFixed(6); p[2] = +q[0].toFixed(6); n++; }
}
// Kan de auto er dan nog niet bij, bijvoorbeeld door een afgesloten straat, dan komt de plek waar de route wel eindigt.
const hart = { lat: uit.reduce((s, p) => s + p[1], 0) / uit.length, lng: uit.reduce((s, p) => s + p[2], 0) / uit.length };
for (const p of uit) {
  if (p[3]) continue; const r = await zoekRoute(net, hart, { lat: p[1], lng: p[2] }).catch(() => null); if (!r || r.voet <= 12) continue;
  const lijn = [...r.punten].reverse(), kx = Math.cos(p[1] * Math.PI / 180), vrij = q => uit.every(o => o === p || meter([o[2], o[1]], q) > 14); let klaar = false;
  for (let i = 1; i < lijn.length && !klaar; i++) { const a = lijn[i - 1], b = lijn[i], len = meter(a, b); for (let s = 0; s < len && !klaar; s += 2) for (const k of [1, -1]) {
    const q = [a[0] + (b[0] - a[0]) * s / len - k * (b[1] - a[1]) / len * KANT / kx, a[1] + (b[1] - a[1]) * s / len + k * (b[0] - a[0]) * kx / len * KANT]; if (!klaar && vrij(q)) { p[1] = +q[1].toFixed(6); p[2] = +q[0].toFixed(6); n++; klaar = true; }
  } }
}
const kop = readFileSync(F, 'utf8').split('\n')[0].replace(/( Daarna naar de kant van de weg geschoven.*)?$/, ' Daarna naar de kant van de weg geschoven met scripts/demo-langs-weg.mjs.');
writeFileSync(F, `${kop}\nexport const PLEKKEN = [\n${uit.map(p => '  ' + JSON.stringify(p)).join(',\n')},\n];\n`); console.log(`${n} van ${uit.length} verschoven`);
