import test from 'node:test';
import assert from 'node:assert/strict';
process.env.DB_PATH = ':memory:'; process.env.PORT = '0';
const { server } = await import('../server/index.js');
const { planRoute, km } = await import('../shared/route.js');
const { forecast } = await import('../shared/forecast.js');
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
  for (let i = 0; i < 10; i++) { const r = await c('POST', '/api/devices', { type: 'climate', name: 'T' + i, ...place }); first ??= r.data; }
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

test('route bezoekt elke stop één keer en is niet langer dan de invoervolgorde', () => {
  const depot = { lat: 52, lng: 5 }, stops = Array.from({ length: 14 }, (_, i) => ({ id: i, lat: 52 + (i * 37 % 14) / 100, lng: 5 + (i * 23 % 14) / 100 }));
  const r = planRoute(depot, stops), naive = [depot, ...stops, depot].reduce((s, p, i, a) => i ? s + km(a[i - 1], p) : 0, 0);
  assert.equal(new Set(r.stops.map(s => s.id)).size, 14); assert.ok(r.km < naive);
  assert.equal(planRoute(depot, []).km, 0);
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
  const id = Number(run("INSERT INTO devices(org,type,name,lat,lng,config,source,created) VALUES(?,'water','Kanaal',52,5,?,'rws:x',0)", org, JSON.stringify({ public: { source: 'Rijkswaterstaat' } })).lastInsertRowid);
  const { ingest } = await import('../server/ingest.js'), db = await import('../server/db.js');
  ingest(db.get('SELECT * FROM devices WHERE id = ?', id), { level: 300 });
  assert.equal((await state(c)).alerts.length, 0, 'NAP-stand geeft geen melding');
  assert.equal((await c('PATCH', `/api/devices/${id}`, { name: 'x' })).status, 400);
  assert.equal((await c('DELETE', `/api/devices/${id}`)).status, 200);
  assert.equal(db.get('SELECT COUNT(*) n FROM public_skip WHERE org = ?', org).n, 1);
});

test('archief: gemiddelden per 10 minuten, zonder onmogelijke waarden', async () => {
  const { parseArchive } = await import('../server/sources.js');
  const csv = 'sensor_id;sensor_type;location;lat;lon;timestamp;temperature;humidity\n1;BME280;2;52;5;2026-12-26T00:02:07;9.0;80\n1;BME280;2;52;5;2026-12-26T00:04:07;10.0;\n1;BME280;2;52;5;2026-12-26T00:12:07;-145;81\n';
  const t = Date.parse('2026-12-26T00:00Z');
  assert.deepEqual(parseArchive(csv, 'climate'), [{ ts: t, metric: 'temperature', value: 9.5 }, { ts: t, metric: 'humidity', value: 80 }, { ts: t + 600e3, metric: 'humidity', value: 81 }]);
});
