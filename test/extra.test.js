import test from 'node:test';
import assert from 'node:assert/strict';
import { meldStap, nlTijd, weekritme } from '../shared/toets.js';
import { extraRoute, leesBord, maandBegin, nieuwBord, voortgang } from '../shared/extra.js';
import { forecast } from '../shared/forecast.js';
import { GROEPEN, TAKEN, TYPES, isAsset } from '../shared/types.js';
import { bekijkBeurt } from '../shared/beurt.js';
import { bekijkBak, leer, legingRapport } from '../shared/schatting.js';
import { breedte, kort, pdf } from '../public/pdf.js';
const UUR = 3600e3, DAG = 24 * UUR, bin = { id: 1, type: 'bin', project: 1, name: 'Bak', lat: 52, lng: 5, config: { every_h: 4, offline_h: 9 } };
import { cpSync } from 'node:fs';
cpSync('shared', 'functions/shared', { recursive: true }); const { beurtenVandaag } = await import('../functions/push.js'); // functions/ heeft een eigen kopie van shared/

test('elke asset heeft een groep, een taak en een termijn', () => {
  for (const [k, t] of Object.entries(TYPES).filter(([k]) => isAsset(k) && k !== 'bin')) assert.ok(GROEPEN[t.groep] && TAKEN[t.taak] && t.dagen > 0 && t.label && t.plural, k);
});
test('beurt: nieuw, bijna, aan de beurt en alleen bijhouden', () => {
  const nu = Date.UTC(2026, 9, 5, 5), kijk = (config, bezoeken = []) => bekijkBeurt({ id: 1, type: 'bank', name: 'Bank', config }, { bezoeken }, nu), ernst = r => r.alerts[0]?.severity;
  assert.deepEqual([kijk({ sinds: nu }).d.last, kijk({}).d.eta, kijk({}).d.last], [{}, null, {}]);
  assert.deepEqual([4, 25, 30, 90].map(n => ernst(kijk({ dagen: 30, laatst: nu - n * DAG }))), [undefined, 'warn', 'crit', 'crit']);
  assert.equal(ernst(kijk({ dagen: 30, sinds: nu - 31 * DAG })), 'crit', 'nooit gedaan, telt vanaf het plaatsen');
  assert.equal(ernst(kijk({ dagen: 30, laatst: nu - 90 * DAG }, [{ ts: nu - DAG }])), undefined, 'een bezoek telt');
  assert.deepEqual([kijk({ taak: 'geen' }).d.last, kijk({ taak: 'geen' }).d.eta], [{ beurt: 0 }, null]);
  const l = [[29.9, 'straks'], [30.1, 'net'], [40, 'oud'], [3, 'later']].map(([n, name], id) => ({ id, type: 'bank', name, config: { dagen: 30, laatst: nu - n * DAG } }));
  assert.deepEqual(beurtenVandaag(l, [], nu), ['net (controle)', 'straks (controle)']);
});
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
const rules = TYPES.bin.rules.map(x => ({ type: 'bin', enabled: 1, ...x }));
test('schatting leert van legingen hoe snel een bak vult, ook dat het in het weekend harder gaat', () => {
  const tempo = t => nlTijd(t).dag >= 5 ? 2 : .7, l = []; let t = Date.UTC(2026, 8, 7, 8), v = 0; l.push({ ts: t, vol: 50 });
  for (let i = 0; l.length < 14; i++) { v += tempo(t); t += UUR; if (i % 48 === 47) { l.push({ ts: t, vol: Math.min(100, Math.round(v / 25) * 25) }); v = 0; } }
  const { tempo: g } = leer(l); assert.ok(g[5] > 1.5 * g[1], g.map(x => x.toFixed(2)).join());
  let e = t, w = 0; while (w < 85) { w += tempo(e); e += UUR; } const r = bekijkBak(bin, { legingen: l, rules }, t + 1); assert.ok(Math.abs(r.d.eta - e) < .3 * (e - t), `${(r.d.eta - e) / UUR} uur ernaast`);
});
test('schatting: eerst leren, dan voorspellen, en een melding telt meteen', () => {
  const nu = Date.UTC(2026, 9, 14, 12), kijk = (legingen, o = {}, config = {}, t = nu) => bekijkBak({ ...bin, config }, { legingen, rules, ...o }, t);
  assert.deepEqual([kijk([]).d.nodig, kijk([{ ts: nu - DAG, vol: 50 }]).d.nodig, kijk([{ ts: nu - 3 * DAG, vol: 50 }, { ts: nu - DAG, vol: 50 }]).d.nodig], [3, 2, 1]);
  assert.equal(kijk([{ ts: nu - DAG, vol: 50 }]).d.last.fill, undefined, 'nog geen verzonnen getal');
  const drie = [9, 6, 3].map(d => ({ ts: nu - d * DAG, vol: 75 })), r = kijk(drie); assert.equal(r.d.last.fill, 75); assert.equal(r.d.nodig, 0); assert.ok(r.d.eta > nu && r.d.eta < nu + DAG); assert.equal(r.alerts[0].severity, 'warn'); assert.equal(r.alerts[0].closed, null);
  assert.equal(kijk(drie, {}, {}, nu + 5 * UUR).alerts[0].since, r.alerts[0].since, 'het tijdstip van een melding verschuift niet'); assert.equal(kijk(drie, {}, {}, nu + 3 * DAG).d.last.fill, 100);
  const m = kijk(drie, { gemeld: [nu - UUR] }); assert.deepEqual([m.d.last.fill, m.d.gemeld, m.alerts[0].severity], [100, nu - UUR, 'crit']); assert.equal(kijk(drie, { gemeld: [nu - 4 * DAG] }).d.gemeld, null, 'al geleegd na de melding');
  assert.equal(kijk([], { gemeld: [nu] }).d.last.fill, 100); assert.ok(Math.abs(kijk([{ ts: nu - 2 * DAG, vol: null }], {}, { vol_dagen: 4 }).d.last.fill - 50) < .1);
  assert.equal(kijk([9, 6, 3].map(d => ({ ts: nu - d * DAG, vol: 0 }))).d.eta, null, 'blijft leeg');
});
test('stand invullen zonder legen: blijft staan, loopt verder vol en leert mee', () => {
  const nu = Date.UTC(2026, 9, 14, 12), kijk = (l, config = {}, t = nu, o = {}) => bekijkBak({ ...bin, config }, { legingen: l, rules, ...o }, t).d, half = { ts: nu, vol: 50, kijk: true };
  let r = kijk([half]); assert.deepEqual([r.last.fill, r.ingevuld, r.geleegd], [50, nu, null], 'meteen zichtbaar'); assert.equal(kijk([half], {}, nu + 2 * DAG).last.fill, undefined, 'na een dag zegt het niets meer');
  assert.equal(kijk([{ ...half, vol: 100 }], {}, nu + 3 * DAG).last.fill, 100, 'vol blijft vol'); assert.equal(kijk([{ ts: nu, vol: 75 }]).last.fill, 0, 'net geleegd is leeg');
  assert.equal(Math.round(kijk([half], { vol_dagen: 4 }, nu + DAG).last.fill), 75); assert.equal(kijk([{ ts: nu - DAG, vol: 50 }, half], { vol_dagen: 9 }).last.fill, 50);
  assert.equal(kijk([{ ts: nu - 6e4, vol: 75 }, half]).nodig, 2, 'een minuut na het legen leert de app er niets van');
  const snel = leer([{ ts: nu - 2 * DAG, vol: 75 }, half], 8, nu).tempo[2] * 24; assert.ok(snel > 13.5 && snel < 25, snel + ': ' + 'twee dagen tot half telt mee');
  const g = kijk([half], {}, nu, { gemeld: [nu - UUR] }); assert.deepEqual([g.gemeld, g.last.fill], [null, 50], 'gaat voor een eerdere melding'); assert.equal(legingRapport([half, { ts: nu + 1, vol: 100 }], 0, nu + 2).legingen.length, 1);
});
test('rapport: vaker, minder vaak of goed', () => {
  const l = vol => [12, 9, 6, 3].map((d, i) => ({ ts: 1e12 - d * DAG, vol: vol[i] })), a = v => legingRapport(l(v), 0, 1e12).advies; assert.deepEqual([a([100, 100, 75, 75]), a([25, 50, 25, 25]), a([75, 75, 50, 75]), a([75, null, null, 75])], ['vaker', 'minder', 'goed', 'wacht']);
});
test('ochtendbericht noemt de bakken die waarschijnlijk vol zijn', async () => {
  const { berichtOchtend, volleBakken } = await import('../functions/push.js'), nu = Date.now();
  const l = volleBakken([{ ...bin, config: { vol_dagen: 2 } }, { ...bin, id: 2, name: 'Leeg', config: { vol_dagen: 9 } }, { ...bin, id: 3, name: 'Gemeld', config: {} }], [{ visit: 1, ts: nu - 2 * DAG }, { visit: 2, ts: nu - DAG }], [{ device: 3, ts: nu - UUR }], rules, nu);
  assert.deepEqual(l.sort(), ['Bak', 'Gemeld']); assert.match(berichtOchtend(l).titel, /^2 bakken/);
});
test('een maand begint om middernacht in Nederland', () => {
  assert.equal(new Date(maandBegin(2026, 12)).toISOString(), '2026-11-30T23:00:00.000Z'); assert.equal(new Date(maandBegin(2026, 7)).toISOString(), '2026-06-30T22:00:00.000Z'); assert.equal(maandBegin(2026, 13), maandBegin(2027, 1));
});
test('de code op een sticker is elke keer anders en willekeurig verdeeld', () => {
  const l = Array.from({ length: 5000 }, nieuwBord), tel = new Map(); assert.equal(new Set(l).size, 5000); assert.ok(l.every(c => leesBord(c) === c));
  for (const c of l) for (const t of c.slice(0, 15)) tel.set(t, (tel.get(t) ?? 0) + 1);
  assert.equal(tel.size, 32); assert.ok([...tel.values()].every(n => n > 2000 && n < 2700), 'elk teken ongeveer even vaak'); // gemiddeld 2344
});

