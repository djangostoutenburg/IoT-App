import test from 'node:test';
import assert from 'node:assert/strict';
import { bestelRoutes } from '../shared/bestel.js';
import { bellen, nieuwStil, oordeel, telling } from '../shared/gebruik.js';
import { kostVan, kostenRoutes, kostenVan } from '../shared/assetkosten.js';
import { isFoto, zetFotos } from '../shared/foto.js';
const DAG = 864e5, nu = Date.UTC(2026, 11, 15, 12), route = (l, m, pad) => { for (const [me, re, , f] of l) { const t = me === m && pad.match(re); if (t) return (k, b, q) => f(k, t[1], b, q); } throw new Error('geen route ' + pad); };

test('haakt een klant af: stil, minder, niet op gang en gewoon goed', () => {
  const g = o => ({ ...telling({ assets: 20, weken: [9, 9, 9, 9, 9, 9, 9, 9], gezien: [nu - DAG], laatst: nu - DAG, ...o }, nu), begin: nu - 200 * DAG });
  assert.equal(oordeel(g({}), nu).stand, 'goed'); const stil = g({ gezien: [nu - 30 * DAG], laatst: nu - 30 * DAG, weken: [9, 9, 9, 9, 0, 0, 0, 0] }); assert.equal(oordeel(stil, nu).stand, 'stil'); assert.equal(oordeel(g({ weken: [20, 20, 20, 20, 1, 1, 1, 1] }), nu).stand, 'minder');
  assert.equal(oordeel(g({ assets: 0, weken: Array(8).fill(0), laatst: 0 }), nu).stand, 'start'); assert.equal(oordeel({ ...g({ assets: 0, weken: Array(8).fill(0), laatst: 0 }), begin: nu - 2 * DAG }, nu).stand, 'nieuw');
  assert.equal(bellen('goed') || bellen('nieuw'), false); assert.deepEqual(nieuwStil({ a: { ...g({}), ts: nu - DAG } }, { a: stil }, nu), ['a']); assert.deepEqual(nieuwStil({ a: { ...stil, ts: nu } }, { a: stil }, nu), [], 'maar één keer melden');
});
test('kosten per asset: werk, reparaties en afschrijving, met advies', () => {
  const inst = kostenVan({ uur: 6000, soorten: { bin: { min: 10, mat: 100, rep: 40000, koop: 60000, jaren: 10 } } }), d = { id: 1, type: 'bin', name: 'Bak', created: nu - 365 * DAG, config: { jaar: 2020 } };
  const bez = Array.from({ length: 50 }, (_, i) => ({ device: 1, ts: nu - (i + 1) * 7 * DAG })), stuk = n => Array.from({ length: n }, (_, i) => ({ ts: nu - (i + 1) * 40 * DAG })), r = kostVan(d, { bezoeken: bez, reparaties: [] }, inst, nu); assert.ok(Math.abs(r.werk - 365 / 7 * 1100) < 100, String(r.werk)); assert.equal(r.afschrijf, 6000); assert.equal(r.advies ?? null, null);
  assert.equal(kostVan(d, { bezoeken: bez, reparaties: stuk(2) }, inst, nu).advies, 'vervang'); assert.throws(() => kostenVan({ uur: -1, soorten: {} }));
});
test('bestellen: juiste prijs, eigen assets, intrekken en printen', async () => {
  const B = {}, k = { me: { name: 'Bo', hoofd: false, org: 1 }, NU: nu, plaatprijs: async () => 75, orgnaam: () => 'Gemeente X', devices: () => [{ id: 1, type: 'bin', name: 'Bak 1', config: {} }], open: () => [{ id: 'A'.repeat(16), device: 1 }],
    bestellingen: async () => Object.values(B), bestelling: async id => B[id], maakBestelling: async (id, o) => { B[id] = { ...o, id, org: 1, ts: nu }; }, wijzigBestelling: async (id, o) => Object.assign(B[id], o) }, nieuw = route(bestelRoutes, 'POST', '/bestellingen'), aan = { naam: 'X', adres: 'Plein 1', plaats: '1234 AB Y' };
  await assert.rejects(async () => nieuw(k, { devices: [1], prijs: 1, aan }), /prijs/i); await assert.rejects(async () => nieuw(k, { devices: [1], prijs: 75, aan: { naam: 'X' } })); await nieuw(k, { devices: [1], prijs: 75, aan }); const [b] = Object.values(B); assert.equal(b.aantal, 1); assert.equal(b.status, 'nieuw'); assert.match(b.id, /^[0-9A-Z]{16}$/);
  assert.equal(bestelRoutes.find(r => String(r[1]).includes('print'))[2], 'hoofd'); await route(bestelRoutes, 'POST', `/bestellingen/${b.id}/print`)({ ...k, me: { ...k.me, hoofd: true } }, {}); assert.equal(b.status, 'print'); await assert.rejects(async () => route(bestelRoutes, 'POST', `/bestellingen/${b.id}/weg`)(k, {}), undefined, 'te laat om in te trekken');
});
test('foto voor en na: alleen een echte jpeg, los bewaard', async () => {
  const uit = {}, k = { me: { name: 'Bo' }, NU: nu, zet: async (s, id, o) => { uit[id] = o; } }, f = 'data:image/jpeg;base64,AAAA'; assert.equal(await zetFotos(k, '7', {}), null); assert.equal(await zetFotos(k, '7', { voor: f, na: f }), 'vn'); assert.deepEqual(Object.keys(uit), ['7v', '7n']); assert.equal(isFoto('data:image/png;base64,AAAA'), false); await assert.rejects(zetFotos(k, '8', { voor: f, na: 'x"onerror' })); assert.equal(uit['8v'], undefined, 'niets bewaard als er één fout is');
});
