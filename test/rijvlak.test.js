import test from 'node:test';
import assert from 'node:assert/strict';
import { GROEN, HUIS, STOEP, WEG, rijvlak } from '../public/rijvlak.js';

const v = (k, a, b, c, d) => ({ k, ringen: [[[a, b], [c, b], [c, d], [a, d]]], doos: [a, b, c, d] });
// Een straat van zes meter breed met stoep, gras en een huis ernaast. De straat loopt ook onder een poort door.
const r = rijvlak([0, 0, 100, 60], [v(GROEN, 0, 0, 100, 60), v(STOEP, 0, 33, 100, 36), v(HUIS, 20, 36, 40, 50), v(HUIS, 70, 20, 80, 50), v(WEG, 0, 27, 100, 33)]);

test('de wagen blijft op de weg en houdt afstand tot de rand', () => {
  for (const y of [22, 26.5, 30, 34, 39]) { const [, b] = r.duw(30, y); assert.ok(b > 28 && b < 32, `${y} werd ${b}`); }
  assert.deepEqual(r.duw(30, 30), [30, 30], 'midden op de weg verandert er niets');
  assert.equal(r.duw(30, 55), null, 'veel te ver van de weg'); assert.equal(r.soort(30, 45), HUIS); assert.ok(r.mag(75, 30) && !r.mag(75, 40), 'onder de poort door');
  assert.ok(r.ruimte(30, 30) > 2.5 && r.ruimte(30, 45) < -11);
});
test('een smal pad: dan het midden', () => { const s = rijvlak([0, 0, 40, 20], [v(WEG, 0, 9, 40, 11)]), [, y] = s.duw(20, 13); assert.ok(Math.abs(y - 10) < .5); });
test('een stoep die bij de route hoort mag wel', () => { const s = rijvlak([0, 0, 40, 20], [v(STOEP, 0, 0, 40, 20)], [[[[0, 5], [40, 5], [40, 10], [0, 10]]]]); assert.ok(s.mag(20, 7) && !s.mag(20, 15)); });
