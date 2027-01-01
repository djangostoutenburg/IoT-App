import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BEHEER, beheerUit, kenmerken, maten, niveauUit, vinkjes } from '../shared/kenmerk.js';
import { vormVan } from '../shared/vorm.js';
import { TYPES } from '../shared/types.js';

const need = (g, t) => { if (!g) throw Error(t); };
test('beheer, niveau en vinkjes: alleen wat bij de soort hoort', () => {
  assert.deepEqual(kenmerken('gras', { beheer: 'extensief', niveau: 'A+', kenmerk: ['afvoer', 'talud', 'afvoer'], uitvoerder: ' Jansen ', bestek: '' }, need), { beheer: 'extensief', niveau: 'A+', kenmerk: ['afvoer', 'talud'], uitvoerder: 'Jansen' });
  assert.deepEqual(kenmerken('gras', { beheer: null, niveau: '', kenmerk: [] }, need), {});
  for (const c of [{ beheer: 'knot' }, { beheer: 'toString' }, { niveau: 'E' }, { kenmerk: ['rups'] }, { kenmerk: 'afvoer' }, { bestek: 'x'.repeat(81) }]) assert.throws(() => kenmerken('gras', c, need));
  assert.ok(Object.keys(BEHEER).every(t => TYPES[t])); assert.deepEqual(Object.keys(vinkjes('bank')), ['verkeer', 'bereik']);
});
test('herkent het beheer uit een lijst van een gemeente', () => {
  for (const [t, s, k] of [['gras', 'Gras - extensief', 'extensief'], ['gras', 'Intensief gazon', 'gazon'], ['gras', 'Bloemrijk grasland', 'bloemrijk'], ['gras', 'Ruw gras', 'ruw'], ['tree', 'Knotboom', 'knot'], ['haag', 'Haag geknipt', 'strak'], ['gras', 'gras- en kruidachtigen', null], ['bank', 'extensief', null]]) assert.equal(beheerUit(t, s), k, s);
  assert.equal(niveauUit('B'), 'B'); assert.equal(niveauUit('CROW A+'), 'A+'); assert.equal(niveauUit('b - basis'), 'B'); assert.equal(niveauUit('Beter'), null); assert.equal(niveauUit(''), null);
});
test('maten van een vlak en een lijn', () => {
  const r = (x, y, b, h) => [[x, y], [x + b, y], [x + b, y + h], [x, y + h], [x, y]], vlak = vormVan({ type: 'Polygon', coordinates: [r(5, 52, .001, .001), r(5.0002, 52.0002, .0005, .0005)] }), { opp } = maten(vlak);
  assert.ok(Math.abs(opp - 68535 * .001 * 110574 * .001 * .75 ) < 60, String(opp)); assert.ok(Math.abs(maten(vormVan({ type: 'LineString', coordinates: [[5, 52], [5, 52.001]] })).lengte - 111) < 2); assert.deepEqual(maten(undefined), {});
});
