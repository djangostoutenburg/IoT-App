import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { extraRoute } from '../shared/extra.js';
import { keurInstel, keurStand, keuringVan, punten } from '../shared/keuring.js';
import { keurPdf } from '../shared/keurpdf.js';
import { gebeurd, maandCijfers, maandMail, maandPdf, rapportInstel, vorigeMaand } from '../shared/maandrapport.js';
import { jpegMaat, pdf, regels } from '../shared/pdf.js';
import { scheelt, slimKiezen } from '../shared/slim.js';
import { ALLES } from '../shared/rechten.js';

const DAG = 864e5, NU = Date.parse('2027-01-15T12:00Z'), inst = keurInstel(null);
const JPEG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xc0, 0, 11, 8, 0, 30, 0, 40, 3, 1, 0x11, 0, 0xff, 0xd9, 0, 0, 0, 0, 0, 0, 0, 0]).toString('base64');
const ja = (type, soort, meer) => ({ soort, punten: Object.fromEntries(punten(type, soort).map(p => [p, 'goed'])), gebreken: [], ...meer });

test('keuren: een zwaardere controle telt ook als de lichtere', () => {
  assert.ok(punten('speeltoestel', 'visueel').length < punten('speeltoestel', 'functie').length && punten('speeltoestel', 'functie').length < punten('speeltoestel', 'jaar').length);
  assert.equal(keurStand([], inst, NU).status, 'nieuw'); assert.equal(keurStand([], inst, NU).eerst, 'jaar');
  const jaar = { soort: 'jaar', dag: '2027-01-10', uitslag: 'goed' }, s = keurStand([jaar], inst, NU);
  assert.equal(s.status, 'goed'); assert.equal(s.soorten.visueel.dag, '2027-01-10'); assert.equal(s.soorten.visueel.over, 25); assert.equal(s.eerst, 'visueel');
  const oud = keurStand([{ ...jaar, dag: '2026-09-01' }], inst, NU); assert.equal(oud.status, 'laat'); assert.equal(oud.eerst, 'functie', 'de zwaarste die te laat is, dan is de lichte meteen ook gedaan');
  assert.equal(keurStand([{ ...jaar, uitslag: 'dicht' }], inst, NU).status, 'dicht'); assert.equal(keurStand([{ ...jaar, uitslag: 'dicht' }, { soort: 'visueel', dag: '2027-01-11', uitslag: 'goed' }], inst, NU).status, 'goed', 'opnieuw gekeurd na reparatie');
  assert.equal(keurStand([{ soort: 'visueel', dag: '2027-01-11', uitslag: 'goed' }], { ...inst, functie: 0, jaar: 0 }, NU).status, 'goed', '0 dagen: die controle doen we niet');
});
test('keuren: alles moet beantwoord zijn en elk gebrek beschreven', () => {
  assert.equal(keuringVan(ja('speeltoestel', 'visueel'), 'speeltoestel', NU).uitslag, 'goed'); assert.throws(() => keuringVan({ soort: 'visueel', punten: {} }, 'speeltoestel', NU), /alle vragen/);
  const mis = ja('speeltoestel', 'visueel'); mis.punten.heel = 'mis'; assert.throws(() => keuringVan(mis, 'speeltoestel', NU), /elk gebrek/);
  assert.throws(() => keuringVan({ ...mis, gebreken: [{ punt: 'heel', ernst: 'let' }] }, 'speeltoestel', NU), /foto/); assert.equal(keuringVan({ ...mis, gebreken: [{ punt: 'heel', ernst: 'dicht', tekst: 'Trede los' }] }, 'speeltoestel', NU).uitslag, 'dicht');
  const b = keuringVan({ soort: 'jaar', bureau: 'Bureau X', dag: '2026-11-02', punten: {} }, 'speeltoestel', NU); assert.equal(b.dag, '2026-11-02'); assert.throws(() => keuringVan({ soort: 'jaar', bureau: 'X', dag: '2027-02-02' }, 'zandbak', NU), /al geweest/);
  assert.equal(keuringVan({ ...ja('zandbak', 'visueel'), dag: '2020-01-01' }, 'zandbak', NU).dag, '2027-01-15', 'een gewone controle krijgt altijd de dag van vandaag'); assert.throws(() => keurInstel({ visueel: -1 }));
});
const kast = (me, extra = {}) => { const z = {}, k = { NU: Date.now(), me, id: (n => () => ++n)(1000), perk: null, devices: () => [{ id: 1, project: 5, type: 'speeltoestel', name: 'Wip', lat: 52, lng: 5, config: {} }, { id: 2, project: 5, type: 'bin', name: 'Bak', lat: 52, lng: 5, config: {} }, { id: 3, project: 5, type: 'tree', name: 'Boom', lat: 52, lng: 5, config: { } }], projects: () => [{ id: 5 }],
  open: s => (z[s] ?? []).filter(o => o.status !== 'klaar'), klaar: async s => (z[s] ?? []).filter(o => o.status === 'klaar'), tussen: async (s, a, b) => (z[s] ?? []).filter(o => o.ts >= a && o.ts < b), van: async (s, id) => (z[s] ?? []).filter(o => o.device === id), zet: async (s, id, o) => { (z[s] ??= []).push({ ...o, id }); }, wijzig: async (s, id, o) => Object.assign(z[s].find(y => String(y.id) === String(id)), o),
  foto: async id => z.fotos.find(y => String(y.id) === String(id)).data, instel: async n => z['i' + n] ?? null, zetInstel: async (n, o) => { z['i' + n] = o; }, bezoeken: async () => [], ...extra }; return { k, z }; };
