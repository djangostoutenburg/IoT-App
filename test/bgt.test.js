import test from 'node:test';
import assert from 'node:assert/strict';
import { BGT, adressen, isBgtId, isBgtLijst, objecten } from '../shared/bgt.js';
import { TYPES } from '../shared/types.js';

const id = 'G0034.005e515a4b414a70b9525c021247ff1f', f = (geometry, p = {}) => ({ properties: { lokaal_id: id, eind_registratie: null, ...p }, geometry });
test('BGT: alleen bekende soorten, alleen wat er nu staat, in het goede vak', () => {
  for (const k of Object.keys(BGT)) assert.ok(TYPES[k]?.groep, k);
  const u = new URL(adressen('bin', 33717, 21541, Date.UTC(2026, 0, 2, 3, 4))[0]), [w, z, o, n] = u.searchParams.get('bbox').split(',').map(Number);
  assert.equal(u.searchParams.get('datetime'), '2026-01-02T03:00:00Z'); assert.equal(u.searchParams.get('plus_type'), 'afvalbak');
  assert.ok(w < o && z < n && w > 5.2 && o < 5.23 && z > 52.3 && n < 52.5, u.search);
  assert.ok(isBgtId(id)); assert.ok(!isBgtId('<b>')); assert.ok(!isBgtId(5)); assert.ok(isBgtLijst(id + ' ' + id)); assert.ok(!isBgtLijst(id + '  x'));
});
test('BGT: punt van een object, ook bij een vlak met een hap eruit en een lijn', () => {
  assert.deepEqual(objecten('bin', 0, { features: [f({ type: 'Point', coordinates: [5.2, 52.3] }), f({ type: 'Point', coordinates: [5, 52] }, { eind_registratie: '2020-01-01' }), f(null)] }), [{ id, lat: 52.3, lng: 5.2 }]);
  const u = [[0, 0], [3, 0], [3, 3], [2, 3], [2, 1], [1, 1], [1, 3], [0, 3], [0, 0]], g = { fysiek_voorkomen: 'groenvoorziening', plus_fysiek_voorkomen: 'gras- en kruidachtigen' };
  const [p] = objecten('gras', 0, { features: [f({ type: 'Polygon', coordinates: [u] }, g)] }); assert.ok(p.lng < 1 || p.lng > 2 || p.lat < 1, 'ligt niet in de hap');
  assert.equal(objecten('plantvak', 0, { features: [f({ type: 'Polygon', coordinates: [u] }, g)] }).length, 0);
  assert.equal(objecten('hek', 0, { features: [f({ type: 'LineString', coordinates: [[5, 52], [5, 52.2]] })] })[0].lat, 52.1);
});
test('BGT: een vlak of lijn houdt zijn vorm, en ook een heel grote past', async () => {
  const { bijVorm, isVorm, leesVorm, samen, vormVan } = await import('../shared/vorm.js');
  const ring = [[5.2, 52.3], [5.201, 52.3], [5.201, 52.301], [5.2, 52.301], [5.2, 52.3]], gat = [[5.2004, 52.3004], [5.2006, 52.3004], [5.2006, 52.3006], [5.2004, 52.3004]];
  const v = vormVan({ type: 'Polygon', coordinates: [ring, gat] }), [g] = leesVorm(v);
  assert.ok(isVorm(v)); assert.equal(g.soort, 'V'); assert.deepEqual(g.ringen[0], ring.slice(0, -1).map(([a, b]) => [b, a])); assert.equal(g.ringen[1].length, 3);
  assert.deepEqual(leesVorm(vormVan({ type: 'LineString', coordinates: [[-5.1, 52], [5.2, -52.1]] }))[0].ringen, [[[52, -5.1], [-52.1, 5.2]]]);
  assert.equal(vormVan({ type: 'Point', coordinates: [5, 52] }), null); assert.equal(leesVorm('<b>'), null); assert.ok(!isVorm('V' + 'a'.repeat(260000)));
  const groot = Array.from({ length: 5000 }, (_, i) => { const h = i / 4999 * 2 * Math.PI, r = .005 + .0005 * Math.sin(i); return [5.2 + r * Math.cos(h), 52.3 + r * Math.sin(h)]; }); groot[4999] = groot[0];
  assert.ok(isVorm(vormVan({ type: 'Polygon', coordinates: [groot] })));
  assert.ok(bijVorm(v, { lat: 52.3005, lng: 5.2002 })); assert.ok(!bijVorm(v, { lat: 52.31, lng: 5.2002 }));
  // samen: vlak, lijn en punt worden één vorm, en daar kan nog iets bij
  const drie = samen([{ vorm: v }, { vorm: vormVan({ type: 'LineString', coordinates: [[5.3, 52.4], [5.31, 52.4]] }) }, { lat: 52.5, lng: 5.4 }]);
  assert.deepEqual(leesVorm(drie).map(d => d.soort), ['V', 'L', 'P']); assert.deepEqual(leesVorm(drie)[0], g); assert.deepEqual(leesVorm(drie)[2].ringen, [[[52.5, 5.4]]]);
  assert.equal(leesVorm(samen([{ vorm: drie }, { lat: 52, lng: 5 }])).length, 4); assert.ok(bijVorm(drie, { lat: 52.45, lng: 5.35 }));
  const veel = samen(Array(100).fill({ vorm: vormVan({ type: 'Polygon', coordinates: [groot] }) })); assert.ok(veel.length <= 250000 && isVorm(veel) && leesVorm(veel).length === 100);
});
test('bgt: getekend gebied kiest wat erin ligt', async () => {
  const { inGebied, vormVan } = await import('../shared/vorm.js'), g = [[52, 5], [52, 5.01], [52.01, 5.01], [52.005, 5.005], [52.01, 5]]; // met een deuk aan de bovenkant
  const v = (a, b, c, d) => vormVan({ type: 'Polygon', coordinates: [[[b, a], [d, a], [d, c], [b, c], [b, a]]] });
  assert.equal(inGebied(g, { lat: 52.003, lng: 5.005 }), true); assert.equal(inGebied(g, { lat: 52.009, lng: 5.005 }), false, 'in de deuk'); assert.equal(inGebied(g, { lat: 52.02, lng: 5.005 }), false);
  assert.equal(inGebied(g, { lat: 51.999, lng: 5.005, vorm: v(51.999, 5.002, 52.002, 5.004) }), true, 'half erin'); assert.equal(inGebied(g, { lat: 52.03, lng: 5.03, vorm: v(52.02, 5.02, 52.04, 5.04) }), false);
});

