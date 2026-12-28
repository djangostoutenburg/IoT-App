import test from 'node:test';
import assert from 'node:assert/strict';
import { gezondheid, meldStap, nlTijd, weekritme } from '../shared/toets.js';
import { extraRoute, maandBegin, voortgang } from '../shared/extra.js';
import { forecast } from '../shared/forecast.js';
import { TYPES } from '../shared/types.js';
import { breedte, kort, pdf } from '../public/pdf.js';
const UUR = 3600e3, DAG = 24 * UUR, bin = { id: 1, type: 'bin', project: 1, name: 'Bak', lat: 52, lng: 5, config: { every_h: 4, offline_h: 9 } };

test('weekritme leert dat een bak in het weekend sneller vult', () => {
  // Doordeweeks 0,25% per uur, in het weekend 1,5% per uur. Geleegd zodra hij 80% haalt.
  const tempo = t => nlTijd(t).dag >= 5 ? 1.5 : .25, begin = Date.UTC(2026, 9, 5), eind = Date.UTC(2026, 9, 30, 10), p = []; let v = 5; // eindigt op vrijdag
  for (let t = begin; t <= eind; t += UUR) { if ((t - begin) % (4 * UUR) === 0) p.push({ ts: t, value: v }); v += tempo(t); if (v > 80) v = 5; }
  let echt = eind, w = p.at(-1).value; while (w < 85) { w += tempo(echt); echt += UUR; }
  const slim = weekritme(p, 85), recht = forecast(p.filter(x => x.ts > eind - 4 * DAG), 85, '>');
  assert.ok(Math.abs(slim - echt) < 8 * UUR, `${(slim - echt) / UUR} uur ernaast`); assert.ok(recht === null || Math.abs(recht - echt) > 3 * Math.abs(slim - echt));
  assert.equal(weekritme(p.slice(-30), 85), null, 'te kort gemeten'); assert.equal(weekritme(p.map(x => ({ ...x, value: 40 })), 85), null, 'vult niet');
});
test('meldStap geeft één keer een melding, en opnieuw als het erger wordt', () => {
  const r = TYPES.bin.rules.map(x => ({ type: 'bin', enabled: 1, ...x })); let s = {}; const uit = [];
  for (const fill of [50, 72, 71, 69, 73, 90, 92, 5, 75]) { const x = meldStap(s, { fill }, r, bin); s = x.stand; uit.push(x.nieuw.map(n => n.severity).join()); }
  assert.deepEqual(uit, ['', 'warn', '', '', '', 'crit', '', '', 'warn']);
});
test('gezondheid telt gemiste berichten en schat de batterij', () => {
  const nu = Date.UTC(2026, 9, 30), b = []; for (let i = 180; i >= 0; i--) b.push({ t: nu - i * 4 * UUR, battery: 60 + i / 9, signaal: 17 });
  const g = gezondheid(bin, b, nu); assert.equal(g.bereik, 100); assert.equal(g.signaal, 17); assert.ok(Math.abs((g.leeg - nu) / DAG - 75) < 2, String((g.leeg - nu) / DAG));
  assert.ok(Math.abs(gezondheid(bin, b.filter((_, i) => i % 2), nu).bereik - 50) <= 4); assert.equal(gezondheid(bin, b.slice(-3), nu).leeg, null); assert.equal(gezondheid(bin, [], nu).bereik, null);
});
test('een maand begint om middernacht in Nederland', () => {
  assert.equal(new Date(maandBegin(2026, 12)).toISOString(), '2026-11-30T23:00:00.000Z'); assert.equal(new Date(maandBegin(2026, 7)).toISOString(), '2026-06-30T22:00:00.000Z'); assert.equal(maandBegin(2026, 13), maandBegin(2027, 1));
});
test('voortgang van een ronde telt alleen legingen van na het uitzetten', () => {
  assert.deepEqual(voortgang({ stops: [1, 2, 3], ts: 100 }, [{ device: 1, ts: 50 }, { device: 2, ts: 150 }]), { klaar: [2], over: [1, 3] });
});
test('problemen en rondes: controles en rechten', async () => {
  const z = {}, k = (role = 'medewerker') => ({ NU: 7, me: { id: 'u1', name: 'Mo', role }, id: () => 5, devices: () => [bin], projects: () => [{ id: 1 }], open: s => z[s] ?? [], zet: async (s, id, o) => { (z[s] ??= []).push({ id, ...o }); } });
  const doe = (p, b, r) => extraRoute(k(r), 'POST', p, b, new URLSearchParams());
  await assert.rejects(doe('/problemen', { soort: 'kapot', device: 1 }, 'kijker'), /rechten/); await assert.rejects(doe('/problemen', { soort: 'x', device: 1 }), /Kies wat/);
  await assert.rejects(doe('/problemen', { soort: 'kapot', device: 1, foto: 'data:text/html;base64,PGI+' }), /foto/); await assert.rejects(doe('/problemen', { soort: 'kapot', project: 1 }), /plek/);
  await doe('/problemen', { soort: 'kapot', device: 1, tekst: ' deksel los ' }); assert.deepEqual([z.problemen[0].tekst, z.problemen[0].project, z.problemen[0].by], ['deksel los', 1, 'Mo']);
  await assert.rejects(doe('/ritten', { naam: 'x', stops: [1], voor: 'u2', voor_naam: 'Bo' }), /beheerder/); await assert.rejects(doe('/ritten', { naam: 'x', stops: [9], voor: 'u1' }), /project/);
  await doe('/ritten', { naam: 'x', stops: [1, 1], voor: 'u2', voor_naam: 'Bo' }, 'beheerder'); assert.deepEqual(z.ritten[0].stops, [1]);
  await doe('/borden', { devices: [1] }); assert.match(z.borden[0].id, /^[0-9A-Z]{16}$/); assert.equal((await doe('/borden', { devices: [1] })).uit.nieuw, 0);
});
test('pdf heeft een kloppende inhoudsopgave', () => {
  const s = Buffer.from(pdf('Test (é)').tekst(10, 20, 'Haakje ) en € – é').nieuw().maak()).toString('latin1'), x = Number(/startxref\n(\d+)/.exec(s)[1]);
  assert.ok(s.slice(x).startsWith('xref')); for (const [i, r] of [...s.slice(x).matchAll(/(\d{10}) 00000 n/g)].entries()) assert.ok(s.slice(Number(r[1])).startsWith(`${i + 1} 0 obj`));
  assert.match(s, /Count 2/); assert.ok(breedte(kort('Een heel lange naam van een bak', 10, false, 60), 10) <= 60);
});
