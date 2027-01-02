import test from 'node:test';
import assert from 'node:assert/strict';
process.env.OPEN_REGISTRATION = '1'; process.env.DB_PATH = ':memory:'; process.env.PORT = '0';
const { server } = await import('../server/index.js');
const { volgorde, km } = await import('../shared/route.js');
const { BEGIN, sketch, leesCode, maakCode, slaapMinuten, offlineAfter } = await import('../shared/bord.js');
const { forecast } = await import('../shared/forecast.js');
const { PLANS } = await import('../shared/types.js');
const { isPublic, checkWebhook } = await import('../server/notify.js');
const { checkOffline } = await import('../server/ingest.js');
const { run } = await import('../server/db.js');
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
const signup = async (mail, org = 'Test BV') => {
  const c = client();
  assert.equal((await c('POST', '/api/register', { org, name: 'Sam', email: mail, password: 'lang-genoeg-1' })).status, 200);
  return c;
};
const login = async mail => { const c = client(); await c('POST', '/api/login', { email: mail, password: 'lang-genoeg-1' }); return c; };
const place = { lat: 52.09, lng: 5.12 };
const send = (key, body) => client()('POST', '/api/v1/measurements', body, { 'x-device-key': key });
const state = async c => (await c('GET', '/api/state')).data;

test('koppelen, meten, melding openen, oppakken en sluiten', async () => {
  const c = await signup('a@test.nl');
  const { data: d } = await c('POST', '/api/devices', { type: 'bin', name: 'Bak 1', ...place, config: { depth_cm: 80 } });
  assert.match(d.key, /^pp_/);
  assert.equal((await send('fout', { fill: 1 })).status, 401);
  assert.equal((await send(d.key, { onzin: 1 })).status, 422);
  assert.equal((await send(d.key, { distance_cm: 40 })).data.stored.fill, 50);
  assert.equal((await state(c)).alerts.length, 0);
  await send(d.key, { fill: 72 });
  let a = (await state(c)).alerts[0];
  assert.equal(a.severity, 'warn');
  assert.equal((await c('POST', `/api/alerts/${a.id}/ack`)).status, 200);
  await send(d.key, { fill: 90 });
  a = (await state(c)).alerts[0];
  assert.equal(a.severity, 'crit'); assert.equal(a.ack_by, null);
  await send(d.key, { fill: 5, ts: Date.now() - 3600e3 }); // nazending verandert de status niet
  assert.equal((await state(c)).alerts.length, 1);
  await send(d.key, { fill: 69 }); assert.equal((await state(c)).alerts.length, 1, 'marge');
  await send(d.key, { fill: 5 }); assert.equal((await state(c)).alerts.length, 0);
});

test('vulgraadsensor: koppelen met de sensorcode, afstand van leeg tot vol en eigen ritme', async () => {
  const c = await signup('code@test.nl'), code = maakCode([1, 2, 3, 40, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 255]), nieuw = maakCode(Array(15).fill(9));
  const mooi = code.replace(/(.{4})(?=.)/g, '$1-').toLowerCase();
  const add = (code, config = { depth_cm: 66.5, full_cm: 13.5, every_h: 4 }) => c('POST', '/api/devices', { type: 'bin', name: 'Bak', ...place, code, config });
  assert.equal((await send(code, { distance_mm: 400 })).status, 401, 'nog niet gekoppeld');
  const { status, data: d } = await add(mooi);
  assert.equal(status, 200); assert.equal(d.key, undefined);
  const { data: r } = await send(code, { battery: 90, distance_mm: 400 });
  assert.equal(r.stored.fill, 50); assert.equal(r.sleep_min, 240);
  assert.equal((await send(code, { distance_mm: 665 })).data.stored.fill, 0);
  assert.equal((await send(code, { distance_mm: 90 })).data.stored.fill, 100);
  const dev = async () => (await state(c)).devices.find(x => x.id === d.id);
  assert.equal((await dev()).last.distance_cm, 9); assert.equal((await dev()).config.offline_h, 9);
  assert.deepEqual([(await add(code)).status, (await add(code)).data.error], [409, 'Deze sensor is al gekoppeld']);
  assert.equal((await add('1234')).status, 400);
  assert.equal((await add(nieuw, { depth_cm: 20, full_cm: 18 })).status, 400);
  assert.equal((await add(nieuw, { every_h: 2.5 })).status, 400);
  assert.equal((await c('PATCH', `/api/devices/${d.id}`, { code: nieuw, config: { depth_cm: 80 } })).status, 200);
  assert.equal((await send(code, { distance_mm: 400 })).status, 401, 'oude sensor telt niet meer mee');
  assert.equal((await send(nieuw, { distance_mm: 135 })).data.stored.fill, 100);
});

