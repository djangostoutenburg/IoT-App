// Het hoofdaccount kreeg een ander e-mailadres. Dit zet het bestaande account om vóórdat de nieuwe regels online gaan: zelfde account, wachtwoord en gegevens.
// Eerst de regels en dan pas het account zou gevaarlijk zijn: dan kan een vreemde het nieuwe adres claimen en hoofdbeheerder worden.
import { resolveNs } from 'node:dns/promises';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { HOOFD, isHoofd } from '../shared/rechten.js';
const VORIG = '7d742823349955ca3af87761976ba980baa42b51cc49292af17d2ebc54b48be5';

const gcloud = () => { const r = spawnSync('gcloud', ['auth', 'print-access-token'], { encoding: 'utf8' }); if (r.status !== 0 || !r.stdout.trim()) throw new Error('Google geeft geen toestemming. Typ eerst: gcloud auth login'); return r.stdout.trim(); };
const typ = async (v, dubbel) => { if (dubbel) console.log('\nHet nieuwe adres is al los aangemaakt in Firebase. Dat lege account wordt vervangen door je bestaande hoofdaccount, met je bestaande wachtwoord.'); const l = createInterface({ input: process.stdin, output: process.stdout }); try { return await l.question(v); } finally { l.close(); } };
const bestaat = async domein => { try { return (await resolveNs(domein)).length > 0; } catch (e) { if (['ENOTFOUND', 'ENODATA'].includes(e.code)) return false; throw new Error('Kan het domein niet controleren. Probeer het zo opnieuw.'); } };

/** Geeft 'klaar' of 'omgezet'. Gooit een fout als het niet veilig kan; dan is er niets veranderd. */
export async function hoofdOm({ project, nieuw = HOOFD, vorig = VORIG, token = gcloud, vraag = typ, domein = bestaat, auth = 'https://identitytoolkit.googleapis.com', store = 'https://firestore.googleapis.com' }) {
  const t = token(), roep = async (methode, url, body) => {
    const r = await fetch(url, { method: methode, headers: { authorization: 'Bearer ' + t, 'x-goog-user-project': project, 'content-type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    const j = await r.json().catch(() => ({})); if (!r.ok && r.status !== 404) throw new Error(`Firebase antwoordt: ${j.error?.message ?? r.status}`); return r.ok ? j : null;
  };
  const A = `${auth}/v1/projects/${project}/accounts`, er = []; let volgende = '';
  do { const l = await roep('GET', `${A}:batchGet?maxResults=500${volgende && '&nextPageToken=' + encodeURIComponent(volgende)}`); if (!l) throw new Error('Kan de accounts niet lezen'); er.push(...(l.users ?? [])); volgende = l.nextPageToken ?? ''; } while (volgende);
  const zoek = async hash => { for (const u of er) if (await isHoofd(u.email, hash)) return u; }, doc = id => `${store}/v1/projects/${project}/databases/(default)/documents/users/${id}`;
  const gelijk = async (id, email) => { const d = await roep('GET', doc(id)); if (d && d.fields?.email?.stringValue !== email) await roep('PATCH', doc(id) + '?updateMask.fieldPaths=email&currentDocument.exists=true', { fields: { email: { stringValue: email } } }); };
  const nu = await zoek(nieuw), oud = await zoek(vorig);
  // Is het nieuwe adres al los aangemaakt in de console, dan is dat account leeg: het hoort bij geen enkel bedrijf. Alleen dan mag het weg.
  if (nu && oud && await roep('GET', doc(nu.localId))) throw new Error('Het nieuwe adres is al in gebruik bij een bedrijf in de app. Verwijder die gebruiker eerst in de app.');
  if (nu && !oud) { await gelijk(nu.localId, nu.email); return 'klaar'; }
  if (!oud) throw new Error('Er is nog geen hoofdaccount. Maak het eerst aan in de Firebase-console, bij Authentication, met Add user.'); // anders kan een vreemde dat doen
  const email = (await vraag('\nHet hoofdaccount krijgt een nieuw e-mailadres. Typ het nieuwe adres en druk op enter: ', !!nu)).trim().toLowerCase();
  if (!await isHoofd(email, nieuw)) throw new Error('Dit is niet het afgesproken nieuwe adres. Kijk of er een typefout in zit.');
  const d = email.split('@')[1]; if (!await domein(d)) throw new Error(`${d} is nog niet van jou. Leg het eerst vast: anders kan een ander het kopen en jouw hoofdaccount overnemen.`);
  if (nu) await roep('POST', `${A}:delete`, { localId: nu.localId });
  await roep('POST', `${A}:update`, { localId: oud.localId, email }); await gelijk(oud.localId, email); return 'omgezet';
}
