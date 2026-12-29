// Zoekt de plekken voor de demo: waar in een echte wijk bomen, bakken en banken staan (BGT, via PDOK). Schrijft public/demo-plekken.js. Nodig als je een andere wijk wilt.
import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { adressen, objecten } from '../shared/bgt.js';
import { samen } from '../shared/vorm.js';
const haal = async u => JSON.parse((await promisify(execFile)('curl', ['-sf', '--max-time', '25', u], { maxBuffer: 5e7 })).stdout);
const HOEK = [33692, 21638], AANTAL = { bin: 26, tree: 44, bank: 14, speeltoestel: 12, container: 8, gras: 7, plantvak: 4, abri: 3, fiets: 6, licht: 12 };
const RUIM = [-1, 0, 1, 2].flatMap(x => [-1, 0, 1, 2].map(y => [x, y])); // grasvelden zijn er weinig, dus die mogen iets verder weg liggen
const uit = (await Promise.all(Object.entries(AANTAL).map(async ([soort, max]) => {
  const l = []; for (const [dx, dy] of soort === 'gras' ? RUIM : [[0, 0], [1, 0], [0, 1], [1, 1]]) for (const [i, u] of adressen(soort, HOEK[0] + dx, HOEK[1] + dy).entries()) l.push(...objecten(soort, i, await haal(u)));
  const uniek = [...new Map(l.map(o => [o.id, o])).values()].filter(o => soort !== 'gras' || o.vorm && o.vorm.length > 30 && o.vorm.length < 700).sort((a, b) => a.id < b.id ? -1 : 1), gekozen = uniek.splice(0, 1), ver = (a, b) => Math.hypot((a.lat - b.lat) * 1.6, a.lng - b.lng);
  while (gekozen.length < max && uniek.length) { let best = 0, d = -1; uniek.forEach((o, i) => { const m = Math.min(...gekozen.map(g => ver(g, o))); if (m > d) { d = m; best = i; } }); gekozen.push(...uniek.splice(best, 1)); } // steeds het verst van de rest: mooi verspreid
  if (soort === 'gras') { // het veld met de meeste buren krijgt die erbij: zo laat de demo maaien per vak zien
    const bij = g => uniek.filter(o => ver(g, o) < .0016).sort((a, b) => ver(g, a) - ver(g, b)).slice(0, 5), g = gekozen.reduce((a, b) => bij(b).length > bij(a).length ? b : a), l = [g, ...bij(g)], midden = k => +(l.reduce((s, o) => s + o[k], 0) / l.length).toFixed(6);
    gekozen.splice(gekozen.indexOf(g), 1); gekozen.unshift({ lat: midden('lat'), lng: midden('lng'), vorm: samen(l) });
  }
  return gekozen.map(o => [soort, o.lat, o.lng, ...(o.vorm ? [o.vorm] : [])]);
}))).flat();
writeFileSync('public/demo-plekken.js', `// Gemaakt door scripts/demo-plekken.mjs. Plekken uit de BGT (Kadaster, open data); wat de demo erover vertelt is verzonnen.\nexport const PLEKKEN = [\n${uit.map(p => '  ' + JSON.stringify(p)).join(',\n')},\n];\n`);
console.log(Object.keys(AANTAL).map(s => `${s} ${uit.filter(p => p[0] === s).length}`).join(', '));
