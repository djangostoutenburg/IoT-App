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
const stuur = async (code, velden = '"mm":{"integerValue":"400"},"accu":{"integerValue":"90"}', n = id()) => (await call(null, 'POST', FS + ':commit', bericht(P, code, n, velden, '"mm","accu","signaal",'))).status;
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
assert.equal(await stuur(c, '"signaal":{"integerValue":"32"}'), NEE, 'signaal'); assert.equal(await stuur(c, undefined, n), OK); assert.equal(await stuur(c), NEE, 'te snel achter elkaar'); assert.equal(await stuur(c2, ''), OK, 'zonder meetwaarde');
for (const [t, s] of [[k.t, OK], [b.t, NEE], [null, NEE]]) { assert.equal(await get(t, `sensoren/${c}/metingen/${n}`), s); assert.equal(await list(t, 'sensoren', A), s); }
assert.equal(await list(null, 'sensoren'), NEE, 'alle codes opvragen'); assert.equal(await list(b.t, 'sensoren'), NEE); assert.equal(await list(k.t, 'users', A), NEE); assert.equal(await list(a.t, 'users', A), OK); assert.equal(await list(b.t, 'users', A), NEE);
// acties en gegevens
const actie = by => set(`orgs/${A}/acties/${id()}`, { visit: 1, by }, now('ts'));
assert.equal(await commit(m.t, actie('Mo')), OK); assert.equal(await commit(m.t, actie('Sam')), NEE, 'namens een ander'); assert.equal(await commit(k.t, actie('Sam')), NEE);
assert.equal(await commit(m.t, set(`orgs/${A}/projects/1`, { name: 'x' })), NEE); assert.equal(await commit(a.t, set(`orgs/${A}/projects/1`, { name: 'x' })), OK);
for (const col of ['projects/1', 'devices/1']) { assert.equal(await get(k.t, `orgs/${A}/${col}`), OK); assert.equal(await get(b.t, `orgs/${A}/${col}`), NEE); }
const leging = vol => set(`orgs/${A}/acties/${id()}`, { visit: 1, by: 'Mo', vol }, now('ts')); assert.equal(await commit(m.t, leging(75)), OK, 'hoe vol'); assert.equal(await commit(m.t, leging(60)), NEE); assert.equal(await commit(m.t, leging('vol')), NEE);
const vakje = o => set(`orgs/${A}/acties/${id()}`, { visit: 1, by: 'Mo', ...o }, now('ts')); assert.equal(await commit(m.t, vakje({ vak: '1abc9z' })), OK, 'vak gemaaid'); assert.equal(await commit(m.t, vakje({ vak: '1abc9z', heel: true })), OK); assert.equal(await commit(m.t, vakje({ vak: '<b>' })), NEE); assert.equal(await commit(m.t, vakje({ heel: true })), NEE);
const kijk = o => set(`orgs/${A}/acties/${id()}`, { visit: 1, by: 'Mo', kijk: true, ...o }, now('ts')); assert.equal(await commit(m.t, kijk({ vol: 50 })), OK, 'stand ingevuld'); assert.equal(await commit(m.t, kijk({})), NEE); assert.equal(await commit(m.t, kijk({ vol: 50, kijk: 'ja' })), NEE);
// problemen, foto's en rondes
const upd = (path, o, m, t) => set(path, o, { ...mask(...m), ...(t && now(t)) }), prob = { soort: 'kapot', tekst: '', project: 1, device: 1, lat: 52, lng: 5, foto: false, by: 'Mo', status: 'open' }, klaar = (path, by) => upd(path, { status: 'klaar', klaar_by: by }, ['status', 'klaar_by'], 'klaar_ts');
assert.equal(await commit(m.t, set(`orgs/${A}/problemen/1`, prob, now('ts'))), OK); assert.equal(await commit(k.t, set(`orgs/${A}/problemen/2`, { ...prob, by: 'Sam' }, now('ts'))), NEE); assert.equal(await commit(b.t, set(`orgs/${A}/problemen/3`, prob, now('ts'))), NEE);
assert.equal(await commit(m.t, set(`orgs/${A}/fotos/1`, { data: 'x'.repeat(1000), by: 'Mo' }, now('ts'))), OK); assert.equal(await commit(m.t, set(`orgs/${A}/fotos/2`, { data: 'x'.repeat(480001), by: 'Mo' }, now('ts'))), NEE, 'te grote foto'); assert.equal(await get(b.t, `orgs/${A}/fotos/1`), NEE);
assert.equal(await commit(m.t, upd(`orgs/${A}/problemen/1`, { tekst: 'anders' }, ['tekst'])), NEE); assert.equal(await commit(m.t, klaar(`orgs/${A}/problemen/1`, 'Sam')), NEE, 'namens een ander'); assert.equal(await commit(m.t, klaar(`orgs/${A}/problemen/1`, 'Mo')), OK); assert.equal(await commit(m.t, klaar(`orgs/${A}/problemen/1`, 'Mo')), NEE, 'twee keer');
const rit2 = { naam: 'Ronde', project: 1, stops: [1], voor: m.id, voor_naam: 'Mo', by: 'Mo', status: 'open' };
assert.equal(await commit(m.t, set(`orgs/${A}/ritten/1`, rit2, now('ts'))), OK); assert.equal(await commit(m.t, set(`orgs/${A}/ritten/2`, { ...rit2, voor: a.id }, now('ts'))), NEE, 'aan een ander'); assert.equal(await commit(a.t, set(`orgs/${A}/ritten/3`, { ...rit2, by: 'Sam' }, now('ts'))), OK); assert.equal(await commit(m.t, klaar(`orgs/${A}/ritten/3`, 'Mo')), OK);
assert.equal(await commit(m.t, set(`orgs/${A}/acties/${id()}`, { visit: 1, by: 'Mo', op: Date.now() - 36e5 }, now('ts'))), OK, 'later verstuurd'); assert.equal(await commit(m.t, set(`orgs/${A}/acties/${id()}`, { visit: 1, by: 'Mo', op: Date.now() + 36e5 }, now('ts'))), NEE, 'in de toekomst');
// huisstijl en pushberichten
const stijl = { naam: 'Test', kleur: '#112233', logo: '' }; assert.equal(await commit(a.t, set('stijl/' + A, stijl)), OK); assert.equal(await commit(m.t, set('stijl/' + A, stijl)), NEE); assert.equal(await commit(b.t, set('stijl/' + A, stijl)), NEE); assert.equal(await commit(a.t, set('stijl/' + A, { ...stijl, kleur: 'red;x' })), NEE); assert.equal(await commit(a.t, set('stijl/' + A, { ...stijl, logo: 'https://x.nl/a.png' })), NEE); assert.equal(await get(null, 'stijl/' + A), OK);
const toestel = u => set(`orgs/${A}/push/${u.id}`, { uid: u.id, endpoint: 'https://fcm.googleapis.com/x', p256dh: 'a', auth: 'b', wat: 'alles' }, now('ts'));
assert.equal(await commit(k.t, toestel(k)), OK); assert.equal(await commit(m.t, set(`orgs/${A}/push/${k.id}`, { uid: m.id, endpoint: 'https://x', p256dh: 'a', auth: 'b', wat: 'alles' }, now('ts'))), NEE, 'toestel van een ander'); assert.equal(await get(m.t, `orgs/${A}/push/${k.id}`), NEE); assert.equal(await commit(b.t, toestel(b)), NEE);
for (const p of ['geheim/push', 'pushstand/x']) { assert.equal(await get(a.t, p), NEE); assert.equal(await commit(a.t, set(p, { x: 1 })), NEE); } assert.equal(await commit(a.t, set('openbaar/push', { sleutel: 'x' })), NEE);
// de QR-sticker en de bewoner
const q = code(), bord = { org: A, device: 1, naam: 'Bak' }, meld = (nr, o = {}, extra = {}) => [set('bewoners/' + nr, { org: A, bord: q, device: 1, soort: 'vol', tekst: '', status: 'open', ...o }, now('ts')), upd('borden/' + q, { laatste: nr, ...extra }, ['laatste', ...Object.keys(extra)], 'gezien')];
assert.equal(await commit(k.t, set('borden/' + q, bord)), NEE); assert.equal(await commit(b.t, set('borden/' + q, { ...bord, org: B })), NEE, 'bak bestaat niet bij B'); assert.equal(await commit(m.t, set('borden/' + q, bord)), OK); assert.equal(await get(null, 'borden/' + q), OK); assert.equal(await list(null, 'borden', A), NEE); assert.equal(await list(k.t, 'borden', A), OK);
assert.equal(await commit(null, meld('m1')[0]), NEE, 'zonder sticker'); assert.equal(await commit(null, meld('m1')[1]), NEE, 'zonder melding'); assert.equal(await commit(null, ...meld('m1', { org: B })), NEE); assert.equal(await commit(null, ...meld('m1', { tekst: 'x'.repeat(301) })), NEE); assert.equal(await commit(null, ...meld('m1', { soort: 'x' })), NEE); assert.equal(await commit(null, ...meld('m1', {}, { naam: 'gehackt' })), NEE);
assert.equal(await commit(null, ...meld('m1')), OK); assert.equal(await commit(null, ...meld('m2')), NEE, 'binnen een minuut'); assert.equal(await get(null, 'bewoners/m1'), NEE); assert.equal(await get(b.t, 'bewoners/m1'), NEE); assert.equal(await list(k.t, 'bewoners', A), OK); assert.equal(await commit(k.t, klaar('bewoners/m1', 'Sam')), NEE); assert.equal(await commit(m.t, klaar('bewoners/m1', 'Mo')), OK);
// een NFC-tag koppelen
const q3 = code(), tag = v => set('borden/' + q3, { nfc: v }, mask('nfc')); assert.equal(await commit(m.t, set('borden/' + q3, bord)), OK);
for (const t of [null, k.t, b.t]) assert.equal(await commit(t, tag(true)), NEE, 'tag koppelen'); assert.equal(await commit(m.t, tag('x')), NEE); assert.equal(await commit(m.t, tag(true)), OK);
// een geblokkeerde QR-code
const q2 = code(), blok = aan => set('borden/' + q2, { blok: aan }, mask('blok')), meld2 = nr => [set('bewoners/' + nr, { org: A, bord: q2, device: 1, soort: 'vol', tekst: '', status: 'open' }, now('ts')), upd('borden/' + q2, { laatste: nr }, ['laatste'], 'gezien')];
assert.equal(await commit(m.t, set('borden/' + q2, bord)), OK); for (const t of [null, k.t, m.t, b.t]) assert.equal(await commit(t, blok(true)), NEE, 'alleen de beheerder blokkeert');
assert.equal(await commit(a.t, blok(true)), OK); assert.equal(await commit(null, ...meld2('m8')), NEE, 'geblokkeerde code'); assert.equal(await commit(null, blok(false)), NEE); assert.equal(await commit(a.t, blok(false)), OK); assert.equal(await commit(null, ...meld2('m8')), OK, 'weer aangezet');
// vervangen, verwijderen en opnieuw versturen na 20 seconden
await new Promise(r => setTimeout(r, 20500)); assert.equal(await stuur(c), OK, 'na 20 seconden mag het weer');
assert.equal(await commit(m.t, set('sensoren/' + c2, { actief: false, ritme: '' }, mask('actief', 'ritme'))), OK); assert.equal(await stuur(c2), NEE, 'uitgezette sensor');
assert.equal(await commit(m.t, del('sensoren/' + c)), NEE); assert.equal(await commit(b.t, del('sensoren/' + c)), NEE); assert.equal(await commit(a.t, del(`sensoren/${c}/metingen/${n}`)), OK); assert.equal(await commit(a.t, del('sensoren/' + c)), OK);
assert.equal(await commit(m.t, del('users/' + k.id)), NEE); assert.equal(await commit(a.t, del('users/' + k.id)), OK); assert.equal(await get(k.t, 'orgs/' + A), NEE, 'verwijderde collega');
console.log('Firebase: alle controles goed');
