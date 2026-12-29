import test from 'node:test';
import assert from 'node:assert/strict';
import { BGT, adressen, isBgtId, objecten } from '../shared/bgt.js';
import { TYPES } from '../shared/types.js';

const id = 'G0034.005e515a4b414a70b9525c021247ff1f', f = (geometry, p = {}) => ({ properties: { lokaal_id: id, eind_registratie: null, ...p }, geometry });
test('BGT: alleen bekende soorten, alleen wat er nu staat, in het goede vak', () => {
  for (const k of Object.keys(BGT)) assert.ok(TYPES[k]?.groep, k);
  const u = new URL(adressen('bin', 33717, 21541, Date.UTC(2026, 0, 2, 3, 4))[0]), [w, z, o, n] = u.searchParams.get('bbox').split(',').map(Number);
  assert.equal(u.searchParams.get('datetime'), '2026-01-02T03:00:00Z'); assert.equal(u.searchParams.get('plus_type'), 'afvalbak');
  assert.ok(w < o && z < n && w > 5.2 && o < 5.23 && z > 52.3 && n < 52.5, u.search);
  assert.ok(isBgtId(id)); assert.ok(!isBgtId('<b>')); assert.ok(!isBgtId(5));
});
test('BGT: punt van een object, ook bij een vlak met een hap eruit en een lijn', () => {
  assert.deepEqual(objecten('bin', 0, { features: [f({ type: 'Point', coordinates: [5.2, 52.3] }), f({ type: 'Point', coordinates: [5, 52] }, { eind_registratie: '2020-01-01' }), f(null)] }), [{ id, lat: 52.3, lng: 5.2 }]);
  const u = [[0, 0], [3, 0], [3, 3], [2, 3], [2, 1], [1, 1], [1, 3], [0, 3], [0, 0]], g = { fysiek_voorkomen: 'groenvoorziening', plus_fysiek_voorkomen: 'gras- en kruidachtigen' };
  const [p] = objecten('gras', 0, { features: [f({ type: 'Polygon', coordinates: [u] }, g)] }); assert.ok(p.lng < 1 || p.lng > 2 || p.lat < 1, 'ligt niet in de hap');
  assert.equal(objecten('plantvak', 0, { features: [f({ type: 'Polygon', coordinates: [u] }, g)] }).length, 0);
  assert.equal(objecten('hek', 0, { features: [f({ type: 'LineString', coordinates: [[5, 52], [5, 52.2]] })] })[0].lat, 52.1);
});
