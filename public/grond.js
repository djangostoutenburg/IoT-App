// Bouwt de grond en alles wat erop staat voor het 3D-beeld, uit de BGT (Kadaster, open data). Draait in een eigen werker, zodat het beeld nooit hapert.
// Elk kaartvak wordt één keer gemaakt: vlakken per materiaal, stoepranden, en de plekken van bomen, struiken, lantaarns en bakken.
import earcut from './vendor/earcut.js';
import { meters } from './gebouwen3d.js';
import { stoeplijnen } from './stoeplijn.js';
import { bgtVakken, rooster, velVan, ERF, FIETS, GROEN, HUIS, PARKEER, PLEIN, SPOOR, STOEP, VERHARD, WATER, WEG } from './rijvlak.js';

const R = Math.PI / 180, toeval = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
/** Van welk materiaal is een vlak? */
export function stofVan(v) {
  const open = /^open|stenen|tegels/.test(v.stof), half = /half|grind|puin/.test(v.stof), los = /onverhard|transitie|zand/.test(v.stof);
  if (los && v.k !== WATER && v.k !== HUIS) return 'zand';
  return v.k === WEG ? open ? 'klinker' : 'asfalt' : v.k === FIETS ? open ? 'rooieTegel' : 'rood' : v.k === PARKEER ? 'parkeer' : v.k === PLEIN ? 'plein' : v.k === STOEP ? half ? 'grind' : open ? 'tegel' : 'asfalt' : v.k === SPOOR ? 'grind' : v.k === WATER ? 'water' : v.k === GROEN ? /^open|^gesloten/.test(v.stof) ? 'tegel' : /heester|struik|bosplantsoen|planten|houtwal/.test(v.stof) ? 'aarde' : 'gras' : v.k === VERHARD ? half ? 'grind' : open ? 'plein' : 'asfalt' : v.k === ERF ? half ? 'grind' : 'erf' : null;
}
/** Hoe hoog het ligt, in meters: de weg op nul, stoep en gras een stoeprand hoger, water lager. */
const hoogte = v => (v.k >= WEG && v.k <= PLEIN && v.k !== PLEIN ? v.hoog < 0 ? .13 : 0 : v.k === WATER ? -.45 : v.k === SPOOR ? .02 : v.k === GROEN ? .1 : .115) + Math.max(0, v.hoog) * .012;
const inhoud = r => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
const in_ = (ringen, x, y) => { let uit = false; for (const r of ringen) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) uit = !uit; return uit; };
/** Losse vlakken met hun eigen gaten: een vorm uit de kaart kan er meer dan één hebben. */
function losse(ringen) { const uit = []; let teken = 0; for (const r of ringen) { if (r.length < 3) continue; const s = Math.sign(inhoud(r)); if (!uit.length) teken = s; if (s === teken || !uit.length) uit.push([r]); else uit.at(-1).push(r); } return uit; }

