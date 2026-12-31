import test from 'node:test';
import assert from 'node:assert/strict';
import { TARIEF, reken } from '../shared/prijs.js';
import { GEGEVENS, antwoordVan, beantwoordbaar, gegevensVan, metBtw, nieuweNaam, offerteRoutes, offerteVan, standVan, voorKlant } from '../shared/offerte.js';
import { alleGegevens } from '../shared/factuur.js';

const v = { org: 'Gemeente X', naam: 'Kim', email: 'kim@voorbeeld.nl', assets: 500, users: 10 }, DAG = 864e5;
test('een offerte legt de prijs vast volgens het tarief', () => {
  const u = reken({ assets: 500, users: 10 }, TARIEF), o = offerteVan(v, TARIEF, GEGEVENS, 1e12);
  assert.equal(o.bedrag, u.maand); assert.equal(offerteVan({ ...v, per: 'jaar' }, TARIEF, GEGEVENS).bedrag, u.jaar); assert.equal(o.tot, 1e12 + 30 * DAG);
  const e = offerteVan({ ...v, eigen: 4950, extra: { tekst: 'Korting', bedrag: -1000 } }, TARIEF, GEGEVENS); assert.equal(e.bedrag, 4950); assert.equal(e.som, null); assert.equal(e.extra.bedrag, -1000);
  const p = offerteVan({ ...v, plaatjes: 250 }, TARIEF, GEGEVENS); assert.deepEqual(p.plaatjes, { n: 250, prijs: 75, bedrag: 18750 }); assert.equal(p.bedrag, u.maand, 'telt niet mee per maand'); assert.deepEqual(offerteVan(p, TARIEF, GEGEVENS).plaatjes, p.plaatjes); assert.equal(o.plaatjes, null); assert.throws(() => offerteVan({ ...v, plaatjes: 5 }, { ...TARIEF, plaatje: 0 }, GEGEVENS), /Prijzen/); assert.throws(() => offerteVan({ ...v, plaatjes: 1.5 }, TARIEF, GEGEVENS));
  assert.deepEqual(metBtw(4950, 21), { ex: 4950, btw: 1040, in: 5990 }); assert.deepEqual(metBtw(100, 0), { ex: 100, btw: 0, in: 100 });
  for (const fout of [{ org: '' }, { naam: ' ' }, { email: 'x' }, { email: 'a@b.nl?bcc=x@y.nl' }, { assets: 0 }, { assets: 1.5 }, { eigen: -1 }, { dagen: 0 }, { extra: { tekst: '', bedrag: 5 } }]) assert.throws(() => offerteVan({ ...v, ...fout }, TARIEF, GEGEVENS), JSON.stringify(fout));
  assert.throws(() => gegevensVan({ naam: '' })); assert.equal(gegevensVan({ naam: 'BOR', btw: 0 }).btw, 0);
});
test('alleen een open, geldige offerte is te beantwoorden, en alleen de versie die je zag', () => {
  const o = { ...offerteVan(v, TARIEF, GEGEVENS), status: 'open', versie: 2 }; assert.equal(beantwoordbaar(o, 2), o); assert.throws(() => beantwoordbaar(o, 1), /aangepast/);
  for (const s of ['akkoord', 'nee', 'weg']) assert.throws(() => beantwoordbaar({ ...o, status: s }, 2)); assert.throws(() => beantwoordbaar({ ...o, tot: 1 }, 2), /verlopen/); assert.equal(standVan({ ...o, tot: 1 }), 'Verlopen');
  assert.throws(() => antwoordVan({ status: 'weg', naam: 'x', versie: 1 })); assert.throws(() => antwoordVan({ status: 'akkoord', naam: '', versie: 1 })); assert.ok(!('aanvraag' in voorKlant({ ...o, aanvraag: '1', klant: true })));
});
test('nummers lopen door, en na akkoord ligt een offerte vast', async () => {
  const kast = {}; let geg = null; const k = { me: {}, tarief: async () => null, offertes: async () => Object.entries(kast).map(([id, o]) => ({ ...o, id })), offerte: async id => kast[id] && { ...kast[id], id }, zetOfferte: (id, o) => { kast[id] = o; }, wijzigOfferte: (id, o) => { Object.assign(kast[id], o); }, wegOfferte: id => { delete kast[id]; }, offertegegevens: async () => geg, zetOffertegegevens: g => { geg = g; } };
  const doe = (m, pad, b) => { const [, re, , fn] = offerteRoutes(async () => TARIEF).find(r => r[0] === m && r[1].test(pad)); return fn(k, re.exec(pad)[1], b); }, j = new Date().getFullYear();
  const a = await doe('POST', '/offertes', v); await doe('PUT', '/offertes/gegevens', { naam: 'BOR BV', kvk: '1' }); const b = await doe('POST', '/offertes', v); assert.deepEqual([a.nr, b.nr], [`${j}-001`, `${j}-002`]); assert.match(a.id, /^[0-9A-Z]{16}$/); assert.equal(b.van.kvk, '1'); assert.equal(a.van.kvk, '');
  const c = await doe('PUT', '/offertes/' + a.id, { ...v, assets: 100 }); assert.deepEqual([c.nr, c.versie, c.id], [a.nr, 2, a.id]);
  await assert.rejects(doe('PATCH', '/offertes/' + a.id, { klant: true })); kast[a.id].status = 'akkoord'; for (const [m, d] of [['PUT', v], ['DELETE'], ['PATCH', { status: 'weg' }]]) await assert.rejects(doe(m, '/offertes/' + a.id, d)); await doe('PATCH', '/offertes/' + a.id, { klant: true }); assert.equal(kast[a.id].klant, true);
  await doe('PATCH', '/offertes/' + b.id, { status: 'weg' }); await doe('DELETE', '/offertes/' + b.id); assert.equal((await doe('GET', '/offertes')).lijst.length, 1);
});
test('de oude naam van de app wordt overal de nieuwe, een eigen naam blijft', () => {
  const oud = 'BOR' + '-IoT'; assert.equal(nieuweNaam(oud), 'MijnBOR'); assert.equal(nieuweNaam('Groen BV'), 'Groen BV'); assert.equal(nieuweNaam(undefined), undefined);
  assert.equal(alleGegevens({ naam: oud }, {}).naam, 'MijnBOR'); assert.equal(alleGegevens({ naam: 'Groen BV' }, {}).naam, 'Groen BV'); assert.equal(alleGegevens(null, null).naam, 'MijnBOR');
});
