// Maakt het voorbeeldspoor bij de eerste voorbeeldroute: een veegwagen die halverwege is. Draai dit na demo-veeg.mjs: node scripts/demo-spoor.mjs
import { writeFileSync } from 'node:fs';
import { VEEG } from '../public/demo-veeg.js';
import { hartlijnen, strakNet } from '../shared/hartlijn.js';
import { leesSpoor, pakSpoor, volger } from '../shared/spoor.js';
import { straten } from '../shared/straten.js';
import { leesStukken, pakKlaar } from '../shared/veeg.js';
import { bgtVakken, rijvlak } from '../public/rijvlak.js';
import { gebiedVan, plat, veegrit } from '../shared/veegrit.js';
import { wegennet } from '../shared/weg.js';
const l = leesStukken(VEEG[0][2]).map((q, i) => Object.assign(q, { i })), net = wegennet(), m = { hoe: 'goot', breed: 2, kmu: 8 };
for (const q of l) await net.rond([q.lng, q.lat], net.FIJN);
const u = straten(l, [...net.wegen.values()]); for (const q of u.rest) q.hart = hartlijnen(q.ringen, q.b);
if (u.rest.length) { const e = strakNet([...u.rest, ...u.lijnen.map(o => ({ s: o.q[0].s, b: 6, l: 1e3, hart: [o.lijn] }))]); for (const q of u.rest) for (const lijn of e.get(q)) u.lijnen.push({ lijn, q: [q], straat: [q], naam: '' }); }
// Tot halverwege, ergens midden in een straat. De demo rijdt vanaf hier verder met dezelfde planner.
const wegen = [...net.wegen.values()], { xy } = plat(u.lijnen[0].lijn[0]), d = gebiedVan(u.lijnen), vlak = rijvlak([...xy(d[0], d[1]), ...xy(d[2], d[3])], await bgtVakken(xy).haal(d), l.map(q => q.ringen.map(r => r.map(p => xy(...p))))), rit = veegrit(u.lijnen, wegen, m, volger(u.lijnen, m), undefined, null, vlak).punten; let v = null;
for (let eind = 55 * 60; eind < 75 * 60; eind += 10) { // en wel zo dat hij daarna eerst een tijdje veegt
  v = volger(u.lijnen, m); for (const [a, b, t] of rit) { if (t > eind) break; v.punt(a, b, t); } for (const i of v.bijna()) v.klaar.add(i); const s = v.spoor, na = veegrit(u.lijnen, wegen, m, v, s.at(-1).slice(0, 2), s.at(-2).slice(0, 2), vlak).punten; if (na.every(p => p[2] < 3 || p[2] > 60 || p[3])) break;
}
const deel = Math.floor(v.deel() * 100), s = pakSpoor(v.spoor); console.log(l.length, 'stukken', v.klaar.size, 'schoon', deel + '%', s.length, 'tekens', Math.round(leesSpoor(s).at(-1)[2] / 60), 'minuten');
writeFileSync('public/demo-spoor.js', `// Gemaakt door scripts/demo-spoor.mjs. Een verzonnen rit over de wegen van de eerste voorbeeldroute.\nexport const SPOOR = ${JSON.stringify({ spoor: s, klaar: pakKlaar(v.klaar, l.length), n: v.klaar.size, deel })};\n`);
