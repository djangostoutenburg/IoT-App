// Bouwt preview/: een klikbaar voorbeeld zonder server, gevuld met een momentopname van echte openbare metingen.
process.env.DEMO = '1'; process.env.DB_PATH ??= ':memory:'; process.env.PORT = '0';
import { cpSync, existsSync, readdirSync, rmSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { TYPES } from '../shared/types.js';
const { server } = await import('../server/index.js');
if (!server.listening) await new Promise(r => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}/api`;
const cookie = (await fetch(base + '/demo-login', { method: 'POST' })).headers.get('set-cookie').split(';')[0];
const get = async p => (await fetch(base + p, { headers: { cookie } })).json();
const pack = l => l.map(p => [p.ts, Math.round(p.value * 10) / 10]);

const demo = await import('../server/db.js');
const { sync } = await import('../server/sources.js'), projects = demo.all('SELECT id FROM projects');
for (const p of projects) await sync(p.id);

const snap = { state: await get('/state'), history: await get('/alerts'), trend: {}, details: {}, series: {} };
snap.state.org.webhook_url = null;
for (const { id } of projects) { snap.trend[id] = {}; for (const t of new Set(snap.state.devices.filter(d => d.project === id).map(d => d.type))) for (const m of TYPES[t].metrics) {
  const s = (snap.trend[id][t] ??= {})[m] = {}; for (const r of ['24h', '7d', '30d']) s[r] = pack(await get(`/trend?project=${id}&type=${t}&metric=${m}&range=${r}`));
} }
for (const d of snap.state.devices) {
  snap.details[d.id] = await get('/devices/' + d.id);
  snap.series[d.id] = {};
  for (const m of TYPES[d.type].metrics) {
    const s = snap.series[d.id][m] = {};
    for (const r of ['24h', '7d', '30d']) s[r] = pack(await get(`/devices/${d.id}/series?metric=${m}&range=${r}`));
  }
}
const packs = existsSync('preview-map') ? readdirSync('preview-map') : [];
snap.map = { bounds: [[50.5, 2.9], [53.8, 7.6]], tiles: {} };
// Bundels per gebied: het overzicht in één bestand, de details per vak, zodat je alleen laadt wat je ziet.
const bundles = {};
for (const f of packs) {
  const key = f.replace('.webp', ''), [z, x, y] = key.split('-').map(Number), group = z <= 12 ? 10 : z === 13 ? 12 : z <= 15 ? 13 : 14, name = z <= 10 ? 'basis' : `${group}-${x >> (z - group)}-${y >> (z - group)}`;
  (bundles[name] ??= {})[key] = readFileSync('preview-map/' + f).toString('base64'); snap.map.tiles[key] = name;
}
if (!packs.length) console.warn('Nog geen kaart: draai scripts/preview-map.py en daarna dit opnieuw');
rmSync('preview', { recursive: true, force: true });
cpSync('public', 'preview', { recursive: true }); cpSync('shared', 'preview/shared', { recursive: true });
mkdirSync('preview/data', { recursive: true }); mkdirSync('preview/map');
for (const [name, b] of Object.entries(bundles)) writeFileSync(`preview/map/${name}.json`, JSON.stringify(b));
writeFileSync('preview/data/snapshot.json', JSON.stringify(snap));
writeFileSync('preview/index.html', readFileSync('public/index.html', 'utf8').replace('src="app.js"', 'src="preview.js"')
  .replace('</title>', '</title>\n<meta name="claude:search" content="Klikbaar voorbeeld in het Nederlands van een IoT-dashboard voor de buitenruimte. Een kaart toont sensoren voor temperatuur, lucht en water, met thermometer, meters, grafiek, meldingen en een kaart van het Kadaster. Wit met groen, momentopname van echte openbare metingen in Utrecht, Rotterdam en Groningen, per project of gemeente te bekijken. Ook: smart city dashboard, sensorbeheer.">'));
console.log('Klaar: preview/'); process.exit(0);
