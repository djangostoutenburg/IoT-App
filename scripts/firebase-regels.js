// Controleert firestore.rules en het bericht van de sensor tegen de emulator: npm run test:firebase
import assert from 'node:assert/strict';
import { BEGIN, bericht, maakCode, ritmeRegel } from '../shared/bord.js';
const P = 'bor-iot', ROOT = `projects/${P}/databases/(default)/documents`, FS = `http://127.0.0.1:8080/v1/${ROOT}`;
const enc = v => v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'string' ? { stringValue: v }
  : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: fields(v) } };
const fields = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
const call = async (token, method, url, body) => { const r = await fetch(url, { method, headers: { ...(token && { authorization: 'Bearer ' + token }), 'content-type': 'application/json' }, body: body && (typeof body === 'string' ? body : JSON.stringify(body)) }); return { status: r.status, data: await r.json() }; };
const set = (path, o, extra) => ({ update: { name: `${ROOT}/${path}`, fields: fields(o) }, ...extra }), del = path => ({ delete: `${ROOT}/${path}` });
const now = f => ({ updateTransforms: [{ fieldPath: f, setToServerValue: 'REQUEST_TIME' }] }), mask = (...m) => ({ updateMask: { fieldPaths: m } });
const commit = async (t, ...writes) => (await call(t, 'POST', FS + ':commit', { writes })).status;
const get = async (t, path) => (await call(t, 'GET', `${FS}/${path}`)).status;
const list = async (t, col, org) => (await call(t, 'POST', FS + ':runQuery', { structuredQuery: { from: [{ collectionId: col }], ...(org && { where: { fieldFilter: { field: { fieldPath: 'org' }, op: 'EQUAL', value: enc(org) } } }) } })).status;
const user = async m => { const r = await call(null, 'POST', 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x', { email: `${m}-${Date.now()}@test.nl`, password: 'lang-genoeg-1', returnSecureToken: true }); return { t: r.data.idToken, id: r.data.localId }; };
const run = Math.random().toString(36).slice(2, 8), code = () => maakCode(crypto.getRandomValues(new Uint8Array(15))), id = () => [...crypto.getRandomValues(new Uint8Array(8))].map(x => x.toString(16).padStart(2, '0')).join('');
const OK = 200, NEE = 403, lid = (org, role, name = 'Sam') => ({ org, name, email: 'x@test.nl', role }), org = u => ({ name: 'Test', owner: u.id, plan: 'proef' });

const [a, b, m, k, x] = await Promise.all(['a', 'b', 'm', 'k', 'x'].map(user)), A = 'A' + run, B = 'B' + run;
// organisaties
assert.equal(await commit(a.t, set('orgs/' + A, { ...org(a), plan: 'stad' }), set('users/' + a.id, lid(A, 'beheerder'))), NEE, 'zelf een groter abonnement kiezen');
assert.equal(await commit(a.t, set('orgs/' + A, org(a)), set('users/' + a.id, lid(A, 'beheerder'))), OK);
assert.equal(await commit(b.t, set('orgs/' + B, org(b)), set('users/' + b.id, lid(B, 'beheerder'))), OK);
assert.equal(await commit(x.t, set('users/' + x.id, lid(A, 'beheerder'))), NEE, 'binnendringen bij een ander');
assert.equal(await commit(x.t, set('users/' + x.id, lid(A, 'kijker'))), NEE);
assert.equal(await commit(b.t, set('users/' + b.id, lid(A, 'beheerder'))), NEE, 'overstappen');
assert.equal(await commit(a.t, set('users/' + m.id, lid(A, 'medewerker', 'Mo'))), OK); assert.equal(await commit(a.t, set('users/' + k.id, lid(A, 'kijker'))), OK);
assert.equal(await commit(m.t, set('users/' + m.id, { role: 'beheerder' }, mask('role'))), NEE, 'jezelf promoveren');
assert.equal(await commit(a.t, set('orgs/' + A, { plan: 'stad' }, mask('plan'))), NEE);
assert.equal(await commit(m.t, set('orgs/' + A, { sensor: { a: 1 } }, mask('sensor'))), OK); assert.equal(await commit(m.t, set('orgs/' + A, { rules: { a: 1 } }, mask('rules'))), NEE);
for (const [t, s] of [[a.t, OK], [k.t, OK], [b.t, NEE], [x.t, NEE], [null, NEE]]) assert.equal(await get(t, 'orgs/' + A), s);
// koppelen
const c = code(), c2 = code(), rit = ritmeRegel(BEGIN), sensor = { org: A, device: 1, actief: true, ritme: rit };
const stuur = async (code, velden = '"mm":{"integerValue":"400"},"accu":{"integerValue":"90"}', n = id()) => (await call(null, 'POST', FS + ':commit', bericht(P, code, n, velden, '"mm","accu",'))).status;
assert.equal((await call(null, 'GET', `${FS}/sensoren/${c}?mask.fieldPaths=ritme`)).status, 404, 'nog niet gekoppeld'); assert.notEqual(await stuur(c), OK);
assert.equal(await commit(k.t, set('sensoren/' + c, sensor)), NEE, 'kijker koppelt'); assert.equal(await commit(b.t, set('sensoren/' + c, sensor)), NEE);
assert.equal(await commit(m.t, set('sensoren/kort', sensor)), NEE);
assert.equal(await commit(m.t, set('sensoren/' + c, sensor), set(`orgs/${A}/devices/1`, { name: 'Bak' })), OK); assert.equal(await commit(m.t, set('sensoren/' + c2, sensor)), OK);
assert.equal(await commit(b.t, set('sensoren/' + c, { ...sensor, org: B })), NEE, 'sensor van een ander overnemen');
const r = await call(null, 'GET', `${FS}/sensoren/${c}?mask.fieldPaths=ritme`); assert.equal(r.data.fields.ritme.stringValue, rit); assert.equal(Object.keys(r.data.fields).length, 1);
// meten
for (const [v, w] of [['"mm":{"integerValue":"9999"}', 'te ver'], ['"mm":{"stringValue":"x"}', 'geen getal'], ['"accu":{"integerValue":"101"}', 'accu'], ['"org":{"stringValue":"B"}', 'ander veld']]) assert.equal(await stuur(c, v), NEE, w);
assert.equal(await commit(null, set(`sensoren/${c}/metingen/${id()}`, { mm: 1 }, now('t'))), NEE, 'los, zonder bijwerken'); assert.equal(await commit(null, set('sensoren/' + c, { ritme: '1' }, mask('ritme'))), NEE);
const n = id(), n2 = id();
assert.equal(await commit(null, set(`sensoren/${c}/metingen/${n}`, { mm: 1 }, now('t')), set(`sensoren/${c}/metingen/${n2}`, { mm: 1 }, now('t')), set('sensoren/' + c, { laatste: n }, { ...mask('laatste'), ...now('gezien') })), NEE, 'twee tegelijk');
assert.equal(await stuur(c, undefined, n), OK); assert.equal(await stuur(c), NEE, 'te snel achter elkaar'); assert.equal(await stuur(c2, ''), OK, 'zonder meetwaarde');
for (const [t, s] of [[k.t, OK], [b.t, NEE], [null, NEE]]) { assert.equal(await get(t, `sensoren/${c}/metingen/${n}`), s); assert.equal(await list(t, 'sensoren', A), s); }
assert.equal(await list(null, 'sensoren'), NEE, 'alle codes opvragen'); assert.equal(await list(b.t, 'sensoren'), NEE); assert.equal(await list(k.t, 'users', A), NEE); assert.equal(await list(a.t, 'users', A), OK); assert.equal(await list(b.t, 'users', A), NEE);
// acties en gegevens
const actie = by => set(`orgs/${A}/acties/${id()}`, { visit: 1, by }, now('ts'));
assert.equal(await commit(m.t, actie('Mo')), OK); assert.equal(await commit(m.t, actie('Sam')), NEE, 'namens een ander'); assert.equal(await commit(k.t, actie('Sam')), NEE);
assert.equal(await commit(m.t, set(`orgs/${A}/projects/1`, { name: 'x' })), NEE); assert.equal(await commit(a.t, set(`orgs/${A}/projects/1`, { name: 'x' })), OK);
for (const col of ['projects/1', 'devices/1']) { assert.equal(await get(k.t, `orgs/${A}/${col}`), OK); assert.equal(await get(b.t, `orgs/${A}/${col}`), NEE); }
// vervangen, verwijderen en opnieuw versturen na 20 seconden
await new Promise(r => setTimeout(r, 20500)); assert.equal(await stuur(c), OK, 'na 20 seconden mag het weer');
assert.equal(await commit(m.t, set('sensoren/' + c2, { actief: false, ritme: '' }, mask('actief', 'ritme'))), OK); assert.equal(await stuur(c2), NEE, 'uitgezette sensor');
assert.equal(await commit(m.t, del('sensoren/' + c)), NEE); assert.equal(await commit(b.t, del('sensoren/' + c)), NEE); assert.equal(await commit(a.t, del(`sensoren/${c}/metingen/${n}`)), OK); assert.equal(await commit(a.t, del('sensoren/' + c)), OK);
assert.equal(await commit(m.t, del('users/' + k.id)), NEE); assert.equal(await commit(a.t, del('users/' + k.id)), OK); assert.equal(await get(k.t, 'orgs/' + A), NEE, 'verwijderde collega');
console.log('Firebase: alle controles goed');
