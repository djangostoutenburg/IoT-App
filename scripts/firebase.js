// Zet de app klaar voor Firebase Hosting in web/. firebase deploy roept dit zelf aan.
import { createHash } from 'node:crypto';
import { cpSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
rmSync('web', { recursive: true, force: true });
cpSync('public', 'web', { recursive: true }); cpSync('shared', 'web/shared', { recursive: true });
rmSync('web/preview.js');
writeFileSync('web/index.html', readFileSync('public/index.html', 'utf8').replace('src="app.js"', 'src="cloud.js"'));
// De bestanden die de telefoon bewaart om zonder internet te openen.
const lijst = readdirSync('web', { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => `${f.parentPath}/${f.name}`.replaceAll('\\', '/').replace(/^web\//, '')).filter(f => !f.startsWith('start/')).sort();
const versie = createHash('sha256'); for (const f of lijst) versie.update(f).update(readFileSync('web/' + f));
writeFileSync('web/sw.js', readFileSync('scripts/sw.js', 'utf8').replace('__VERSIE__', 'app-' + versie.digest('hex').slice(0, 12)).replace('__BESTANDEN__', JSON.stringify(['./', ...lijst.filter(f => f !== 'index.html')])));
console.log('Klaar: web/');
