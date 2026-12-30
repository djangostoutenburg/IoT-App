import test from 'node:test';
import assert from 'node:assert/strict';
import { inRing, rest, verdeel } from '../shared/wissen.js';
import { leesVorm, samen, vlakkenUit } from '../shared/vorm.js';

const vak = (y, x, m = .001) => vlakkenUit({ type: 'Polygon', coordinates: [[[x, y], [x + m, y], [x + m, y + m], [x, y + m], [x, y]]] }), ring = (z, w, n, o) => [[z, w], [z, o], [n, o], [n, w]];
const los = { id: 1, type: 'tree', lat: 52.0005, lng: 5.0005, config: {} }, ver = { id: 2, type: 'tree', lat: 52.1, lng: 5.1, config: {} };
const veld = { id: 3, type: 'gras', lat: 52.0005, lng: 5.0005, config: { bgt: 'A B C', vorm: samen([{ vorm: vak(52, 5) }, { vorm: vak(52, 5.01) }, { vorm: vak(52, 5.02) }]) } };

test('kiest alleen wat in het gebied ligt, per vak', () => {
  const l = inRing(ring(51.999, 4.999, 52.002, 5.002), [los, ver, veld]); assert.deepEqual(l.map(o => o.k), ['1.0', '3.0']);
  const v = verdeel(l); assert.deepEqual(v.heel.map(d => d.id), [1]); assert.equal(v.deels.length, 1); assert.equal(v.vakken, 1);
  const alles = verdeel(inRing(ring(51.99, 4.99, 52.01, 5.03), [los, ver, veld])); assert.deepEqual(alles.heel.map(d => d.id), [1, 3]); assert.equal(alles.vakken, 0);
});
test('wat overblijft van een asset klopt', () => {
  const r = rest({ d: veld, weg: new Set([0]) }); assert.equal(leesVorm(r.config.vorm).length, 2); assert.equal(r.config.bgt, 'B C'); assert.ok(r.lng > 5.01 && r.lng < 5.011, 'schuift naar een vak dat blijft');
  const q = rest({ d: veld, weg: new Set([1]) }); assert.equal(q.lat, undefined, 'blijft staan'); assert.equal(q.config.bgt, 'A C');
  assert.equal(rest({ d: { ...veld, config: { ...veld.config, bgt: 'A' } }, weg: new Set([1]) }).config.bgt, undefined, 'nummers horen niet een op een bij de vakken: laten staan');
});
