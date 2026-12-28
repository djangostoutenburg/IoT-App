// De app op Firebase: inloggen via Authentication, gegevens in Firestore. Biedt app.js dezelfde aanroepen als de eigen server.
import * as F from './vendor/firebase.js';
import { FIREBASE } from './shared/firebase.js';
import { METRICS, PLANS, ROLES, TYPES } from './shared/types.js';
import { BEGIN, afstanden, bericht, leesCode, maakCode, meetwijze, offlineAfter, ritme, ritmeRegel, vast } from './shared/bord.js';
import { KLEUR, bewonerMelding, extraRoute, extraStand, leesBord } from './shared/extra.js';
import { duid, meldingen, naarMm, opgepakt, rapport, vakken, verwacht } from './shared/toets.js';

const app = F.initializeApp(FIREBASE), auth = F.getAuth(app), db = F.getFirestore(app);
if (location.hostname === '127.0.0.1') { F.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); F.connectFirestoreEmulator(db, '127.0.0.1', 8080); }
const DAG = 864e5, BEWAAR = 30 * DAG, ok = { ok: true };
const need = (goed, msg) => { if (!goed) throw new Error(msg); };
const FOUT = { 'auth/invalid-credential': 'E-mailadres of wachtwoord klopt niet', 'auth/wrong-password': 'E-mailadres of wachtwoord klopt niet', 'auth/user-not-found': 'E-mailadres of wachtwoord klopt niet', 'auth/user-disabled': 'Dit account is uitgezet',
  'auth/email-already-in-use': 'Er is al een account met dit e-mailadres', 'auth/invalid-email': 'Dit e-mailadres klopt niet', 'auth/weak-password': 'Kies een sterker wachtwoord',
  'auth/too-many-requests': 'Te veel pogingen, wacht even', 'auth/network-request-failed': 'Geen verbinding, probeer het opnieuw', 'auth/operation-not-allowed': 'Inloggen met e-mail staat nog uit in Firebase',
  'permission-denied': 'Hiervoor heb je geen rechten', 'unavailable': 'Geen verbinding, probeer het opnieuw', 'not-found': 'Niet gevonden' };
const leesbaar = e => e.code ? new Error(FOUT[e.code] ?? FOUT[e.code.replace('firestore/', '')] ?? `Er ging iets mis (${e.code})`) : e;
/** Firestore blijft zonder verbinding eindeloos proberen; hier houdt het na 20 seconden op. */
const wacht = p => { let t; return Promise.race([p, new Promise((_, nee) => { t = setTimeout(() => nee(Object.assign(new Error('De database geeft geen antwoord. Controleer je verbinding.'), { weg: true })), 20e3); })]).finally(() => clearTimeout(t)); };
/** Accounts die een demosensor mogen maken, als vingerafdruk van het e-mailadres: dit bestand is openbaar. */
const DEMO = ['4cb094940d59b52231a8fc4f70c950641e82ad7743709a63200e41f8471249ef',
  '7d742823349955ca3af87761976ba980baa42b51cc49292af17d2ebc54b48be5'];
const magDemo = async mail => DEMO.includes([...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(mail).trim().toLowerCase())))].map(b => b.toString(16).padStart(2, '0')).join(''));
const nieuwId = () => Date.now() * 1000 + Math.floor(Math.random() * 1000);
const ms = t => t?.toMillis?.() ?? null;

