import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_STUKKEN, WEGEN, code, keren, leesKlaar, leesStukken, magVegen, omtrek, opVolgorde, pakKlaar, pakStukken, rekenen, routeIn, standVan, stuk, vakkenBij, veegRoutes, veger, volgendeDag, wegAdressen, wegdelen } from '../shared/veeg.js';
import { binnenRing, vlakkenUit, vormVan } from '../shared/vorm.js';
import { binnen } from '../shared/gebied.js';
import { ALLES, zicht } from '../shared/rechten.js';
import { dagVan, plusDag } from '../shared/plan.js';

const LAT = 52.09, LNG = 5.12, KX = 111195 * Math.cos(LAT * Math.PI / 180), P = (x, y) => [LNG + x / KX, LAT + y / 111195], vlak = (x, y, l, b) => ({ type: 'Polygon', coordinates: [[P(x, y), P(x + l, y), P(x + l, y + b), P(x, y + b), P(x, y)]] });
const id = n => 'G0344.' + String(n).padStart(32, '0'), weg = (n, g, functie = 'rijbaan lokale weg', meer) => ({ properties: { lokaal_id: id(n), functie, ...meer }, geometry: g }), maak = (s, n, ...v) => stuk(s, 'k' + n, vormVan(vlak(...v))), goot = { hoe: 'goot', breed: 2, kmu: 8 }, heel = { ...goot, hoe: 'vlak' };

