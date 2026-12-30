import test from 'node:test';
import assert from 'node:assert/strict';
import { alleGegevens, creditFactuur, erbij, herinnerDag, herinnerVan, ibanGoed, instelVan, klantVan, mailVan, ontbreekt, standVan, totaal, vastPerMaand, volgendeFactuur, vooruit } from '../shared/factuur.js';
import { brief, factuurRonde, factuurtaak } from '../shared/factuurwerk.js';
import { efactuur, kanE } from '../shared/efactuur.js';
import { factuurPdf } from '../shared/factuurpdf.js';
import { dagVan } from '../shared/plan.js';

const nu = Date.parse('2027-01-31T10:00:00Z'), DAG = 864e5;
const geg = alleGegevens({ naam: 'BOR BV', adres: 'Weg 1', plaats: '1234 AB Stad', kvk: '1', btwnr: 'NL1B01', btw: 21, nr: { jaar: 2027, n: 9 } }, { iban: 'NL91ABNA0417164300', termijn: 14, mail: { host: 'x' } });
const klant = { aan: true, naam: 'Gemeente X', tav: 'Crediteuren', adres: 'Plein 1', plaats: '1000 AA X', email: 'f@x.nl', volgende: '2027-01-31', extra: [{ tekst: 'Plaatjes', bedrag: 7500 }] };
const contract = (o = {}, f = {}) => { const c = { prijs: 10000, per: 'maand', kenmerk: 'PO 7', ...o }; return { ...c, factuur: klantVan({ ...klant, ...f }, c, null, nu) }; };
const org = { id: 'x', name: 'X', tot: 0, dicht: false };