/* ---------- metingen bewaren in de browser, zodat elke meting maar één keer wordt opgehaald ---------- */
const kast = new Promise(klaar => {
  const r = indexedDB.open('bor-iot', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('metingen'); r.onsuccess = () => klaar(r.result); r.onerror = () => klaar(null);
}).catch(() => null);
const winkel = async (mode, fn) => { const k = await kast; return k && new Promise(klaar => { const r = fn(k.transaction('metingen', mode).objectStore('metingen')); r.onsuccess = () => klaar(r.result); r.onerror = () => klaar(null); }); };

/* ---------- ingelogd ---------- */
let L = null, ping = () => {};
const ingelogd = new Promise(klaar => { const stop = F.onAuthStateChanged(auth, u => { stop(); klaar(u); }); });
const col = (naam, ...rest) => F.collection(db, 'orgs', L.org, naam, ...rest), docIn = (naam, id) => F.doc(db, 'orgs', L.org, naam, String(id));

async function open() {
  await ingelogd;
  const u = auth.currentUser; need(u, 'Log eerst in');
  if (L?.uid === u.uid) return L.klaar;
  sluit();
  const me = await wacht(F.getDoc(F.doc(db, 'users', u.uid)));
  if (!me.exists()) { await F.signOut(auth); throw new Error('Dit account hoort niet bij een organisatie. Vraag je beheerder om je toe te voegen.'); }
  const l = L = { uid: u.uid, org: me.data().org, me: { id: u.uid, ...me.data(), demo: await magDemo(u.email) }, stop: [], reeks: new Map(), rij: Promise.resolve() };
  const volg = (naam, bron, zet) => new Promise((klaar, nee) => l.stop.push(F.onSnapshot(bron, s => {
    l[naam] = zet(s); klaar();
    if (l.alles) naam === 'sensoren' ? bijwerken(l).then(() => ping()) : ping();
  }, e => { nee(e); if (l.alles) { sluit(); F.signOut(auth).finally(() => location.reload()); } })));
  const lijst = s => s.docs.map(d => ({ ...d.data({ serverTimestamps: 'estimate' }), id: Number(d.id) || d.id }));
  l.klaar = wacht(Promise.all([
    volg('info', F.doc(db, 'orgs', l.org), s => s.data()),
    volg('projects', col('projects'), lijst), volg('devices', col('devices'), lijst),
    ...['problemen', 'ritten'].map(n => volg(n, F.query(col(n), F.where('status', '==', 'open')), s => lijst(s).map(x => ({ ...x, ts: ms(x.ts) })))),
    volg('bewoners', F.query(F.collection(db, 'bewoners'), F.where('org', '==', l.org), F.where('status', '==', 'open')), s => lijst(s).map(x => ({ ...x, ts: ms(x.ts) }))),
    volg('borden', F.query(F.collection(db, 'borden'), F.where('org', '==', l.org)), s => s.docs.map(d => ({ ...d.data(), id: d.id }))),
    volg('stijl', F.doc(db, 'stijl', l.org), s => s.data() ?? null), volg('push', F.doc(db, 'openbaar', 'push'), s => s.data()?.sleutel ?? null),
    volg('acties', F.query(col('acties'), F.where('ts', '>', F.Timestamp.fromMillis(Date.now() - BEWAAR))), s => lijst(s).map(a => ({ ...a, ts: ms(a.ts) }))),
    volg('sensoren', F.query(F.collection(db, 'sensoren'), F.where('org', '==', l.org)), s => new Map(s.docs.map(d => [d.id, { ...d.data(), gezien: ms(d.data().gezien) }]))),
  ]).then(() => bijwerken(l))).then(() => { l.alles = true; });
  l.klaar.catch(() => { if (L === l) sluit(); });
  return l.klaar;
}
function sluit() { L?.stop.forEach(f => f()); L = null; }

/** Haalt van elke sensor de metingen op die deze browser nog niet heeft. */
const bijwerken = l => l.rij = l.rij.then(async () => {
  for (const [code, s] of l.sensoren) {
    let r = l.reeks.get(code) ?? await winkel('readonly', k => k.get(code)) ?? { tot: 0, p: [] };
    const van = Math.max(r.tot, Date.now() - BEWAAR);
    if (s.gezien > r.tot) {
      const nieuw = await F.getDocs(F.query(F.collection(db, 'sensoren', code, 'metingen'), F.where('t', '>', F.Timestamp.fromMillis(van)), F.orderBy('t')));
      const p = nieuw.docs.map(d => d.data()).map(d => [ms(d.t), d.mm ?? null, d.accu ?? null, d.signaal ?? null]).filter(x => x[0] > r.tot);
      r = { p: [...r.p, ...p].filter(x => x[0] > Date.now() - BEWAAR), tot: p.at(-1)?.[0] ?? s.gezien };
      winkel('readwrite', k => k.put(r, code));
    }
    l.reeks.set(code, r);
  }
}).catch(e => console.warn('Metingen ophalen:', e));

const regels = () => { const uit = []; for (const [type, t] of Object.entries(TYPES)) for (const r of t.rules) { const id = `${type}-${r.metric}-${r.severity}`; uit.push({ id, type, enabled: 1, ...r, ...L.info.rules?.[id] }); } return uit; };
/** Alle metingen van een plek, ook van een sensor die er eerder hing. */
function punten(d) {
  return d.codes.flatMap(c => (L.reeks.get(c.code)?.p ?? []).filter(([t]) => t >= c.van && t < (c.tot ?? Infinity)))
    .sort((a, b) => a[0] - b[0]).map(([t, mm, accu, sig]) => ({ t, ...(sig != null && { signaal: sig }), cm: mm === null || d.type !== 'bin' ? undefined : mm / 10, values: duid(d.type, d.config, mm, accu) }));
}
const acks = () => L.acties.filter(a => a.alert);
/** De voorspelling kost rekentijd, dus alleen opnieuw bij een nieuwe meting of een andere grens. */
const eerder = new Map();
function voorspeld(d, p, rules) {
  const k = [p.at(-1)?.t, p.length, d.config.depth_cm, d.config.full_cm, ...rules.filter(r => r.type === d.type).map(r => r.value + '/' + r.enabled)].join(), o = eerder.get(d.id);
  if (o?.k === k) return o.v; const v = verwacht(d, p, rules); eerder.set(d.id, { k, v }); return v;
}
function bekijk(d, rules) {
  const p = punten(d), s = L.sensoren.get(d.codes.at(-1).code), last = {};
  if (!p.length && s?.gezien) Object.assign(last, duid(d.type, d.config, s.mm, s.accu), d.type === 'bin' && s.mm !== undefined && { distance_cm: s.mm / 10 });
  if (s?.signaal !== undefined) last.signaal = s.signaal;
  for (const x of p) { Object.assign(last, x.values); if (x.cm !== undefined) last.distance_cm = x.cm; }
  const last_seen = Math.max(p.at(-1)?.t ?? 0, s?.gezien ?? 0) || null;
  return { d: { id: d.id, project: d.project, type: d.type, name: d.name, lat: d.lat, lng: d.lng, config: d.config, gezet: d.gezet ?? null, demo: !!d.demo, last, last_seen, eta: voorspeld(d, p, rules) },
    alerts: meldingen(d, p, rules, last_seen).map(a => opgepakt(a, acks())) };
}
const alles = () => { const r = regels(); return [...L.devices].sort((a, b) => a.name.localeCompare(b.name, 'nl')).map(d => bekijk(d, r)); };

/* ---------- controles ---------- */
const mag = rol => need(ROLES[L.me.role] >= ROLES[rol], 'Hiervoor heb je geen rechten');
const naam = (v, wat = 'een naam') => { v = String(v ?? '').trim(); need(v, `Vul ${wat} in`); need(v.length <= 120, 'Deze naam is te lang'); return v; };
const plek = b => { need(Number.isFinite(b.lat) && Math.abs(b.lat) <= 90 && Number.isFinite(b.lng) && Math.abs(b.lng) <= 180, 'Deze plek klopt niet'); return { lat: b.lat, lng: b.lng }; };
const conf = (c, type) => { const r = ritme(c, need); return { ...(type === 'bin' && { ...afstanden(c, need), ...meetwijze(c, need) }), ...r, offline_h: offlineAfter(r, c.offline_h) }; };
const wachtwoord = v => { need(typeof v === 'string' && v.length >= 10, 'Kies een wachtwoord van minstens 10 tekens'); return v; };
const vind = (l, id) => { const x = l.find(y => String(y.id) === String(id)); need(x, 'Niet gevonden'); return x; };
const project = b => ({ kind: b.kind, name: naam(b.name), ...plek(b) });

/** Zet een sensorcode op een plek. Een code die elders al hangt, wordt geweigerd. */
async function koppel(batch, invoer, device, c) {
  const code = leesCode(invoer); need(code, 'Deze sensorcode klopt niet, kijk hem nog eens na');
  const ref = F.doc(db, 'sensoren', code), oud = await wacht(F.getDoc(ref)), v = { org: L.org, device, actief: true, ritme: ritmeRegel(c) };
  need(!oud.exists() || (oud.data().org === L.org && !oud.data().actief), 'Deze sensor is al gekoppeld');
  if (oud.exists()) batch.update(ref, { device, actief: true, ritme: v.ritme }); else batch.set(ref, v);
  return { code, van: oud.exists() ? Date.now() : 0 };
}
const RANGES = { '24h': [DAG, 30 * 60e3], '7d': [7 * DAG, 2 * 3600e3], '30d': [30 * DAG, 8 * 3600e3] }, bereik = q => RANGES[q.get('range')] ?? RANGES['24h'];
const csv = v => { let s = String(v); if (/^[=+\-@\t\r]/.test(s) && !/^-?[\d.,]+$/.test(s)) s = "'" + s; return /[";\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };

/* ---------- problemen, rondes, stickers en rapporten (shared/extra.js) ---------- */
const plekVan = (soort, id) => ['bewoners', 'borden'].includes(soort) ? F.doc(db, soort, String(id)) : docIn(soort, id);
const bron = soort => soort === 'bewoners' ? [F.collection(db, 'bewoners'), F.where('org', '==', L.org)] : [col(soort)];
const uit = s => s.docs.map(d => { const v = d.data(); return { ...v, id: Number(d.id) || d.id, ts: ms(v.ts), klaar_ts: ms(v.klaar_ts) }; });
const vul = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === NU ? F.serverTimestamp() : v])), NU = Symbol('nu');
const bezoeken = () => [...L.acties.filter(a => a.visit).map(a => ({ device: a.visit, by: a.by, ts: a.op ?? a.ts })), ...wachtrij.filter(w => w.uid === L.uid && w.pad.endsWith('/visit')).map(w => ({ device: Number(w.pad.split('/')[2]), by: L.me.name, ts: w.op }))];
const kistje = () => ({
  NU, me: L.me, id: nieuwId, devices: () => L.devices, projects: () => L.projects, grens: () => regels().find(r => r.type === 'bin' && r.metric === 'fill' && r.severity === 'crit').value,
  open: soort => L[soort], klaar: async soort => uit(await wacht(F.getDocs(F.query(...bron(soort), F.orderBy('klaar_ts', 'desc'), F.limit(50))))),
  tussen: async (soort, van, tot) => uit(await wacht(F.getDocs(F.query(...bron(soort), F.where('ts', '>=', F.Timestamp.fromMillis(van)), F.where('ts', '<', F.Timestamp.fromMillis(tot)))))),
  zet: async (soort, id, o) => {
    try { await wacht(F.setDoc(plekVan(soort, id), { ...vul(o), ...(soort === 'borden' && { org: L.org }) })); } // al aangekomen bij een eerdere poging? dan is het goed
    catch (e) { if (e.code !== 'permission-denied' || !['fotos', 'problemen'].includes(soort) || !(await F.getDoc(plekVan(soort, id))).exists()) throw e; }
  },
  wijzig: (soort, id, o) => wacht(F.updateDoc(plekVan(soort, id), vul(o))), weg: (soort, id) => wacht(F.deleteDoc(plekVan(soort, id))),
  foto: async id => { const s = await wacht(F.getDoc(docIn('fotos', id))); need(s.exists(), 'Deze foto is er niet meer'); return s.data().data; },
  stijl: o => wacht(F.setDoc(F.doc(db, 'stijl', L.org), { ...o, naam: L.info.name })),
  berichten: async (d, van, tot) => { // ouder dan een maand staat niet in deze browser
    let p = punten(d); const eerst = Date.now() - BEWAAR;
    if (van < eerst - 3600e3) p = [...(await Promise.all(d.codes.filter(c => c.van < eerst && (c.tot ?? Infinity) > van).map(async c => (await wacht(F.getDocs(F.query(F.collection(db, 'sensoren', c.code, 'metingen'), F.where('t', '>=', F.Timestamp.fromMillis(van)), F.where('t', '<', F.Timestamp.fromMillis(Math.min(tot, eerst))), F.orderBy('t'))))).docs
      .map(x => x.data()).map(x => ({ t: ms(x.t), values: duid(d.type, d.config, x.mm, x.accu) })).filter(x => x.t >= c.van && x.t < (c.tot ?? Infinity))))).flat().sort((a, b) => a.t - b.t), ...p.filter(x => x.t >= eerst)];
    return p.filter(x => x.t >= van && x.t < tot).map(x => ({ t: x.t, signaal: x.signaal, ...x.values }));
  },
});

