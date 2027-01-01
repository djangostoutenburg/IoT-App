import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BEHEER, anders, beheerUit, kenmerken, leesSoorten, maten, niveauUit, soortenVan, vinkjes } from '../shared/kenmerk.js';
import { voortgang } from '../shared/extra.js';
import { delenVan, samen, vormVan } from '../shared/vorm.js';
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
const r2 = x => ({ vorm: vormVan({ type: 'Polygon', coordinates: [[[x, 52], [x + .001, 52], [x + .001, 52.001], [x, 52.001], [x, 52]]] }) }), veld2 = samen([r2(5), r2(5.01), r2(5.02)]);
test('veel tegelijk veranderen: een hele asset of een paar delen', () => {
  const [a, b] = delenVan(veld2).map(v => v.k), d = { type: 'gras', config: { vorm: veld2, taak: 'maaien', delen: { [a]: { naam: 'Hoek', beheer: 'ruw' } } } };
  assert.deepEqual(anders({ d, weg: new Set([1]) }, { beheer: 'bloemrijk' }), { delen: { [a]: { naam: 'Hoek', beheer: 'ruw' }, [b]: { beheer: 'bloemrijk' } } });
  assert.deepEqual(anders({ d, weg: new Set([0, 1, 2]) }, { beheer: 'extensief', dagen: true }), { beheer: 'extensief', dagen: 182, delen: { [a]: { naam: 'Hoek' } } });
  assert.equal(anders({ d, weg: new Set([0]) }, {}), null); assert.deepEqual(anders({ d: { type: 'bank', config: {} }, weg: new Set([0]) }, { beheer: undefined, niveau: 'A' }), { niveau: 'A' }); assert.equal(d.config.delen[a].beheer, 'ruw', 'de bron blijft heel');
});
test('een ronde voor een paar soorten gras is klaar als die vakken gemaaid zijn', () => {
  const [a, b, c] = delenVan(veld2).map(v => v.k), d = { id: 1, type: 'gras', config: { vorm: veld2, beheer: 'gazon', delen: { [b]: { beheer: 'bloemrijk' } } }, beurt: { vakken: [{ k: a, ts: 0 }, { k: b, ts: 50 }, { k: c, ts: 0 }] } };
  assert.deepEqual(soortenVan(d), ['gras:gazon', 'gras:bloemrijk']); assert.deepEqual(soortenVan({ type: 'gras', config: {} }), ['gras:']);
  const rit = { stops: [1], ts: 40, soorten: ['gras:bloemrijk'] }; assert.deepEqual(voortgang(rit, [], () => d).klaar, [1]); assert.deepEqual(voortgang({ ...rit, soorten: ['gras:gazon'] }, [], () => d).klaar, []); assert.deepEqual(voortgang({ ...rit, soorten: undefined }, [], () => d).klaar, []);
  assert.equal(leesSoorten([], need), null); assert.deepEqual(leesSoorten(['gras:', 'gras:ruw'], need), ['gras:', 'gras:ruw']); for (const l of ['x', ['gras:toString'], ['bank:'], ['gras'], [3]]) assert.throws(() => leesSoorten(l, need));
});
