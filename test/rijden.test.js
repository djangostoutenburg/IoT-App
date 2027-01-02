import test from 'node:test';
import assert from 'node:assert/strict';
import { baan, bestuurder, hoogtemeter, kijkhoogte, rijder } from '../shared/rijden.js';
import { meter, strak } from '../shared/weg.js';

// Eerst 700 meter naar het noorden, dan rechtsaf.
const weg = baan([[5.2, 52.3], [5.2, 52.303], [5.2, 52.3063], [5.21, 52.3063]]);
/** Rijdt met een meting per seconde en zestig beelden per seconde. meting(i) mag de meting aanpassen. */
function rit(r, sec, v, meting = f => f, begin = 0) {
  const uit = [];
  for (let b = 0; b < sec * 60; b++) { const t = begin * 1000 + b * 1000 / 60; if (b % 60 === 0) { const s = v * t / 1000; r.fix(meting({ s, plek: weg.plek(s), v, koers: weg.koers(s), t }, b / 60)); } uit.push({ t, ...r.stap(t) }); }
  return uit;
}
const passen = l => l.slice(1).map((x, i) => meter(l[i].plek, x.plek));

test('rijden: gelijkmatig tussen de metingen, ook als die ruis hebben', () => {
  const r = rijder(); r.route(weg); const l = rit(r, 30, 14, (f, i) => ({ ...f, s: f.s + [0, 4, -3, 2, -4][i % 5], v: 14 + [0, .6, -.5][i % 3] })).slice(180), p = passen(l);
  assert.ok(Math.min(...p) > 14 / 60 * .5 && Math.max(...p) < 14 / 60 * 1.6, `stapjes ${Math.min(...p)} tot ${Math.max(...p)}`);
  assert.ok(l.every(x => Math.abs(x.s - 14 * x.t / 1000) < 7)); // nooit ver achter of voor
  assert.ok(l.every((x, i) => !i || x.s >= l[i - 1].s));
});
test('rijden: draait rustig door de bocht', () => {
  const r = rijder(); r.route(weg); const l = rit(r, 60, 14), d = l.slice(1).map((x, i) => Math.abs(x.koers - l[i].koers));
  assert.ok(Math.abs(l[60].koers) < 1); assert.ok(Math.abs(l.at(-1).koers - 90) < 1); assert.ok(Math.max(...d) < 3, `${Math.max(...d)}`);
});
test('rijden: van de route af en terug zonder sprong, stil is stil, en zonder snelheid van het toestel', () => {
  const r = rijder(); r.route(weg); rit(r, 5, 14);
  const los = rit(r, 6, 14, f => ({ ...f, s: null, plek: [f.plek[0] + .0004, f.plek[1]], koers: 0 }), 5), terug = rit(r, 5, 14, undefined, 11);
  assert.ok(los.every(x => x.s === null)); assert.ok(Math.max(...passen([...los, ...terug])) < 2.2, `${Math.max(...passen([...los, ...terug]))}`);
  const s = rijder(); s.route(weg); const stil = passen(rit(s, 10, 0, (f, i) => ({ ...f, s: 100 + i % 2 * 1.5, v: 0 }))); assert.ok(Math.max(...stil) < .01);
  const z = rijder(); z.route(weg); const l = rit(z, 20, 10, f => ({ ...f, v: null })); assert.ok(Math.abs(l.at(-1).v - 10) < .5); assert.ok(Math.abs(l.at(-1).s - 200) < 5);
});
test('rijden: zoomt in bij een bocht en uit op de snelweg', () => {
  assert.equal(kijkhoogte('auto', 28, undefined, 16), 15); assert.equal(kijkhoogte('auto', 8), 17); assert.equal(kijkhoogte('auto', 13), 16); assert.equal(kijkhoogte('auto', 13, 50, 16), 17);
  assert.deepEqual([kijkhoogte('auto', 10.5, undefined, 17), kijkhoogte('auto', 10.5, undefined, 16)], [17, 16], 'springt niet heen en weer');
});