test('ritme: vaker bij een volle bak, nachtpauze in Nederlandse tijd', () => {
  const c = { ...BEGIN, every_h: 4, fast: true, fast_at: 70, fast_h: 0.5, night: true, night_from: 22, night_to: 6 }, om = t => Date.parse(t);
  assert.equal(slaapMinuten({ ...c, night: false }, 69), 240); assert.equal(slaapMinuten({ ...c, night: false }, 70), 30); assert.equal(slaapMinuten({ ...c, night: false }, undefined), 240);
  assert.equal(slaapMinuten(c, 10, om('2026-01-10T11:00:00Z')), 240, '12 uur, volgende om 16 uur');
  assert.equal(slaapMinuten(c, 10, om('2026-01-10T19:00:00Z')), 600, 'winter: 20 uur, door naar 6 uur');
  assert.equal(slaapMinuten(c, 10, om('2026-07-10T18:00:00Z')), 600, 'zomer: ook 20 uur');
  assert.equal(slaapMinuten(c, 90, om('2026-01-10T20:30:00Z')), 510, '21:30, 22:00 valt al in de pauze');
  assert.equal(slaapMinuten(c, 90, om('2026-01-11T04:30:00Z')), 30, '5:30, 6:00 mag weer');
  assert.equal(offlineAfter(c), 17); assert.equal(offlineAfter(c, 12), 17, 'te krap, zou elke nacht een melding geven'); assert.equal(offlineAfter(c, 48), 48);
});

test('instellingen voor het programma worden bewaard en gecontroleerd', async () => {
  const c = client(), put = b => c('PUT', '/api/org/sensor', b);
  assert.equal((await c('POST', '/api/login', { email: 'code@test.nl', password: 'lang-genoeg-1' })).status, 200);
  assert.deepEqual((await state(c)).org.sensor, BEGIN);
  assert.equal((await put({ ...BEGIN, every_h: 0.5, apn: 'iot.test', pin: '1234' })).status, 200);
  const s = (await state(c)).org.sensor; assert.equal(s.every_h, 0.5); assert.equal(s.apn, 'iot.test'); assert.equal(s.pin, undefined);
  for (const fout of [{ apn: 'a";' }, { every_h: 5 }, { every_h: '4' }, { net: 'x' }, { samples: 2 }, { retry_min: 1 }, { night: true, night_from: 3, night_to: 3 }, { fast: true, fast_h: 6 }, { depth_cm: 10, full_cm: 9 }])
    assert.equal((await put({ ...BEGIN, ...fout })).status, 400, JSON.stringify(fout));
  const p = sketch('https://bor.test', { ...BEGIN, every_h: 0.5, net: 'nb', pin: '1234', samples: 5, retry_min: 15, test: true });
  for (const x of ['slaapMin = 30;', 'NETWERK  = 2;', 'PIN   = "1234"', 'METINGEN = 5;', 'OPNIEUW  = 15;', 'SLAAPTEST = true;', 'APN   = "iot.1nce.net"']) assert.ok(p.includes(x), x);
});

test('sensorcode: elke typefout in één teken valt op', () => {
  const code = maakCode([31, 0, 7, 19, 4, 4, 28, 1, 12, 3, 9, 30, 2, 16, 21]);
  assert.equal(leesCode(` ${code.slice(0, 8)} - ${code.slice(8)} `), code);
  for (let i = 0; i < 16; i++) for (const t of '0123456789ABCDEFGHJKMNPQRSTVWXYZ') if (t !== code[i]) assert.equal(leesCode(code.slice(0, i) + t + code.slice(i + 1)), null);
  for (const x of ['', null, 'U'.repeat(16), code + '0']) assert.equal(leesCode(x), null);
  const s = sketch('https://bor.test/api/v1/measurements');
  assert.ok(s.includes('ADRES = "https://bor.test/api/v1/measurements"'));
});

test('irrigatie: opdracht ophalen, afmelden en automatisch water', async () => {
  const c = await signup('b@test.nl');
  const { data: d } = await c('POST', '/api/devices', { type: 'tree', name: 'Linde', ...place, config: { auto: { on: true, below: 20, liters: 30 } } });
  assert.deepEqual((await send(d.key, { soil: 30 })).data.commands, []);
  assert.equal((await c('POST', `/api/devices/${d.id}/water`, { liters: 25 })).status, 200);
  assert.equal((await c('POST', `/api/devices/${d.id}/water`, { liters: 25 })).status, 409);
  const [cmd] = (await send(d.key, { soil: 30 })).data.commands;
  assert.equal(cmd.liters, 25);
  assert.deepEqual((await send(d.key, { done: [cmd.id] })).data.commands, []);
  assert.equal((await c('GET', `/api/devices/${d.id}`)).data.commands[0].status, 'done');
  run('UPDATE commands SET created = created - 25200000');
  assert.equal((await send(d.key, { soil: 12 })).data.commands[0].liters, 30);
  assert.deepEqual((await send(d.key, { soil: 12 })).data.commands, [], 'niet twee keer binnen 6 uur');
});

