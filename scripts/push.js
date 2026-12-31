// Zet de gedeelde code klaar voor functions/. Hoort bij npm run firebase:push.
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
rmSync('functions/shared', { recursive: true, force: true }); cpSync('shared', 'functions/shared', { recursive: true });
// Links in mails gaan naar het nieuwe adres, maar alleen als de app daar echt staat. Anders naar het adres van het project.
const F = 'functions/shared/firebase.js', { APP, FIREBASE } = await import('../shared/firebase.js');
const er = await fetch(APP + '/shared/firebase.js', { signal: AbortSignal.timeout(8000) }).then(async r => r.ok && (await r.text()).includes(`projectId: '${FIREBASE.projectId}'`), () => false);
if (!er) { const oud = `https://${FIREBASE.projectId}.web.app`; writeFileSync(F, readFileSync(F, 'utf8').replace(APP, oud)); console.log(`${APP} is nog leeg: links in mails gaan naar ${oud}`); }
