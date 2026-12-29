import test from 'node:test';
import assert from 'node:assert/strict';
import { DICHTBIJ, VER, bladeren, hoortBij, schaal, trossen, wx, wy } from '../shared/trossen.js';

let zaad = 7; const kans = () => (zaad = zaad * 16807 % 2147483647) / 2147483647;
const maak = n => Array.from({ length: n }, (_, i) => ({ id: i + 1, type: ['bin', 'tree', 'bank'][i % 3], status: ['ok', 'ok', 'ok', 'crit', 'warn'][i % 5], lat: 52 + kans() * .1, lng: 5 + kans() * .15 }));

test('op elke zoom zit elke asset precies één keer in beeld, met de juiste stand', () => {
  const l = maak(3000), b = trossen(l);
  for (let z = VER; z <= DICHTBIJ; z++) {
    const ids = b[z].k.flatMap(t => bladeren(t)).map(d => d.id); assert.equal(ids.length, 3000); assert.equal(new Set(ids).size, 3000);
    assert.equal(b[z].k.reduce((s, t) => s + t.n, 0), 3000); assert.equal(b[z].k.reduce((s, t) => s + t.s[0], 0), 600); assert.equal(b[z].k.reduce((s, t) => s + t.s[1], 0), 600);
    if (z > VER) assert.ok(b[z].k.length >= b[z - 1].k.length, 'inzoomen geeft nooit minder bolletjes');
  }
  assert.ok(b[VER].k.length < 10); assert.ok(b[DICHTBIJ].k.length > 2950);
});
test('een tros valt bij de volgende zoom uit elkaar in zijn eigen onderdelen', () => {
  const b = trossen(maak(1200));
  for (let z = VER; z < DICHTBIJ; z++) { const ver = new Set(b[z].k); for (const k of b[z + 1].k) assert.ok(hoortBij(k, ver), 'elk onderdeel komt ergens uit'); for (const t of b[z].k) if (t.kids && t.z === z) assert.ok(t.kids.length > 1 && t.kids.every(k => b[z + 1].k.includes(k) || k.g)); }
});
test('dezelfde plek blijft samen, en 20.000 assets zijn snel uitgerekend', () => {
  const b = trossen([1, 2, 3].map(id => ({ id, type: 'bin', status: 'ok', lat: 52, lng: 5 }))); assert.equal(b[DICHTBIJ].k.length, 1); assert.equal(b[DICHTBIJ].k[0].n, 3); assert.equal(b[DICHTBIJ].k[0].soort, 'bin');
  const l = maak(20000), t = performance.now(); trossen(l); assert.ok(performance.now() - t < 3000);
});
test('een groot vlak staat er zelf en gaat pas in een tros als het klein in beeld is', () => {
  const g = 200 / schaal(18), b = trossen([{ id: 1, type: 'gras', status: 'ok', lat: 52, lng: 5 }, { id: 2, type: 'bin', status: 'ok', lat: 52, lng: 5 }], d => d.id === 1 ? g : 0);
  assert.equal(b[18].los.length, 1); assert.equal(b[18].k.length, 1); assert.equal(b[12].los.length, 0); assert.equal(b[12].k[0].n, 2); assert.ok(wx(5) > .5 && wy(52) < .5);
});
