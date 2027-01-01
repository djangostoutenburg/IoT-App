// Maakt het voorbeeldspoor bij de eerste voorbeeldroute: een veegwagen die halverwege is. Draai dit na demo-veeg.mjs: node scripts/demo-spoor.mjs
import { writeFileSync } from 'node:fs';
import { VEEG } from '../public/demo-veeg.js';
import { hartlijnen, strakNet } from '../shared/hartlijn.js';
import { leesSpoor, pakSpoor, volger } from '../shared/spoor.js';
import { straten } from '../shared/straten.js';
import { leesStukken, pakKlaar } from '../shared/veeg.js';
import { wegennet } from '../shared/weg.js';
const l = leesStukken(VEEG[0][2]).map((q, i) => Object.assign(q, { i })), net = wegennet(), m = { hoe: 'goot', breed: 2, kmu: 8 };
for (const q of l) await net.rond([q.lng, q.lat], net.FIJN);
const u = straten(l, [...net.wegen.values()]); for (const q of u.rest) q.hart = hartlijnen(q.ringen, q.b);
if (u.rest.length) { const e = strakNet([...u.rest, ...u.lijnen.map(o => ({ s: o.q[0].s, b: 6, l: 1e3, hart: [o.lijn] }))]); for (const q of u.rest) for (const lijn of e.get(q)) u.lijnen.push({ lijn, q: [q], straat: [q], naam: '' }); }
const ver = (a, b) => Math.hypot((a[1] - b[1]) * 68700, (a[0] - b[0]) * 111195), punten = []; let t = 0, hier = u.lijnen[0].lijn[0]; const over = new Set(u.lijnen), EIND = 38 * 60;
const rijd = (lijn, snel) => { for (let i = 0; i < lijn.length; i++) { const a = i ? lijn[i - 1] : hier, d = ver(a, lijn[i]), n = Math.max(1, Math.ceil(d / 9)); for (let j = 1; j <= n; j++) { t += d / n / snel; punten.push([a[0] + (lijn[i][0] - a[0]) * j / n, a[1] + (lijn[i][1] - a[1]) * j / n, t]); } } hier = lijn.at(-1); };
while (over.size && t < EIND) { // de dichtstbijzijnde straat: heen, en meestal ook meteen terug
  let best = null, d = Infinity, om = false; for (const o of over) for (const r of [false, true]) { const e = ver(hier, r ? o.lijn.at(-1) : o.lijn[0]); if (e < d) { d = e; best = o; om = r; } } over.delete(best); const p = om ? [...best.lijn].reverse() : best.lijn; if (d > 25) { t += 20; hier = p[0]; t += d / 6; } rijd(p, 1.9); if (punten.length % 4 && t < EIND - 400) { t += 8; rijd([...p].reverse(), 1.9); }
}
const v = volger(u.lijnen, m); v.speel(punten); const deel = Math.floor(v.deel() * 100), s = pakSpoor(v.spoor); console.log(l.length, 'stukken', v.klaar.size, 'schoon', deel + '%', s.length, 'tekens', Math.round(leesSpoor(s).at(-1)[2] / 60), 'minuten');
writeFileSync('public/demo-spoor.js', `// Gemaakt door scripts/demo-spoor.mjs. Een verzonnen rit over de wegen van de eerste voorbeeldroute.\nexport const SPOOR = ${JSON.stringify({ spoor: s, klaar: pakKlaar(v.klaar, l.length), n: v.klaar.size, deel })};\n`);
