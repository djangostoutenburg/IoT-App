// Bouwt preview/: de app zonder server. Hij begint leeg en bewaart projecten en apparaten in de browser.
process.env.DB_PATH = ':memory:'; process.env.PORT = '0'; delete process.env.DEMO; delete process.env.OPEN_REGISTRATION;
import { cpSync, existsSync, readdirSync, rmSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const { server } = await import('../server/index.js');
if (!server.listening) await new Promise(r => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}/api`;
const made = await fetch(base + '/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ org: 'Mijn organisatie', name: 'Beheerder', email: 'beheerder@voorbeeld.invalid', password: 'alleen-in-het-geheugen' }) });
const snap = { state: await (await fetch(base + '/state', { headers: { cookie: made.headers.get('set-cookie').split(';')[0] } })).json() };
Object.assign(snap.state, { projects: [], devices: [], alerts: [] }); snap.state.org.plan = 'team';
if (!existsSync('preview-kaart')) console.warn('Nog geen kaart: draai scripts/kaart.js en daarna dit opnieuw');
snap.kaart = existsSync('preview-kaart') ? readdirSync('preview-kaart').sort().map(f => f.replace('.json', '')) : [];
snap.state.tiles = 'pdok';
rmSync('preview', { recursive: true, force: true });
cpSync('public', 'preview', { recursive: true }); cpSync('shared', 'preview/shared', { recursive: true });
mkdirSync('preview/data', { recursive: true });
mkdirSync('preview/k'); snap.kaart.forEach((n, i) => cpSync(`preview-kaart/${n}.json`, `preview/k/${i}.json`));
writeFileSync('preview/data/snapshot.json', JSON.stringify(snap));
writeFileSync('preview/index.html', readFileSync('public/index.html', 'utf8').replace('src="app.js"', 'src="preview.js"')
  .replace('</title>', '</title>\n<meta name="claude:search" content="IoT-dashboard in het Nederlands voor de buitenruimte. Je maakt zelf projecten of gemeentes aan en plaatst sensoren voor prullenbakken, bomen, temperatuur, lucht, water en energie op een scherpe kaart van heel Nederland. Begint leeg, wit met groen. Ook: smart city dashboard, sensorbeheer.">'));
console.log('Klaar: preview/'); process.exit(0);