test('een deel van een samengevoegde asset heeft eigen gegevens en een eigen beurt', async () => {
  const { delenVan, samen, vormVan } = await import('../shared/vorm.js'), { bekijkBeurt, gegevens } = await import('../shared/beurt.js'), { delenStand } = await import('../shared/maaien.js'), need = (g, t) => { if (!g) throw Error(t); }, nu = Date.now();
  const vlak = a => ({ vorm: vormVan({ type: 'Polygon', coordinates: [[[a, 52], [a + .001, 52], [a + .001, 52.001], [a, 52]]] }) }), vorm = samen([vlak(5), vlak(5.01), vlak(5.02)]), [a, b, c] = delenVan(vorm);
  assert.deepEqual([a, b, c].map(d => [d.i, d.nr, d.soort]), [[0, 1, 'V'], [1, 2, 'V'], [2, 3, 'V']]);
  const g = gegevens('gras', { vorm, delen: { [b.k]: { naam: ' Plein ', notitie: '' }, [c.k]: {}, weg: { naam: 'x' } } }, need); assert.deepEqual(g.delen, { [b.k]: { naam: 'Plein' } });
  assert.equal(gegevens('gras', { delen: { [b.k]: { naam: 'x' } } }, need).delen, undefined); assert.throws(() => gegevens('gras', { vorm, delen: { [b.k]: { naam: 'x'.repeat(81) } } }, need));
  const bomen = samen([{ lat: 52, lng: 5 }, { lat: 52.001, lng: 5 }]), [p, q] = delenVan(bomen), d = { id: 1, type: 'tree', config: { taak: 'water', dagen: 7, vorm: bomen, sinds: nu - 864e5 } };
  const een = bekijkBeurt(d, { bezoeken: [{ ts: nu, by: 'Sam', vak: p.k }] }, nu).d; assert.equal(een.beurt.vorige, null); assert.deepEqual(delenStand({ ...d, ...een }, nu).map(y => [y.label, y.stand, y.by]), [['Boom 1', 'fris', 'Sam'], ['Boom 2', null, undefined]]);
  assert.equal(bekijkBeurt(d, { bezoeken: [{ ts: nu, by: 'Sam', vak: p.k }, { ts: nu - 5, by: 'Wil', vak: q.k }] }, nu).d.beurt.vorige, nu - 5); // allemaal gedaan: dan telt de hele asset
});
