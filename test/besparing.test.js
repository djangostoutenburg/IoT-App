import test from 'node:test';
import assert from 'node:assert/strict';
import { SAMEN, WERK, samen, scheelt } from '../shared/besparing.js';

test('van 5 naar 3 dagen met de prullenbakwagen', () => {
  const r = scheelt(WERK.bak); assert.equal(r.dagen, 104); assert.equal(r.uren, 832); assert.equal(r.perDag, 8 * 45 + 150 + 15 * 1.8); assert.equal(Math.round(r.euro), 55848); assert.equal(r.liter, 1560);
});
test('meer wagens en mensen tellen mee, en nooit een min', () => {
  assert.equal(scheelt({ ...WERK.veeg, wagens: 2 }).dagen, 104); assert.equal(scheelt({ ...WERK.veeg, mensen: 2 }).uren, 832);
  assert.equal(scheelt({ ...WERK.bak, nu: 2, straks: 5 }).euro, 0); assert.equal(scheelt({ ...WERK.bak, dag: -50, liter: 'x', mensen: 0 }).euro, 0);
});
test('alleen wat aanstaat telt mee', () => {
  const l = Object.values(WERK), s = samen(l, SAMEN); assert.equal(s.dagen, 156); assert.equal(s.euro, scheelt(WERK.bak).euro + scheelt(WERK.veeg).euro); assert.equal(samen([], SAMEN).euro, 0);
});
