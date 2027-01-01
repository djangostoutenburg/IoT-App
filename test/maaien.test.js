import test from 'node:test';
import assert from 'node:assert/strict';
import { bekijkBeurt, heelKlaar } from '../shared/beurt.js';
import { GENOEG, afstandTot, banen, maaibaar, maaivakken, veld } from '../shared/maaien.js';
import { heeftCode } from '../shared/types.js';
import { vakkenVan, vormVan } from '../shared/vorm.js';

const mx = 111195 * Math.cos(52.37 * Math.PI / 180), P = (x, y) => [52.37 + y / 111195, 5.2 + x / mx], ring = l => l.map(([x, y]) => P(x, y).reverse());
const vorm = vormVan({ type: 'Polygon', coordinates: [ring([[0, 0], [60, 0], [60, 40], [0, 40], [0, 0]]), ring([[20, 10], [30, 10], [30, 20], [20, 20], [20, 10]])] }); // met een vijver erin
/** Maait banen van 1,5 meter. fout(t) is hoe ver de gps ernaast zit. */
function maai(v, tot, fout = () => [0, 0]) { let vorig = null, t = 0; for (let y = .75, i = 0; y < 40 * tot; y += 1.5, i++) for (let s = 0; s <= 60; s += 1.5) { const [a, b] = fout(t++), p = P((i % 2 ? 60 - s : s) + a, y + b); if (vorig) v.rijd(vorig, p, 1.5); vorig = p; } return v.deel; }

test('maaien: oppervlak en gemaaid deel kloppen, een gat telt niet mee', () => {
  const v = veld(vorm); assert.ok(Math.abs(v.m2 - 2300) < 40, `${v.m2}`); assert.equal(v.binnen(P(25, 15)), false); assert.equal(v.binnen(P(5, 5)), true); assert.equal(v.binnen(P(-5, 5)), false);
  assert.ok(Math.abs(maai(v, .5) - .48) < .03, `${v.deel}`); const half = v.deel;
  v.rijd(P(0, .75), P(60, .75), 1.5); assert.equal(v.deel, half, 'dubbel rijden telt één keer');
  const w = veld(vorm); assert.equal(w.laad(v.bewaar()), true); assert.equal(w.deel, half); assert.equal(w.laad('12:3 4'), false); assert.equal(w.deel, half);
  assert.ok(maai(w, 1) > .97); w.leeg(); assert.equal(w.deel, 0);
});
test('maaien: met een gps die langzaam wegloopt haalt een helemaal gemaaid veld de grens', () => {
  const d = maai(veld(vorm), 1, t => [1.5 * Math.sin(t / 90), 1.8 * Math.sin(t / 140)]); console.log('gps loopt weg:', d.toFixed(2)); assert.ok(d > GENOEG, `${d}`);
  let x = 0, y = 0, r = 7; const toeval = () => (r = r * 16807 % 2147483647) / 2147483647 - .5, e = maai(veld(vorm), 1, () => [x = x * .95 + toeval() * 1.2, y = y * .95 + toeval() * 1.2]); console.log('gps springt:', e.toFixed(2)); assert.ok(e > .65, `${e}`);
});
test('maaien: alleen gras met een vlak', () => {
  assert.equal(maaibaar({ type: 'gras', config: { vorm } }), true); assert.equal(maaibaar({ type: 'gras', config: {} }), false); assert.equal(maaibaar({ type: 'gras', config: { vorm, taak: 'geen' } }), false); assert.equal(maaibaar({ type: 'vijver', config: { vorm } }), false);
});
test('maaien: elk vak telt apart, en het veld is zo oud als het vak dat het langst wacht', () => {
  const vv = x => vormVan({ type: 'Polygon', coordinates: [ring([[x, 0], [x + 30, 0], [x + 30, 20], [x, 20], [x, 0]])] }), drie = [vv(0), vv(50), vv(100)].join('!'), D = 864e5, nu = Date.now(), l = vakkenVan(drie); assert.equal(l.length, 3); assert.equal(vakkenVan(vv(50))[0].k, l[1].k, 'een vak houdt zijn code');
  const d = { id: 1, type: 'gras', config: { vorm: drie, laatst: nu - 20 * D } }, zie = b => { const r = bekijkBeurt(d, { bezoeken: b }, nu); return { ...r, v: maaivakken({ ...d, ...r.d }, nu) }; };
  const een = zie([{ ts: nu - 1000, by: 'Sam', vak: l[1].k }]); assert.deepEqual(een.v.map(v => v.stand), ['crit', 'fris', 'crit']); assert.equal(een.v[1].by, 'Sam'); assert.equal(een.alerts.length, 1, 'het veld is nog niet klaar');
  const alles = zie(l.map((v, i) => ({ ts: nu - i * 6e4, by: 'Mo', vak: v.k, heel: i === 0 }))); assert.equal(alles.alerts.length, 0); assert.equal(alles.d.beurt.vorige, nu - 12e4);
  assert.deepEqual(zie([{ ts: nu - 5, by: 'Bo' }]).v.map(v => [v.stand, v.by]), Array(3).fill(['fris', 'Bo']), 'in één keer gemaaid gemeld'); assert.deepEqual([{ vak: 'a' }, { vak: 'a', heel: 1 }, {}, { kijk: 1 }].map(heelKlaar), [false, true, true, false]);
});
test('een grasveld krijgt geen QR-code of NFC-tag, de rest wel', () => { assert.equal(heeftCode('gras'), false); assert.equal(heeftCode('haag'), true); assert.equal(heeftCode('bin'), true); assert.equal(heeftCode('bestaatniet'), false); });

test('maaien: afstand tot de rand, en banen die bijna alles raken en netjes op elkaar volgen', () => {
  const a = afstandTot(vorm); assert.equal(a(P(5, 5)).m, 0); assert.ok(Math.abs(a(P(25, 15)).m - 5) < .1, 'in de vijver'); const b = a(P(70, 20)); assert.ok(Math.abs(b.m - 10) < .1 && Math.abs(b.punt[1] - P(60, 20)[1]) < 1e-6);
  const l = banen(vorm, 1.5, P(0, 0)), v = veld(vorm); let sprong = 0, vorig = null; for (const [p, q] of l) { v.rijd(p, q, 1.5); if (vorig) { const d = Math.hypot((p[0] - vorig[0]) * 111195, (p[1] - vorig[1]) * mx); if (d > 4) sprong++; } vorig = q; }
  assert.ok(v.deel > .93, `${v.deel}`); assert.ok(l.length >= 27 && l.length < 45, `${l.length}`); assert.ok(sprong < 4, `${sprong} keer ver rijden`); for (const [p, q] of l) for (const t of [0, .25, .5, .75, 1]) assert.equal(a([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]).m, 0, 'nooit door de vijver');
});
