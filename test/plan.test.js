import test from 'node:test';
import assert from 'node:assert/strict';
import { dagVan, isDag, maandBlad, maandag, perTaak, planVan, planVandaag, plusDag, weekVan, werkVoor } from '../shared/plan.js';
import { extraRoute } from '../shared/extra.js';

const DAG = 864e5, nu = Date.now(), vandaag = dagVan(nu), op = n => plusDag(vandaag, n);
const boom = (id, over, o = {}) => ({ id, type: 'tree', name: 'Boom ' + id, project: 1, config: {}, beurt: { taak: 'water', dagen: 7, vorige: nu + (over - 7) * DAG }, eta: nu + over * DAG, ...o });
const plan = o => planVan({ devices: [], van: vandaag, tot: op(20), vandaag, ...o });

test('datums: weken, maandblad en controle', () => {
  assert.equal(weekVan('2026-12-29'), 53); assert.equal(weekVan('2027-01-04'), 1); assert.equal(weekVan('2024-12-30'), 1); assert.equal(maandag('2027-01-03'), '2026-12-28'); assert.equal(plusDag('2026-12-31', 1), '2027-01-01');
  const b = maandBlad('2026-12-15'); assert.deepEqual([b[0], b.at(-1), b.length], ['2026-11-30', '2027-01-03', 35]); assert.equal(maandBlad('2027-02-10').length, 28); assert.ok(isDag('2028-02-29')); for (const x of ['2027-02-29', '2027-2-1', '', null, '2027-13-01']) assert.ok(!isDag(x));
  assert.equal(dagVan(Date.parse('2026-06-30T22:30:00Z')), '2026-07-01', 'Nederlandse tijd');
});
test('de planning: te laat staat vandaag, daarna de verwachte volgende beurten', () => {
  const p = plan({ devices: [boom(1, 2), boom(2, -3), { id: 3, type: 'bin', name: 'Bak', config: {}, value: 90 }, { id: 4, type: 'bin', name: 'Nieuw', config: {} }] });
  assert.deepEqual(p.dagen[vandaag].open.map(i => [i.d.id, i.laat]), [[2, 3], [3, 0]]); assert.deepEqual(p.dagen[op(2)].open.map(i => i.sleutel), ['b1']); assert.deepEqual(p.dagen[op(9)].open.map(i => [i.sleutel, i.straks]), [['s1', true]]); assert.equal(p.dagen[op(7)].open[0].sleutel, 's2');
  assert.deepEqual(p.zonder.map(d => d.id), [4]); assert.equal(p.laat.length, 1); assert.deepEqual(perTaak(p.dagen[vandaag].open).map(g => g.naam), ['Water geven', 'Legen']);
});
test('verplaatst werk geldt tot het gedaan is, en het ritme telt daarna door', () => {
  const k = { id: 9, titel: '', device: 1, project: 1, dag: op(4), voor: 'u2', voor_naam: 'Bo', ts: nu - 1000 }, p = plan({ devices: [boom(1, 2)], klussen: [k] });
  assert.equal(p.dagen[op(2)].open.length, 0); assert.equal(p.dagen[op(4)].open[0].plan.voor_naam, 'Bo'); assert.equal(p.dagen[op(11)].open[0].sleutel, 's1');
  const na = plan({ devices: [boom(1, 7)], klussen: [k], visits: [{ device: 1, by: 'Bo', ts: nu }] }); assert.equal(na.dagen[op(4)].open.length, 0, 'gedaan na het plannen'); assert.equal(na.dagen[vandaag].klaar[0].by, 'Bo');
  assert.equal(plan({ klussen: [{ ...k, titel: 'Tegel', dag: op(-2) }] }).dagen[vandaag].open[0].laat, 2);
});
test('plannen en klussen: controles en rechten', async () => {
  let n = 1; const z = { klussen: [], gebieden: [] }, kast = role => ({ NU: nu, me: { id: 'u1', name: 'Sam', role }, id: () => n++, devices: () => [boom(1, 2), boom(2, 2)], projects: () => [{ id: 1 }], open: s => z[s].filter(y => y.status !== 'klaar'), klaar: async s => z[s].filter(y => y.status === 'klaar'),
    zet: async (s, id, o) => { z[s].push({ id, ...o }); }, wijzig: async (s, id, o) => { Object.assign(z[s].find(y => String(y.id) === String(id)), o); }, weg: async (s, id) => { z[s] = z[s].filter(y => String(y.id) !== String(id)); } });
  const doe = (m, p, b, r = 'beheerder') => extraRoute(kast(r), m, p, b, new URLSearchParams()).then(y => y.uit);
  await assert.rejects(doe('POST', '/planning', { devices: [1], dag: op(1) }, 'medewerker'), /rechten/); await assert.rejects(doe('POST', '/planning', { devices: [7], dag: op(1) }), /bestaat/); await assert.rejects(doe('POST', '/planning', { devices: [1], dag: 'x' }), /datum/);
  await doe('POST', '/planning', { devices: [1, 2, 2], dag: op(1), voor: 'u2', voor_naam: 'Bo' }); assert.equal(z.klussen.length, 2); await doe('POST', '/planning', { devices: [1], dag: op(3) }); assert.deepEqual(z.klussen.filter(k => k.device === 1).map(k => k.dag), [op(3)], 'hooguit één per asset');
  await doe('POST', '/planning', { devices: [1, 2], dag: null }); assert.equal(z.klussen.length, 0);
  await assert.rejects(doe('POST', '/klussen', { titel: ' ', dag: op(1), project: 1 }), /Vul in/); await assert.rejects(doe('POST', '/klussen', { titel: 'x', dag: op(1), project: 5 }), /Project/); const { id } = await doe('POST', '/klussen', { titel: 'Tegel', dag: op(1), device: 2 }); assert.equal(z.klussen[0].project, 1);
  await doe('PUT', '/klussen/' + id, { titel: 'Tegels', dag: op(2) }); assert.equal(z.klussen[0].titel, 'Tegels'); await assert.rejects(doe('POST', `/klussen/${id}/klaar`, {}, 'kijker'), /rechten/); await doe('POST', `/klussen/${id}/klaar`, {}, 'medewerker'); assert.equal((await doe('GET', '/klussen/klaar', {}, 'kijker')).length, 1); await assert.rejects(doe('DELETE', '/klussen/' + id, {}, 'medewerker'), /rechten/); await doe('DELETE', '/klussen/' + id); assert.equal(z.klussen.length, 0);
});
test('ochtendbericht houdt rekening met de planning', () => {
  const k = (device, dag, titel = '') => ({ device, dag, titel, ts: nu - 2 * DAG }), p = planVandaag([boom(1, 0), boom(2, 3), boom(3, 0)], [k(1, op(2)), k(2, vandaag), k(3, op(2)), k(null, vandaag, 'Tegel'), k(null, op(1), 'Later')], [{ visit: 3, ts: nu - DAG }], nu);
  assert.deepEqual([...p.elders], [1, 2]); assert.deepEqual(p.extra, ['Tegel', 'Boom 2 (water geven)']);
});
test('vaste medewerkers: per soort werk, per asset en voor één keer', async () => {
  let n = 1; const z = { klussen: [], gebieden: [] }, l = [boom(1, 2), boom(2, 2), { ...boom(3, 2), project: 2 }], k = role => ({ NU: nu + n, me: { id: 'u1', name: 'Sam', role }, id: () => n++, devices: () => l, projects: () => [{ id: 1 }, { id: 2 }], open: s => z[s], zet: async (s, id, o) => { z[s].push({ id, ...o }); }, weg: async (s, id) => { z[s] = z[s].filter(y => y.id !== id); } });
  const doe = (p, b, r = 'beheerder') => extraRoute(k(r), 'POST', p, b, new URLSearchParams()), bo = { voor: 'u2', voor_naam: 'Bo' }, kim = { voor: 'u3', voor_naam: 'Kim' }, wie = () => plan({ devices: l, klussen: z.klussen }).dagen[op(2)].open.map(i => i.wie?.voor_naam ?? '');
  await assert.rejects(doe('/verdeling', { project: 1, vast: { water: bo } }, 'medewerker'), /rechten/); await assert.rejects(doe('/verdeling', { project: 1, vast: { d3: bo } }), /bestaat/); await assert.rejects(doe('/verdeling', { project: 1, vast: { __proto__x: bo } }), /bestaat/);
  await doe('/verdeling', { project: 1, vast: { water: bo } }); assert.deepEqual(wie(), ['Bo', 'Bo', ''], 'alleen dit project'); await doe('/verdeling', { project: 1, vast: { d2: kim } }); assert.deepEqual(wie(), ['Bo', 'Kim', '']); assert.equal(z.klussen.length, 1);
  assert.equal(plan({ devices: l, klussen: z.klussen }).dagen[op(9)].open[1].wie.voor_naam, 'Kim', 'ook de volgende beurt'); await doe('/planning', { devices: [1], dag: op(2), ...kim }); assert.deepEqual(wie(), ['Kim', 'Kim', '']);
  assert.deepEqual(werkVoor('u2', l, z.klussen).assets.map(d => d.id), [3]); assert.deepEqual(werkVoor('u3', l, z.klussen).assets.map(d => d.id), [1, 2, 3]); assert.equal(werkVoor('u2', l, [{ titel: 'Tegel', ...kim, ts: 1 }]).klussen.length, 0);
  await doe('/verdeling', { project: 1, vast: { water: null, d2: null } }); assert.equal(z.klussen.filter(y => y.vast).length, 0);
});
