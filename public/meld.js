// De losse meldsite (web-meld/): alleen de pagina achter de QR-code. Er zit geen inlogscherm, kaart of lijst in. Praat rechtstreeks met Firestore.
import { FIREBASE } from './shared/firebase.js';
import { GEBLOKKEERD, KLEUR, bewonerMelding, leesBord } from './shared/extra.js';
import { bewoner, welkom } from './bewoner.js';

const ROOT = `projects/${FIREBASE.projectId}/databases/(default)/documents`, HOST = location.hostname === '127.0.0.1' ? 'http://127.0.0.1:8080' : 'https://firestore.googleapis.com';
const WEG = 'Deze code is niet meer in gebruik';
async function vraag(pad, body) {
  let r; try { r = await fetch(`${HOST}/v1/${ROOT}${pad}?key=${FIREBASE.apiKey}`, body ? { method: 'POST', body: JSON.stringify(body) } : {}); } catch { throw new Error('Geen verbinding. Probeer het zo opnieuw.'); }
  return r;
}
async function lees(pad) {
  const r = await vraag('/' + pad); if (r.status === 404) return null; if (!r.ok) throw new Error('Het lukt nu niet. Probeer het later opnieuw.');
  return Object.fromEntries(Object.entries((await r.json()).fields ?? {}).map(([k, v]) => [k, v.stringValue ?? v.booleanValue ?? (v.integerValue === undefined ? null : Number(v.integerValue))]));
}
async function bord(code) { const b = await lees('borden/' + code); if (!b) throw new Error(WEG); if (b.blok) throw new Error(GEBLOKKEERD); return b; }
const nu = f => ({ updateTransforms: [{ fieldPath: f, setToServerValue: 'REQUEST_TIME' }] });
async function api(methode, pad, body) {
  const code = pad.split('/').pop(), b = await bord(code);
  if (methode === 'GET') { const s = await lees('stijl/' + b.org); return { type: b.soort ?? 'bin', org: s?.naam ?? '', kleur: s?.kleur ?? KLEUR, logo: s?.logo ?? '' }; }
  const v = bewonerMelding(body), id = String(Date.now() * 1000 + Math.floor(Math.random() * 1000)), tekst = stringValue => ({ stringValue });
  const r = await vraag(':commit', { writes: [
    { update: { name: `${ROOT}/bewoners/${id}`, fields: { org: tekst(b.org), bord: tekst(code), device: { integerValue: String(b.device) }, soort: tekst(v.soort), tekst: tekst(v.tekst), status: tekst('open') } }, currentDocument: { exists: false }, ...nu('ts') },
    { update: { name: `${ROOT}/borden/${code}`, fields: { laatste: tekst(id) } }, updateMask: { fieldPaths: ['laatste'] }, currentDocument: { exists: true }, ...nu('gezien') }] });
  if (r.status === 403) throw new Error('Er is net al iets gemeld over deze plek. Probeer het over een minuut opnieuw.');
  if (!r.ok) throw new Error('Versturen is niet gelukt. Probeer het later opnieuw.');
  return { ok: true };
}
const code = leesBord(new URLSearchParams(location.search).get('b'));
if (code) bewoner(code, api); else welkom();