test('een maand later blijft op dezelfde dag, ook na februari', () => {
  let d = '2027-01-31'; const l = []; for (let i = 0; i < 4; i++) l.push(d = erbij(d, 'maand', 31)); assert.deepEqual(l, ['2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
  assert.equal(erbij('2027-12-05', 'maand', 5), '2028-01-05'); assert.equal(erbij('2028-02-29', 'jaar', 29), '2029-02-28'); assert.equal(erbij('2029-02-28', 'jaar', 29), '2030-02-28');
  assert.equal(vooruit({ volgende: '2027-01-05', dag: 5 }, 'maand', '2027-04-20').volgende, '2027-05-05');
});
test('per maand komt er elke maand een, per jaar één keer per jaar', () => {
  const tel = per => { let c = contract({ per }), nr = null, n = 0; const nrs = []; for (let d = 0; d < 730; d++) { const r = volgendeFactuur({ org, contract: c, nr }, geg, nu + d * DAG); if (r) { n++; c = r.contract; nr = r.nr; nrs.push(r.nieuw.nr); } } return [n, new Set(nrs).size, nrs[0], nrs.at(-1)]; };
  assert.deepEqual(tel('maand'), [24, 24, 'F2027-0001', 'F2028-0012']); assert.deepEqual(tel('jaar'), [2, 2, 'F2027-0001', 'F2028-0001']);
});
test('een factuur legt alles vast, met eenmalige bedragen op alleen de eerste', () => {
  const r = volgendeFactuur({ org, contract: contract(), nr: null }, geg, nu), f = r.nieuw; assert.deepEqual(totaal(f), { ex: 17500, btw: 3675, in: 21175 }); assert.deepEqual(f.periode, { van: '2027-01-31', tot: '2027-02-27' }); assert.equal(f.verval, '2027-02-14'); assert.equal(f.kenmerk, 'PO 7');
  assert.ok(!('mail' in f.van) && !('nr' in f.van) && !('afspraken' in f.van)); assert.deepEqual(r.contract.factuur.extra, []); assert.equal(r.contract.factuur.volgende, '2027-02-28');
  assert.equal(volgendeFactuur({ org, contract: r.contract, nr: r.nr }, geg, nu), null, 'niet nog een keer'); const d = volgendeFactuur({ org, contract: contract(), nr: null, dubbel: true }, geg, nu); assert.ok(!d.nieuw && d.contract.factuur.extra.length === 1);
});
test('geen factuur zonder prijs, gegevens, of voor een gestopt of geblokkeerd bedrijf', () => {
  const v = (s, g = geg) => volgendeFactuur({ org, contract: contract(), nr: null, ...s }, g, nu); assert.equal(v({ org: { ...org, dicht: true } }), null); assert.equal(v({ org: { ...org, tot: nu - 3 * DAG } }), null); assert.equal(v({ contract: null }), null); assert.equal(v({}, { ...geg, iban: '' }), null);
  assert.deepEqual(ontbreekt({ ...geg, btwnr: '' }), ['je btw-nummer']); assert.deepEqual(ontbreekt({ ...geg, btw: 0, btwnr: '' }), []);
  for (const f of [{ email: '' }, { adres: '' }, { volgende: '2026-10-01' }, { volgende: '2027-02-31' }, { extra: [{ tekst: 'Korting', bedrag: -10000 }] }, { email: 'a@b.nl,c@d.nl' }]) assert.throws(() => contract({}, f)); assert.throws(() => contract({ prijs: null })); assert.ok(contract({ per: 'jaar' }, { volgende: '2026-10-01' }));
  assert.equal(klantVan({ naam: 'X' }, { prijs: null, per: 'maand' }).aan, false); assert.equal(vastPerMaand([contract(), contract({ per: 'jaar', prijs: 120000 }), null, { prijs: 5, per: 'maand' }]), 20000);
});
test('controleert rekeningnummer, mailserver en sleutel', () => {
  assert.ok(ibanGoed('NL91ABNA0417164300')); assert.ok(!ibanGoed('NL91ABNA0417164301')); assert.equal(instelVan({ iban: 'nl91 abna 0417 1643 00', termijn: 30 }).iban, 'NL91ABNA0417164300'); assert.throws(() => instelVan({ iban: 'NL91ABNA0417164300', termijn: 0 }));
  const m = { host: 'smtp.x.nl', poort: 465, gebruiker: 'a', wachtwoord: 'b', afzender: 'a@x.nl' }; assert.deepEqual(mailVan(m), m); for (const o of [{ host: 'localhost' }, { host: '10.0.0.1' }, { poort: 25 }, { wachtwoord: '' }]) assert.throws(() => mailVan({ ...m, ...o }));
});
test('een creditfactuur draait alles terug met een eigen nummer', () => {
  const { nieuw: f, nr } = volgendeFactuur({ org, contract: contract(), nr: null }, geg, nu), c = creditFactuur({ factuur: { ...f, mail: { ...f.mail, status: 'verstuurd' } }, nr }, nu); assert.equal(totaal(c.nieuw).in, -21175); assert.equal(c.nieuw.nr, 'F2027-0002'); assert.equal(c.nieuw.bij, 'F2027-0001'); assert.equal(c.wijzig.status, 'credit'); assert.equal(c.nieuw.mail.status, 'wacht'); assert.notEqual(c.nieuw.id, f.id);
  const stil = creditFactuur({ factuur: f, nr }, nu); assert.equal(stil.nieuw.mail.status, 'niet', 'nooit verstuurd'); assert.equal(stil.wijzig.mail.status, 'niet'); for (const y of [c.nieuw, { ...f, status: 'credit' }]) assert.throws(() => creditFactuur({ factuur: y, nr }, nu)); assert.equal(standVan(c.nieuw), 'Creditfactuur');
});
test('de pdf en de mail kloppen, ook zonder btw', () => {
  const { nieuw: f } = volgendeFactuur({ org, contract: contract(), nr: null }, geg, nu), s = y => Buffer.from(factuurPdf(y, 'https://x.nl/?f=1')).toString('latin1'); assert.ok(s(f).startsWith('%PDF')); assert.ok(s(f).includes('NL91 ABNA 0417 1643 00') && s(f).includes('Btw-id NL1B01') && s(f).includes('211,75')); assert.ok(!s(f).includes('KOR') && s({ ...f, btw: 0 }).includes('KOR')); assert.ok(s(f).includes('Betaalkenmerk'));
  const b = brief({ ...f, aan: { ...f.aan, tav: '<b>x</b>' } }, 'https://x.nl/?f=1'); assert.ok(b.html.includes('&lt;b&gt;') && !b.html.includes('<b>x')); assert.ok(b.tekst.includes('14 februari 2027') && b.tekst.includes('betaalkenmerk erbij: F2027-0001')); assert.ok(brief(f, null, true).onderwerp.startsWith('Herinnering'));
});

/** Een opslag in het geheugen, zoals functions/factuur.js en server/factuur.js. */
function kast(o = {}) {
  const f = new Map(), b = new Map(), c = { x: contract() }; let nr = null; const verstuurd = [], gemeld = [];
  return { f, b, c, verstuurd, gemeld, eigenMail: 'ik@x.nl', gegevens: async () => geg, klanten: async () => Object.keys(c), teVersturen: async () => [...f.values()].filter(y => ['wacht', 'bezig', 'fout'].includes(y.mail.status)), openstaand: async () => [...f.values()].filter(y => y.status === 'open'), bestelling: async id => b.get(id) ?? null, link: id => 'https://x.nl/?f=' + id, meld: async (s, y) => { gemeld.push([s, y.nr]); }, mailer: async () => async m => { verstuurd.push(m); },
    tx: async ({ org: i, factuur, bestelling }, fn) => { const u = fn({ org: i && { ...org, id: i }, contract: c[i] ?? null, nr, factuur: f.get(factuur) ?? null, bestelling: b.get(bestelling) ?? null, dubbel: [...f.values()].some(y => y.org === i && y.soort === 'factuur' && !y.los && y.status !== 'credit' && y.periode.van === c[i]?.factuur?.volgende) }); if (!u) return null; if (u.wijzigBestelling) b.set(bestelling, { ...b.get(bestelling), ...u.wijzigBestelling }); if (u.nr) nr = u.nr; if (u.contract) c[i] = u.contract; if (u.nieuw) f.set(u.nieuw.id, u.nieuw); if (u.wijzig) f.set(factuur, { ...f.get(factuur), ...u.wijzig }); return u; }, ...o };
}
test('de ronde maakt en mailt één keer, en probeert een mislukte mail later opnieuw', async () => {
  const k = kast(); let r = await factuurRonde(k, nu); assert.deepEqual([r.gemaakt, r.verstuurd, r.fout], [1, 1, 0]); assert.equal(k.verstuurd[0].aan, 'f@x.nl'); assert.ok(k.verstuurd[0].bijlagen[0].inhoud.length > 5000); assert.deepEqual(k.gemeld, [['nieuw', 'F2027-0001']]);
  r = await factuurRonde(k, nu + 36e5); assert.deepEqual([r.gemaakt, r.verstuurd], [0, 0]); k.c.x.factuur.volgende = '2027-01-31'; await factuurRonde(k, nu); assert.equal(k.f.size, 1, 'zelfde periode niet dubbel');
  let kapot = true; const q = kast({ mailer: async () => async () => { if (kapot) throw Object.assign(new Error('geheim'), { code: 'EAUTH' }); } }); r = await factuurRonde(q, nu); assert.equal(r.fout, 1); assert.match([...q.f.values()][0].mail.fout, /Inloggen/); r = await factuurRonde(q, nu + 6e5); assert.equal(r.verstuurd + r.fout, 0, 'niet meteen weer'); kapot = false; r = await factuurRonde(q, nu + 36e5); assert.equal(r.verstuurd, 1);
  const z = kast({ mailer: async () => null }); r = await factuurRonde(z, nu); assert.equal(r.zelf, 1); assert.equal([...z.f.values()][0].mail.status, 'zelf');
});
test('knoppen: betaald, terug, herinneren en testmail', async () => {
  const k = kast(); await factuurRonde(k, nu); const id = [...k.f.keys()][0], doe = (soort, t = nu) => factuurtaak(k, { soort, id }, t); await doe('betaald'); assert.equal(k.f.get(id).betaald.ts, nu); await assert.rejects(doe('betaald')); await doe('open'); assert.equal(k.f.get(id).status, 'open');
  await doe('mail'); assert.equal(k.verstuurd.length, 2); await doe('mailtest'); assert.equal(k.verstuurd[2].aan, 'ik@x.nl'); if (dagVan(Date.now()) <= '2027-02-14') await assert.rejects(doe('herinner'), /nog niet te laat/); await assert.rejects(factuurtaak(k, { soort: 'credit', id: 'weg' }, nu)); await doe('credit'); await assert.rejects(doe('credit')); assert.equal(k.verstuurd.at(-1).onderwerp, 'Creditfactuur F2027-0002 van BOR BV'); await assert.rejects(doe('iets'));
});

test('de herinnering gaat vanzelf uit: na een week, nog een keer, dan niet meer', async () => {
  const k = kast(), dag = d => Date.parse(d + 'T10:00:00Z'), ronde = d => factuurRonde(k, dag(d)), nieuw = () => k.verstuurd.filter(m => /erinnering/.test(m.onderwerp)).length; await factuurRonde(k, nu); delete k.c.x; const id = [...k.f.keys()][0]; // vervalt op zondag 14 februari
  await ronde('2027-02-19'); assert.equal(nieuw(), 0, 'nog geen week te laat'); await ronde('2027-02-21'); assert.equal(nieuw(), 0, 'niet op zondag'); assert.equal((await ronde('2027-02-22')).herinnerd, 1); await ronde('2027-02-22'); await ronde('2027-03-05'); assert.equal(nieuw(), 1); await ronde('2027-03-08'); assert.equal(nieuw(), 2); assert.match(k.verstuurd.at(-1).onderwerp, /^Nieuwe herinnering/); await ronde('2027-04-12'); assert.equal(nieuw(), 2, 'niet vaker dan het maximum'); assert.equal(k.f.get(id).herinneringen, 2);
  assert.throws(() => herinnerVan({ na: 0 })); assert.throws(() => herinnerVan({ max: 9 })); const f = k.f.get(id); assert.equal(herinnerDag({ ...f, herinneringen: 0, status: 'betaald' }, herinnerVan()), null); assert.equal(herinnerDag({ ...f, herinneringen: 0 }, herinnerVan({ aan: false })), null); assert.equal(herinnerDag({ ...f, herinneringen: 0, mail: { status: 'zelf' } }, herinnerVan()), null);
});
test('mislukt een herinnering, dan telt hij niet en komt hij later opnieuw', async () => {
  let kapot = false; const uit = [], k = kast({ mailer: async () => async m => { if (kapot) throw new Error('x'); uit.push(m); } }), t = Date.parse('2027-02-22T10:00:00Z'); await factuurRonde(k, nu); delete k.c.x; kapot = true; assert.equal((await factuurRonde(k, t)).fout, 1); const f = () => [...k.f.values()][0]; assert.equal(f().herinneringen, 0); assert.ok(f().hermis.fout);
  assert.equal((await factuurRonde(k, t + 6e5)).fout, 0, 'niet meteen weer'); kapot = false; assert.equal((await factuurRonde(k, t + 36e5)).herinnerd, 1); assert.equal(f().hermis, null); assert.equal(uit.length, 2);
});
test('de e-factuur klopt en gaat mee met de mail', async () => {
  const goed = { ...geg, kvk: '12345678', btwnr: 'NL123456789B01' }, e = { aan: true, soort: '0190', nr: '0000 0001 0032 1434 5000' }, c = contract({}, { e, extra: [{ tekst: 'Korting <x> & meer', bedrag: -1000 }] }), { nieuw: f, nr } = volgendeFactuur({ org, contract: c, nr: null }, goed, nu), x = efactuur(f);
  for (const s of ['<cbc:ID>F2027-0001</cbc:ID>', 'schemeID="0190">00000001003214345000<', '<cbc:BuyerReference>PO 7</cbc:BuyerReference>', '<cbc:PayableAmount currencyID="EUR">108.90<', 'Korting &lt;x&gt; &amp; meer', '<cbc:InvoicedQuantity unitCode="C62">-1<', '<cbc:PostalZone>1000 AA<']) assert.ok(x.includes(s), s); assert.ok(!/<(\w+:\w+)[^>]*><\/\1>/.test(x), 'geen lege vakken');
  const cr = efactuur(creditFactuur({ factuur: f, nr }, nu).nieuw); assert.ok(cr.includes('<cbc:CreditNoteTypeCode>381<') && cr.includes('>108.90<') && !cr.includes('-108.90')); assert.ok(!kanE({ ...f, aan: { ...f.aan, e: undefined } })); assert.ok(!kanE(volgendeFactuur({ org, contract: c, nr: null }, geg, nu).nieuw), 'eigen KvK-nummer klopt niet');
  for (const [cc, ff] of [[{}, { e: { aan: true, soort: '0190', nr: '12' } }], [{ kenmerk: '' }, { e }], [{}, { e, plaats: 'Stad' }]]) assert.throws(() => contract(cc, ff)); assert.equal(contract({}, { e: { aan: false, nr: 'x' } }).factuur.e, null);
  const k = kast({ gegevens: async () => goed }); k.c.x = c; await factuurRonde(k, nu); assert.deepEqual(k.verstuurd[0].bijlagen.map(b => b.naam), ['factuur-F2027-0001.pdf', 'e-factuur-F2027-0001.xml']); assert.match(k.verstuurd[0].tekst, /e-factuur/);
});
test('een bestelling komt op de volgende factuur, of meteen op een losse', async () => {
  const k = kast(), B = (id, o = {}) => k.b.set(id, { org: 'x', aantal: 10, prijs: 75, status: 'nieuw', ...o }), doe = id => factuurtaak(k, { soort: 'bestel', id }, nu); k.c.x.factuur.volgende = '2027-03-31'; B('a'); B('b', { status: 'print' });
  assert.deepEqual(await doe('a'), { dag: '2027-03-31' }); await doe('b'); assert.deepEqual(k.c.x.factuur.extra.at(-1), { tekst: '20 3D-plaatjes met QR-code', bedrag: 1500 }); assert.equal(k.f.size, 0); await assert.rejects(doe('a'), /al klaar/); assert.equal(k.b.get('a').status, 'verstuurd');
  k.c.x = { ...contract({ per: 'jaar' }), factuur: { ...contract().factuur, volgende: '2027-01-31' } }; B('c', { aantal: 1 }); const r = await doe('c'), f = [...k.f.values()][0]; assert.equal(r.nr, 'F2027-0001'); assert.equal(totaal(f).in, 91); assert.ok(f.los); assert.match(k.verstuurd[0].tekst, /voor 1 3D-plaatje met QR-code/); assert.ok(factuurPdf(f).length > 1000);
  assert.equal((await factuurRonde(k, nu)).gemaakt, 1, 'de losse factuur houdt het abonnement niet tegen'); k.c.x = { prijs: 1, per: 'maand', factuur: null }; B('d'); await assert.rejects(doe('d'), /factuurgegevens/); assert.equal(k.b.get('d').status, 'nieuw');
});
