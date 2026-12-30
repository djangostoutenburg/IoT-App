import test from 'node:test';
import assert from 'node:assert/strict';
import { inVlak, perkVan, vakje, vakjesVan, binnen } from '../shared/gebied.js';
import { vlakkenUit } from '../shared/vorm.js';
process.env.OPEN_REGISTRATION = '1'; process.env.DB_PATH = ':memory:'; process.env.PORT = '0';
const { server } = await import('../server/index.js');
if (!server.listening) await new Promise(r => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}/api`; test.after(() => { server.close(); server.closeAllConnections(); });
const client = () => { let cookie = ''; return async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b && JSON.stringify(b) }); if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]; return { status: r.status, data: await r.json().catch(() => null) }; }; };
const vlak = (a, b, c, d) => [[b, a], [d, a], [d, c], [b, c], [b, a]], noord = vlakkenUit({ type: 'Polygon', coordinates: [vlak(52.10, 5.10, 52.12, 5.14)] }), zuid = vlakkenUit({ type: 'Polygon', coordinates: [vlak(52.05, 5.10, 52.07, 5.14)] });
const deel = (vorm, naam = 'Vlak') => ({ naam, code: '', vorm }), g = (id, vorm, leden) => ({ id, naam: 'G' + id, kleur: '#14803a', delen: [deel(vorm)], leden });

test('een plek in of buiten een gebied, ook met een gat en met losse stukken', () => {
  const v = vlakkenUit({ type: 'MultiPolygon', coordinates: [[vlak(52, 5, 52.1, 5.1), vlak(52.04, 5.04, 52.06, 5.06)], [vlak(53, 6, 53.1, 6.1)]] });
  for (const [lat, lng, uit] of [[52.02, 5.02, true], [52.05, 5.05, false], [53.05, 6.05, true], [52.5, 5.5, false]]) assert.equal(inVlak(v, { lat, lng }), uit);
  assert.equal(perkVan('7', [g(1, noord, ['8'])]), null, 'zonder gebied overal'); const f = perkVan(7, [g(1, noord, ['7']), g(2, zuid, ['7'])]); assert.ok(f({ lat: 52.11, lng: 5.12 }) && f({ lat: 52.06, lng: 5.12 }) && !f({ lat: 52.08, lng: 5.12 }));
});
test('de vakjes voor de database dekken elke plek in het gebied', () => {
  const punten = Array.from({ length: 90 }, (_, i) => { const h = i / 90 * 2 * Math.PI, r = .01 + .006 * Math.sin(i * 1.7); return [5.12 + r * 1.6 * Math.cos(h), 52.09 + r * Math.sin(h)]; }), v = vlakkenUit({ type: 'Polygon', coordinates: [[...punten, punten[0]]] });
  for (const vorm of [v, noord, vlakkenUit({ type: 'Polygon', coordinates: [vlak(51, 4, 53, 6)] })]) {
    const { maat, cel } = vakjesVan('7', [g(1, vorm, ['7'])]), er = new Set(cel); assert.ok(cel.length <= 800 && er.size === cel.length); let n = 0;
    for (let i = 0; i < 20000; i++) { const p = { lat: 51 + ((i * .618034) % 1) * 2, lng: 4 + ((i * .754878) % 1) * 2 }, q = vorm === v ? { lat: 52.07 + (p.lat - 51) * .02, lng: 5.09 + (p.lng - 4) * .03 } : vorm === noord ? { lat: 52.09 + (p.lat - 51) * .02, lng: 5.09 + (p.lng - 4) * .03 } : p; if (inVlak(vorm, q)) { n++; assert.ok(er.has(vakje(q, maat)), JSON.stringify(q)); } }
    assert.ok(n > 1000);
  }
});
test('de toestand houdt alleen over wat in het gebied ligt', () => {
  const d = [{ id: 1, lat: 52.11, lng: 5.12 }, { id: 2, lat: 52.06, lng: 5.12 }], s = { me: { id: 7 }, gebieden: [g(1, noord, ['7']), g(2, zuid, [])], devices: d, alerts: [{ device: 2 }], visits: [{ device: 1 }, { device: 2 }], problemen: [{ device: 2 }, { device: null, lat: 52.11, lng: 5.13 }], borden: { 1: 'A', 2: 'B' }, klussen: [{ titel: 'x', device: 2, voor: '7' }, { titel: 'y', device: null, voor: '' }, { titel: '', vast: {} }], ritten: [{ stops: [1, 2] }, { stops: [2] }] }, r = binnen(s);
  assert.deepEqual([r.devices.length, r.alerts.length, r.visits.length, r.problemen.length, Object.keys(r.borden), r.klussen.length, r.ritten, r.gebieden.length], [1, 0, 1, 1, ['1'], 2, [{ stops: [1] }], 1]); assert.equal(binnen({ ...s, me: { id: 9 } }).devices.length, 2);
});
test('een medewerker met een gebied komt nergens anders bij', async () => {
  const a = client(); assert.equal((await a('POST', '/register', { org: 'Geb', name: 'Sam', email: 'geb@test.nl', password: 'lang-genoeg-1' })).status, 200); const s = (await a('GET', '/state')).data, project = s.projects[0].id;
  const alles = (await a('POST', '/rollen', { naam: 'Gebiedsbeheer', rechten: ['werk', 'meld', 'oplos', 'plaats', 'pas', 'weg', 'code', 'blok', 'ronde', 'zgesch', 'zlijst', 'zdash', 'export'] })).data.id;
  const maak = async (naam, role) => { const p = (await a('POST', '/users', { name: naam, email: naam + '@geb.nl', role })).data.password, c = client(); await c('POST', '/login', { email: naam + '@geb.nl', password: p }); await c('POST', '/password', { current: p, password: 'eigen-wachtwoord' }); return [c, String((await a('GET', '/users')).data.find(u => u.name === naam).id)]; };
  const [jan, janId] = await maak('jan', alles), [, piet] = await maak('piet', 'medewerker'), [, baas] = await maak('baas', 'beheerder');
  const plaats = async (lat, naam, type = 'bin') => (await a('POST', '/devices', { type, name: naam, lat, lng: 5.12, project })).data.id, N = await plaats(52.11, 'Bak N'), Z = await plaats(52.06, 'Bak Z');
  const nieuw = { naam: 'Noord', kleur: '#1668b8', delen: [deel(noord, 'Wijk Noord')], leden: [janId] };
  for (const [b, waarom] of [[{ ...nieuw, naam: '' }, 'naam'], [{ ...nieuw, kleur: 'rood' }, 'kleur'], [{ ...nieuw, delen: [] }, 'leeg'], [{ ...nieuw, delen: [{ vorm: 'P??' }] }, 'punt'], [{ ...nieuw, delen: [{ vorm: '<script>' }] }, 'onzin'], [{ ...nieuw, leden: [baas] }, 'beheerder']]) assert.equal((await a('POST', '/gebieden', b)).status, 400, waarom);
  assert.equal((await jan('GET', '/state')).data.devices.length, 2, 'nog overal'); assert.equal((await jan('POST', '/gebieden', nieuw)).status, 403); const gid = (await a('POST', '/gebieden', nieuw)).data.id; assert.ok(gid); assert.equal((await a('POST', '/gebieden', { ...nieuw, leden: [] })).status, 400, 'dubbele naam');
  const js = (await jan('GET', '/state')).data; assert.deepEqual(js.devices.map(d => d.id), [N]); assert.deepEqual(Object.keys(js.borden), [String(N)]); assert.equal((await a('GET', '/state')).data.devices.length, 2);
  for (const [m, p, b] of [['PATCH', '/devices/' + Z, { name: 'x' }], ['DELETE', '/devices/' + Z], ['POST', `/devices/${Z}/visit`, { vol: 50 }], ['GET', '/devices/' + Z], ['PATCH', '/devices/' + N, { lat: 52.06 }], ['POST', '/devices', { type: 'bin', name: 'x', lat: 52.06, lng: 5.12, project }], ['POST', '/devices/lijst', { project, lijst: [{ type: 'bin', name: 'x', lat: 52.06, lng: 5.12 }] }]]) assert.equal((await jan(m, p, b)).status, 403, m + p);
  for (const [m, p, b] of [['POST', `/borden/${Z}/blok`, { aan: true }], ['POST', '/problemen', { soort: 'vies', project, lat: 52.06, lng: 5.12 }], ['POST', '/ritten', { naam: 'r', stops: [Z], voor: janId }], ['POST', '/planning', { devices: [Z], dag: '2026-12-31' }]]) assert.equal((await jan(m, p, b)).status, 400, m + p);
  assert.equal((await jan('PATCH', '/devices/' + N, { name: 'Bak N2' })).status, 200); assert.equal((await jan('POST', `/devices/${N}/visit`, { vol: 50 })).status, 200); assert.equal((await jan('POST', '/devices', { type: 'bin', name: 'erin', lat: 52.115, lng: 5.12, project })).status, 200);
  const pid = (await a('POST', '/problemen', { soort: 'vies', device: Z })).data.id; assert.equal((await jan('GET', '/state')).data.problemen.length, 0); assert.equal((await jan('POST', `/problemen/${pid}/klaar`, {})).status, 400); assert.equal((await a('POST', `/problemen/${pid}/klaar`, {})).status, 200);
  const rit = b => a('POST', '/ritten', { naam: 'Ronde', voor_naam: 'jan', ...b }); const r = await rit({ stops: [N, Z], voor: janId }); assert.equal(r.status, 400); assert.match(r.data.error, /jan werkt alleen in Noord\. 1 asset ligt daarbuiten/); assert.equal((await rit({ stops: [N], voor: janId })).status, 200); const rp = (await rit({ stops: [Z], voor: piet })).data.id; assert.equal((await a('PUT', '/ritten/' + rp, { naam: 'Ronde', dag: '2026-12-31', voor: janId, voor_naam: 'jan' })).status, 400, 'ook niet verschuiven naar jan');
  // vaste werkverdeling van een ander gebied blijft staan
  assert.equal((await a('POST', '/verdeling', { project, vast: { ['d' + Z]: { voor: piet, voor_naam: 'piet' } } })).status, 200); assert.equal((await jan('POST', '/verdeling', { project, vast: { ['d' + N]: { voor: janId, voor_naam: 'jan' } } })).status, 200); assert.ok((await a('GET', '/state')).data.klussen.find(k => k.vast).vast['d' + Z]);
  assert.equal((await a('DELETE', '/gebieden/' + gid)).status, 400, 'eerst losmaken'); assert.equal((await a('PUT', `/users/${baas}/gebieden`, { gebieden: [gid] })).status, 400);
  assert.equal((await a('PUT', `/users/${piet}/gebieden`, { gebieden: [gid] })).status, 200); assert.deepEqual((await a('GET', '/state')).data.gebieden[0].leden, [janId, piet]);
  assert.equal((await a('PATCH', '/users/' + janId, { role: 'beheerder' })).status, 200); assert.deepEqual((await a('GET', '/state')).data.gebieden[0].leden, [piet], 'een beheerder hoort in geen gebied'); assert.equal((await jan('GET', '/state')).data.devices.length, 3);
  assert.equal((await a('DELETE', '/users/' + piet)).status, 200); assert.equal((await a('DELETE', '/gebieden/' + gid)).status, 200); assert.equal((await a('GET', '/state')).data.gebieden.length, 0);
});
