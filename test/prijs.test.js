import test from 'node:test';
import assert from 'node:assert/strict';
import { PLANS } from '../shared/abonnement.js';
import { TARIEF, aboPrijs, openbaar, pakketPrijs, pastIn, reken, tariefVan, uitOpenbaar } from '../shared/prijs.js';
import { interesseVan, opvolging } from '../shared/interesse.js';

test('de formule telt vast bedrag, staffel en extra gebruikers op', () => {
  const r = reken({ assets: 500, users: 10 }, TARIEF); // 20 + 200 × 0,50 + 300 × 0,30 + 5 × 1,50
  assert.deepEqual(r.regels.map(x => x.bedrag), [2000, 10000, 9000, 750]); assert.equal(r.maand, 21800); assert.equal(r.perAsset, 43.6); assert.equal(r.jaar, 235400);
  const klein = reken({ assets: 10, users: 1 }, TARIEF); assert.equal(klein.maand, 3900); assert.equal(klein.opMinimum, true);
  assert.equal(reken({ assets: 200, users: 5 }, TARIEF).regels.length, 2, 'precies op de grens'); assert.equal(reken({ assets: 201, users: 5 }, TARIEF).regels[2].n, 1);
});
test('meer assets kost nooit minder, en per asset wordt het nooit duurder', () => {
  let v = 0, pa = Infinity; for (let n = 100; n <= 30000; n += 100) { const r = reken({ assets: n, users: 5 }, TARIEF); assert.ok(r.maand >= v, String(n)); assert.ok(r.perAsset <= pa + .5, String(n)); v = r.maand; pa = r.perAsset; }
  const p = Object.keys(PLANS).map(k => pakketPrijs(k, TARIEF).maand); assert.deepEqual(p, [...p].sort((a, b) => a - b)); assert.equal(p[0], 0);
});
test('eigen prijs per pakket, en op maat rekent de formule', () => {
  const t = tariefVan({ ...TARIEF, pakket: { team: 24900, start: null }, kostKlant: 500, kostAsset: 2 });
  assert.deepEqual(t.pakket, { team: 24900 }); assert.equal(aboPrijs({ plan: 'team', extra: {} }, t).maand, 24900); assert.equal(aboPrijs({ plan: 'team', extra: { projects: 3 } }, t).maand, 24900);
  assert.equal(aboPrijs({ plan: 'team', extra: { devices: 500, users: 10 } }, t).maand, 21800); assert.equal(aboPrijs({ plan: 'team', extra: {} }, t).kosten, 1500);
  assert.equal(pastIn({ assets: 201, users: 3 }), 'team'); assert.equal(pastIn({ assets: 100, users: 80 }), 'stad'); assert.equal(pastIn({ assets: 5001, users: 1 }), null);
});
test('een verkeerd tarief wordt geweigerd', () => {
  for (const o of [{ basis: -1 }, { basis: 1.5 }, { korting: 101 }, { staffel: [] }, { staffel: [{ tot: 200, prijs: 1 }, { tot: 100, prijs: 1 }, { prijs: 1 }] }, { pakket: { team: 'x' } }, { minimum: undefined }]) assert.throws(() => tariefVan({ ...TARIEF, ...o }), JSON.stringify(o));
  assert.deepEqual(tariefVan(TARIEF), TARIEF);
});
test('het inlogscherm rekent met dezelfde prijzen, zonder je eigen kosten te tonen', () => {
  const t = tariefVan({ ...TARIEF, basis: 3000, kostKlant: 500, kostAsset: 2 }), o = openbaar(t); assert.ok(!/kost/i.test(JSON.stringify(o)));
  assert.equal(reken({ assets: 700, users: 9 }, uitOpenbaar(o)).maand, reken({ assets: 700, users: 9 }, t).maand);
});
test('een aanvraag van een gast wordt gecontroleerd', () => {
  const goed = { soort: 'offerte', naam: ' Kim ', org: 'Gemeente X', email: 'kim@voorbeeld.nl', tel: '+31 6 1234 5678', assets: '500', users: '' }, v = interesseVan({ ...goed, status: 'klant', notitie: 'x' });
  assert.deepEqual(v, { soort: 'offerte', plek: '', naam: 'Kim', org: 'Gemeente X', email: 'kim@voorbeeld.nl', tel: '+31 6 1234 5678', tekst: '', assets: 500, users: 0, plaatjes: 0 }); assert.equal(interesseVan({ ...goed, plaatjes: '250' }).plaatjes, 250); assert.equal(interesseVan({ ...goed, soort: 'vraag', plaatjes: '250' }).plaatjes, 0); assert.throws(() => interesseVan({ ...goed, plaatjes: -1 }));
  for (const fout of [{ soort: 'constructor' }, { naam: '' }, { org: ' ' }, { email: 'geen adres' }, { email: 'a@b.nl?cc=x@y.nl' }, { tel: 'bel mij' }, { assets: 1.5 }, { assets: 1e6 }, { tekst: 'x'.repeat(1001) }]) assert.throws(() => interesseVan({ ...goed, ...fout }), JSON.stringify(fout));
  assert.equal(interesseVan({ ...goed, soort: 'demo' }).plek, 'online'); assert.equal(interesseVan({ ...goed, soort: 'demo', plek: 'locatie' }).plek, 'locatie'); assert.throws(() => interesseVan({ ...goed, soort: 'demo', plek: 'toString' }));
  const { demo, demoTerug, plaatje, ...oud } = TARIEF; assert.deepEqual(tariefVan(oud), TARIEF, 'een tarief van voor de demoprijs'); assert.equal(tariefVan({ ...TARIEF, demo: 0, demoTerug: false }).demo, 0);
  assert.throws(() => opvolging({ status: 'weg' })); assert.deepEqual(opvolging({ status: 'bezig', notitie: ' gebeld ' }), { status: 'bezig', notitie: 'gebeld' });
});