test('organisaties zien elkaars gegevens niet en rollen gelden', async () => {
  const a = await signup('c@test.nl'), b = await signup('d@test.nl');
  const { data: d } = await a('POST', '/api/devices', { type: 'climate', name: 'Plein', ...place });
  for (const [m, p] of [['GET', ''], ['GET', '/series?metric=temperature'], ['PATCH', ''], ['DELETE', ''], ['POST', '/key'], ['POST', '/visit']])
    assert.equal((await b(m, `/api/devices/${d.id}${p}`, m === 'GET' ? undefined : {})).status, 404, m + p);
  const { data: u } = await a('POST', '/api/users', { name: 'Kijker', email: 'kijk@test.nl', role: 'kijker' });
  const k = client();
  await k('POST', '/api/login', { email: 'kijk@test.nl', password: u.password });
  assert.equal((await k('GET', '/api/state')).status, 200);
  assert.equal((await k('POST', '/api/devices', { type: 'bin', name: 'x', ...place })).status, 403);
  assert.equal((await client()('GET', '/api/state')).status, 401);
});

test('The Things Stack-webhook', async () => {
  const c = await signup('e@test.nl');
  await c('POST', '/api/devices', { type: 'bin', name: 'LoRa', ...place, dev_eui: '70b3d57ed0001234' });
  const { data: { token } } = await c('POST', '/api/org/token');
  const r = await client()('POST', '/api/v1/ttn', { end_device_ids: { dev_eui: '70B3D57ED0001234' }, uplink_message: { decoded_payload: { distance: 250, battery: 91 } } }, { authorization: 'Bearer ' + token });
  assert.deepEqual(r.data.stored, { battery: 91, fill: 75 });
});

test('abonnementslimiet, regels en offline', async () => {
  const c = await signup('f@test.nl');
  let first;
  for (let i = 0; i < PLANS.proef.devices; i++) { const r = await c('POST', '/api/devices', { type: 'climate', name: 'T' + i, ...place }); first ??= r.data; }
  assert.equal((await c('POST', '/api/devices', { type: 'climate', name: 'T11', ...place })).status, 402);
  await send(first.key, { temperature: 20 });
  const rule = (await state(c)).rules.find(r => r.type === 'climate' && r.op === '>' && r.severity === 'warn');
  await c('PUT', `/api/rules/${rule.id}`, { value: 18 });
  assert.equal((await state(c)).alerts[0].metric, 'temperature');
  await c('PUT', `/api/rules/${rule.id}`, { enabled: false });
  assert.equal((await state(c)).alerts.length, 0);
  checkOffline(Date.now() + 7 * 3600e3);
  assert.ok((await state(c)).alerts.some(a => a.metric === 'offline'));
  await send(first.key, { temperature: 20 });
  assert.equal((await state(c)).alerts.length, 0);
});

test('bestanden buiten de webmap blijven dicht', async () => {
  for (const p of ['/..%2fpackage.json', '/shared/..%2fserver/db.js', '/server/db.js']) assert.equal((await fetch(base + p)).status, 404, p);
  assert.equal((await fetch(base + '/shared/types.js')).status, 200);
});

test('webhook wijst interne adressen af', () => {
  for (const ip of ['127.0.0.1', '10.1.1.1', '169.254.169.254', '192.168.1.1', '::1', 'fd00::1', '::ffff:127.0.0.1']) assert.equal(isPublic(ip), false, ip);
  assert.equal(isPublic('8.8.8.8'), true);
  assert.ok(checkWebhook('http://x.nl')); assert.ok(checkWebhook('https://127.0.0.1/x')); assert.equal(checkWebhook('https://hooks.example.com/x'), null);
});

test('ronde: kortste volgorde, ook als heen en terug verschillen', () => {
  let z = 7; const kans = () => (z = z * 16807 % 2147483647) / 2147483647, som = (t, p) => [0, ...p].reduce((s, a, i, l) => i ? s + t[l[i - 1]][a] : 0, 0);
  const alle = l => l.length < 2 ? [l] : l.flatMap((a, i) => alle([...l.slice(0, i), ...l.slice(i + 1)]).map(r => [a, ...r]));
  for (let keer = 0; keer < 15; keer++) {
    const p = Array.from({ length: 7 }, () => ({ lat: 52 + kans() / 20, lng: 5 + kans() / 20 })), t = p.map(a => p.map(b => km(a, b) * (1 + kans() / 4)));
    const best = Math.min(...alle([1, 2, 3, 4, 5, 6]).map(r => som(t, r))), r = volgorde(t);
    assert.deepEqual([...r].sort(), [1, 2, 3, 4, 5, 6]); assert.ok(som(t, r) <= best * 1.03);
  }
  assert.deepEqual(volgorde([[0]]), []); assert.deepEqual(volgorde([[0, 5, 1], [5, 0, 4], [1, 4, 0]]), [2, 1]); // eerst de dichtstbijzijnde
});