/* ---------- zonder internet: werk bewaren en later versturen ---------- */
let wachtrij = [], bezigRij = null;
const WACHTBAAR = /^\/(devices\/\d+\/visit|problemen|problemen\/\d+\/klaar|alerts\/[\w-]+\/ack)$/;
const rijGelezen = winkel('readonly', k => k.get('wachtrij')).then(r => { wachtrij = r ?? []; if (wachtrij.length) setTimeout(() => dispatchEvent(new CustomEvent('bor-rij', { detail: wachtrij.length })), 600); });
const rijBewaar = () => winkel('readwrite', k => k.put(wachtrij, 'wachtrij'));
async function achteraan(pad, body) {
  await rijGelezen; const uid = L?.uid ?? auth.currentUser?.uid; need(uid, 'Log eerst in');
  wachtrij.push({ uid, pad, body: { ...body, nieuwste: undefined, id: String(nieuwId()) }, op: Date.now() }); await rijBewaar();
  dispatchEvent(new CustomEvent('bor-rij', { detail: wachtrij.length })); return { ok: true, later: true };
}
/** Verstuurt wat er nog ligt. Elke actie heeft een vast nummer, dus dubbel versturen kan geen kwaad. */
const verstuurRij = () => bezigRij ??= (async () => {
  await rijGelezen; let n = 0;
  while (navigator.onLine && L?.alles) {
    const w = wachtrij.find(x => x.uid === L.uid); if (!w) break;
    try { await route('POST', w.pad, { ...w.body, op: w.op }); n++; } catch (e) {
      if (e.weg || /unavailable|network|deadline/.test(e.code ?? '')) break; // straks nog eens
      console.warn('Kon niet meer verwerkt worden:', w.pad, e.message); // bijvoorbeeld een bak die intussen verwijderd is
    }
    wachtrij.splice(wachtrij.indexOf(w), 1); await rijBewaar();
  }
  dispatchEvent(new CustomEvent('bor-rij', { detail: wachtrij.length })); if (n) ping(); return n;
})().finally(() => { bezigRij = null; });
addEventListener('online', () => setTimeout(() => open().then(verstuurRij).catch(() => {}), 1500));
/** Een actie met een vast nummer. Staat hij er al, dan was hij de vorige keer toch aangekomen. */
async function zetActie(b, o) {
  const op = Number.isInteger(b?.op) && b.op < Date.now() ? { op: b.op } : {}, ref = docIn('acties', /^\d{1,17}$/.test(b?.id ?? '') ? b.id : nieuwId());
  try { await wacht(F.setDoc(ref, { ...o, ...op, by: L.me.name, ts: F.serverTimestamp() })); } catch (e) { if (e.code !== 'permission-denied' || !(await F.getDoc(ref)).exists()) throw e; }
  return ok;
}

