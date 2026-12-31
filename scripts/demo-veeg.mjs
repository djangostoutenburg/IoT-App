// Haalt echte wegen rond de demo op (BGT, open data) voor de voorbeelden van veegroutes: node scripts/demo-veeg.mjs
import { writeFileSync } from 'node:fs';
import { PLEKKEN } from '../public/demo-plekken.js';
import { opVolgorde, pakStukken, vakkenBij, wegAdressen, wegdelen } from '../shared/veeg.js';
import { inGebieden } from '../shared/gebied.js';
import { vlakkenUit } from '../shared/vorm.js';
const y = PLEKKEN.reduce((s, p) => s + p[1], 0) / PLEKKEN.length, x = PLEKKEN.reduce((s, p) => s + p[2], 0) / PLEKKEN.length, vak = (a, b, c, d) => ({ naam: 'Voorbeeldvlak', code: '', vorm: vlakkenUit({ type: 'Polygon', coordinates: [[[x + a, y + b], [x + c, y + b], [x + c, y + d], [x + a, y + d], [x + a, y + b]]] }) });
const uit = [];
for (const [naam, d, soorten] of [['Straten en fietspaden west', vak(-.0062, -.0028, -.0004, .0024), 'wf'], ['Fietspaden oost', vak(.0002, -.004, .009, .004), 'f'], ['Stoepen en plein', vak(-.001, .0004, .0032, .0032), 'vz']]) {
  const heb = new Map(); await Promise.all(vakkenBij([d]).flatMap(v => [...soorten].flatMap(s => wegAdressen(s, ...v).map(async a => { for (const q of wegdelen(s, await (await fetch(a)).json())) if (inGebieden([{ delen: [d] }], q)) heb.set(q.k, q); }))));
  const l = opVolgorde([...heb.values()]); uit.push([naam, JSON.stringify([d]), pakStukken(l)]); console.log(naam, l.length, uit.at(-1)[2].length);
}
writeFileSync('public/demo-veeg.js', `// Gemaakt door scripts/demo-veeg.mjs. Wegen uit de BGT (Kadaster, open data); wie ze veegt en wanneer is verzonnen.\nexport const VEEG = ${JSON.stringify(uit)};\n`);