test('voorspelling rekent vanaf de laatste leging', () => {
  const H = 3600e3, p = [[0, 70], [1, 80], [2, 5], [3, 10], [4, 15], [5, 20], [6, 25], [7, 30]].map(([h, value]) => ({ ts: h * H, value }));
  assert.equal(forecast(p, 85, '>') / H, 18);
  assert.equal(forecast(p.slice(2), 1, '<'), null);
});

test('openbare sensoren: alleen buiten, zonder onmogelijke temperatuur, en niet aan te passen', async () => {
  const { parseCommunity } = await import('../server/sources.js');
  const at = { lat: 52.09, lng: 5.12 };
  const s = (id, type, values, indoor = 0) => ({ timestamp: '2026-12-27 12:00:00', sensor: { sensor_type: { name: type } }, location: { id, latitude: '52.1', longitude: '5.12', indoor },
    sensordatavalues: Object.entries(values).map(([value_type, value]) => ({ value_type, value })) });
  const r = parseCommunity([s(1, 'BME280', { temperature: '6.04', humidity: '80' }), s(1, 'DS18B20', { temperature: '9' }), s(2, 'DHT22', { temperature: '7' }), s(3, 'DHT22', { temperature: '-145' }),
    s(4, 'DHT22', { temperature: '6' }, 1), s(1, 'SDS011', { P2: '4.52' }), s(5, 'DHT22', { temperature: '21' })], at);
  assert.deepEqual(r.map(x => [x.key, x.points[0].temperature ?? x.points[0].pm25]), [['sc:1:climate', 6], ['sc:2:climate', 7], ['sc:1:air', 4.5]]);

  const c = await signup('g@test.nl'), org = (await import('../server/db.js')).get("SELECT org FROM users WHERE email = 'g@test.nl'").org;
  const id = Number(run("INSERT INTO devices(org,project,type,name,lat,lng,config,source,created) SELECT org,id,'water','Kanaal',52,5,?,'rws:x',0 FROM projects WHERE org = ?", JSON.stringify({ public: { source: 'Rijkswaterstaat' } }), org).lastInsertRowid);
  const { ingest } = await import('../server/ingest.js'), db = await import('../server/db.js');
  ingest(db.get('SELECT * FROM devices WHERE id = ?', id), { level: 300 });
  assert.equal((await state(c)).alerts.length, 0, 'NAP-stand geeft geen melding');
  assert.equal((await c('PATCH', `/api/devices/${id}`, { name: 'x' })).status, 400);
  assert.equal((await c('DELETE', `/api/devices/${id}`)).status, 200);
  assert.equal(db.get('SELECT COUNT(*) n FROM project_skip WHERE project = (SELECT MIN(id) FROM projects WHERE org = ?)', org).n, 1);
});

test('archief: gemiddelden per 10 minuten, zonder onmogelijke waarden', async () => {
  const { parseArchive } = await import('../server/sources.js');
  const csv = 'sensor_id;sensor_type;location;lat;lon;timestamp;temperature;humidity\n1;BME280;2;52;5;2026-12-26T00:02:07;9.0;80\n1;BME280;2;52;5;2026-12-26T00:04:07;10.0;\n1;BME280;2;52;5;2026-12-26T00:12:07;-145;81\n';
  const t = Date.parse('2026-12-26T00:00Z');
  assert.deepEqual(parseArchive(csv, 'climate'), [{ ts: t, metric: 'temperature', value: 9.5 }, { ts: t, metric: 'humidity', value: 80 }, { ts: t + 600e3, metric: 'humidity', value: 81 }]);
});

