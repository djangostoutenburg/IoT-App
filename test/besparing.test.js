import test from 'node:test';
import assert from 'node:assert/strict';
import { SAMEN, VOORBEELD, WERK, alleenWagen, omgerekend, perDagVan, samen, scheelt } from '../shared/besparing.js';

const S = { ...SAMEN, ...VOORBEELD.samen }, bak = { ...WERK.bak, ...VOORBEELD.bak }, veeg = { ...WERK.veeg, ...VOORBEELD.veeg };
test('niets ingevuld is nul euro, zonder verborgen bedragen', () => {
  const r = samen(Object.values(WERK), SAMEN); assert.equal(r.minder.euro, 0); assert.equal(r.nu.euro, 0); assert.equal(r.minder.co2, 0); assert.equal(r.minder.dagen, 104);
  const w = scheelt({ ...WERK.bak, kost: '150' }); assert.equal(w.minder.euro, 104 * 150); assert.equal(w.minder.personeel, 0); assert.equal(scheelt({ ...WERK.bak, kost: '' }).minder.euro, 0);
  assert.equal(scheelt(WERK.bak, { ...SAMEN, loon: 10 }).minder.euro, 832 * 10); assert.equal(scheelt({ ...WERK.bak, liter: 10 }).minder.euro, 0, 'liters zonder prijs');
});
test('van 5 naar 3 dagen, per post', () => {
  const r = scheelt(bak, S); assert.equal(r.minder.dagen, 104); assert.equal(r.minder.uren, 832); assert.equal(r.minder.wagen, 15600); assert.equal(r.minder.personeel, 37440); assert.equal(Math.round(r.minder.brandstof), 2808);
  assert.equal(Math.round(r.minder.euro), 55848); assert.equal(Math.round(r.nu.euro), 139620); assert.equal(Math.round(r.straks.euro), 83772);
});
test('meer wagens en mensen tellen mee, en nooit een min', () => {
  assert.equal(scheelt({ ...veeg, wagens: 2 }, S).minder.dagen, 104); assert.equal(scheelt({ ...veeg, mensen: 2 }, S).minder.uren, 832);
  assert.equal(scheelt({ ...bak, nu: 2, straks: 5 }, S).minder.euro, 0); assert.equal(scheelt({ ...bak, kost: -50, liter: 'x', mensen: 0 }, S).minder.euro, 0);
});
test('de wagen per uur, dag, week of maand', () => {
  const w = (kost, eenheid) => ({ ...veeg, kost, eenheid }); assert.equal(perDagVan(w(40, 'uur')), 320); assert.equal(perDagVan(w(300, 'dag')), 300); assert.equal(perDagVan(w(1500, 'week')), 300); assert.equal(Math.round(perDagVan(w(6500, 'maand'))), 300);
  assert.equal(perDagVan(w(40, 'uur'), { ...S, uren: 6 }), 240); assert.equal(perDagVan(w(40, 'uur'), { ...S, uren: '' }), 0); assert.equal(omgerekend(w(300, 'dag'), 'maand'), 6500); assert.equal(omgerekend(w(300, 'dag'), 'uur'), 37.5);
});
test('alleen de wagen: personeel en brandstof tellen niet mee', () => { const r = scheelt(bak, alleenWagen(S)).minder; assert.equal(r.euro, 15600); assert.equal(r.euro, r.wagen); assert.equal(scheelt({ ...bak, kost: 40, eenheid: 'uur' }, alleenWagen(S)).minder.euro, 104 * 320); assert.equal(S.loon, 45); });
test('alleen wat aanstaat telt mee', () => { const s = samen([bak, { ...veeg, aan: true }, { ...WERK.gras, ...VOORBEELD.gras }], S); assert.equal(Math.round(s.minder.euro), 93444); assert.equal(samen([], S).minder.euro, 0); });
