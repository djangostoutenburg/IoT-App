// Bouwt preview/: een klikbaar voorbeeld zonder server, gevuld met een momentopname van de demo.
process.env.DEMO = '1'; process.env.DB_PATH = ':memory:'; process.env.PORT = '0';
import { cpSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { TYPES } from '../shared/types.js';
const { server } = await import('../server/index.js');
if (!server.listening) await new Promise(r => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}/api`;
const cookie = (await fetch(base + '/demo-login', { method: 'POST' })).headers.get('set-cookie').split(';')[0];
const get = async p => (await fetch(base + p, { headers: { cookie } })).json();
const pack = l => l.map(p => [p.ts, Math.round(p.value * 10) / 10]);

const snap = { state: await get('/state'), history: await get('/alerts'), trend: {}, details: {}, series: {} };
snap.state.org.webhook_url = null;
for (const t of Object.keys(TYPES)) snap.trend[t] = pack(await get(`/trend?type=${t}&range=24h`));
for (const d of snap.state.devices) {
  snap.details[d.id] = await get('/devices/' + d.id);
  snap.series[d.id] = {};
  for (const m of TYPES[d.type].metrics) {
    const s = snap.series[d.id][m] = {};
    for (const r of ['24h', '7d', '30d']) s[r] = pack(await get(`/devices/${d.id}/series?metric=${m}&range=${r}`));
  }
}
rmSync('preview', { recursive: true, force: true });
cpSync('public', 'preview', { recursive: true }); cpSync('shared', 'preview/shared', { recursive: true });
writeFileSync('preview/data/snapshot.json', JSON.stringify(snap));
writeFileSync('preview/index.html', readFileSync('public/index.html', 'utf8').replace('src="app.js"', 'src="preview.js"')
  .replace('</title>', '</title>\n<meta name="claude:search" content="Klikbaar voorbeeld in het Nederlands van een IoT-dashboard voor de buitenruimte. Een stadskaart toont sensoren in prullenbakken, bomen, temperatuur, lucht en water, met meldingen, rondes, irrigatie en een koppelscherm. Blauw menu, gesimuleerde gegevens. Ook: smart city dashboard, sensorbeheer.">'));
console.log('Klaar: preview/'); process.exit(0);
