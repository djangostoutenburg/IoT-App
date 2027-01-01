import test from 'node:test';
import assert from 'node:assert/strict';
import { borstel, stoeplijnen } from '../public/stoeplijn.js';
import { WEG } from '../public/rijvlak.js';
const blok = (x0, y0, x1, y1) => ({ k: WEG, stof: '', hoog: 0, ringen: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]], doos: [x0, y0, x1, y1] }), stukken = u => { const l = []; let i = 0; for (const e of u.eind) { const r = []; for (; i < e; i++) r.push([u.p[i * 2], u.p[i * 2 + 1], u.o[i], u.kant[i], u.s[i]]); l.push(r); } return l; };

test('langs een rechte straat loopt links en rechts één ononderbroken lijn, even ver van de stoep', () => {
  const l = stukken(stoeplijnen([0, 0, 100, 40], [blok(-20, 17, 120, 23)], [], [{ p: [[-20, 20], [120, 20]], b: 6, twee: true }])); assert.equal(l.length, 2);
  for (const r of l) { assert.ok(r.length > 90); const k = r[0][3]; for (const [, y, , kant] of r) { assert.equal(kant, k); assert.ok(Math.abs(y - (k > 0 ? 18.15 : 21.85)) < .25, 'y ' + y); } assert.equal(Math.sign(r.at(-1)[0] - r[0][0]), k, 'de stoep ligt rechts van de rijrichting'); }
});
test('de lijn gaat de hoek om zonder onderbreking, knik of sprong', () => {
  const l = stukken(stoeplijnen([0, 0, 100, 100], [blok(-5, 47, 53, 53), blok(47, -5, 53, 53)], [], [{ p: [[-5, 50], [50, 50]], b: 6, twee: true }, { p: [[50, 50], [50, -5]], b: 6, twee: true }])); assert.equal(l.length, 2);
  for (const r of l) { assert.deepEqual([...new Set(r.map(q => q[2]))].sort(), [0, 1]); for (let i = 2; i < r.length; i++) { const [a, b, c] = [r[i - 2], r[i - 1], r[i]], u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]], d = Math.hypot(...v); assert.ok(d > .5 && d < 1.3, 'stap ' + d); assert.ok((u[0] * v[0] + u[1] * v[1]) / d / Math.hypot(...u) > .8, 'knik'); } }
});
test('bij een middenberm hoort elke rand bij de richting waarin je hem rechts van je hebt', () => {
  const v = [blok(-20, 10, 120, 15), blok(-20, 18, 120, 23), blok(-20, 10, 2, 23), blok(98, 10, 120, 23)], l = stukken(stoeplijnen([0, 0, 100, 40], v, [], [{ p: [[-20, 12.5], [120, 12.5]], b: 5, twee: true }])).flat().filter(q => q[0] > 20 && q[0] < 80 && q[1] < 15);
  assert.ok(l.length > 100); for (const [, y, , kant] of l) assert.equal(kant, y < 12.5 ? 1 : -1, 'y ' + y);
});
test('naast een fietspad uit de route krijgt de rijbaan geen lijn', () => {
  const pad = blok(-20, 20, 120, 23), l = stukken(stoeplijnen([0, 0, 100, 40], [blok(-20, 10, 120, 16)], [pad.ringen], [{ p: [[-20, 21.5], [120, 21.5]], b: 3, twee: true }], .6)); assert.equal(l.length, 2); for (const [, y] of l.flat()) assert.ok(y > 20.3 && y < 22.7, 'y ' + y);
});
test('alleen de goot rechts van de wagen wordt schoon, en nooit voor hem uit', () => {
  const u = stoeplijnen([0, 0, 100, 40], [blok(-20, 17, 120, 21)], [], [{ p: [[-20, 19], [120, 19]], b: 4, twee: true }], .6), l = stukken(u).flatMap((r, g) => r.map(([x, y, , kant]) => ({ x, y, kant, g, schoon: 0, dx: Math.sign(r.at(-1)[0] - r[0][0]), dy: 0 }))); let w = null;
  for (let x = 0; x < 70; x += 2) { w = borstel(l, [x, 18.5], [x + 2, 18.5], 4, 1, w); assert.ok(l.every(q => !q.schoon || q.x <= x + 2), 'voor de wagen uit bij ' + x); assert.ok(w.n <= 4, 'sprong'); }
  for (const q of l) if (q.x > 5 && q.x < 95) assert.equal(!!q.schoon, q.y < 19 && q.x <= 70, 'x ' + q.x + ' y ' + q.y);
  w = null; for (let x = 70; x > 40; x -= 2) w = borstel(l, [x, 19.5], [x - 2, 19.5], 4, 1, w); // terug over de andere kant: ook die wordt pas groen waar hij is geweest
  for (const q of l) if (q.y > 19 && (q.x < 39 || q.x > 71)) assert.equal(q.schoon, 0, 'te vroeg bij x ' + q.x);
});
test('een zijstraat die niet in de route zit, krijgt geen lijn', () => {
  const l = stukken(stoeplijnen([0, 0, 100, 100], [blok(-5, 47, 105, 53), blok(47, 50, 53, 105)], [], [{ p: [[-5, 50], [105, 50]], b: 6, twee: true }])); assert.ok(l.length === 3); for (const r of l) for (const [, y] of r) assert.ok(y < 56.5, 'y ' + y);
});
