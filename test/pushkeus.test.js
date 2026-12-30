import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync } from 'node:fs';
import { GROEPEN, SOORTEN, isStil, keusVan, magUit, naStilte, wachtNog } from '../shared/pushkeus.js';
cpSync('shared', 'functions/shared', { recursive: true }); const P = await import('../functions/push.js');

const nl = s => Date.parse(s + '+01:00'); // in de winter
test('een lege of kapotte keuze wordt altijd volledig', () => {
  const k = keusVan(null); assert.deepEqual(Object.keys(k.soorten), Object.keys(SOORTEN)); assert.equal(k.soorten.bewoner.aan, true); assert.equal(k.soorten.probleem.aan, false); assert.equal(k.stil.aan, false);
  const g = keusVan({ soorten: { bewoner: { aan: 'ja', wie: 'x' }, ronde: { aan: false, wie: 'beheerder' }, nep: { aan: true } }, stil: { van: 99, tot: -1 }, zonder: [3, '3', 'a'.repeat(200)] });
  assert.deepEqual(g.soorten.bewoner, { aan: true, dring: false, wie: 'allen' }); assert.deepEqual(g.soorten.ronde, { aan: false, dring: false }); assert.ok(!g.soorten.nep); assert.deepEqual([g.stil.van, g.stil.tot, g.zonder], [21, 7, ['3']]); assert.deepEqual(keusVan(g), g);
  for (const s of Object.values(SOORTEN)) assert.ok(GROEPEN[s.groep] && s.kop.length <= 40 && s.tekst.length <= 150);
});
test('een soort of een bedrijf uit: geen bericht, maar het hoofdaccount houdt de eigen berichten', () => {
  const k = keusVan({ soorten: { klus: { aan: false } }, zonder: ['7'] });
  assert.equal(magUit(k, 'klus', '1'), false); assert.equal(magUit(k, 'ronde', '1'), true); assert.equal(magUit(k, 'ronde', 7), false); assert.equal(magUit(k, 'aanvraag', '7'), true); assert.equal(magUit(k, 'onbekend', '1'), false);
});
test('stille uren: over middernacht, het weekend en wat toch door mag', () => {
  const k = keusVan({ stil: { aan: true, van: 21, tot: 7 } }), w = keusVan({ stil: { aan: true, van: 21, tot: 7, weekend: true } }), d = keusVan({ stil: { aan: true, van: 12, tot: 13 } });
  assert.deepEqual(['20:59', '21:00', '03:00', '06:59', '07:00'].map(u => isStil(k, nl(`2027-01-13T${u}:00`))), [false, true, true, true, false]);
  assert.deepEqual(['2027-01-15', '2027-01-16', '2027-01-17', '2027-01-18'].map(u => isStil(w, nl(u + 'T12:00:00'))), [false, true, true, false], 'zaterdag en zondag'); assert.equal(isStil(d, nl('2027-01-13T12:30:00')), true); assert.equal(isStil(keusVan({ stil: { aan: true, van: 7, tot: 7 } }), nl('2027-01-13T07:30:00')), false);
  assert.equal(wachtNog(k, 'vol', nl('2027-01-13T23:00:00')), false, 'een volle bak mag door'); assert.equal(wachtNog(k, 'bijna', nl('2027-01-13T23:00:00')), true);
});
test('na de stilte: samen in één bericht, zonder oud nieuws', () => {
  const nu = nl('2027-01-18T07:05:00'), k = keusVan({ soorten: { klus: { aan: false } } }), m = (soort, uren, titel, naar = '#planning') => ({ soort, org: '1', ts: nu - uren * 36e5, inhoud: { titel, tekst: 't', naar, tag: soort } });
  assert.equal(naStilte(k, [m('klus', 1, 'K')], nu), null, 'intussen uitgezet'); assert.equal(naStilte(k, [m('ochtendwerk', 48, 'O'), m('ronde', 3, 'R')], nu).titel, 'R');
  const s = naStilte(k, [m('ronde', 1, 'B', '#rondes'), m('bewoner', 5, 'A')], nu); assert.equal(s.titel, '2 berichten tijdens de stille uren'); assert.equal(s.tekst, 'A, B'); assert.equal(s.naar, '#kaart');
});
test('elk bericht hoort bij een bekende soort', () => {
  const f = { nr: 'F1', orgnaam: 'X', verval: '2027-01-02' }, l = [P.berichtKlus({ titel: 'a', dag: '2027-01-02', by: 'S' }), P.berichtOchtend(['a']), P.berichtOchtend(['a'], ['b']), P.berichtRit({ naam: 'r', stops: [1], by: 'S' }), P.berichtOfferte({ status: 'akkoord' }), P.berichtOfferte({ status: 'nee' }), P.berichtFactuur(f), P.berichtLaat(f), P.berichtMailfout(2), P.berichtInteresse({ soort: 'x' }), P.berichtTicket({ titel: 't' }, 'Opgelost', 'ticketklaar'), P.berichtBewoner({ soort: 'vol' }, 'B'), P.berichtProbleem({ soort: 'kapot', lat: 1 })];
  assert.deepEqual(l.map(b => b.soort), ['klus', 'ochtendvol', 'ochtendwerk', 'ronde', 'offerteja', 'offertenee', 'factuur', 'factuurlaat', 'factuurfout', 'aanvraag', 'ticketklaar', 'bewoner', 'probleem']); assert.ok(l.every(b => SOORTEN[b.soort])); assert.equal(P.berichtTest(1).soort, undefined, 'een eigen bericht gaat altijd door');
});