/** Eén kaartvak als getallen die zo naar de videokaart kunnen. */
export function bouw({ l, dingen, doos }) {
  const ruim = [doos[0] - 4, doos[1] - 4, doos[2] + 4, doos[3] + 4], vel = rooster(ruim, l, .25), weg = (x, y) => { const k = vel.op(x, y); return k >= WEG && k <= PARKEER; }, erin = (x, y) => x >= doos[0] && x < doos[2] && y >= doos[1] && y < doos[3], delen = {}, zet = {};
  const bij = (stof, x, z, y, nx = 0, nz = 1, ny = 0) => { const d = delen[stof] ??= { p: [], n: [], i: [] }; d.p.push(x, z, -y); d.n.push(nx, nz, -ny); return d.p.length / 3 - 1; }, ding = (soort, ...w) => { (zet[soort] ??= []).push(...w); };
  const vier = (stof, a, b, za, zb, nx, ny, nz = 0) => { const i = bij(stof, a[0], za, a[1], nx, nz, ny), j = bij(stof, b[0], za, b[1], nx, nz, ny), k = bij(stof, a[0], zb, a[1], nx, nz, ny), m = bij(stof, b[0], zb, b[1], nx, nz, ny); delen[stof].i.push(i, j, k, k, j, m); };
  for (const v of l) {
    const stof = stofVan(v); if (!stof) continue; const z = hoogte(v);
    for (const ringen of losse(v.ringen)) { const plat = ringen.flat(), gaten = []; let n = 0; for (const r of ringen.slice(0, -1)) gaten.push(n += r.length); const begin = plat.map(([x, y]) => bij(stof, x, z, y))[0], i = earcut(plat.flat(), gaten.length ? gaten : undefined), d = delen[stof]; for (let t = 0; t < i.length; t += 3) { const [a, b, c] = [plat[i[t]], plat[i[t + 1]], plat[i[t + 2]]], op = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0; d.i.push(begin + i[t], begin + i[op ? t + 1 : t + 2], begin + i[op ? t + 2 : t + 1]); } }
    // De stoeprand: waar stoep of gras ophoudt en de weg begint. Aan het water een walkant.
    if (z > .05 && v.hoog >= 0 && v.k !== WEG) for (const r of v.ringen) r.forEach((a, i) => { const b = r[(i + 1) % r.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d < .04) return; let nx = (b[1] - a[1]) / d, ny = -(b[0] - a[0]) / d; const n = Math.max(1, Math.ceil(d / 2)), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; if (in_(v.ringen, mx + nx * .04, my + ny * .04)) { nx = -nx; ny = -ny; }
      for (let k = 0; k < n; k++) { const p = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n], q = [a[0] + (b[0] - a[0]) * (k + 1) / n, a[1] + (b[1] - a[1]) * (k + 1) / n], x = (p[0] + q[0]) / 2 + nx * .3, y = (p[1] + q[1]) / 2 + ny * .3, daar = vel.op(x, y); if (weg(x, y) || weg(x + nx * .25, y + ny * .25)) { const B = .3, bin = ([x, y]) => [x - nx * B, y - ny * B], H = z + .008; vier('band', p, q, -.02, H, nx, ny); const [P, Q] = [bin(p), bin(q)], i0 = bij('band', ...[p[0], H, p[1]]), i1 = bij('band', q[0], H, q[1]), i2 = bij('band', P[0], H, P[1]), i3 = bij('band', Q[0], H, Q[1]); const om = (q[0] - p[0]) * ny - (q[1] - p[1]) * nx < 0; delen.band.i.push(...om ? [i0, i1, i2, i2, i1, i3] : [i0, i2, i1, i2, i3, i1]); } else if (daar === WATER) vier('aarde', p, q, -.5, z, nx, ny); } });
    // Struiken, verspreid over het vlak.
    if (v.k === GROEN && stof === 'aarde') { const cel = 1.9, [a, b, c, d] = [Math.max(v.doos[0], doos[0]), Math.max(v.doos[1], doos[1]), Math.min(v.doos[2], doos[2]), Math.min(v.doos[3], doos[3])]; for (let i = Math.floor(a / cel); i * cel < c; i++) for (let j = Math.floor(b / cel); j * cel < d; j++) { const x = (i + .15 + .7 * toeval(i, j)) * cel, y = (j + .15 + .7 * toeval(j, i + .5)) * cel; if (erin(x, y) && in_(v.ringen, x, y) && !weg(x, y)) ding('struik', x, y, toeval(i + .3, j), toeval(j, i + .8)); } }
  }
  const namen = []; for (const { naam, wat, soort, delen: D } of dingen) {
    if (naam) { const [x, y] = D[0][0]; if (erin(x, y)) namen.push({ naam, x, y, groen: /Terrein|Landschap/.test(wat), water: /Water/.test(wat) }); continue; }
    if (soort === 1) { const [x, y] = D[0][0]; if (!erin(x, y)) continue; const t = toeval(x, y), naam = wat === 'boom' ? 'boom' : wat === 'lichtmast' ? 'lamp' : wat === 'afvalbak' ? 'bak' : wat === 'bank' ? 'bank' : wat === 'afval apart plaats' ? 'glasbak' : null; if (!naam || weg(x, y)) continue;
      let hoek = t * 6.283; if (naam !== 'boom') { let best = 9; for (let a = 0; a < 16; a++) for (let d = .25; d < best; d += .25) if (weg(x + Math.sin(a * Math.PI / 8) * d, y + Math.cos(a * Math.PI / 8) * d)) { best = d; hoek = a * Math.PI / 8; break; } } const k = vel.op(x, y); ding(naam, x, y, k >= WEG && k <= PARKEER ? 0 : k === GROEN ? .1 : .115, hoek, t); continue; }
    const heg = /haag/.test(wat), muur = /muur|geluid/.test(wat); if (!heg && !muur) continue;
    for (const r of D) { if (soort === 3) { const H = muur ? 1.5 : 1.2, st = heg ? 'heg' : 'muur'; const i = earcut(r.flat()), b = r.map(p => bij(st, p[0], H, p[1]))[0]; delen[st].i.push(...i.map(k => b + k)); r.forEach((a, k) => { const c = r[(k + 1) % r.length], d = Math.hypot(c[0] - a[0], c[1] - a[1]); if (d > .02) vier(st, a, c, 0, H, (c[1] - a[1]) / d, -(c[0] - a[0]) / d); }); continue; }
      for (let i = 1; i < r.length; i++) { const a = r[i - 1], b = r[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d < .05) continue; const nx = (b[1] - a[1]) / d, ny = -(b[0] - a[0]) / d, h = heg ? 1.3 : 1.5, w = heg ? .32 : .1, st = heg ? 'heg' : 'muur', op = (p, s) => [p[0] + nx * w * s, p[1] + ny * w * s]; vier(st, op(a, 1), op(b, 1), 0, h, nx, ny); vier(st, op(a, -1), op(b, -1), 0, h, -nx, -ny); const q = [op(a, 1), op(b, 1), op(a, -1), op(b, -1)].map(p => bij(st, p[0], h, p[1])); delen[st].i.push(q[0], q[1], q[2], q[2], q[1], q[3]); } }
  }
  for (const k in delen) { const d = delen[k]; delen[k] = { p: new Float32Array(d.p), n: new Float32Array(d.n), i: new Uint32Array(d.i) }; } for (const k in zet) zet[k] = new Float32Array(zet[k]); return { delen, zet, doos, namen };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  let bron = null, lijnen = []; const heb = new Map(); let velOp = null, nr = 0; const stuur = (m, o) => postMessage(m, o.map(a => a.buffer));
  onmessage = async ({ data: d }) => {
    if (d.begin) { bron = bgtVakken((a, b) => meters(a, b, d.begin)); return; } if (d.lijnen) { lijnen = d.lijnen; return; }
    const { p, x, y, eigen } = d, n = ++nr, dy = 185 / 111195, dx = dy / Math.cos(p[0] * R), l = bron.rond([p[0] - dy, p[1] - dx, p[0] + dy, p[1] + dx]), sl = ([a, b]) => a + '/' + b;
    const afst = new Map(); const klaar = await Promise.all(l.map(async w => { const v = await bron.vak(...w); if (!v?.doos) return null; const s = sl(w); if (!heb.has(s)) { heb.set(s, v.doos); const u = bouw(v), b = []; for (const k in u.delen) b.push(u.delen[k].p, u.delen[k].n, u.delen[k].i); for (const k in u.zet) b.push(u.zet[k]); stuur({ vak: s, ...u }, b); } return v; }));
    for (const [s, v] of heb) if (v[0] > x + 330 || v[2] < x - 330 || v[1] > y + 330 || v[3] < y - 330) { heb.delete(s); postMessage({ weg: s }); }
    if (n === nr) { const v = velVan([x - 100, y - 100, x + 100, y + 100], klaar.flatMap(v => v?.l ?? []), eigen); stuur({ vel: v }, [v.wat, v.mag, v.ver]); await new Promise(k => setTimeout(k)); if (n !== nr) return; const u = stoeplijnen([x - 170, y - 170, x + 170, y + 170], klaar.flatMap(v => v?.l ?? []), d.ruim, lijnen); stuur({ lint: u, bij: [x, y] }, [u.p, u.o, u.s, u.kant, u.eind, u.rond]); }
  };
}