const baas = { id: 1, name: 'Sam', role: 'beheerder', rechten: ALLES }, mw = { id: 2, name: 'Mo', role: 'medewerker', rechten: ['werk', 'meld'] };
const roep = (k, m, pad, b, q = '') => extraRoute(k, m, pad, b, new URLSearchParams(q)).then(r => r.uit);
test('keuren: een gebrek wordt een probleem met foto, en opgelost staat in het logboek', async () => {
  const { k, z } = kast(mw), b = ja('speeltoestel', 'visueel', { gebreken: [{ punt: 'heel', ernst: 'dicht', tekst: 'Trede los', foto: JPEG }] }); b.punten.heel = 'mis';
  await assert.rejects(roep(k, 'POST', '/keuringen/2', b), /geen keuring/); assert.equal((await roep(k, 'POST', '/keuringen/1', b)).uitslag, 'dicht');
  const [p] = z.problemen, g = z.keuringen[0].gebreken[0]; assert.equal(p.soort, 'gevaar'); assert.equal(p.id, g.nr); assert.equal(p.foto, true); assert.equal((await roep(k, 'GET', '/keurfoto/' + g.nr)).data, JPEG); assert.ok(!JSON.stringify(z.keuringen).includes('base64'), 'foto los van het logboek');
  p.status = 'klaar'; p.klaar_ts = Date.now(); const r = await roep(k, 'GET', '/keuringen/1'); assert.equal(r.klaar[p.id], p.klaar_ts); assert.equal(r.lijst.length, 1); assert.equal((await roep(k, 'GET', '/keuringen', null, 'project=5&rapport=1')).lijst.length, 1); assert.equal((await roep(k, 'GET', '/keuringen', null, 'project=6')).lijst.length, 0);
  await assert.rejects(roep(k, 'PUT', '/keurinstel', inst), /rechten/); await assert.rejects(roep(kast({ ...mw, rechten: ['zlijst'] }).k, 'POST', '/keuringen/1', b), /rechten/);
  const b2 = { ...b, id: '500' }, k2 = kast(mw); await roep(k2.k, 'POST', '/keuringen/1', b2); assert.equal(k2.z.keuringen[0].id, 500); assert.equal(k2.z.problemen[0].id, 501, 'vaste nummers als hij later verstuurd wordt');
  const boek = Buffer.from(keurPdf({ org: 'Gemeente', project: 'Wijk', kleur: '#14803a', assets: k.devices().slice(0, 1), lijst: r.lijst, inst: r.inst, klaar: r.klaar, fotos: { [g.nr]: JPEG } })).toString('latin1'); assert.match(boek, /Trede los/); assert.match(boek, /Opgelost op/); assert.match(boek, /\/Width 40\/Height 30/);
});
test('pdf: meer foto’s, en een kapot bestand houdt niets tegen', () => {
  assert.deepEqual(jpegMaat(atob(JPEG.split(',')[1])), { px: 40, py: 30, grijs: false }); const d = pdf('x'); assert.equal(d.foto(JPEG, 0, 0, 10, 10), true); assert.equal(d.foto('data:image/jpeg;base64,AAAA', 0, 0, 10, 10), false); assert.equal(d.foto(JPEG, 0, 0, 5, 5), true);
  assert.equal(d.foto({ data: deflateSync(Buffer.alloc(12)).toString('latin1'), px: 2, py: 2 }, 0, 0, 10, 10), true); const s = Buffer.from(d.maak()).toString('latin1'); assert.equal(s.match(/Subtype\/Image/g).length, 2, 'dezelfde foto staat er één keer in');
  const x = Number(/startxref\n(\d+)/.exec(s)[1]); assert.equal(s.slice(x, x + 4), 'xref'); for (const [i, r] of s.slice(x).split('\n').slice(3).filter(y => / 00000 n/.test(y)).entries()) assert.ok(s.slice(Number(r.slice(0, 10))).startsWith(`${i + 1} 0 obj`)); assert.ok(regels('een twee drie vier vijf', 10, false, 50).length > 1);
});
test('maandrapport: werk, foto’s, problemen en kosten van die maand', async () => {
  const t = Date.parse('2026-12-10T12:00Z'), v = (device, ts, o) => ({ id: device * 10, device, ts, by: 'Mo', vol: null, ...o }), { k, z } = kast(baas, { bezoeken: async () => [v(2, t, { vol: 100, foto: 'vn' }), v(3, t), v(3, t + DAG, { foto: 'n' }), v(3, t - 40 * DAG)] });
  z.problemen = [{ id: 7, device: 3, project: 5, soort: 'kapot', tekst: 'Tak', ts: t, status: 'klaar', klaar_ts: t + 2 * DAG }, { id: 8, device: 3, project: 5, soort: 'vies', ts: t, status: 'open' }]; z.ikosten = { uur: 6000, soorten: { bin: { min: 6, mat: 40 }, tree: { min: 10, rep: 5000 } } };
  const r = await roep(k, 'GET', '/maand', null, 'project=5&maand=2026-12&kosten=1'); assert.equal(r.bakken[0].legingen.length, 1); assert.deepEqual(r.werk.map(w => w.aantal), [2]); assert.deepEqual(r.kosten, { werk: 640 + 2 * 1000, rep: 5000 }); assert.equal(r.opgelost[0].dagen, 2); assert.deepEqual(r.fotos.map(f => f.foto), ['vn', 'n']); assert.ok(gebeurd(r));
  assert.equal((await roep(k, 'GET', '/maand', null, 'project=5&maand=2026-12')).kosten, null, 'zonder vinkje geen bedragen'); assert.ok(!gebeurd(await maandCijfers(k, 5, '2026-09')));
  const s = Buffer.from(maandPdf({ r, org: 'Gemeente', project: 'Wijk', kleur: '#ffff00', fotos: [{ ...r.fotos[0], v: JPEG, n: JPEG }], vast: 7 })).toString('latin1'); assert.match(s, /Maandrapport december 2026/); assert.match(s, /76,40/);
  const m = maandMail({ org: 'A & B', maand: '2026-12', rijen: [{ project: '<Wijk>', r }], link: 'https://x.nl/', van: 'BOR' }); assert.match(m.html, /A &amp; B/); assert.ok(!m.html.includes('<Wijk>')); assert.match(m.tekst, /3 keer werk gedaan, 1 van 2/);
  assert.equal(vorigeMaand('2027-01-02'), '2026-12'); assert.equal(vorigeMaand('2027-11-02'), '2027-10');
  assert.deepEqual(rapportInstel(null), { aan: true, kosten: true, mee: [] }); assert.deepEqual(rapportInstel({ aan: false, mee: ['A@test.nl', 'a@test.nl'] }).mee, ['a@test.nl']); assert.throws(() => rapportInstel({ mee: ['geen'] }));
  await roep(k, 'PUT', '/rapportinstel', { aan: false, mee: [] }); assert.equal((await roep(k, 'GET', '/rapportinstel')).aan, false); await assert.rejects(roep(kast(mw).k, 'GET', '/rapportinstel'), /rechten/);
});
test('slimme ronde: alleen overslaan wat zeker niet vol is', async () => {
  const d = (id, o) => ({ id, lat: 52 + id / 100, lng: 5, value: 20, per_dag: 5, status: 'ok', eta: null, ...o }), tot = NU + 7 * DAG;
  const r = slimKiezen([d(1), d(2, { eta: tot + DAG }), d(3, { eta: tot - DAG }), d(4, { value: undefined }), d(5, { gemeld: NU }), d(6, { status: 'crit' }), d(7, { per_dag: null })], tot);
  assert.deepEqual(r.over.map(y => y.d.id), [2, 1]); assert.deepEqual(r.mee.map(y => y.reden), ['straks', 'onbekend', 'gemeld', 'vol', 'onbekend']);
  const s = scheelt([d(1), d(2), d(9)], [d(1)]); assert.equal(s.stops, 2); assert.ok(s.km > 10 && s.min > 6);
  const { k, z } = kast(baas); z.ritten = [{ id: 9, stops: [2, 3, 1], status: 'open' }]; await roep(k, 'PUT', '/ritten/9/stops', { stops: [1, 3, 99] }); assert.deepEqual(z.ritten[0].stops, [3, 1]); await assert.rejects(roep(k, 'PUT', '/ritten/9/stops', { stops: [] })); await assert.rejects(roep(k, 'PUT', '/ritten/9/stops', { stops: [3, 1] }));
});
