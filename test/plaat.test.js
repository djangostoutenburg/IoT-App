import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { bambu, instellingen, past, PLATEN, plekken, PRINTERS } from '../public/bambu.js';
import { MAAT, plaatje, schuif, stl } from '../public/plaat3d.js';

const rijen = (h, b, f) => Array.from({ length: h }, (_, r) => Array.from({ length: b }, (_, k) => +f(r, k))), tekst = ([, b, h]) => rijen(Math.round(h / .2), Math.round(b / .2), (r, k) => (k >> 2) % 3 > 0 && r > 5);
const qr = rijen(29, 29, (r, k) => (Math.imul(r * 29 + k + 7, 2654435761) >>> 13) & 1), boven = tekst(MAAT.boven), onder = tekst(MAAT.onder), som = m => m.flat().reduce((a, b) => a + b, 0);
/** Een model is dicht als elke rand precies twee driehoeken heeft, in tegengestelde richting. Geeft de inhoud in mm³. */
function dicht({ p, d }) {
  const e = new Set(); let v = 0;
  for (const [a, b, c] of d) { for (const s of [`${a}>${b}`, `${b}>${c}`, `${c}>${a}`]) { assert.ok(!e.has(s), 'dubbele rand'); e.add(s); } const [i, j, k] = [p[a], p[b], p[c]]; v += (i[0] * (j[1] * k[2] - j[2] * k[1]) - i[1] * (j[0] * k[2] - j[2] * k[0]) + i[2] * (j[0] * k[1] - j[1] * k[0])) / 6; }
  for (const s of e) assert.ok(e.has(s.split('>').reverse().join('>')), 'open rand'); return v;
}
test('het 3D-plaatje is dicht, heeft de goede maten en een holte voor de tag', () => {
  const [klein, groot] = [25, 30].map(tag => plaatje({ qr, boven, onder, tag })), cirkel = (r, n = 72) => n / 2 * r * r * Math.sin(2 * Math.PI / n), uiterst = (m, i) => { const l = m.p.map(p => p[i]); return [Math.min(...l), Math.max(...l)]; };
  assert.ok(Math.abs(dicht(klein.wit) - dicht(groot.wit) - MAAT.holte * (cirkel(15.5) - cirkel(13))) < 1, 'de holte groeit mee met de tag');
  const leeg = plaatje({ qr, boven: boven.map(r => r.map(() => 0)), onder }); assert.ok(Math.abs(dicht(leeg.zwart) - dicht(klein.zwart) - MAAT.zwart * som(boven) * MAAT.letter ** 2) < .5, 'de letters zijn uitgespaard');
  assert.deepEqual([uiterst(klein.wit, 0), uiterst(klein.wit, 1), uiterst(klein.wit, 2), uiterst(klein.zwart, 2)], [[0, MAAT.b], [0, MAAT.h], [0, 3], [3, 3.6]]); assert.deepEqual([klein.stop, klein.wissel], [2.2, 3]);
});
test('de STL klopt en is dicht', async () => { // een STL heeft geen nummers voor de punten: ook dan moet elke rand kloppen
  const x = plaatje({ qr, boven, onder }), s = new DataView(await stl(x.wit, x.zwart).arrayBuffer()), n = s.getUint32(80, true), rand = new Map(), plek = (t, k) => [0, 4, 8].map(o => s.getFloat32(84 + t * 50 + 12 + k * 12 + o, true)).join(); assert.equal(s.byteLength, 84 + 50 * n); assert.equal(n, x.wit.d.length + x.zwart.d.length);
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const a = plek(t, k), c = plek(t, (k + 1) % 3); assert.notEqual(a, c); rand.set(`${a}>${c}`, (rand.get(`${a}>${c}`) ?? 0) + 1); }
  for (const [r, k] of rand) assert.equal(rand.get(r.split('>').reverse().join('>')), k);
});
/** Pakt een zip uit via de lijst achterin, zoals een printprogramma dat doet. */
async function uitpakken(blob) {
  const b = Buffer.from(await blob.arrayBuffer()), uit = {}; let i = b.readUInt32LE(b.length - 6);
  while (b.readUInt32LE(i) === 0x02014b50) { const n = b.readUInt16LE(i + 28), plek = b.readUInt32LE(i + 42), d = b.subarray(plek + 30 + n, plek + 30 + n + b.readUInt32LE(i + 20)), t = b.readUInt16LE(i + 10) ? inflateRawSync(d) : d; assert.equal(t.length, b.readUInt32LE(i + 24)); uit[b.toString('utf8', i + 46, i + 46 + n)] = t.toString(); i += 46 + n; }
  return uit;
}
test('het Bambu-project heeft twee kleuren en stopt voor de tag', async () => {
  const p = plaatje({ qr, boven, onder }), pauzes = z => [...z['Metadata/custom_gcode_per_layer.xml'].matchAll(/top_z="([\d.]+)" type="1"/g)].map(m => m[1]), kleuren = z => [...z['Metadata/model_settings.config'].matchAll(/<part.*?key="extruder" value="(\d)"/g)].map(m => m[1]);
  const met = await uitpakken(await bambu([p], { printer: 'a1', stof: 'petg', ams: true })), zonder = await uitpakken(await bambu([p], { printer: 'x1c', stof: 'asa', ams: false }));
  assert.deepEqual([pauzes(met), kleuren(met), pauzes(zonder), kleuren(zonder)], [['2.4'], ['1', '2'], ['2.4', '3.2'], ['1', '1']]);
  assert.equal(met['3D/3dmodel.model'].match(/<triangle /g).length, p.wit.d.length + p.zwart.d.length); assert.match(met['3D/3dmodel.model'], /BambuStudio-/);
  for (const k in PRINTERS) for (const stof of ['petg', 'pla', 'asa']) for (const ams of [true, false]) { if (!PRINTERS[k][stof]) { assert.throws(() => instellingen(k, stof, ams)); continue; } const i = instellingen(k, stof, ams), n = ams ? 2 : 1; for (const v of ['filament_settings_id', 'filament_colour', 'filament_self_index', 'filament_extruder_variant', 'filament_map']) assert.equal(i[v].length, n); assert.equal(i.different_settings_to_system.length, n + 2); assert.equal(i.flush_volumes_matrix.length, n * n); }
});
test('meer plaatjes passen op één printplaat zonder elkaar te raken', async () => {
  for (const k in PRINTERS) for (let n = 1; n <= past(k); n++) { const l = plekken(k, n), { bed, toren } = PRINTERS[k]; assert.equal(l.length, n); for (const [i, [a, c]] of l.entries()) { assert.ok(a >= 4 && c >= 4 && a + MAAT.b <= bed[0] - 4 && (n === 1 || c + MAAT.h <= toren[1] - 3)); for (const [d, e] of l.slice(i + 1)) assert.ok(Math.abs(a - d) >= MAAT.b + 3.9 || Math.abs(c - e) >= MAAT.h + 3.9); } }
  assert.deepEqual([past('a1mini'), past('p1s'), past('h2s')], [6, 12, 24]); assert.throws(() => plekken('a1mini', 7));
  const p = plaatje({ qr, boven, onder }), z = await uitpakken(await bambu([{ ...p, naam: 'Bak "1" <&>' }, { ...p, naam: 'Boom' }], { printer: 'a1mini', stof: 'petg', ams: true })); assert.equal(z['3D/3dmodel.model'].match(/<item /g).length, 2); assert.equal(new Set(z['3D/3dmodel.model'].match(/<object id="\d+"/g)).size, 6); assert.ok(z['Metadata/model_settings.config'].includes('Bak &#34;1&#34; &#60;&#38;&#62;'));
});
test('meer plaatjes gaan samen in één STL', async () => {
  const p = plaatje({ qr, boven, onder });
  for (const k in PLATEN) { const l = plekken(k, past(k)), bed = PLATEN[k].bed; for (const [i, [a, c]] of l.entries()) { assert.ok(a >= 3 && c >= 3 && a + MAAT.b <= bed[0] - 3 && c + MAAT.h <= bed[1] - 3); for (const [d, e] of l.slice(i + 1)) assert.ok(Math.abs(a - d) >= MAAT.b + 3.9 || Math.abs(c - e) >= MAAT.h + 3.9); } }
  const l = plekken('klein', 6), s = new DataView(await stl(...l.flatMap(w => [schuif(p.wit, w), schuif(p.zwart, w)])).arrayBuffer()), n = s.getUint32(80, true); assert.equal(n, 6 * (p.wit.d.length + p.zwart.d.length)); assert.equal(s.byteLength, 84 + 50 * n);
});
