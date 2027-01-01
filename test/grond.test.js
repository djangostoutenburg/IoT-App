import test from 'node:test';
import assert from 'node:assert/strict';
import { bouw, stofVan } from '../public/grond.js';
import { GROEN, HUIS, PARKEER, STOEP, VERHARD, WEG } from '../public/rijvlak.js';

const blok = (k, x0, y0, x1, y1, stof = '', hoog = 0) => ({ k, stof, hoog, ringen: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]], doos: [x0, y0, x1, y1] });
const straat = [blok(WEG, 0, 0, 40, 6, 'open verharding'), blok(STOEP, 0, 6, 40, 8, 'open verharding'), blok(PARKEER, 0, -2, 40, 0, 'open verharding'), blok(GROEN, 0, 8, 40, 20, 'groenvoorziening'), blok(HUIS, 0, 20, 40, 30)];

test('elk vlak krijgt het materiaal dat er in het echt ligt', () => {
  assert.equal(stofVan(straat[0]), 'klinker'); assert.equal(stofVan(blok(WEG, 0, 0, 1, 1, 'gesloten verharding asfalt')), 'asfalt'); assert.equal(stofVan(straat[3]), 'gras'); assert.equal(stofVan(blok(VERHARD, 0, 0, 1, 1, 'onverhard')), 'zand'); assert.equal(stofVan(straat[4]), null);
});
test('de straat wordt gebouwd: oppervlak klopt, stoeprand langs de weg, alles kijkt omhoog', () => {
  const { delen, zet } = bouw({ l: straat, doos: [0, -5, 40, 35], dingen: [{ wat: 'boom', soort: 1, delen: [[[10, 12]]] }, { wat: 'boom', soort: 1, delen: [[[10, 3]]] }, { wat: 'lichtmast', soort: 1, delen: [[[20, 7]]] }] });
  const opp = d => { let s = 0; for (let t = 0; t < d.i.length; t += 3) { const [a, b, c] = [d.i[t], d.i[t + 1], d.i[t + 2]].map(i => [d.p[i * 3], -d.p[i * 3 + 2]]); const z = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); assert.ok(z > 0, 'omhoog'); s += z / 2; } return s; };
  assert.ok(Math.abs(opp(delen.klinker) - 240) < .01); assert.ok(Math.abs(opp(delen.tegel) - 80) < .01); assert.ok(Math.abs(opp(delen.gras) - 480) < .01); { const { p, i } = delen.band; let op = 0; for (let t = 0; t < i.length; t += 3) { const [a, b, c] = [i[t], i[t + 1], i[t + 2]].map(k => [p[k * 3], -p[k * 3 + 2]]), z = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); assert.ok(z > -1e-6, 'stoeprand kijkt omhoog'); op += z / 2; } assert.ok(op > 11, 'stoeprand ' + op); }
  assert.equal(zet.boom.length, 5, 'geen boom midden op de weg'); assert.equal(zet.lamp.length, 5); assert.ok(Math.abs(Math.cos(zet.lamp[3]) + 1) < .1, 'lamp wijst naar de weg');
  for (const d of Object.values(delen)) assert.equal(d.n.length, d.p.length);
});
