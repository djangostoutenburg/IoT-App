import test from 'node:test';
import assert from 'node:assert/strict';
import { AUTOS, FIETSERS, SPEELDUUR, autoPlek, karretjeOp } from '../public/film.js';

test('in de film rijdt niets door elkaar heen', () => {
  const vak = (o, T) => { const [x, y] = autoPlek(o, T); return o[0] === 'x' ? [x, y, x + 4.2, y + 1.8] : [x, y, x + 1.8, y + 4.2]; }, raak = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  for (let T = 0; T < 240; T += .05) {
    const a = AUTOS.map(o => vak(o, T)); a.forEach((p, i) => a.slice(i + 1).forEach((q, j) => assert.ok(!raak(p, q), `auto ${i} en ${i + 1 + j} op ${T.toFixed(1)}`)));
    const [x, y] = karretjeOp(Math.min(T, SPEELDUUR)), kar = [x - 1.4, y - 2.6, x + 1.4, y + 2.6]; a.forEach((p, i) => assert.ok(!raak(p, kar), `auto ${i} en het karretje op ${T.toFixed(1)}`));
    FIETSERS.forEach(([baan, vast, begin, v], i) => { const u = baan === 'x' ? -105 + (((begin + v * T + 105) % 215) + 215) % 215 : begin + v * T, f = baan === 'x' ? [u - .9, vast - .3, u + .9, vast + .3] : [vast - .3, u - .9, vast + .3, u + .9]; assert.ok(!raak(f, kar), `fietser ${i} en het karretje op ${T.toFixed(1)}`); a.forEach((p, j) => assert.ok(!raak(f, p), `fietser ${i} en auto ${j} op ${T.toFixed(1)}`)); });
  }
});
