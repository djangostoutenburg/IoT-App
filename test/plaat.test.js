import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAAT, drieMf, plaatje } from '../public/plaat3d.js';

const rijen = (h, b, f) => Array.from({ length: h }, (_, r) => Array.from({ length: b }, (_, k) => +f(r, k)));
const qr = rijen(33, 33, (r, k) => (Math.imul(r * 33 + k + 7, 2654435761) >>> 13) & 1), tekst = ([, b, h]) => rijen(Math.round(h / .2), Math.round(b / .2), (r, k) => (k >> 2) % 3 > 0 && r > 5), boven = tekst(MAAT.boven), onder = tekst(MAAT.onder);
/** Een model is dicht als elke rand precies twee driehoeken heeft, in tegengestelde richting. Geeft de inhoud in mm³. */
function dicht({ p, d }) {
  const e = new Set(); let v = 0;
  for (const [a, b, c] of d) { for (const s of [`${a}>${b}`, `${b}>${c}`, `${c}>${a}`]) { assert.ok(!e.has(s), 'dubbele rand'); e.add(s); } const [i, j, k] = [p[a], p[b], p[c]]; v += (i[0] * (j[1] * k[2] - j[2] * k[1]) - i[1] * (j[0] * k[2] - j[2] * k[0]) + i[2] * (j[0] * k[1] - j[1] * k[0])) / 6; }
  for (const s of e) assert.ok(e.has(s.split('>').reverse().join('>')), 'open rand'); return v;
}
test('het 3D-plaatje is dicht, heeft de goede maten en een holte voor de tag', () => {
  for (const vlak of [true, false]) {
    const [klein, groot] = [25, 30].map(tag => plaatje({ qr, boven, onder, vlak, tag })), z = klein.wit.p.map(p => p[2]), x = klein.wit.p.map(p => p[0]);
    const v = dicht(klein.wit) - dicht(groot.wit), cirkel = (r, n = 72) => n / 2 * r * r * Math.sin(2 * Math.PI / n); assert.ok(Math.abs(v - MAAT.holte * (cirkel(15.5) - cirkel(13))) < 1, 'de holte groeit mee met de tag');
    const zwart = dicht(klein.zwart), vol = m => m.flat().reduce((a, b) => a + b, 0), leeg = plaatje({ qr, boven: boven.map(r => r.map(() => 0)), onder, vlak, tag: 25 }); // zonder tekst is er precies die letters meer zwart
    assert.ok(Math.abs(dicht(leeg.zwart) - zwart - (vlak ? MAAT.zwart : MAAT.bobbel) * vol(boven) * MAAT.letter ** 2) < .5);
    assert.deepEqual([Math.min(...z), Math.max(...z), Math.min(...x), Math.max(...x)], [0, MAAT.dik, 0, MAAT.b]); assert.equal(klein.stop, 2.4); assert.equal(klein.wissel, vlak ? null : MAAT.dik);
  }
});
test('het printbestand is een geldige zip', async () => { const b = new Uint8Array(await (await drieMf(plaatje({ qr, boven, onder }))).arrayBuffer()); assert.deepEqual([...b.slice(0, 4)], [80, 75, 3, 4]); assert.equal(new DataView(b.buffer).getUint16(b.length - 12, true), 3); const c = await drieMf(plaatje({ qr, boven, onder }), true); assert.equal(new DataView(await c.arrayBuffer()).getUint16(c.size - 12, true), 4, 'met de delen voor PrusaSlicer'); });