test('elk voertuig zoomt met zijn eigen snelheid', () => {
  const l = (wat, ...kmu) => kmu.map(k => kijkhoogte(wat, k / 3.6));
  assert.deepEqual(l('auto', 0, 30, 60, 100), [18, 17, 16, 15]); assert.deepEqual(l('veeg', 0, 8, 20, 40), [19.7, 19.25, 18.6, 18]); assert.deepEqual(l('maai', 0, 4, 11, 16, 25, 40), [20.7, 20.1, 20.1, 19.4, 18.7, 18]); assert.deepEqual(l('maaiweg', 0, 15, 25), [18.8, 18.3, 17.7]);
  for (const wat of ['auto', 'veeg', 'maai', 'maaiweg']) { let z = 99; for (let k = 0; k < 120; k++) { const y = kijkhoogte(wat, k / 3.6, undefined, z); assert.ok(y <= z); z = y; } }
  const h = hoogtemeter(); let t = 0; const rij = (kmu, sec) => { let z; for (const eind = t + sec * 1000; t < eind; t += 16) z = h('maai', kmu / 3.6, t); return z; };
  assert.equal(rij(0, 3), 20.7); assert.equal(rij(8, 4), 20.1); assert.equal(rij(0, .3), 20.1, 'een hapering telt niet'); assert.equal(rij(8, 2), 20.1); assert.equal(rij(30, 6), 18); assert.equal(rij(0, 8), 20.7);
});

test('de auto in de demo: remt voor de bocht, springt niet en komt aan', () => {
  const b = bestuurder(weg.punten), l = [b.nu()]; for (let i = 0; i < 4000 && !l.at(-1).klaar; i++) l.push(b.stap(.1));
  assert.ok(l.at(-1).klaar); assert.ok(l.length / 10 < 200, `${l.length / 10} seconden`); assert.ok(Math.max(...l.map(x => x.v)) <= 12.5); assert.ok(Math.max(...passen(l)) < 1.4);
  const hoek = l.reduce((a, x) => Math.abs(x.s - weg.op[2]) < Math.abs(a.s - weg.op[2]) ? x : a); assert.ok(hoek.v < 6, `door de bocht met ${hoek.v}`);
  const c = bestuurder(weg.punten); c.vooruit(); assert.ok(Math.abs(c.nu().s - (weg.lang - 130)) < 1);
});

test('strakke lijn: knikjes eruit, hoek rond, dicht bij de weg en aanwijzingen op hun plek', () => {
  const m = (x, y) => [5.2 + x / 111195 / Math.cos(52.3 * Math.PI / 180), 52.3 + y / 111195], p = [m(0, 0), m(1, 100), m(0, 200), m(0, 300), m(200, 300)], oud = baan(p), r = strak({ punten: p, meters: oud.lang, stappen: [{ op: 0 }, { op: oud.op[3] }, { op: oud.lang }] }), b = baan(r.punten);
  assert.ok(Math.abs(b.lang - r.meters) < .1 && r.meters < oud.lang); assert.equal(r.stappen[0].op, 0); assert.ok(Math.abs(r.stappen[2].op - r.meters) < .01); assert.ok(meter(b.plek(r.stappen[1].op), p[3]) < 8);
  assert.ok(!r.punten.some(q => meter(q, p[1]) < .5)); const k = r.punten.slice(1).map((q, i) => Math.atan2((q[0] - r.punten[i][0]) * .61, q[1] - r.punten[i][1]) * 180 / Math.PI); assert.ok(Math.max(...k.slice(1).map((x, i) => Math.abs(x - k[i]))) < 20);
  assert.deepEqual([r.punten[0], r.punten.at(-1)], [p[0], p[4]]); const terug = strak({ punten: [m(0, 0), m(0, 50), m(0, 0)], meters: 100, stappen: [] }); assert.ok(Math.abs(terug.meters - 100) < 1);
});