test('projecten: gescheiden gegevens, grens van het abonnement en veilig verwijderen', async () => {
  const c = await signup('p@test.nl'), other = await signup('q@test.nl'), first = (await state(c)).projects[0].id;
  assert.equal((await c('POST', '/api/projects', { kind: 'onzin', name: 'x', ...place })).status, 400);
  const { data: { id } } = await c('POST', '/api/projects', { kind: 'gemeente', name: 'Zeist', ...place });
  assert.equal((await c('POST', '/api/projects', { kind: 'park', name: 'Derde', ...place })).status, 402);
  const { data: d } = await c('POST', '/api/devices', { project: id, type: 'climate', name: 'Slot', ...place });
  assert.equal((await state(c)).devices[0].project, id);
  assert.equal((await other('POST', '/api/devices', { project: id, type: 'climate', name: 'Inbraak', ...place })).status, 404);
  assert.equal((await other('GET', `/api/trend?project=${id}&type=climate`)).status, 404);
  assert.equal((await other('PUT', `/api/projects/${id}`, { kind: 'park', name: 'Weg', ...place })).status, 404);
  assert.equal((await other('DELETE', `/api/projects/${id}`)).status, 404);
  assert.equal((await c('PUT', `/api/projects/${id}`, { kind: 'park', name: 'Slotpark', zoom: 16, ...place })).status, 200);
  const zoom = async () => (await state(c)).projects.find(p => p.id === id).zoom;
  assert.equal(await zoom(), 16);
  await c('PUT', `/api/projects/${id}`, { kind: 'park', name: 'Slotpark', zoom: 99, ...place }); assert.equal(await zoom(), null, 'onzin wordt automatisch');
  assert.equal((await c('DELETE', `/api/projects/${id}`)).status, 400, 'heeft nog een eigen apparaat');
  await c('DELETE', `/api/devices/${d.id}`);
  assert.equal((await c('DELETE', `/api/projects/${id}`)).status, 200);
  assert.equal((await c('DELETE', `/api/projects/${first}`)).status, 400, 'het laatste project blijft');
});

