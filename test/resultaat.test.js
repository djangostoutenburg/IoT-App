import test from 'node:test';
import assert from 'node:assert/strict';
import { besparing, cijfer, kleurOp, legMaanden, resultaatInstel, samenvat, standen, verschil } from '../shared/resultaat.js';

const DAG = 864e5, nu = Date.parse('2027-06-20T10:00Z'), bak = (id, o) => ({ id, type: 'bin', config: { vol_dagen: 10 }, per_dag: 10, status: 'ok', ...o }), leeg = (id, ...d) => d.map(n => [id, nu - n * DAG, -1]);
test('stand per dag: goed na legen, later vol, en vandaag gelijk aan de kaart', () => {
  const r = standen({ assets: [bak(1)], bezoeken: leeg(1, 40, 20, 2) }, nu), a = r.per.get(1); assert.equal(r.dagen.length, 41);
  assert.equal(a.st[0], 1); assert.equal(a.st[9], 2); assert.equal(a.st[15], 3); assert.equal(a.st[20], 1); assert.equal(a.st[40], 1);
  assert.equal(standen({ assets: [bak(1, { status: 'crit' })], bezoeken: leeg(1, 5, 2) }, nu).per.get(1).st.at(-1), 3);
});
test('zonder bezoek is een asset onbekend en krijgt een wijk geen cijfer', () => {
  const r = standen({ assets: [bak(1), bak(2)], bezoeken: leeg(1, 5) }, nu); assert.equal(kleurOp(r.per.get(2), 5), 0); assert.equal(cijfer(samenvat(r, [2]), 5).totaal, null); assert.equal(cijfer(samenvat(r, [1]), 5).totaal, 10);
});
test('een ingevulde stand telt vanaf dat percentage', () => { const r = standen({ assets: [bak(1, { status: undefined })], bezoeken: [[1, nu - 6 * DAG, 70]] }, nu); assert.equal(r.per.get(1).st[0], 1); assert.equal(r.per.get(1).st[4], 3); });
test('cijfer: te laat, kapot en gevaarlijk kosten punten, en opgelost telt weer goed', () => {
  const assets = Array.from({ length: 50 }, (_, i) => bak(i + 1)), bezoeken = assets.flatMap(d => leeg(d.id, 65, 58, 51, 44, 37, 30, 23, 16, 9, 2)), basis = standen({ assets, bezoeken }, nu), ids = assets.map(d => d.id), e = basis.dagen.length - 1; assert.equal(cijfer(samenvat(basis, ids), e).totaal, 10);
  const r = standen({ assets, bezoeken, problemen: [[1, 'kapot', nu - 60 * DAG, nu - 32 * DAG], [2, 'gevaar', nu - 40 * DAG, 0]] }, nu), s = samenvat(r, ids), c = cijfer(s, e); assert.equal(c.heel, 10); assert.equal(c.veilig, 9); assert.equal(c.schoon, 10); assert.ok(cijfer(s, e - 30).heel < 10); assert.equal(kleurOp(r.per.get(2), e), 3); assert.equal(typeof verschil(s, e), 'number'); assert.equal(verschil(s, 40), null);
});
test('een keuring die te laat is of afsluit telt bij veilig', () => {
  const d = { id: 1, type: 'speeltoestel', config: {}, status: 'ok' }, inst = { visueel: 30, functie: 0, jaar: 0 }, k = (n, uit) => [1, new Date(nu - n * DAG).toISOString().slice(0, 10), 'visueel', uit], r = standen({ assets: [d], bezoeken: leeg(1, 50, 1), keuringen: [k(50, 'goed')], keurinst: inst }, nu).per.get(1); assert.equal(r.keur[10], 1); assert.equal(r.keur.at(-1), 2);
  const z = standen({ assets: [d], bezoeken: leeg(1, 50, 1), keuringen: [k(20, 'dicht'), k(5, 'goed')], keurinst: inst }, nu).per.get(1); assert.equal(z.eng[35], 1); assert.equal(z.eng.at(-1), 0);
});
test('gras per vak: pas goed als alle vakken gemaaid zijn', () => { const d = { id: 1, type: 'gras', config: { taak: 'maaien', dagen: 10 }, status: 'ok' }; const r = standen({ assets: [d], bezoeken: [[1, nu - 20 * DAG, -1], [1, nu - 2 * DAG, -1, 'zz']] }, nu).per.get(1); assert.equal(r.st[0], 1); assert.equal(r.st[12], 3); });
test('besparing: alleen de tijd tussen legingen telt, stoppen met aantikken levert niets op', () => {
  const v = (d, n, o) => ({ device: d, ts: nu - n * DAG, ...o }), m = legMaanden([v(1, 28), v(1, 14), v(1, 13, { kijk: true }), v(1, 0), v(2, 100), v(3, 170), v(3, 90)]); const som = Object.values(m).reduce((s, y) => [s[0] + y[0], s[1] + y[1]], [0, 0]); assert.deepEqual(som, [2, 28]);
  const b = besparing(m, resultaatInstel({ vast: 2 }), { km: 1, min: 6 }); assert.equal(b.legingen, 2); assert.equal(b.minder, 6); assert.equal(b.km, 6); assert.equal(b.uur, 1); assert.equal(b.co2, 2);
  assert.ok(besparing(m, { vast: .1 }, {}).minder < 0); assert.equal(besparing(m, { vast: null }, {}), null); assert.equal(besparing({}, { vast: 3 }, {}), null); assert.equal(besparing(m, { vast: 2, km: 0, min: 0, liter: 0 }, { km: 4 }).km, 0);
});
test('instellingen worden gecontroleerd', () => { assert.deepEqual(resultaatInstel({ vast: 3 }), { vast: 3, km: null, min: null, liter: null }); assert.throws(() => resultaatInstel({ vast: -1 })); assert.throws(() => resultaatInstel({ km: 'x' })); assert.throws(() => resultaatInstel({ vast: NaN })); });
test('duizenden assets blijven vlot', () => { const assets = Array.from({ length: 5000 }, (_, i) => bak(i + 1)), bezoeken = assets.flatMap(d => leeg(d.id, 170, 150, 130, 110, 90, 70, 50, 30, 10)), a = performance.now(), r = standen({ assets, bezoeken }, nu); samenvat(r, assets.map(d => d.id)); assert.ok(performance.now() - a < 3000); });