test('een stuk weg krijgt zijn echte maten', () => {
  const l = wegdelen('w', { features: [weg(1, vlak(0, 0, 80, 6)), weg(2, vlak(0, 0, 10, 2), 'x', { eind_registratie: '2020' }), weg(3, { type: 'Point', coordinates: P(0, 0) })] }); assert.equal(l.length, 1);
  const [q] = l; assert.ok(Math.abs(q.l - 80) < .6 && Math.abs(q.b - 6) < .2 && Math.abs(q.m2 - 480) < 6, `${q.l} ${q.b} ${q.m2}`); assert.equal(q.k, code(id(1))); assert.notEqual(code(id(1)), code(id(2)));
  const codes = new Set(Array.from({ length: 50000 }, (_, i) => code(id(i)))); assert.equal(codes.size, 50000);
});
test('vakken en adressen: alleen waar het gebied ligt', () => {
  const v = vakkenBij([{ vorm: vlakkenUit(vlak(0, 0, 900, 900)) }]); assert.ok(v.length >= 9 && v.length <= 20, String(v.length)); assert.equal(vakkenBij([{ vorm: vlakkenUit(vlak(0, 0, 30000, 30000)) }]), null);
  const L = { type: 'Polygon', coordinates: [[P(0, 0), P(4000, 0), P(4000, 200), P(200, 200), P(200, 4000), P(0, 4000), P(0, 0)]] }, n = vakkenBij([{ vorm: vlakkenUit(L) }]).length; assert.ok(n < 50, `een L is geen vierkant: ${n}`);
  const [a] = wegAdressen('f', ...v[0]); assert.match(a, /wegdeel\/items\?.*functie=fietspad/); assert.equal(wegAdressen('g', ...v[0]).length, 2);
});
test('bewaren en teruglezen', () => {
  const l = [maak('w', 1, 0, 0, 80, 6), maak('f', 2, 0, 20, 50, 3)], t = pakStukken(l), r = leesStukken(t); assert.deepEqual(r.map(q => [q.s, q.k, q.vorm]), l.map(q => [q.s, q.k, q.vorm])); assert.throws(() => leesStukken(t + '\nx<b>'), /niet te lezen/); assert.throws(() => leesStukken('q1:' + l[0].vorm));
  const s = new Set([0, 5, 6, 77, 99]); assert.deepEqual([...leesKlaar(pakKlaar(s, 100), 100)].sort((a, b) => a - b), [0, 5, 6, 77, 99]); assert.equal(pakKlaar(s, 100).length, 17); assert.equal(leesKlaar('__', 7).size, 7);
});
test('goten: een brede rijbaan twee keer, een fietspad over de breedte', () => {
  const w = maak('w', 1, 0, 0, 100, 6), smal = maak('w', 2, 0, 0, 100, 2.6), f = maak('f', 3, 0, 0, 100, 3.6); assert.equal(keren(w, goot), 2); assert.equal(keren(smal, goot), 1); assert.equal(keren(w, heel), 3); assert.equal(keren(f, goot), 2); assert.equal(keren(maak('v', 4, 0, 0, 50, 1.5), goot), 1);
  const r = rekenen([w], goot); assert.ok(Math.abs(r.veeg - 200) < 3 && Math.abs(r.min - 1.5) < .05, JSON.stringify(r)); assert.equal(r.per.w.n, 1);
});
test('de volgorde gaat niet heen en weer en is vlot, ook bij 8000 stukken', () => {
  const rij = Array.from({ length: 20 }, (_, i) => maak('w', i, i * 50, 0, 48, 5)), door = [...rij].sort((a, b) => a.k < b.k ? 1 : -1), uit = opVolgorde(door), n = uit.map(q => +q.k.slice(1)); assert.ok(n.every((v, i) => !i || Math.abs(v - n[i - 1]) === 1), n.join()); assert.equal(new Set(uit).size, 20);
  const veel = Array.from({ length: MAX_STUKKEN }, (_, i) => ({ s: 'w', k: String(i), lat: LAT + Math.floor(i / 90) * .0004, lng: LNG + i % 90 * .0006, l: 40, b: 5, m2: 200 })), t = performance.now(), v = opVolgorde(veel); assert.equal(new Set(v).size, MAX_STUKKEN); assert.ok(performance.now() - t < 3000); assert.ok(omtrek(rij).length < 600);
});
test('de volgende keer blijft op dezelfde weekdag', () => {
  assert.equal(volgendeDag('2027-01-04', 7, '2027-01-06'), '2027-01-11'); assert.equal(volgendeDag('2027-01-04', 7, '2027-01-20'), '2027-01-25'); assert.equal(volgendeDag('2027-01-11', 7, '2027-01-09'), '2027-01-18'); assert.equal(volgendeDag('2027-01-04', 0, '2027-01-06'), '2027-01-04');
  const s = o => standVan({ dag: '2027-01-04', elke: 7, laatst: 0, beurt: null, ...o }, '2027-01-04').s; assert.equal(s(), 'vandaag'); assert.equal(s({ dag: '2027-01-03' }), 'telaat'); assert.equal(s({ dag: '2027-01-08' }), 'straks'); assert.equal(s({ beurt: {} }), 'bezig'); assert.equal(s({ elke: 0, laatst: 5 }), 'klaar');
});
/** Rijdt een rechte lijn, elke seconde drie meter. */
const rit = (v, x0, x1, y, t0) => { const uit = [], n = Math.ceil(Math.abs(x1 - x0) / 3), p = i => { const [a, b] = P(x0 + (x1 - x0) * i / n, y); return [b, a]; }; for (let i = 1; i <= n; i++) uit.push(...v.rijd(p(i - 1), p(i), t0 + i * 1000)); return uit; };
test('vegen: een brede weg pas na heen en terug, de stoep ernaast telt niet mee', () => {
  const l = [maak('w', 1, 0, 0, 120, 6), maak('v', 2, 0, 6, 120, 2), maak('f', 3, 0, 12, 120, 3)], v = veger(l, goot); assert.deepEqual(rit(v, -5, 125, 1, 0), []); assert.ok(v.deel(0) > .4 && v.deel(0) < .6, String(v.deel(0))); assert.deepEqual(rit(v, 125, -5, 5, 60000), [0]); assert.equal(v.klaar.has(1), false); assert.equal(v.deel(1), 0);
  assert.deepEqual(rit(v, -5, 125, 13.5, 200000), [2]); const w = veger(l, goot); rit(w, 0, 70, 13.5, 0); assert.equal(w.klaar.size, 0, 'een half fietspad is niet klaar'); assert.equal(w.bij([P(50, 40)[1], P(50, 40)[0]]), -1);
  const s = veger(l, goot); rit(s, 0, 20, 3, 0); for (let i = 0; i < 40; i++) { const a = P(20 + i % 2, 3), b = P(21 - i % 2, 3); s.rijd([a[1], a[0]], [b[1], b[0]], 20000 + i * 400); } assert.equal(s.klaar.size, 0, 'heen en weer schuiven telt niet als twee kanten');
});

