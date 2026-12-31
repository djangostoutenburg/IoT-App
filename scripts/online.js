// npm run firebase: zet de app, de losse meldsite en de regels online. De meldsite heeft een eigen adres, zodat een QR-sticker niet naar de app wijst.
// Dat adres hoort bij jouw Firebase-project. Bestaat het nog niet, dan maakt dit script het aan. Lukt dat niet, dan gaan stickers naar de app zelf.
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { hoofdOm } from './hoofd.js';
const BEGIN = 'scan-en-meld', CONFIG = 'firebase.deploy.json', APPCONFIG = 'firebase.app.json', ADRES = /APP = 'https:\/\/([a-z0-9-]+)\.web\.app'/.exec(readFileSync('shared/firebase.js', 'utf8'))[1], HOOFD = JSON.parse(readFileSync('.firebaserc', 'utf8')).projects.default, proef = process.argv[2] === '--proef';
const fb = (args, o = {}, project = HOOFD) => spawnSync('npx', ['-y', 'firebase-tools@16', ...args, '--project', project], { encoding: 'utf8', ...o });
const json = r => { try { return JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))); } catch { return null; } };

const sites = project => { const l = json(fb(['hosting:sites:list', '--json', '--non-interactive'], {}, project)); return l?.status === 'success' ? l.result.sites.map(s => s.name.split('/').pop()) : null; };
const maak = naam => json(fb(['hosting:sites:create', naam, '--json', '--non-interactive']))?.status === 'success';
/** Bij welk project hoort het adres van de app? Bij dit project, bij een eigen project met die naam, of het bestaat nog niet. */
function appProject(hier) {
  if (hier?.includes(ADRES)) return HOOFD;
  if (sites(ADRES)?.includes(ADRES)) return ADRES;
  return hier && maak(ADRES) ? HOOFD : null;
}
function meldsite(hier) {
  if (!hier) return null;
  const er = hier.filter(n => n === BEGIN || n.startsWith(BEGIN + '-')).sort()[0]; if (er) return er;
  for (const naam of [BEGIN, `${BEGIN}-${Math.random().toString(36).slice(2, 7).padEnd(5, '0')}`]) if (maak(naam)) { console.log(`Nieuw adres voor de stickers: https://${naam}.web.app`); return naam; }
  return null;
}
/** De opslag voor foto's: eerst de regels, dan het automatisch wissen na twee jaar. Lukt het niet, dan bewaart de app foto's in de database. */
function fotos() {
  console.log('\nDe opslag voor foto’s. Vraagt Firebase of een nieuwe rol (IAM Role) mag? Druk dan op enter.');
  const r = fb(['deploy', '--config', CONFIG, '--only', 'storage'], { stdio: 'inherit' }); rmSync(CONFIG, { force: true });
  if (r.status) return console.log('\nLet op: de opslag voor foto’s is niet gelukt. De app werkt gewoon; foto’s gaan zolang naar de database.');
  const BAK = /storageBucket: '([\w.-]+)'/.exec(readFileSync('shared/firebase.js', 'utf8'))[1], WIS = 'foto-wissen.json';
  writeFileSync(WIS, JSON.stringify({ rule: [{ action: { type: 'Delete' }, condition: { age: 730, matchesPrefix: ['orgs/'] } }] }));
  const g = spawnSync('gcloud', ['storage', 'buckets', 'update', 'gs://' + BAK, '--lifecycle-file=' + WIS, '--project=' + HOOFD], { encoding: 'utf8' }); rmSync(WIS, { force: true });
  console.log(g.status === 0 ? 'Foto’s worden na twee jaar vanzelf gewist.' : `Let op: het automatisch wissen van foto’s na twee jaar is niet ingesteld. ${(g.stderr || 'Draai dit in Cloud Shell.').trim().slice(0, 300)}`);
}
if (!proef) try {
  const s = await hoofdOm({ project: HOOFD });
  if (s === 'omgezet') console.log('Gelukt: het hoofdaccount heeft het nieuwe adres, met alle rechten en gegevens. Log in met het wachtwoord van je oude hoofdaccount.');
} catch (e) { console.log(`\nGestopt, er is niets veranderd. ${e.message}`); process.exit(1); }
const hier = proef ? [] : (console.log('Even kijken naar je adressen…'), sites(HOOFD)), meld = proef ? BEGIN : meldsite(hier), bij = proef ? HOOFD : appProject(hier);
if (!meld) console.log('Let op: het aparte adres voor de stickers is niet gelukt. De app gaat wel online; stickers wijzen dan naar de app zelf.');
if (spawnSync(process.execPath, ['scripts/firebase.js'], { stdio: 'inherit', env: { ...process.env, MELD: meld ? `https://${meld}.web.app` : '' } }).status) process.exit(1);

const { functions: _, hosting, ...rest } = JSON.parse(readFileSync('firebase.json', 'utf8')), { predeploy: __, ...app } = hosting;
const streng = "default-src 'self'; img-src 'self' data:; connect-src https://firestore.googleapis.com; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
const kop = l => l.map(h => ({ ...h, headers: h.headers.map(x => x.key === 'Content-Security-Policy' ? { ...x, value: streng } : x.key === 'Referrer-Policy' ? { ...x, value: 'no-referrer' } : x) }));
writeFileSync(CONFIG, JSON.stringify({ ...rest, hosting: [{ site: HOOFD, ...app }, ...(bij === HOOFD ? [{ site: ADRES, ...app }] : []), ...(meld ? [{ site: meld, public: 'web-meld', headers: kop(app.headers) }] : [])] }, null, 2));
if (!proef) {
  const r = fb(['deploy', '--config', CONFIG, '--only', 'hosting,firestore'], { stdio: 'inherit' });
  if (r.status) process.exit(r.status);
  let nieuw = bij === HOOFD;
  if (bij && !nieuw) { // het adres staat in een eigen project: daar komt alleen de app, de gegevens blijven in dit project
    writeFileSync(APPCONFIG, JSON.stringify({ hosting: { site: ADRES, ...app } }, null, 2));
    nieuw = !fb(['deploy', '--config', APPCONFIG, '--only', 'hosting'], { stdio: 'inherit' }, ADRES).status; rmSync(APPCONFIG, { force: true });
  }
  fotos();
  if (!nieuw) console.log(`\nLet op: https://${ADRES}.web.app is niet gelukt. De app staat wel op https://${HOOFD}.web.app. Hoort het nieuwe adres bij een ander Google-account? Maak het dan aan in het project ${HOOFD}.`);
  console.log(`\nKlaar.\nInloggen:  https://${nieuw ? ADRES : HOOFD}.web.app${meld ? '' : '/inloggen'}${nieuw ? `\nOud adres: https://${HOOFD}.web.app (blijft werken)` : ''}${meld ? `\nStickers:  https://${meld}.web.app` : ''}`);
}
