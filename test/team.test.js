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
