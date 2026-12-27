// Zet de app klaar voor Firebase Hosting in web/. firebase deploy roept dit zelf aan.
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
rmSync('web', { recursive: true, force: true });
cpSync('public', 'web', { recursive: true }); cpSync('shared', 'web/shared', { recursive: true });
rmSync('web/preview.js');
writeFileSync('web/index.html', readFileSync('public/index.html', 'utf8').replace('src="app.js"', 'src="cloud.js"'));
console.log('Klaar: web/');
