import test from 'node:test';
import assert from 'node:assert/strict';
import { autosIn, bouw, stofVan } from '../public/grond.js';
import { GROEN, HUIS, PARKEER, STOEP, VERHARD, WEG } from '../public/rijvlak.js';
import { stoffen, MATEN } from '../public/stoffen.js';

const blok = (k, x0, y0, x1, y1, stof = '', hoog = 0) => ({ k, stof, hoog, ringen: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]], doos: [x0, y0, x1, y1] });
const straat = [blok(WEG, 0, 0, 40, 6, 'open verharding'), blok(STOEP, 0, 6, 40, 8, 'open verharding'), blok(PARKEER, 0, -2, 40, 0, 'open verharding'), blok(GROEN, 0, 8, 40, 20, 'groenvoorziening'), blok(HUIS, 0, 20, 40, 30)];

test('elk vlak krijgt het materiaal dat er in het echt ligt', () => {
  assert.equal(stofVan(straat[0]), 'klinker'); assert.equal(stofVan(blok(WEG, 0, 0, 1, 1, 'gesloten verharding asfalt')), 'asfalt'); assert.equal(stofVan(straat[3]), 'gras'); assert.equal(stofVan(blok(VERHARD, 0, 0, 1, 1, 'onverhard')), 'zand'); assert.equal(stofVan(straat[4]), null);
});
test('de straat wordt gebouwd: oppervlak klopt, stoeprand langs de weg, alles kijkt omhoog', () => {
  const { delen, zet } = bouw({ l: straat, doos: [0, -5, 40, 35], dingen: [{ wat: 'boom', soort: 1, delen: [[[10, 12]]] }, { wat: 'boom', soort: 1, delen: [[[10, 3]]] }, { wat: 'lichtmast', soort: 1, delen: [[[20, 7]]] }] });
  const opp = d => { let s = 0; for (let t = 0; t < d.i.length; t += 3) { const [a, b, c] = [d.i[t], d.i[t + 1], d.i[t + 2]].map(i => [d.p[i * 3], -d.p[i * 3 + 2]]); const z = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); assert.ok(z > 0, 'omhoog'); s += z / 2; } return s; };
  assert.ok(Math.abs(opp(delen.klinker) - 240) < .01); assert.ok(Math.abs(opp(delen.tegel) - 80) < .01); assert.ok(Math.abs(opp(delen.gras) - 480) < .01); assert.ok(delen.band.i.length > 30);
  assert.equal(zet.boom.length, 5, 'geen boom midden op de weg'); assert.equal(zet.lamp.length, 5); assert.ok(Math.abs(Math.cos(zet.lamp[3]) + 1) < .1, 'lamp wijst naar de weg');
  for (const d of Object.values(delen)) assert.equal(d.u.length / 2, d.p.length / 3);
});
test('auto\'s staan helemaal in het parkeervak en langs de weg', () => {
  const a = autosIn(blok(PARKEER, 0, 0, 60, 2)); assert.ok(a.length > 2 && a.length <= 10); for (const [x, y, h] of a) { assert.ok(x > 1.9 && x < 58.1 && y > 0 && y < 2); assert.ok(Math.abs(Math.sin(h)) > .99); }
});
test('elk materiaal is er, en herhaalt zonder gaten', () => {
  const n = new Set(); for (const s of stoffen(true)) { n.add(s.naam); assert.equal(s.kleur.length, s.n * s.n * 4); for (let i = 3; i < s.kleur.length; i += 997 * 4) assert.equal(s.kleur[i], 255); } assert.deepEqual([...n].sort(), Object.keys(MATEN).sort());
});