test('een database van voor de projecten krijgt er één met alle apparaten', async () => {
  const { DatabaseSync } = await import('node:sqlite'), { execFileSync } = await import('node:child_process'), { mkdtempSync, rmSync } = await import('node:fs'), { tmpdir } = await import('node:os');
  const dir = mkdtempSync(tmpdir() + '/bor-'), path = dir + '/oud.db', old = new DatabaseSync(path);
  old.exec(`CREATE TABLE orgs(id INTEGER PRIMARY KEY, name TEXT NOT NULL, plan TEXT NOT NULL DEFAULT 'proef', webhook_url TEXT, token_hash TEXT UNIQUE, lat REAL NOT NULL, lng REAL NOT NULL, demo INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, public_on INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE devices(id INTEGER PRIMARY KEY, org INTEGER NOT NULL REFERENCES orgs ON DELETE CASCADE, type TEXT NOT NULL, name TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, key_hash TEXT UNIQUE, dev_eui TEXT, config TEXT NOT NULL DEFAULT '{}', last TEXT NOT NULL DEFAULT '{}', last_seen INTEGER, eta INTEGER, created INTEGER NOT NULL, source TEXT, UNIQUE(org, dev_eui));
    CREATE TABLE public_skip(org INTEGER NOT NULL, source TEXT NOT NULL, PRIMARY KEY(org, source)) WITHOUT ROWID;
    INSERT INTO orgs VALUES(4,'Oud','team',NULL,NULL,51.5,5.5,0,1,1); INSERT INTO devices(org,type,name,lat,lng,created) VALUES(4,'bin','Bak',51,5,1); INSERT INTO public_skip VALUES(4,'rws:x');`);
  old.close();
  for (let i = 0; i < 2; i++) execFileSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(new URL('../server/db.js', import.meta.url).href)})`], { env: { ...process.env, DB_PATH: path }, stdio: 'pipe' });
  const db = new DatabaseSync(path);
  assert.deepEqual({ ...db.prepare('SELECT p.name, p.lat, p.public_on, d.name device, s.source FROM projects p JOIN devices d ON d.project = p.id JOIN project_skip s ON s.project = p.id').get() }, { name: 'Oud', lat: 51.5, public_on: 1, device: 'Bak', source: 'rws:x' });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM projects').get().n, 1);
  db.close(); rmSync(dir, { recursive: true });
});

test('Firebase: meldingen en vulgraad worden in de browser uitgerekend', async () => {
  const { meldingen, opgepakt, vulgraad, vakken } = await import('../shared/toets.js'), U = 3600e3, t0 = 1.8e12;
  const d = { id: 7, type: 'bin', config: { ...BEGIN, offline_h: 9 } }, rules = [{ type: 'bin', metric: 'fill', op: '>', value: 70, severity: 'warn', enabled: 1 }, { type: 'bin', metric: 'fill', op: '>', value: 85, severity: 'crit', enabled: 1 }];
  assert.equal(vulgraad(40, d.config), 50); assert.equal(vulgraad(90, d.config), 0);
  const p = [50, 72, 90, 69, 20, 75].map((fill, i) => ({ t: t0 + i * U, values: { fill } }));
  const l = meldingen(d, p, rules, t0 + 5 * U, t0 + 6 * U);
  assert.deepEqual(l.map(a => [a.severity, a.opened, a.since, a.closed]), [['warn', t0 + 5 * U, t0 + 5 * U, null], ['crit', t0 + U, t0 + 2 * U, t0 + 4 * U]], '69 valt binnen de marge');
  const ack = ts => opgepakt(l[1], [{ alert: '7-fill', by: 'Sam', ts }]).ack_by;
  assert.equal(ack(t0 + 1.5 * U), null, 'daarna werd het erger'); assert.equal(ack(t0 + 3 * U), 'Sam'); assert.equal(ack(t0 + 5 * U), null);
  assert.equal(meldingen(d, p, rules, t0 + 5 * U, t0 + 15 * U)[0].metric, 'offline');
  assert.deepEqual(vakken(p, 'fill', 0, 2 * U).map(x => x.value).length, 3 + (t0 % (2 * U) ? 1 : 0));
});

test('bak zonder sensor: legen met hoe vol, schatting, bewoner meldt vol en rapport', async () => {
  const c = await login('a@test.nl'), p = (await c('POST', '/api/projects', { kind: 'wijk', name: 'QR', lat: 52, lng: 5 })).data.id, { data: d } = await c('POST', '/api/devices', { project: p, type: 'bin', name: 'Plein', ...place, config: { vol_dagen: 4 } });
  const kijk = async () => { const S = await state(c); return { ...S, devices: S.devices.filter(x => x.id === d.id), alerts: S.alerts.filter(x => x.device === d.id) }; };
  assert.match(d.bord, /^[0-9A-Z]{16}$/); let b = (await kijk()).devices[0]; assert.deepEqual([b.geschat, b.last.fill, b.eta, b.geleegd], [true, undefined, null, null]);
  assert.equal((await c('POST', `/api/devices/${d.id}/visit`, { vol: 60 })).status, 400); assert.equal((await c('POST', `/api/devices/${d.id}/visit`, { vol: 75 })).status, 200);
  b = (await kijk()).devices[0]; assert.equal(Math.round(b.last.fill), 0); assert.ok(Math.abs(b.eta - Date.now() - 4 * .85 * 864e5) < 36e5, 'vol na 85% van vier dagen');
  await new Promise(r => setTimeout(r, 5)); assert.equal((await client()('POST', '/api/bord/' + d.bord, { soort: 'vol' })).status, 200);
  let S = await kijk(); assert.equal(S.devices[0].last.fill, 100); assert.equal(S.alerts[0].severity, 'crit'); assert.equal((await c('POST', `/api/alerts/${S.alerts[0].id}/ack`)).status, 200); assert.equal((await kijk()).alerts[0].ack_by, 'Sam');
  await new Promise(r => setTimeout(r, 5)); await c('POST', `/api/devices/${d.id}/visit`, { vol: 100 }); S = await kijk(); assert.equal(S.alerts.length, 0); assert.equal(S.problemen.length, 0, 'de leging lost de melding op');
  const [r] = (await c('GET', `/api/report?project=${p}&range=30d`)).data; assert.equal(r.legingen.length, 1, 'opnieuw tikken binnen een uur verbetert'); assert.equal(r.legingen[0].van, 100); assert.equal(r.vol, 1);
  await new Promise(r => setTimeout(r, 5)); assert.equal((await c('POST', `/api/devices/${d.id}/visit`, { kijk: true })).status, 400); await c('POST', `/api/devices/${d.id}/visit`, { vol: 50, kijk: true }); S = await kijk();
  assert.equal(Math.round(S.devices[0].last.fill), 50, 'ingevulde stand blijft staan'); assert.equal(S.visits.filter(v => v.device === d.id).length, 2, 'telt niet als leging');
  run('UPDATE devices SET last_seen = ? WHERE id = ?', Date.now() - 6e4, d.id); assert.equal(Math.round((await kijk()).devices[0].last.fill), 50, 'gaat voor een oudere meting');
  assert.equal((await c('POST', `/api/borden/${d.id}/nieuw`)).status, 200); const vers = (await state(c)).borden[d.id]; assert.notEqual(vers, d.bord); assert.equal((await client()('GET', '/api/bord/' + d.bord)).status, 404, 'oude sticker');
  await c('DELETE', '/api/devices/' + d.id); assert.equal((await client()('GET', '/api/bord/' + vers)).status, 404, 'sticker van een verwijderde bak');
});

test('asset zonder sensor: plaatsen, aan de beurt, gedaan en melden', async () => {
  const c = await login('a@test.nl'), DAG = 864e5, p = (await state(c)).projects[0].id;
  const maak = (type, config) => c('POST', '/api/devices', { project: p, type, name: type, ...place, config }), zie = async id => { const S = await state(c); return { d: S.devices.find(x => x.id === id), a: S.alerts.filter(x => x.device === id) }; };
  const { data: g } = await maak('speeltoestel', { laatst: Date.now() - 31 * DAG, nummer: 'SP-1', jaar: 2019, staat: 'goed' }); assert.match(g.bord, /^[0-9A-Z]{16}$/);
  let x = await zie(g.id); assert.deepEqual([x.d.beurt.taak, x.d.beurt.dagen, x.d.config.nummer, x.a[0].severity], ['controle', 30, 'SP-1', 'crit']);
  assert.equal((await c('POST', `/api/alerts/${x.a[0].id}/ack`)).status, 200); assert.ok((await zie(g.id)).a[0].ack_by);
  await c('POST', `/api/devices/${g.id}/visit`); x = await zie(g.id); assert.equal(x.a.length, 0); assert.ok(Math.abs(x.d.eta - Date.now() - 30 * DAG) < 6e4);
  await c('PATCH', `/api/devices/${g.id}`, { config: { dagen: 7, taak: 'schoon', staat: '' } }); x = await zie(g.id); assert.deepEqual([x.d.beurt.taak, x.d.beurt.dagen, x.d.config.staat, x.d.config.jaar], ['schoon', 7, undefined, 2019]);
  for (const slecht of [{ dagen: 0 }, { taak: 'x' }, { staat: 'x' }, { jaar: 12 }, { laatst: Date.now() + 9 * DAG }]) assert.equal((await maak('bank', slecht)).status, 400, JSON.stringify(slecht));
  assert.ok(!('naam' in (await client()('GET', '/api/bord/' + g.bord)).data), 'een bewoner ziet geen naam of nummer');
  assert.deepEqual([(await client()('GET', '/api/bord/' + g.bord)).data.type, (await client()('POST', '/api/bord/' + g.bord, { soort: 'gevaar' })).status], ['speeltoestel', 200]);
  const blok = aan => c('POST', `/api/borden/${g.id}/blok`, { aan }), scan = async () => [(await client()('GET', '/api/bord/' + g.bord)).status, (await client()('POST', '/api/bord/' + g.bord, { soort: 'vies' })).status];
  assert.equal((await client()('POST', `/api/borden/${g.id}/blok`, { aan: true })).status, 401); assert.equal((await blok(true)).status, 200); assert.deepEqual(await scan(), [403, 403], 'geblokkeerde code'); assert.ok((await state(c)).geblokkeerd.includes(g.id));
  assert.notEqual((await c('POST', `/api/borden/${g.id}/nfc`)).status, 200, 'geen tag op een geblokkeerde code');
  assert.equal((await blok(false)).status, 200); assert.equal((await scan())[0], 200, 'weer aangezet');
  assert.equal((await client()('POST', `/api/borden/${g.id}/nfc`)).status, 401); assert.equal((await c('POST', `/api/borden/${g.id}/nfc`)).status, 200); assert.deepEqual((await state(c)).nfc, [g.id]); assert.equal((await scan())[0], 200);
  await c('POST', `/api/borden/${g.id}/nieuw`); assert.deepEqual((await state(c)).nfc, [], 'een nieuwe code maakt de tag los');
  assert.equal((await client()('POST', `/api/borden/${g.id}/nieuw`)).status, 401); assert.equal((await c('POST', `/api/borden/${g.id}/nieuw`)).status, 200); const vers = (await state(c)).borden[g.id];
  assert.match(vers, /^[0-9A-Z]{16}$/); assert.notEqual(vers, g.bord); assert.deepEqual(await scan(), [404, 404], 'de oude link stopt'); assert.equal((await client()('GET', '/api/bord/' + vers)).status, 200);
  const m = new Date().toLocaleDateString('sv', { timeZone: 'Europe/Amsterdam' }).slice(0, 7); assert.deepEqual((await c('GET', `/api/maand?project=${p}&maand=${m}`)).data.werk, [{ type: 'speeltoestel', taak: 'schoon', aantal: 1, assets: 1 }]);
});

test('veegwagen: de 50-versie mijdt 80-wegen en rijkswegen, de 80-versie niet', async () => {
  const { wegennet, zoekRoute } = await import('../shared/weg.js'), { voertuigVan, veegWat, maaiWat } = await import('../shared/voertuig.js');
  // Recht over een grotere weg, of met een bocht door het dorp.
  const P = { 1: [5.2, 52.3], 2: [5.21, 52.3], 3: [5.205, 52.3035], 4: [5.196, 52.3], 5: [5.214, 52.3] }, w = (id, a, b, naam, extra) => ({ properties: { wvk_id: id, jte_id_beg: a, jte_id_end: b, stt_naam: naam, bst_code: 'RB', frc: '5', fow: '3', wegbehsrt: 'G', rijrichtng: 'B', wegnr_hmp: '', ...extra }, geometry: { type: 'MultiLineString', coordinates: [[P[a], P[b]]] } });
  const rijd = (groot, wat, dorp = true) => zoekRoute(wegennet(async () => ({ features: [w(1, 1, 2, 'Grote weg', groot), w(4, 4, 1, 'Begin'), w(5, 2, 5, 'Eind'), ...dorp ? [w(2, 1, 3, 'Dorp west'), w(3, 3, 2, 'Dorp oost')] : []], links: [] })), { lat: 52.3, lng: 5.1965 }, { lat: 52.3, lng: 5.2135 }, wat), over = r => r.meters > 1300, N = { wegbehsrt: 'P', frc: '3' }, A = { wegbehsrt: 'R', frc: '1' }, R = { wegbehsrt: 'R', frc: '2' };
  assert.ok(over(await rijd(N, 'veeg'))); assert.ok(!over(await rijd(N, 'veeg80'))); assert.ok(over(await rijd(R, 'veeg'))); assert.ok(!over(await rijd(R, 'veeg80'))); assert.ok(over(await rijd(A, 'veeg80')), 'nooit de snelweg'); assert.ok(!over(await rijd({ frc: '4' }, 'veeg')), 'een 50-weg mag gewoon');
  const moet = await rijd(N, 'veeg', false); assert.ok(moet.hard > 600, 'kan het niet anders, dan met een waarschuwing'); await assert.rejects(rijd(A, 'veeg', false));
  assert.ok(over(await rijd(N, 'maaier'))); assert.deepEqual(voertuigVan({ veeg: '80', maai: 'x' }), { veeg: 80, maai: 'fietspad' }); assert.equal(veegWat(voertuigVan(null)), 'veeg'); assert.equal(maaiWat({ maai: 'weg' }), 'maaierweg');
});

test('navigatie: eenrichtingsweg, bocht en rotonde', async () => {
  const { wegennet, zoekRoute } = await import('../shared/weg.js');
  // Klein stratenplan rond (5.2, 52.3); 0.001 graad is ongeveer 68 meter opzij en 111 meter omhoog.
  const P = { 1: [5.2, 52.3], 2: [5.2, 52.303], 3: [5.206, 52.303], 4: [5.206, 52.3], 5: [5.2063, 52.3032], 6: [5.2063, 52.306], 7: [5.2066, 52.303], 8: [5.21, 52.303], 9: [5.2, 52.305] };
  const w = (id, a, b, naam, extra = {}) => ({ properties: { wvk_id: id, jte_id_beg: a, jte_id_end: b, stt_naam: naam, bst_code: 'RB', frc: '6', fow: '3', wegbehsrt: 'G', rijrichtng: 'B', wegnr_hmp: '', ...extra }, geometry: { type: 'MultiLineString', coordinates: [[P[a], P[b]]] } });
  const R = { fow: '4', rijrichtng: 'H' }, kaart = [w(1, 1, 2, 'Noordweg'), w(2, 2, 3, 'Dwarsweg'), w(3, 1, 4, 'Kortweg', { rijrichtng: 'T' }), w(4, 4, 3, 'Oostweg'), w(5, 3, 7, '', R), w(6, 7, 5, '', R), w(7, 5, 3, '', R), w(8, 5, 6, 'Bovenweg'), w(9, 7, 8, 'Zijweg'), w(11, 2, 9, 'Achterweg'), w(10, 1, 6, 'Fietspad', { bst_code: 'FP', frc: '7' })];
  const net = () => wegennet(async () => ({ features: kaart, links: [] })), van = { lat: 52.3001, lng: 5.2 }, naar = { lat: 52.3058, lng: 5.2063 };
  const auto = await zoekRoute(net(), van, naar, 'auto');
  assert.deepEqual(auto.stappen.map(s => s.tekst), ['Volg Noordweg', 'Ga rechtsaf, Dwarsweg', 'Neem op de rotonde de tweede afslag, Bovenweg', 'Je bent er']);
  assert.ok(auto.meters > 1000 && auto.meters < 1200);
  assert.ok((await zoekRoute(net(), { lat: 52.3, lng: 5.2059 }, { lat: 52.3, lng: 5.2005 }, 'auto')).meters < 400); // met de rijrichting mee
  assert.ok((await zoekRoute(net(), { lat: 52.3, lng: 5.2005 }, { lat: 52.3, lng: 5.2055 }, 'auto')).meters > 900); // ertegenin moet je om
  assert.ok((await zoekRoute(net(), van, naar, 'fiets')).stappen.some(s => s.naam === 'Fietspad')); // de auto mag daar niet in
  const maai = await zoekRoute(net(), van, naar, 'maaier'); assert.ok(maai.fietspad > 500, 'de maaier neemt het fietspad'); assert.equal((await zoekRoute(net(), van, naar, 'maaierweg')).fietspad, 0);
  const n = net(), { tijden } = await import('../shared/weg.js'), t = await tijden(n, [van, naar], 'auto'); // zelfde uitkomst als de losse route
  assert.ok(Math.abs(t[0][1] - auto.sec) < 8 && t[1][0] > 0 && t[0][0] === 0);
  await assert.rejects(zoekRoute(net(), van, { lat: 50.8, lng: 5.7 }, 'auto'), /te ver weg/);
});
