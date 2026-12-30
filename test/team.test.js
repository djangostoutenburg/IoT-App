import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
process.env.OPEN_REGISTRATION = '1'; process.env.DB_PATH = ':memory:'; process.env.PORT = '0';
const { server } = await import('../server/index.js');
if (!server.listening) await new Promise(r => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => { server.close(); server.closeAllConnections(); });

function client() {
  let cookie = '';
  return async (method, path, body, headers = {}) => {
    const r = await fetch(base + path, { method, headers: { cookie, 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
    if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0];
    const t = await r.text();
    return { status: r.status, data: r.headers.get('content-type')?.includes('json') ? JSON.parse(t) : t };
  };
}
/** De eerste keer inloggen: het tijdelijke wachtwoord werkt nog nergens anders voor dan een eigen wachtwoord kiezen. */
const eerste = async (k, email, tijdelijk) => {
  const r = await k('POST', '/api/login', { email, password: tijdelijk }); if (r.status !== 200) return r; assert.equal(r.data.nieuw, 2); assert.equal((await k('GET', '/api/users')).status, 403);
  assert.equal((await k('POST', '/api/password', { current: tijdelijk, password: tijdelijk })).status, 400, 'moet een ander wachtwoord zijn'); assert.equal((await k('POST', '/api/password', { current: tijdelijk, password: 'eigen-wachtwoord' })).status, 200);
  assert.equal((await k('GET', '/api/state')).data.me.nieuw, 1, 'nu nog de uitleg'); assert.equal((await k('POST', '/api/gezien')).status, 200); assert.equal((await k('GET', '/api/state')).data.me.nieuw, 0); return r;
};
const signup = async (mail, org = 'Test BV') => {
  const c = client();
  assert.equal((await c('POST', '/api/register', { org, name: 'Sam', email: mail, password: 'lang-genoeg-1' })).status, 200);
  return c;
};
const place = { lat: 52.09, lng: 5.12 };

test('rollen, gebruikers en het hoofdaccount', async () => {
  const a = await signup('rol@test.nl', 'Rolbedrijf'), nieuw = async (role, mail, c = a, o = {}) => { const r = await c('POST', '/api/users', { name: mail, email: mail, role, ...o }); assert.equal(r.status, 200, r.data.error); const k = client(); assert.equal((await eerste(k, mail, r.data.password)).status, 200); return k; }, lijst = async (c = a) => (await c('GET', '/api/users')).data;
  const id = (await a('POST', '/api/rollen', { naam: 'Hovenier', rechten: ['werk', 'onzin'] })).data.id, h = await nieuw(id, 'hov@test.nl'), wie = (await lijst()).find(u => u.email === 'hov@test.nl').id;
  assert.deepEqual((await h('GET', '/api/state')).data.me.rechten, ['werk']); const bak = (await a('POST', '/api/devices', { type: 'bin', name: 'Bak', ...place })).data.id;
  assert.equal((await h('POST', `/api/devices/${bak}/visit`, { vol: 50 })).status, 200); assert.equal((await h('PATCH', '/api/devices/' + bak, { name: 'x' })).status, 403); assert.equal((await h('DELETE', '/api/devices/' + bak)).status, 403); for (const [m, p] of [['GET', '/api/users'], ['POST', '/api/rollen'], ['PATCH', '/api/users/' + wie], ['GET', '/api/bedrijven'], ['POST', '/api/bedrijven']]) assert.equal((await h(m, p, m === 'GET' ? undefined : { role: 'beheerder' })).status, 403, m + p);
  assert.equal((await a('POST', '/api/rollen', { naam: 'hovenier', rechten: [] })).status, 400, 'dubbele naam'); assert.equal((await a('PUT', '/api/rollen/' + id, { naam: 'Hovenier', rechten: ['werk', 'pas'] })).status, 200); assert.equal((await h('PATCH', '/api/devices/' + bak, { name: 'x' })).status, 200, 'werkt meteen');
  assert.equal((await a('PUT', '/api/rollen/medewerker', { rechten: ['meld'] })).status, 200); assert.deepEqual((await (await nieuw('medewerker', 'med@test.nl'))('GET', '/api/state')).data.me.rechten, ['meld']); assert.equal((await a('PUT', '/api/rollen/beheerder', { rechten: [] })).status, 400); assert.equal((await a('DELETE', '/api/rollen/' + id)).status, 400, 'nog in gebruik');
  const ik = (await a('GET', '/api/state')).data.me.id; for (const o of [{ role: 'kijker' }, { uit: true }]) assert.equal((await a('PATCH', '/api/users/' + ik, o)).status, 400, 'jezelf buitensluiten'); assert.equal((await a('GET', '/api/bedrijven')).status, 403);
  assert.equal((await a('PATCH', '/api/users/' + wie, { uit: true })).status, 200); assert.equal((await h('GET', '/api/state')).status, 401, 'uitgezet');
  // het hoofdaccount
  delete process.env.OPEN_REGISTRATION; process.env.HOOFD = createHash('sha256').update('baas@test.nl').digest('hex');
  try {
    assert.equal((await client()('POST', '/api/register', { org: 'X', name: 'X', email: 'vreemd@test.nl', password: 'lang-genoeg-1' })).status, 403, 'niemand maakt zelf een account'); const b = await signup('Baas@test.nl', 'BOR-IoT');
    const n = (await b('POST', '/api/bedrijven', { name: 'Gemeente Test', plan: 'team', persoon: 'Kim', email: 'kim@test.nl' })).data, k = client(); assert.equal((await eerste(k, 'kim@test.nl', n.password)).status, 200); const s = (await k('GET', '/api/state')).data; assert.equal(s.org.name, 'Gemeente Test'); assert.equal(s.org.plan, 'team'); assert.equal(s.me.hoofd, false);
    const c = await nieuw('medewerker', 'cor@test.nl', b, { org: n.id }); assert.equal((await c('GET', '/api/state')).data.org.name, 'Gemeente Test'); assert.equal((await lijst(k)).length, 2); assert.equal((await lijst(b)).length, 1); const vreemd = (await b('GET', '/api/bedrijven')).data.find(y => y.id === n.id); assert.equal(vreemd.users.length, 2);
    assert.equal((await k('PATCH', '/api/users/' + ik, { role: 'kijker' })).status, 400, 'ander bedrijf'); assert.equal((await b('PATCH', '/api/bedrijven/' + n.id, { dicht: true })).status, 200); assert.equal((await k('GET', '/api/state')).status, 401); assert.equal((await client()('POST', '/api/login', { email: 'kim@test.nl', password: 'eigen-wachtwoord' })).status, 403);
    assert.equal((await b('PATCH', '/api/bedrijven/' + n.id, { dicht: false })).status, 200); assert.equal((await client()('POST', '/api/login', { email: 'kim@test.nl', password: 'eigen-wachtwoord' })).status, 200);
    const tweede = await nieuw('beheerder', 'tweede@test.nl', b), baas = (await lijst(b)).find(u => u.hoofd).id; assert.equal((await tweede('DELETE', '/api/users/' + baas)).status, 400, 'hoofdaccount blijft'); assert.equal((await tweede('GET', '/api/bedrijven')).status, 403);
  } finally { process.env.OPEN_REGISTRATION = '1'; delete process.env.HOOFD; }
});

test('abonnement: limieten, looptijd, onderdelen en aanvragen', async () => {
  process.env.HOOFD = createHash('sha256').update('abo@test.nl').digest('hex');
  try {
    const b = await signup('abo@test.nl', 'BOR-IoT'), DAG = 864e5, maak = async o => (await b('POST', '/api/bedrijven', { name: 'Klein', plan: 'proef', persoon: 'Kim', email: 'k2@test.nl', ...o })), n = (await maak({ extra: { devices: 1, users: 2 }, tot: Date.now() + 9 * DAG, contract: { prijs: 4950, per: 'maand', kenmerk: 'PO 1' } })).data, k = client(), zet = o => b('PATCH', '/api/bedrijven/' + n.id, o);
    await eerste(k, 'k2@test.nl', n.password); const bak = () => k('POST', '/api/devices', { type: 'bin', name: 'Bak', ...place }), user = i => k('POST', '/api/users', { name: 'U', email: `u${i}@test.nl`, role: 'medewerker' });
    const s = (await k('GET', '/api/state')).data.org; assert.deepEqual(s.limiet, { devices: 1, projects: 2, users: 2 }); assert.equal(s.contract, undefined, 'de prijs staat niet in wat iedereen krijgt');
    assert.equal((await bak()).status, 200); assert.equal((await bak()).status, 402); assert.equal((await user(1)).status, 200); assert.match((await user(2)).data.error, /tot 2 gebruikers/);
    const a = (await k('GET', '/api/abonnement')).data; assert.equal(a.contract.prijs, 4950); assert.equal(a.users, 2); assert.equal((await k('POST', '/api/abonnement/wens', { plan: 'team', tekst: 'Graag' })).status, 200); assert.equal((await b('GET', '/api/bedrijven')).data.find(y => y.id === n.id).wens.plan, 'team');
    assert.equal((await zet({ plan: 'team', extra: {} })).status, 200); assert.equal((await bak()).status, 200, 'groter abonnement'); assert.equal((await k('GET', '/api/abonnement')).data.contract.prijs, 4950, 'prijs blijft staan'); assert.equal((await b('DELETE', `/api/bedrijven/${n.id}/wens`)).status, 200); assert.equal((await k('GET', '/api/abonnement')).data.wens, null);
    assert.equal((await zet({ zonder: ['rapport', 'stijl', 'rollen'] })).status, 200); assert.equal((await k('PUT', '/api/stijl', { kleur: '#112233', logo: '' })).status, 403); assert.equal((await k('POST', '/api/rollen', { naam: 'X', rechten: [] })).status, 400); assert.match((await k('GET', '/api/maand?project=1&maand=2026-01')).data.error, /abonnement/);
    assert.equal((await zet({ tot: Date.now() - DAG })).status, 200); assert.equal((await k('GET', '/api/state')).status, 200, 'kijken kan nog'); assert.equal((await bak()).status, 403, 'afgelopen'); assert.equal((await k('POST', '/api/abonnement/wens', { plan: 'team' })).status, 200); assert.equal((await zet({ tot: null })).status, 200); assert.equal((await bak()).status, 200);
    const tr = (await b('GET', '/api/tarief')).data; assert.equal(tr.eigen, false); assert.equal((await b('PUT', '/api/tarief', { ...tr.tarief, basis: 3000 })).status, 200); assert.deepEqual((await b('GET', '/api/tarief')).data, { tarief: { ...tr.tarief, basis: 3000 }, eigen: true });
    assert.equal((await b('PUT', '/api/tarief', { ...tr.tarief, basis: -1 })).status, 400); assert.equal((await k('GET', '/api/tarief')).status, 403); assert.equal((await k('PUT', '/api/tarief', tr.tarief)).status, 403); assert.ok(!JSON.stringify((await b('GET', '/api/bedrijven')).data).includes('staffel')); assert.ok(!JSON.stringify((await b('GET', '/api/state')).data).includes('staffel'), 'collega’s zien het tarief niet');
    for (const o of [{ plan: 'gratis' }, { extra: { devices: -1 } }, { extra: { users: 'x' } }, { vanaf: Date.now(), tot: Date.now() - DAG }, { contract: { prijs: -5 } }]) assert.equal((await zet(o)).status, 400, JSON.stringify(o)); assert.equal((await k('PATCH', '/api/bedrijven/' + n.id, { plan: 'stad' })).status, 403);
  } finally { delete process.env.HOOFD; }
});

test('een ticket: de klant vraagt, het hoofdaccount antwoordt, een ander ziet niets', async () => {
  const a = await signup('ticket@test.nl', 'Klant A'), c = await signup('ticket2@test.nl', 'Klant B'), v = { soort: 'storing', titel: 'Route laadt niet', tekst: 'Leeg scherm', tel: '', toestel: 'Mac' };
  assert.equal((await client()('GET', '/api/tickets')).status, 401); for (const o of [{ soort: 'toString' }, { titel: ' ' }, { tekst: '' }, { tel: 'bel' }]) assert.equal((await a('POST', '/api/tickets', { ...v, ...o })).status, 400);
  assert.equal((await a('POST', '/api/tickets', { ...v, uid: '1', status: 'klaar', orgnaam: 'x' })).status, 200); const [t] = (await a('GET', '/api/tickets')).data; assert.deepEqual([t.status, t.orgnaam, t.email, t.berichten[0].van], ['open', 'Klant A', 'ticket@test.nl', 'klant']);
  assert.equal((await c('GET', '/api/tickets')).data.length, 0); assert.equal((await c('PATCH', '/api/tickets/' + t.id, { tekst: 'x' })).status, 400); assert.equal((await a('GET', '/api/tickets/klaar')).status, 403); assert.equal((await a('DELETE', '/api/tickets/' + t.id)).status, 403);
  assert.equal((await a('PATCH', '/api/tickets/' + t.id, { status: 'antwoord' })).status, 400); assert.equal((await a('PATCH', '/api/tickets/' + t.id, { status: 'klaar' })).status, 200); assert.equal((await a('PATCH', '/api/tickets/' + t.id, { tekst: 'Toch niet' })).status, 200);
  const [n] = (await a('GET', '/api/tickets')).data; assert.equal(n.status, 'open', 'een reactie opent het ticket weer'); assert.equal(n.berichten.length, 2);
});

test('rechten om te zien: rollen van vroeger, de toestand en de routes', async () => {
  const { ALLES, alleRollen, heeft, kijkt, rechtenVan, schoon, zicht } = await import('../shared/rechten.js');
  assert.ok(!rechtenVan('medewerker').some(r => ['zdash', 'zanalyse', 'zlijst', 'zteam', 'plaats', 'pas'].includes(r))); assert.deepEqual(schoon(['ronde', 'x', 'constructor']), ['zronde', 'zplan', 'zteam', 'znamen', 'vrij', 'ronde'], 'plannen kan niet zonder de planning te zien');
  const oud = { r1: { naam: 'Hovenier', rechten: ['werk', 'meld'] }, medewerker: { rechten: ['werk', 'code'] } }, r1 = rechtenVan('r1', oud); assert.ok(r1.includes('oplos') && ALLES.filter(kijkt).every(r => r1.includes(r)), 'een eigen rol van vroeger houdt alles');
  assert.ok(rechtenVan('medewerker', oud).includes('code') && !rechtenVan('medewerker', oud).includes('zdash')); assert.deepEqual(alleRollen({ r1: { naam: 'A', rechten: ['werk'], v: 3 } }).at(-1).rechten, ['werk']); assert.deepEqual(rechtenVan('r1', { r1: { naam: 'A', rechten: ['werk'], v: 2 } }), ['zronde', 'werk', 'vrij']); assert.ok(!rechtenVan('medewerker', { medewerker: { rechten: ['werk'], v: 2 } }).includes('vrij'));
  const af = { role: 'medewerker', rechten: ['zplan', 'werk', 'ticket'], tot: 5 }; assert.deepEqual(['zplan', 'werk', 'ticket'].map(r => heeft(af, r)), [true, false, true], 'abonnement afgelopen');
  const s = { devices: [{ id: 1, beurt: { vakken: [{ k: 'a', by: 'Bo' }] } }], visits: [{ by: 'Bo' }, { by: 'Mo' }], alerts: [{ ack_by: 'Bo' }], problemen: [{ by: 'Bo' }], ritten: [{ id: 1, voor: 'u2', voor_naam: 'Bo' }, { id: 2, voor: 'u1', voor_naam: 'Mo' }],
    klussen: [{ id: 1, titel: 'Van Bo', voor: 'u2', voor_naam: 'Bo' }, { id: 2, titel: 'Van niemand', voor: '', voor_naam: '', by: 'Bo' }, { id: 3, titel: '', device: 1, voor: 'u2', voor_naam: 'Bo' }, { id: 4, titel: '', vast: { legen: { voor: 'u2', voor_naam: 'Bo' }, maaien: { voor: 'u1', voor_naam: 'Mo' } } }] };
  const z = zicht({ ...s, me: { id: 'u1', name: 'Mo', role: 'r', rechten: ['zplan', 'werk'] } }); assert.ok(!/"Bo"|u2|Van Bo/.test(JSON.stringify({ ...z, me: 0 })), 'nergens een spoor van de collega'); assert.deepEqual([z.problemen.length, z.ritten.length, z.klussen.length, z.visits[1].by], [0, 1, 3, 'Mo']); assert.equal(z.klussen[1].voor, 'x', 'wel bezet');
  const alles = zicht({ ...s, me: { id: 'u1', name: 'Mo', role: 'beheerder' } }); for (const k of Object.keys(s)) assert.deepEqual(alles[k], s[k]); assert.equal(s.visits[0].by, 'Bo', 'het origineel blijft');

  const a = await signup('zien@test.nl', 'Zien'), p = (await a('POST', '/api/projects', { kind: 'project', name: 'P', ...place })).data.id, bak = (await a('POST', '/api/devices', { type: 'bin', name: 'Bak', project: p, ...place })).data.id;
  const r = await a('POST', '/api/users', { name: 'Mo', email: 'mo-zien@test.nl', role: 'medewerker' }), m = client(); await eerste(m, 'mo-zien@test.nl', r.data.password); assert.equal((await a('POST', '/api/problemen', { soort: 'kapot', device: bak })).status, 200);
  const dicht = [`/api/devices/${bak}`, `/api/report?project=${p}&range=7d`, `/api/trend?project=${p}&type=bin`, '/api/problemen/klaar', `/api/maand?project=${p}&maand=2026-01`, `/api/export.csv?project=${p}&type=bin`]; for (const u of dicht) { assert.equal((await m('GET', u)).status, /maand/.test(u) ? 400 : 403, u); assert.equal((await a('GET', u)).status, 200, u); }
  assert.equal((await m('GET', '/api/state')).data.problemen.length, 0); assert.equal((await m('POST', '/api/problemen', { soort: 'vies', device: bak })).status, 200, 'melden mag wel'); assert.equal((await m('PATCH', '/api/devices/' + bak, { name: 'x' })).status, 403);
  { const ik = (await m('GET', '/api/state')).data.me.id, baas = (await a('GET', '/api/state')).data.me.id, rit = voor => a('POST', '/api/ritten', { naam: 'R', stops: [bak], voor, voor_naam: 'Mo' }); assert.equal((await m('POST', '/api/ritten', { naam: 'R', stops: [bak], voor: ik })).status, 403, 'zelf geen ronde maken');
    const [r1, r2] = [(await rit(ik)).data.id, (await rit(baas)).data.id]; assert.deepEqual((await m('GET', '/api/state')).data.ritten.map(r => r.id), [r1]); assert.equal((await m('POST', `/api/ritten/${r2}/klaar`)).status, 400, 'ronde van een ander'); assert.equal((await m('POST', `/api/ritten/${r1}/klaar`)).status, 200); }
  assert.equal((await a('PUT', '/api/rollen/medewerker', { rechten: ['zgesch', 'oplos'] })).status, 200); const s2 = (await m('GET', '/api/state')).data; assert.deepEqual(s2.me.rechten, ['zprob', 'zgesch', 'oplos']); assert.equal(s2.problemen.length, 2); assert.equal((await m('GET', dicht[0])).status, 200);
});

test('belafspraak en meekijken: alleen met toestemming, nooit meer dan de klant zelf, met logboek', async () => {
  const { hulpMag, hulpRechten } = await import('../shared/hulp.js'); assert.deepEqual(hulpRechten(['zmeld', 'pas', 'weg', 'export', 'blok', 'stijl', 'ticket'], true), ['zmeld', 'pas']); assert.deepEqual(hulpRechten(['zmeld', 'pas'], false), ['zmeld']);
  for (const [m, p] of [['GET', '/tickets'], ['GET', '/export.csv'], ['POST', '/password'], ['PUT', '/hulp'], ['POST', '/users'], ['PATCH', '/users/1'], ['POST', '/rollen'], ['DELETE', '/projects/1'], ['POST', '/devices/1/key'], ['PUT', '/org'], ['PUT', '/stijl'], ['POST', '/push'], ['GET', '/abonnement'], ['GET', '/maand']]) assert.equal(hulpMag(m, p, true), false, m + p); assert.equal(hulpMag('PATCH', '/devices/1', false), false); assert.equal(hulpMag('PATCH', '/devices/1', true), true);
  const a = await signup('hulp@test.nl', 'Hulpklant'), c = await signup('hulp2@test.nl', 'Ander'), v = { soort: 'vraag', titel: 'Lastig', tekst: 'Help', tel: '', toestel: '' }; process.env.HOOFD = createHash('sha256').update('hulpbaas@test.nl').digest('hex');
  try {
    const b = await signup('hulpbaas@test.nl', 'BOR'); await a('POST', '/api/tickets', v); await c('POST', '/api/tickets', v); const mijn = async k => (await k('GET', '/api/tickets')).data[0], t = await mijn(a), t2 = await mijn(c), H = 18e5, uur = Math.ceil((Date.now() + 2 * 36e5) / H) * H, st = async p => (await p).status;
    // agenda
    assert.equal(await st(a('PUT', '/api/agenda', { aan: [uur] })), 403); for (const aan of [[uur + 1], [Date.now() - H], 'x', [1e15]]) assert.equal(await st(b('PUT', '/api/agenda', { aan })), 400); assert.equal(await st(b('PUT', '/api/agenda', { aan: [uur, uur + H, uur + 2 * H] })), 200); assert.deepEqual((await a('GET', '/api/agenda')).data, [{ ts: uur }, { ts: uur + H }, { ts: uur + 2 * H }]);
    const bel = (k, id, ts, tel = '0612345678') => st(k('POST', `/api/tickets/${id}/bel`, { ts, tel })); assert.equal(await bel(a, t.id, uur, 'x'), 400); assert.equal(await bel(a, t2.id, uur), 400, 'andermans ticket'); assert.equal(await bel(a, t.id, uur + 9 * H), 400, 'niet open'); assert.equal(await bel(a, t.id, uur), 200); assert.equal(await bel(c, t2.id, uur), 400, 'bezet');
    assert.equal((await mijn(a)).bel.ts, uur); assert.equal((await c('GET', '/api/agenda')).data.length, 2); assert.equal(await st(b('PUT', '/api/agenda', { uit: [uur] })), 400, 'daar staat een afspraak'); assert.equal(await bel(a, t.id, uur + H), 200, 'verzetten'); assert.equal(await bel(c, t2.id, uur), 200, 'de oude tijd is weer vrij'); assert.equal(await st(b('DELETE', `/api/tickets/${t2.id}/bel`)), 200); assert.equal((await mijn(c)).bel, null);
    assert.equal(await st(a('PATCH', '/api/tickets/' + t.id, { status: 'klaar' })), 200); assert.equal((await a('GET', '/api/agenda')).data.length, 3, 'opgelost: tijd weer vrij'); assert.equal(await st(a('PATCH', '/api/tickets/' + t.id, { tekst: 'Toch' })), 200);
    // meekijken
    const org = String((await b('GET', '/api/bedrijven')).data.find(o => o.name === 'Hulpklant').id), bak = (await a('POST', '/api/devices', { type: 'bin', name: 'Bak 1', ...place })).data.id, h = (m, p, o) => b(m, p, o, { 'x-hulp': org });
    const vraag = (o = {}, k = b) => st(k('POST', `/api/tickets/${t.id}/hulp`, { doen: true, duur: 30, ...o })), ja = (doen, k = a) => st(k('PUT', '/api/hulp', { doen })), stop = () => st(b('DELETE', `/api/tickets/${t.id}/hulp`, {}));
    assert.equal(await ja(true), 400, 'er is niets gevraagd'); assert.equal(await vraag({}, a), 403); assert.equal(await vraag({ duur: 999 }), 400); assert.equal(await vraag(), 200); assert.equal(await st(h('GET', '/api/state')), 401, 'nog niet geaccepteerd'); assert.equal((await a('GET', '/api/state')).data.hulpvraag.duur, 30); assert.equal((await c('GET', '/api/state')).data.hulpvraag, null);
    assert.equal(await ja(true, b), 400, 'zichzelf toelaten'); assert.equal(await ja(true, c), 400, 'een ander'); assert.equal(await st(a('POST', '/api/hulp/nee')), 200); assert.equal(await ja(true), 400, 'al geweigerd'); assert.equal(await vraag(), 200); assert.equal(await stop(), 200, 'ingetrokken'); assert.equal(await ja(true), 400); assert.equal(await vraag({ doen: false }), 200); assert.equal(await ja(true), 200);
    const s = (await h('GET', '/api/state')).data; assert.equal(s.org.name, 'Hulpklant'); assert.equal(s.devices.length, 1); assert.equal(s.me.hoofd, false); assert.equal(s.me.hulp.doen, false, 'nooit meer dan gevraagd'); assert.ok((await a('GET', '/api/state')).data.hulp.tot > Date.now()); assert.equal((await c('GET', '/api/state')).data.hulp, null); assert.equal(await vraag(), 400, 'loopt al');
    assert.equal(await st(h('PATCH', '/api/devices/' + bak, { name: 'x' })), 403, 'alleen kijken'); assert.equal(await st(c('GET', '/api/state', undefined, { 'x-hulp': org })), 401, 'een ander'); assert.equal((await b('GET', '/api/state')).data.org.name, 'BOR', 'eigen account blijft');
    assert.equal(await stop(), 200); assert.equal(await st(h('GET', '/api/state')), 401, 'hoofdaccount stopt'); assert.equal(await vraag(), 200); assert.equal(await ja(true), 200); assert.equal(await st(h('PATCH', '/api/devices/' + bak, { name: 'Bak 2' })), 200); assert.equal((await mijn(a)).log.at(-1).wat, 'Asset aangepast: Bak 1');
    for (const [m, p] of [['DELETE', '/api/devices/' + bak], ['POST', '/api/password'], ['GET', '/api/export.csv'], ['GET', '/api/tickets'], ['POST', '/api/users'], ['PUT', '/api/org'], ['GET', '/api/bedrijven']]) assert.equal(await st(h(m, p, m === 'GET' ? undefined : {})), 403, p);
    assert.equal((await mijn(a)).log.length, 1); assert.equal(await st(a('DELETE', '/api/hulp', {})), 200); assert.equal(await st(h('GET', '/api/state')), 401, 'ingetrokken'); assert.equal(await vraag(), 200); assert.equal(await ja(true), 200); assert.equal(await st(b('PATCH', '/api/tickets/' + t.id, { status: 'klaar' })), 200); assert.equal(await st(h('GET', '/api/state')), 401, 'opgelost ticket stopt de toegang');
  } finally { delete process.env.HOOFD; }
});