const kast = (me = {}, users) => { const Z = {}; let n = 10; const k = { me: { id: 1, name: 'Sam', role: 'beheerder', rechten: ALLES, ...me }, NU: 5, id: () => n++, projects: () => [{ id: 1 }], perk: null, open: s => (Z[s] ?? []).filter(x => x.status !== 'klaar'), zet: async (s, id, o) => { (Z[s] ??= []).push({ ...o, id }); }, wijzig: async (s, id, o) => { Object.assign(Z[s].find(x => String(x.id) === String(id)), o); }, weg: async (s, id) => { Z[s] = Z[s].filter(x => String(x.id) !== String(id)); }, een: async (s, id) => Z[s]?.find(x => String(x.id) === String(id)) ?? null, van: async (s, id, veld) => (Z[s] ?? []).filter(x => x[veld] === id) }; return [k, Z]; };
const roep = (k, m, pad, b) => { for (const [mm, re, , fn] of veegRoutes) { const x = mm === m && re.exec(pad); if (x) return fn(k, x[1], b); } throw new Error('geen route'); }, vandaag = dagVan(Date.now());
const STUK = [maak('w', 1, 0, 0, 100, 6), maak('f', 2, 0, 20, 100, 3)], body = o => ({ naam: 'Centrum', kleur: '#14803a', dag: vandaag, elke: 7, voor: '2', voor_naam: 'Mo', notitie: '', machine: goot, project: 1, stukken: pakStukken(STUK), delen: [{ naam: 'Centrum', code: 'WK034401', vorm: vlakkenUit(vlak(-10, -10, 300, 300)) }], ...o });
test('maken, geven, onderweg en afronden', async () => {
  const [k, Z] = kast(), { id } = await roep(k, 'POST', '/veegroutes', body()), r = Z.veegroutes[0]; assert.equal(r.n, 2); assert.equal(r.soorten, 'wf'); assert.ok(r.meters > 390 && r.meters < 410, r.meters); assert.equal(r.stukken, undefined, 'de lijst blijft licht'); assert.equal((await roep(k, 'GET', `/veegroutes/${id}/kaart`)).gebied[0].naam, 'Centrum');
  k.me = { id: 2, name: 'Mo', role: 'medewerker', rechten: ['werk', 'zronde'] }; await roep(k, 'POST', `/veegroutes/${id}/stand`, { klaar: pakKlaar(new Set([1]), 2), versie: 1, begin: 1000, start: true }); assert.equal(r.beurt.n, 1); assert.equal(r.beurt.by, 'Mo'); await assert.rejects(roep(k, 'POST', `/veegroutes/${id}/stand`, { klaar: 'A', versie: 7 }), /aangepast/); await assert.rejects(roep(k, 'POST', `/veegroutes/${id}/klaar`, { klaar: 'A', versie: 1 }), /nog niets/);
  await roep(k, 'POST', `/veegroutes/${id}/klaar`, { klaar: pakKlaar(new Set([0, 1]), 2), versie: 1, begin: 1000, meters: 99999, notitie: 'Klaar' }); assert.equal(r.beurt, null); assert.equal(r.dag, plusDag(vandaag, 7)); assert.equal(r.laatst_by, 'Mo'); const log = await roep(k, 'GET', `/veegroutes/${id}/log`); assert.equal(log.length, 1); assert.equal(log[0].n, 2); assert.equal(log[0].meters, r.meters);
  k.me = { id: 3, name: 'Wil', role: 'medewerker', rechten: ['werk', 'zronde'] }; await assert.rejects(roep(k, 'POST', `/veegroutes/${id}/stand`, { klaar: 'A', versie: 1 }), /collega/); await assert.rejects(roep(k, 'GET', `/veegroutes/${id}/kaart`), /collega/); assert.equal(magVegen(k.me, { voor: '' }), false); assert.equal(magVegen({ ...k.me, rechten: ['werk', 'vrij'] }, { voor: '' }), true);
});
test('aanpassen: andere wegen beginnen opnieuw, alleen een andere naam niet', async () => {
  const [k, Z] = kast(), { id } = await roep(k, 'POST', '/veegroutes', body()), r = Z.veegroutes[0]; r.beurt = { n: 1 }; await roep(k, 'PUT', `/veegroutes/${id}`, body({ naam: 'Nieuw', stukken: undefined, machine: heel })); assert.equal(r.naam, 'Nieuw'); assert.ok(r.beurt); assert.equal(r.versie, 1); assert.ok(r.meters > 490, 'opnieuw gerekend');
  await roep(k, 'PUT', `/veegroutes/${id}`, body({ stukken: pakStukken(STUK.slice(1)) })); assert.equal(r.beurt, null); assert.equal(r.versie, 2); assert.equal(r.n, 1); await roep(k, 'DELETE', `/veegroutes/${id}`); assert.equal(Z.veegkaarten.length + Z.veegroutes.length, 0);
});
test('wat niet klopt wordt geweigerd', async () => {
  const [k] = kast(); for (const [o, re] of [[{ naam: ' ' }, /naam/], [{ kleur: 'rood' }, /kleur/], [{ dag: 'morgen' }, /datum/], [{ elke: 3 }, /vaak/], [{ machine: { ...goot, breed: 99 } }, /Veegbreedte/], [{ stukken: '' }, /welke wegen/], [{ stukken: pakStukken([STUK[0], STUK[0]]) }, /dubbel/], [{ stukken: 'x'.repeat(900001) }, /te groot/], [{ project: 9 }, /Project/]]) await assert.rejects(roep(k, 'POST', '/veegroutes', body(o)), re); assert.equal(routeIn(body({ voor: '' })).voor_naam, '');
});
test('gebied en rechten: niemand krijgt of ziet wat buiten zijn deel ligt', async () => {
  const [k, Z] = kast(), ver = vlakkenUit(vlak(5000, 5000, 100, 100)), hier = vlakkenUit(vlak(-50, -50, 400, 400)); Z.gebieden = [{ id: 1, naam: 'Noord', delen: [{ vorm: ver }], leden: ['2'] }]; await assert.rejects(roep(k, 'POST', '/veegroutes', body()), /werkt alleen in/); Z.gebieden[0].delen = [{ vorm: hier }]; await roep(k, 'POST', '/veegroutes', body());
  const s = (me, gebieden = []) => ({ me, gebieden, devices: [], alerts: [], visits: [], problemen: [], borden: {}, klussen: [], ritten: [], veegroutes: Z.veegroutes }), mo = { id: 2, name: 'Mo', role: 'medewerker', rechten: ['zronde', 'werk'] }; assert.equal(zicht(s(mo)).veegroutes.length, 1); assert.equal(zicht(s({ ...mo, id: 3 })).veegroutes.length, 0); assert.equal(zicht(s({ ...mo, rechten: ['werk'] })).veegroutes.length, 0); assert.equal(zicht(s(mo)).veegroutes[0].by, 'een collega');
  assert.equal(binnen(s({ id: 4 }, [{ id: 9, naam: 'Ver', delen: [{ vorm: ver }], leden: ['4'] }])).veegroutes.length, 0); assert.equal(binnen(s({ id: 4 }, [{ id: 9, naam: 'Hier', delen: [{ vorm: hier }], leden: ['4'] }])).veegroutes.length, 1);
  k.perk = () => false; await assert.rejects(roep(k, 'POST', '/veegroutes', body({ voor: '' })), /buiten je gebied/); assert.ok(Object.values(WEGEN).every(w => w.bgt.length));
});
test('een vlak wordt een lijn door het midden, en lijnen sluiten op elkaar aan', async () => {
  const { hartlijnen, aansluiten } = await import('../shared/hartlijn.js'), { VEEG } = await import('../public/demo-veeg.js');
  const naar = ([a, b]) => [(b - LNG) * KX, (a - LAT) * 111195], lijn = q => hartlijnen(q.ringen, q.b).map(l => l.map(naar)), [weg1, ...rest] = lijn(maak('w', 1, 0, 0, 80, 6)); assert.equal(rest.length, 0); assert.ok(weg1.every(([, y]) => Math.abs(y - 3) < .5), JSON.stringify(weg1)); const xs = weg1.map(p => p[0]).sort((a, b) => a - b); assert.ok(xs[0] < .5 && xs.at(-1) > 79.5, xs.join());
  const T = { type: 'Polygon', coordinates: [[P(0, 0), P(60, 0), P(60, 6), P(33, 6), P(33, 40), P(27, 40), P(27, 6), P(0, 6), P(0, 0)]] }, t = lijn(stuk('w', 't', vormVan(T))); assert.equal(t.length, 3, 'een splitsing heeft drie takken'); assert.ok(t.flat().some(([x, y]) => Math.abs(x - 30) < 1 && y > 39));
  const a = maak('w', 1, 0, 0, 80, 6), b = maak('w', 2, 40, 6, 5, 50), c = maak('w', 3, 80, 0, 50, 6), f = maak('v', 4, 0, 6, 30, 2), l = [a, b, c, f].map(q => Object.assign(q, { hart: hartlijnen(q.ringen, q.b) })), n = aansluiten(l); assert.ok(n.get(b).flat().map(naar).some(([, y]) => Math.abs(y - 3) < .6), 'de zijstraat loopt door tot op de weg'); assert.deepEqual(n.get(f), f.hart, 'de stoep niet'); const d = [maak('w', 5, 0, 0, 40, 6), maak('w', 6, 40, 0, 2, 6), maak('w', 7, 42, 0, 40, 6)].map(q => Object.assign(q, { hart: hartlijnen(q.ringen, q.b) })), dr = aansluiten(d).get(d[1]).flat().map(naar); assert.ok(dr.every(([x, y]) => Math.abs(y - 3) < .6 && x > 39 && x < 43), 'een drempel ligt in de lijn van de weg');
  const t0 = performance.now(); let k = 0; for (const v of VEEG) for (const q of leesStukken(v[2])) { const h = hartlijnen(q.ringen, q.b); assert.ok(h.length && h.every(r => r.length > 1 && r.every(p => p.every(Number.isFinite)))); k++; } assert.ok((performance.now() - t0) / k < 12, 'vlot genoeg: ' + (performance.now() - t0) / k);
});
test('strak: losse stukken van één straat vormen een rechte lijn, en elk stuk houdt zijn eigen deel', async () => {
  const { hartlijnen, strakNet } = await import('../shared/hartlijn.js'), { VEEG } = await import('../public/demo-veeg.js'), naar = ([a, b]) => [(b - LNG) * KX, (a - LAT) * 111195], h = q => Object.assign(q, { hart: hartlijnen(q.ringen, q.b) });
  const l = [[0, 0, 40, 6], [40, .5, 30, 5], [70, -.4, 3, 6.4], [73, 0, 50, 6.6]].map((v, i) => h(maak('w', i, ...v))), n = strakNet(l), p = l.map(q => n.get(q).flat().map(naar)); assert.ok(p.flat().every(([, y]) => Math.abs(y - 3) < .6), JSON.stringify(p)); const ys = p.flat().map(q => q[1]), xs = p.flat().map(q => q[0]), hel = (ys.at(-1) - ys[0]) / (xs.at(-1) - xs[0]); assert.ok(p.flat().every(([x, y]) => Math.abs(y - ys[0] - hel * (x - xs[0])) < .05), 'kaarsrecht');
  for (let i = 1; i < p.length; i++) assert.ok(Math.hypot(p[i][0][0] - p[i - 1].at(-1)[0], p[i][0][1] - p[i - 1].at(-1)[1]) < .1 || Math.hypot(p[i].at(-1)[0] - p[i - 1][0][0], p[i].at(-1)[1] - p[i - 1][0][1]) < .1, 'sluit aan');
  // Echte wegen: elk stuk heeft een lijn, en die ligt op of vlak bij zijn eigen weg.
  let binnen = 0, alle = 0; for (const v of VEEG) { const e = leesStukken(v[2]).map(h), m = strakNet(e); for (const q of e) { const r = m.get(q); assert.ok(r.length && r.every(s => s.length > 1 && s.flat().every(Number.isFinite))); for (const s of r) for (const [a, b] of s) { alle++; if (e.some(o => binnenRing(o.ringen[0], [a, b]))) binnen++; } } } assert.ok(binnen / alle > .93, `${binnen} van ${alle} op de weg`);
});
test('één straat is één lijn: precies die van het wegenbestand, met alle stukken erbij', async () => {
  const { straten } = await import('../shared/straten.js'), weg = (id, a, b, pts, baan = 'RB') => ({ id, a, b, baan, naam: id, pts: pts.map(p => P(...p)) }), naar = ([a, b]) => [(b - LNG) * KX, (a - LAT) * 111195];
  const l = [maak('w', 1, 0, 0, 40, 6), maak('w', 2, 40, 0, 2, 6), maak('w', 3, 42, 0, 60, 6), maak('w', 4, 0, 7, 100, 3), maak('f', 5, 0, 20, 100, 3), maak('w', 6, 0, 200, 50, 5), maak('v', 7, 0, 10, 100, 2)];
  const { lijnen, rest } = straten(l, [weg('Dorpsstraat', 1, 2, [[0, 3.5], [102, 2.5]]), weg('Zijstraat', 1, 3, [[50, 3], [50, -90]]), weg('Pad', 4, 5, [[0, 21], [100, 21]], 'FP'), weg('Ver', 8, 9, [[0, 900], [90, 900]])]);
  assert.deepEqual(rest.map(q => q.k), ['k6', 'k7'], 'wat het wegenbestand niet kent blijft over'); assert.deepEqual([...new Set(lijnen.map(o => o.naam))], ['Dorpsstraat', 'Pad'], 'geen stompje van de zijstraat'); const D = lijnen.filter(o => o.naam === 'Dorpsstraat'); assert.deepEqual(D[0].straat.map(q => q.k).sort(), ['k1', 'k2', 'k3', 'k4'], 'ook de baan ernaast');
  const p = D.flatMap(o => o.lijn).map(naar); assert.ok(p.every(([x, y]) => Math.abs(y - (3.5 - x / 102)) < .05), 'op de lijn'); assert.ok(Math.abs(p[0][0]) < .1 && Math.abs(p.at(-1)[0] - 102) < .1); for (let i = 1; i < D.length; i++) assert.deepEqual(D[i].lijn[0], D[i - 1].lijn.at(-1), 'zonder gaten');
  assert.equal(straten(l, []).rest.length, l.length, 'zonder internet trekken we alles zelf'); const gedekt = new Set(lijnen.flatMap(o => o.q)); assert.ok(l.every(q => gedekt.has(q) || rest.includes(q)), 'elk stuk is te zien');
  const veel = [], wegen = []; for (let i = 0; i < 400; i++) { for (let j = 0; j < 20; j++) veel.push(maak('w', `${i}x${j}`, j * 40, i * 30, 40, 6)); wegen.push(weg('S' + i, i, i + 1e4, [[0, i * 30 + 3], [800, i * 30 + 3]])); } const t = performance.now(), u = straten(veel, wegen); assert.equal(u.rest.length, 0); assert.ok(performance.now() - t < 4000, 'vlot: ' + (performance.now() - t));
});
