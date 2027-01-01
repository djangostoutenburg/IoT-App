import test from 'node:test';
import assert from 'node:assert/strict';
import { SCHUIN, diep, plat, straal } from '../public/kantel.js';
/** Zoals de browser het doet: perspective() rotateX(). */
const scherm = (x, v, a, P) => { const r = a * Math.PI / 180, k = P / (P + v * Math.sin(r)); return [x * k, v * Math.cos(r) * k]; };
test('een tik op de schuine kaart komt op de goede plek uit', () => {
  for (const [x, y] of [[0, 0], [120, 300], [-180, 400], [60, -150]]) { const P = diep(844), [u, v] = plat(x, y, SCHUIN, P), [a, b] = scherm(u, v, SCHUIN, P); assert.ok(Math.abs(a - x) < .01 && Math.abs(b - y) < .01); }
});
test('de kaart vult het hele scherm en past op een telefoon', () => {
  for (const [cx, cy, W, H] of [[195, 480, 390, 844], [890, 640, 1400, 860]]) { const r = straal(cx, cy, W, H), P = diep(H); for (const [x, y] of [[-cx, cy * .45], [W - cx, cy * .88], [-cx, cy - H], [W - cx, cy - H]]) assert.ok(Math.hypot(...plat(x, y, SCHUIN, P)) <= r); if (W < 500) assert.ok((2 * r * 1.12 * 2) ** 2 < 16.7e6, 'tekenvlak ' + r); }
});
