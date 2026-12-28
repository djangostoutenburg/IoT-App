// Zet de app klaar voor Firebase Hosting in web/. firebase deploy roept dit zelf aan.
import { createHash } from 'node:crypto';
import { posix } from 'node:path';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
rmSync('web', { recursive: true, force: true });
cpSync('public', 'web', { recursive: true }); cpSync('shared', 'web/shared', { recursive: true });
rmSync('web/preview.js'); rmSync('web/meld.js');
const MELD = process.env.MELD ?? ''; if (MELD && !/^https:\/\/[a-z0-9-]+\.web\.app$/.test(MELD)) throw new Error('MELD is geen goed adres');
writeFileSync('web/shared/firebase.js', readFileSync('shared/firebase.js', 'utf8').replace("MELD = ''", `MELD = '${MELD}'`));
writeFileSync('web/index.html', readFileSync('public/index.html', 'utf8').replace('src="app.js"', 'src="cloud.js"'));
// De bestanden die de telefoon bewaart om zonder internet te openen.
const lijst = readdirSync('web', { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => `${f.parentPath}/${f.name}`.replaceAll('\\', '/').replace(/^web\//, '')).filter(f => !f.startsWith('start/')).sort();
const versie = createHash('sha256'); for (const f of lijst) versie.update(f).update(readFileSync('web/' + f));
writeFileSync('web/sw.js', readFileSync('scripts/sw.js', 'utf8').replace('__VERSIE__', 'app-' + versie.digest('hex').slice(0, 12)).replace('__BESTANDEN__', JSON.stringify(['./', ...lijst.filter(f => f !== 'index.html')])));
// De losse meldsite: alleen wat meld.js nodig heeft.
rmSync('web-meld', { recursive: true, force: true }); mkdirSync('web-meld/shared', { recursive: true });
const mee = new Set(), neem = f => { if (mee.has(f)) return; mee.add(f); const s = readFileSync('web/' + f === 'web/meld.js' ? 'public/meld.js' : 'web/' + f, 'utf8'); writeFileSync('web-meld/' + f, s); for (const [, p] of s.matchAll(/^import .*?from '(\.[^']+)'/gm)) neem(posix.join(posix.dirname(f), p)); };
neem('meld.js'); for (const f of ['styles.css', 'mobiel.css']) cpSync('public/' + f, 'web-meld/' + f); cpSync('public/fonts', 'web-meld/fonts', { recursive: true }); cpSync('scripts/meld.html', 'web-meld/index.html');
console.log(`Klaar: web/ en web-meld/${MELD && ` (${MELD})`}`);