/* ---------- pushberichten ---------- */
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const pushId = async s => b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s.endpoint))).slice(0, 40).replace(/[-_]/g, 'x');
const abonnement = async () => (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription();
const pushAf = async () => { const s = await abonnement().catch(() => null); if (!s) return; await wacht(F.deleteDoc(docIn('push', await pushId(s)))).catch(() => {}); await s.unsubscribe(); };

const table = [
  ['GET', /^\/state$/, () => {
    const x = alles();
    return { now: Date.now(), me: { ...L.me }, tiles: 'pdok', push: L.push, ...extraStand(kistje(), bezoeken()), org: { name: L.info.name, plan: L.info.plan, demo: false, kleur: L.stijl?.kleur ?? KLEUR, logo: L.stijl?.logo ?? '', sensor: { ...BEGIN, ...L.info.sensor } },
      projects: L.projects.map(p => ({ ...p })), devices: x.map(y => y.d), alerts: x.flatMap(y => y.alerts.filter(a => !a.closed)).sort((a, b) => b.opened - a.opened), rules: regels() };
  }],
  ['GET', /^\/alerts$/, () => alles().flatMap(y => y.alerts.filter(a => a.closed)).sort((a, b) => b.closed - a.closed).slice(0, 100)],
  ['GET', /^\/trend$/, (_, b, q) => {
    const [span, s] = bereik(q), stap = Math.max(s, 3600e3), p = L.devices.filter(d => String(d.project) === q.get('project') && d.type === q.get('type')).flatMap(punten);
    return vakken(p, q.get('metric'), Date.now() - span, stap, Math.floor(Date.now() / stap) * stap);
  }],
  ['GET', /^\/devices\/(\d+)\/series$/, (id, b, q) => { const [span, stap] = bereik(q); return vakken(punten(vind(L.devices, id)), q.get('metric'), Date.now() - span, stap); }],
  ['GET', /^\/devices\/(\d+)$/, id => ({ alerts: bekijk(vind(L.devices, id), regels()).alerts.slice(0, 20), commands: [],
    visits: L.acties.filter(a => a.visit && String(a.visit) === id).sort((a, b) => b.ts - a.ts).slice(0, 20) })],
  ['GET', /^\/report$/, (_, b, q) => {
    const van = Date.now() - bereik(q)[0], grens = regels().find(r => r.type === 'bin' && r.metric === 'fill' && r.severity === 'crit').value;
    return L.devices.filter(d => String(d.project) === q.get('project') && (!q.get('device') || String(d.id) === q.get('device')))
      .map(d => ({ id: d.id, ...rapport(punten(d).filter(p => p.t > van && p.values.fill !== undefined).map(p => ({ ts: p.t, value: p.values.fill })), grens) }));
  }],
  ['GET', /^\/export$/, (_, b, q) => {
    const rij = L.devices.filter(d => String(d.project) === q.get('project') && d.type === q.get('type')).flatMap(d => punten(d).flatMap(x => Object.entries(x.values).map(([m, v]) =>
      [d.name, METRICS[m].label, METRICS[m].unit, new Date(x.t).toISOString(), String(v).replace('.', ',')].map(csv).join(';'))));
    return ['\ufeffnaam;meetwaarde;eenheid;tijd (UTC);waarde', ...rij].join('\r\n');
  }],
  ['POST', /^\/devices$/, async (_, b) => {
    mag('medewerker'); need(b.type === 'bin' || (b.type === 'tree' && b.demo), 'Alleen de vulgraadsensor kan gekoppeld worden');
    const max = PLANS[L.info.plan].devices; need(L.devices.length < max, `Je abonnement gaat tot ${max} sensoren`);
    need(!b.demo || L.me.demo, 'Een demosensor maken kan niet met dit account');
    const id = nieuwId(), c = conf(b.config, b.type), batch = F.writeBatch(db);
    if (b.demo) b.code = maakCode([...crypto.getRandomValues(new Uint8Array(15))].map(x => x & 31));
    const d = { type: b.type, project: vind(L.projects, b.project).id, name: naam(b.name), ...plek(b), config: c, ...(b.demo && { demo: true }) };
    if (d.type === 'bin') batch.set(F.doc(db, 'borden', maakCode([...crypto.getRandomValues(new Uint8Array(15))].map(x => x & 31))), { org: L.org, device: id, naam: d.name });
    batch.set(docIn('devices', id), { ...d, codes: [await koppel(batch, b.code, id, c)] });
    await wacht(batch.commit()); return { id };
  }],
  ['PATCH', /^\/devices\/(\d+)$/, async (id, b) => {
    mag('medewerker');
    const d = vind(L.devices, id), c = conf({ ...d.config, ...b.config }, d.type), batch = F.writeBatch(db), nu = d.codes.at(-1).code;
    let codes = d.codes; need(!b.code || d.type === 'bin', 'Alleen de vulgraadsensor kan gekoppeld worden');
    if (b.code && leesCode(b.code) !== nu) { // een andere sensor op dezelfde plek
      codes = [...codes.slice(0, -1), { ...codes.at(-1), tot: Date.now() }, await koppel(batch, b.code, d.id, c)];
      batch.update(F.doc(db, 'sensoren', nu), { actief: false, ritme: '' });
    } else batch.update(F.doc(db, 'sensoren', nu), { ritme: ritmeRegel(c) });
    batch.update(docIn('devices', id), { name: naam(b.name ?? d.name), ...plek({ lat: b.lat ?? d.lat, lng: b.lng ?? d.lng }), config: c, codes, ...(d.demo && codes !== d.codes && { demo: false }), ...(ritmeRegel(c) !== ritmeRegel(d.config) && { gezet: Date.now() }) });
    const bord = L.borden.find(x => x.device === d.id); if (bord && b.name && b.name !== bord.naam) batch.update(F.doc(db, 'borden', bord.id), { naam: naam(b.name) });
    await wacht(batch.commit()); return ok;
  }],
  ['POST', /^\/devices\/(\d+)\/demo$/, async (id, b) => {
    mag('medewerker'); const d = vind(L.devices, id); need(d.demo, 'Dit is geen demosensor');
    const code = d.codes.at(-1).code, rust = n => new Promise(r => setTimeout(r, n));
    for (let keer = 0; ; keer++) {
      await rust(keer ? 21e3 : Math.min(21e3, Math.max(0, (L?.sensoren.get(code)?.gezien ?? 0) + 21e3 - Date.now())));
      const stand = b.nieuwste?.() ?? b.stand; need(Number.isFinite(stand) && stand >= 0 && stand <= 100, 'Kies een stand van 0 tot 100');
      // Zonder inloggegevens en met hetzelfde bericht als het programma op de echte sensor.
      const mm = naarMm(d.type, d.config, stand);
      const r = await fetch(`${auth.emulatorConfig ? 'http://127.0.0.1:8080' : 'https://firestore.googleapis.com'}/v1/projects/${FIREBASE.projectId}/databases/(default)/documents:commit`, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: bericht(FIREBASE.projectId, code, String(nieuwId()).padStart(16, '0').slice(-16), `"mm":{"integerValue":"${mm}"},"accu":{"integerValue":"90"}`, '"mm","accu",') });
      if (r.ok) return ok;
      need(r.status === 403 && !keer, `De meting kwam niet aan (${r.status})`); // 403: te snel na de vorige, bijvoorbeeld als de klok van de computer afwijkt
      b.stand = stand;
    }
  }],
  ['DELETE', /^\/devices\/(\d+)$/, async id => {
    mag('beheerder');
    const codes = [...new Set(vind(L.devices, id).codes.map(c => c.code))].filter(c => L.sensoren.get(c)?.device === Number(id));
    for (const code of codes) for (;;) { // eerst de metingen, in porties
      const l = await wacht(F.getDocs(F.query(F.collection(db, 'sensoren', code, 'metingen'), F.limit(400)))); if (l.empty) break;
      const batch = F.writeBatch(db); l.docs.forEach(m => batch.delete(m.ref)); await wacht(batch.commit());
    }
    const batch = F.writeBatch(db); codes.forEach(c => batch.delete(F.doc(db, 'sensoren', c))); batch.delete(docIn('devices', id)); L.borden.filter(x => x.device === Number(id)).forEach(x => batch.delete(F.doc(db, 'borden', x.id))); await wacht(batch.commit());
    codes.forEach(c => { L.reeks.delete(c); winkel('readwrite', k => k.delete(c)); }); return ok;
  }],
  ['POST', /^\/devices\/(\d+)\/visit$/, async (id, b) => { mag('medewerker'); return zetActie(b, { visit: Number(id) }); }],
  ['POST', /^\/alerts\/([\w-]+)\/ack$/, async (id, b) => { mag('medewerker'); return zetActie(b, { alert: id }); }],
  ['POST', /^\/projects$/, async (_, b) => {
    mag('beheerder'); const max = PLANS[L.info.plan].projects; need(L.projects.length < max, `Je abonnement gaat tot ${max} projecten`);
    const id = nieuwId(); await wacht(F.setDoc(docIn('projects', id), project(b))); return { id };
  }],
  ['PUT', /^\/projects\/(\d+)$/, async (id, b) => { mag('beheerder'); await wacht(F.updateDoc(docIn('projects', id), project(b))); return ok; }],
  ['DELETE', /^\/projects\/(\d+)$/, async id => { mag('beheerder'); need(!L.devices.some(d => String(d.project) === id), 'Verwijder eerst de sensoren in dit project'); await wacht(F.deleteDoc(docIn('projects', id))); return ok; }],
  ['PUT', /^\/rules\/([\w-]+)$/, async (id, b) => {
    mag('beheerder'); const r = regels().find(x => x.id === id), m = METRICS[r?.metric]; need(r, 'Regel niet gevonden');
    const value = b.value ?? r.value; need(Number.isFinite(value) && value >= m.min && value <= m.max, `${m.label} moet tussen ${m.min} en ${m.max} liggen`);
    await wacht(F.updateDoc(F.doc(db, 'orgs', L.org), { rules: { ...L.info.rules, [id]: { value, enabled: (b.enabled ?? r.enabled) ? 1 : 0 } } })); return ok;
  }],
  ['PUT', /^\/org$/, async (_, b) => { mag('beheerder'); await wacht(F.updateDoc(F.doc(db, 'orgs', L.org), { name: naam(b.name) })); await wacht(F.setDoc(F.doc(db, 'stijl', L.org), { kleur: L.stijl?.kleur ?? KLEUR, logo: L.stijl?.logo ?? '', naam: naam(b.name) })); return ok; }],
  ['PUT', /^\/org\/sensor$/, async (_, b) => { mag('medewerker'); const c = { ...BEGIN, ...b }; await wacht(F.updateDoc(F.doc(db, 'orgs', L.org), { sensor: { ...afstanden(c, need), ...ritme(c, need), ...vast(c, need) } })); return ok; }],
  ['GET', /^\/users$/, async () => (await wacht(F.getDocs(F.query(F.collection(db, 'users'), F.where('org', '==', L.org))))).docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.name.localeCompare(b.name, 'nl'))],
  ['POST', /^\/users$/, async (_, b) => {
    mag('beheerder'); need(Object.hasOwn(ROLES, b.role), 'Kies een rol');
    const name = naam(b.name), password = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(12)))).replace(/[+/]/g, 'x');
    // Een tweede, tijdelijke verbinding: anders zou je zelf ingelogd raken als je collega.
    const tweede = F.initializeApp(FIREBASE, 'collega-' + nieuwId()), a2 = F.getAuth(tweede);
    if (auth.emulatorConfig) F.connectAuthEmulator(a2, 'http://127.0.0.1:9099', { disableWarnings: true });
    const { user } = await F.createUserWithEmailAndPassword(a2, String(b.email).trim(), password);
    try { await wacht(F.setDoc(F.doc(db, 'users', user.uid), { org: L.org, name, email: user.email, role: b.role })); } catch (e) { await F.deleteUser(user).catch(() => {}); throw e; }
    await F.signOut(a2); return { password };
  }],
  ['DELETE', /^\/users\/(\w+)$/, async id => { mag('beheerder'); need(id !== L.uid, 'Je kunt jezelf niet verwijderen'); await wacht(F.deleteDoc(F.doc(db, 'users', id))); return ok; }],
  ['POST', /^\/password$/, async (_, b) => {
    const nieuw = wachtwoord(b.password);
    await F.reauthenticateWithCredential(auth.currentUser, F.EmailAuthProvider.credential(auth.currentUser.email, b.current)).catch(e => { throw ['auth/invalid-credential', 'auth/wrong-password'].includes(e.code) ? new Error('Je huidige wachtwoord klopt niet') : e; });
    await F.updatePassword(auth.currentUser, nieuw); return ok;
  }],
  ['GET', /^\/push$/, async () => { const s = await abonnement(); if (!s) return { aan: false }; const d = await wacht(F.getDoc(docIn('push', await pushId(s)))).catch(() => null); return { aan: !!d?.exists(), wat: d?.data()?.wat }; }],
  ['POST', /^\/push$/, async (_, b) => {
    need(L.push, 'Pushberichten staan nog niet aan op de server'); need(await Notification.requestPermission() === 'granted', 'Je hebt meldingen geweigerd. Zet ze aan bij de instellingen van je telefoon of browser.');
    const reg = await navigator.serviceWorker.ready, sleutel = Uint8Array.from(atob(L.push.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
    const s = await reg.pushManager.getSubscription() ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: sleutel });
    await wacht(F.setDoc(docIn('push', await pushId(s)), { uid: L.uid, endpoint: s.endpoint, p256dh: b64(s.getKey('p256dh')), auth: b64(s.getKey('auth')), wat: b.wat === 'alles' ? 'alles' : 'dringend', ts: F.serverTimestamp() })); return ok;
  }],
  ['DELETE', /^\/push$/, async () => { await pushAf(); return ok; }],
  ['POST', /^\/logout$/, async () => {
    if (wachtrij.some(w => w.uid === L?.uid)) { await verstuurRij(); need(!wachtrij.some(w => w.uid === L?.uid), 'Er ligt nog werk klaar dat niet verstuurd is. Zorg voor internet en probeer het opnieuw.'); }
    if (L) await pushAf(); sluit(); await winkel('readwrite', k => k.clear()); await F.signOut(auth); return ok; }],
];
const zonder = { // werkt ook als je niet bent ingelogd
  'GET /public': () => ({ signup: true, reset: true }),
  'POST /login': async b => { await F.signInWithEmailAndPassword(auth, b.email.trim(), b.password); await open(); return ok; },
  'POST /reset': async b => { await F.sendPasswordResetEmail(auth, b.email.trim()); return ok; },
  'POST /register': async b => {
    const org = naam(b.org, 'de naam van je organisatie'), name = naam(b.name, 'je naam'); wachtwoord(b.password);
    const { user } = await F.createUserWithEmailAndPassword(auth, b.email.trim(), b.password);
    try {
      const o = F.doc(F.collection(db, 'orgs')), batch = F.writeBatch(db);
      batch.set(o, { name: org, owner: user.uid, plan: 'proef' }); batch.set(F.doc(db, 'users', user.uid), { org: o.id, name, email: user.email, role: 'beheerder' });
      await wacht(batch.commit());
    } catch (e) { await F.deleteUser(user).catch(() => {}); throw e; } // anders blijft er een half account achter
    await open(); return ok;
  },
};
/** De pagina achter de QR-code op een bak. Een bewoner heeft geen account. */
const bordRoute = {
  GET: async code => {
    const b = await wacht(F.getDoc(F.doc(db, 'borden', code))); need(b.exists(), 'Deze code is niet meer in gebruik');
    const s = (await wacht(F.getDoc(F.doc(db, 'stijl', b.data().org)))).data(); return { naam: b.data().naam, org: s?.naam ?? '', kleur: s?.kleur ?? KLEUR, logo: s?.logo ?? '' };
  },
  POST: async (code, body) => {
    const v = bewonerMelding(body), ref = F.doc(db, 'borden', code), b = (await wacht(F.getDoc(ref))).data(), id = String(nieuwId()), batch = F.writeBatch(db); need(b, 'Deze code is niet meer in gebruik');
    batch.set(F.doc(db, 'bewoners', id), { ...v, org: b.org, bord: code, device: b.device, ts: F.serverTimestamp(), status: 'open' }); batch.update(ref, { gezien: F.serverTimestamp(), laatste: id });
    try { await wacht(batch.commit()); } catch (e) { throw e.code === 'permission-denied' ? new Error('Er is net al iets gemeld over deze bak. Probeer het over een minuut opnieuw.') : e; } return ok;
  },
};
/** Zonder internet laat de app de laatst bewaarde stand zien. Uitloggen wist die. */
async function stand() {
  const terug = async () => { await ingelogd; const b = auth.currentUser && await winkel('readonly', k => k.get('stand')); return b?.uid === auth.currentUser?.uid ? b.s : null; };
  if (!navigator.onLine && !L?.alles) { const s = await terug(); if (s) return s; }
  try { await open(); } catch (e) { const s = (e.weg || /unavailable|network-request-failed/.test(e.code)) && await terug(); if (s) return s; throw e; }
  await rijGelezen; if (navigator.onLine && wachtrij.some(w => w.uid === L.uid)) verstuurRij();
  const s = table[0][2](); winkel('readwrite', k => k.put({ uid: L.uid, s: { ...s, bewaard: s.now } }, 'stand')); return s;
}
async function route(method, path, body) {
  const [pad, vraag] = path.split('?'), q = new URLSearchParams(vraag);
  for (const [m, re, fn] of table) { const x = m === method && re.exec(pad); if (x) return await fn(x[1], body, q); }
  const e = await extraRoute(kistje(), method, pad, body, q); if (e) return e.uit;
  throw new Error('Dit kan niet in deze versie');
}
window.borCloud = {
  project: FIREBASE.projectId, live: f => { ping = f; },
  api: async (method, path, body) => {
    try {
      const [pad] = path.split('?'), bord = /^\/bord\/(\w+)$/.exec(pad), los = zonder[`${method} ${pad}`];
      if (los) return await los(body);
      if (bord) { need(leesBord(bord[1]), 'Deze code klopt niet'); return await bordRoute[method](bord[1], body); }
      if (pad === '/state') return await stand();
      if (method === 'POST' && !navigator.onLine && WACHTBAAR.test(pad)) return await achteraan(pad, body);
      need(method === 'GET' || navigator.onLine, 'Dit kan niet zonder internet');
      await open(); return await route(method, path, body);
    } catch (e) { throw leesbaar(e); }
  },
};
await import('./app.js');
