import test from 'node:test';
import assert from 'node:assert/strict';
import { spoorLijnen, volger } from '../shared/spoor.js';
import { veegrit } from '../shared/veegrit.js';

const y0 = 52.03, x0 = 5.08, kx = Math.cos(y0 * Math.PI / 180) * 111195, p = (x, y) => [y0 + y / 111195, x0 + x / kx], ver = (a, b) => Math.hypot((a[1] - b[1]) * kx, (a[0] - b[0]) * 111195), m = { hoe: 'goot', breed: 2, kmu: 8 };
const straat = (i, ...l) => { const q = { i, s: 'w', b: 6, l: 200 }; return { lijn: l.map(a => p(...a)), q: [q], straat: [q], naam: '' }; };
// Twee straten op een kruising, en een derde die je alleen over een gewone weg bereikt.
const lijnen = [straat(0, [0, 0], [200, 0]), straat(1, [100, 0], [100, 150]), straat(2, [500, 0], [500, 200])], wegen = [{ baan: 'RB', klas: 6, pts: [p(200, 0), p(500, 0)].map(([a, b]) => [b, a]) }];

test('het voorbeeld is één doorlopende rit en alles wordt schoon', () => {
  const v = volger(lijnen, m), { punten, over, los } = veegrit(lijnen, wegen, m, v); assert.equal(over, 0); let deel = 0;
  punten.forEach((q, i) => { if (i) { assert.ok(ver(q, punten[i - 1]) < 2.5, 'sprong'); assert.ok(q[2] > punten[i - 1][2], 'tijd'); } v.punt(...q); assert.ok(v.deel() >= deel - 1e-9); deel = v.deel(); });
  assert.ok(deel > .95, 'schoon ' + deel); assert.ok(los > 250 && los < 800, 'ertussen over de weg ' + los);
  assert.ok(spoorLijnen(v.spoor, m).some(l => l.hard), 'de weg ertussen telt als rijden');
});
test('hij veegt rechts, en komt over de andere kant terug', () => {
  const v = volger([lijnen[0]], m), { punten } = veegrit([lijnen[0]], [], m, v), y = punten.filter(q => q[3] === 1 && ver(q, p(100, 0)) < 20).map(q => (q[0] - y0) * 111195); assert.ok(y.some(a => a < -.8) && y.some(a => a > .8)); assert.ok(punten.some(q => q[3] === 2), 'omkeren');
});
test('na een pauze gaat hij verder waar hij was', () => {
  const v = volger(lijnen, m), een = veegrit(lijnen, wegen, m, v).punten.slice(0, 130); for (const q of een) v.punt(...q); const a = v.spoor.at(-1), b = v.spoor.at(-2), twee = veegrit(lijnen, wegen, m, v, a.slice(0, 2), b.slice(0, 2)).punten;
  assert.ok(ver(twee[0], a) < 4, 'zelfde plek'); const r = (u, w) => [(w[1] - u[1]) * kx, (w[0] - u[0]) * 111195], [[c, d], [e, f]] = [r(b, a), r(twee[0], twee[8])]; assert.ok(c * e + d * f > 0, 'zelfde richting'); for (const q of twee) v.punt(q[0], q[1], een.at(-1)[2] + 2 + q[2]); assert.ok(v.deel() > .95);
});