test('na legen staat de bak op leeg, ook als iemand binnen een uur al eerder leegde en een stand invulde', () => {
  const M = 6e4, nu = Date.now(), d = { id: 1, config: {} }, stand = (legingen, x = {}) => bekijkBak(d, { legingen, rules, ...x }, nu).d.last.fill, op = (min, vol, kijk) => ({ ts: nu - min * M, vol, ...(kijk && { kijk }) });
  assert.equal(stand([op(30, 75), op(20, 50, true), op(10, 50)]), 0); assert.equal(stand([op(30, 75), op(20, 50, true), op(10, null)]), 0, 'weet ik niet meer');
  assert.equal(stand([op(30, 75), op(20, 50, true)]), 50); assert.equal(stand([op(30, 75), op(10, 100)], { gemeld: [nu - 20 * M] }), 0, 'melding van ertussen');
  assert.equal(legingRapport([op(30, 75), op(10, 100)], nu - 864e5, nu).legingen.length, 1, 'verbetering'); assert.equal(legingRapport([op(30, 75), op(20, 50, true), op(10, 50)], nu - 864e5, nu).legingen.length, 2);
  assert.ok(bekijkBak({ id: 1, config: { vol_dagen: 4 } }, { legingen: [op(30, 75), op(20, 50, true), op(10, 50)], rules }, nu).d.last.fill < 1, 'ook met een voorspelling');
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
  await assert.rejects(doe('/ritten', { naam: 'x', stops: [1], voor: 'u2', voor_naam: 'Bo' }), /rechten/); await assert.rejects(doe('/ritten', { naam: 'x', stops: [9], voor: 'u1' }, 'beheerder'), /project/);
  await doe('/ritten', { naam: 'x', stops: [1, 1], voor: 'u2', voor_naam: 'Bo' }, 'beheerder'); assert.deepEqual(z.ritten[0].stops, [1]);
  { // naar een andere dag of medewerker, en weghalen
    const met = (m, p, b, me) => extraRoute({ ...k(), me, wijzig: async (s, id, o) => Object.assign(z[s].find(y => y.id === Number(id)), o), weg: async (s, id) => { z[s] = z[s].filter(y => y.id !== Number(id)); } }, m, p, b, new URLSearchParams()), baas = { id: 'b', name: 'Sam', role: 'beheerder' }, mo = { id: 'u1', name: 'Mo', role: 'r', rechten: ['vrij', 'werk'] };
    assert.match(z.ritten[0].dag, /^\d{4}-\d\d-\d\d$/); const w = { naam: 'y', dag: '2026-12-31', voor: 'u3', voor_naam: 'Al' }; await assert.rejects(met('PUT', '/ritten/5', w, mo), /rechten/); await assert.rejects(met('PUT', '/ritten/5', { ...w, dag: '2026-02-31' }, baas), /datum/); await met('PUT', '/ritten/5', w, baas); assert.deepEqual([z.ritten[0].dag, z.ritten[0].voor, z.ritten[0].naam], ['2026-12-31', 'u3', 'y']);
    await assert.rejects(met('DELETE', '/ritten/5', null, mo), /collega/); await assert.rejects(met('DELETE', '/ritten/5', null, { ...mo, id: 'u3', rechten: ['werk'] }), /rechten/); await met('DELETE', '/ritten/5', null, { ...mo, id: 'u3' }); assert.equal(z.ritten.length, 0); }
  await doe('/borden', { devices: [1] }, 'beheerder'); assert.match(z.borden[0].id, /^[0-9A-Z]{16}$/); assert.equal((await doe('/borden', { devices: [1] }, 'beheerder')).uit.nieuw, 0); await assert.rejects(doe('/borden', { devices: [1] }), /rechten/); await assert.rejects(doe('/problemen/5/klaar', {}), /rechten/);
});
test('pdf heeft een kloppende inhoudsopgave', () => {
  const s = Buffer.from(pdf('Test (é)').tekst(10, 20, 'Haakje ) en € – é').nieuw().maak()).toString('latin1'), x = Number(/startxref\n(\d+)/.exec(s)[1]);
  assert.ok(s.slice(x).startsWith('xref')); for (const [i, r] of [...s.slice(x).matchAll(/(\d{10}) 00000 n/g)].entries()) assert.ok(s.slice(Number(r[1])).startsWith(`${i + 1} 0 obj`));
  assert.match(s, /Count 2/); assert.ok(breedte(kort('Een heel lange naam van een bak', 10, false, 60), 10) <= 60);
});
