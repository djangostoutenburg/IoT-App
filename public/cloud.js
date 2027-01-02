// De app op Firebase: inloggen via Authentication, gegevens in Firestore. Biedt app.js dezelfde aanroepen als de eigen server.
import * as F from './vendor/firebase.js';
import { fotokast } from './fotokast.js';
import { interesseVan } from './shared/interesse.js';
import { antwoordVan, beantwoordbaar, nieuweNaam, voorKlant } from './shared/offerte.js';
import { TARIEF, openbaar } from './shared/prijs.js';
import { FIREBASE, MELD } from './shared/firebase.js';
import { kaartZoom, METRICS, TYPES, heeftCode, isAsset, LIJST } from './shared/types.js';
import { bekijkBeurt, gegevens } from './shared/beurt.js';
import { delenVan } from './shared/vorm.js';
import { GEBLOKKEERD, KLEUR, bewonerMelding, extraRoute, extraStand, geleegd, leesBord, nieuwBord, opruimen, volGemeld, zetFotos } from './shared/extra.js';
import { heeft, isHoofd, rechtenVan, zicht, zonderNamen } from './shared/rechten.js';
import { abonnementVan, limiet, vol } from './shared/abonnement.js';
import { BUITEN, binnen, perkVan } from './shared/gebied.js';
import { teamRoute } from './shared/team.js';
import { GEENHULP, geldig, hulpMag, hulpRechten, hulpTekst } from './shared/hulp.js';
import { LEER, VERS, bekijkBak, isVol } from './shared/schatting.js';
import { duid, meldingen, opgepakt, vakken, verwacht } from './shared/toets.js';

const app = F.initializeApp(FIREBASE), auth = F.getAuth(app), db = F.getFirestore(app), bestanden = fotokast({ bak: FIREBASE.storageBucket, sleutel: () => auth.currentUser.getIdToken() });
if (location.hostname === '127.0.0.1') { F.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); F.connectFirestoreEmulator(db, '127.0.0.1', 8080); }
const DAG = 864e5, BEWAAR = 30 * DAG, ok = { ok: true };
const need = (goed, msg) => { if (!goed) throw new Error(msg); return true; };
const FOUT = { 'auth/invalid-credential': 'E-mailadres of wachtwoord klopt niet', 'auth/wrong-password': 'E-mailadres of wachtwoord klopt niet', 'auth/user-not-found': 'E-mailadres of wachtwoord klopt niet', 'auth/user-disabled': 'Dit account is uitgezet',
  'auth/email-already-in-use': 'Er is al een account met dit e-mailadres', 'auth/invalid-email': 'Dit e-mailadres klopt niet', 'auth/weak-password': 'Kies een sterker wachtwoord',
  'auth/too-many-requests': 'Te veel pogingen, wacht even', 'auth/network-request-failed': 'Geen verbinding, probeer het opnieuw', 'auth/operation-not-allowed': 'Inloggen met e-mail staat nog uit in Firebase',
  'permission-denied': 'Hiervoor heb je geen rechten', 'unavailable': 'Geen verbinding, probeer het opnieuw', 'not-found': 'Niet gevonden' };
const leesbaar = e => e.code ? new Error(FOUT[e.code] ?? FOUT[e.code.replace('firestore/', '')] ?? `Er ging iets mis (${e.code})`) : e;
/** Firestore blijft zonder verbinding eindeloos proberen; hier houdt het na 20 seconden op. */
const wacht = p => { let t; return Promise.race([p, new Promise((_, nee) => { t = setTimeout(() => nee(Object.assign(new Error('De database geeft geen antwoord. Controleer je verbinding.'), { weg: true })), 20e3); })]).finally(() => clearTimeout(t)); };
const nieuwId = () => Date.now() * 1000 + Math.floor(Math.random() * 1000);
const ms = t => t?.toMillis?.() ?? null;

/* ---------- metingen bewaren in de browser, zodat elke meting maar één keer wordt opgehaald ---------- */
const kast = new Promise(klaar => {
  const r = indexedDB.open('bor-iot', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('metingen'); r.onsuccess = () => klaar(r.result); r.onerror = () => klaar(null);
}).catch(() => null);
/** Het hoofdaccount kijkt mee bij dit bedrijf. Alleen in dit tabblad, en er blijft niets van de klant op dit toestel achter. */
const HULP = (() => { try { return sessionStorage.getItem('bor-hulp'); } catch { return null; } })();
const verlaat = () => { try { sessionStorage.removeItem('bor-hulp'); } catch { /* dan staat er ook niets */ } sluit(); location.hash = 'tickets'; location.reload(); return new Promise(() => {}); };
const winkel = async (mode, fn) => { if (HULP) return null; const k = await kast; return k && new Promise(klaar => { const r = fn(k.transaction('metingen', mode).objectStore('metingen')); r.onsuccess = () => klaar(r.result); r.onerror = () => klaar(null); }); };

/* ---------- ingelogd ---------- */
let L = null, ping = () => {};
const ingelogd = new Promise(klaar => { const stop = F.onAuthStateChanged(auth, u => { stop(); klaar(u); }); });
const col = (naam, ...rest) => F.collection(db, 'orgs', L.org, naam, ...rest), docIn = (naam, id) => F.doc(db, 'orgs', L.org, naam, String(id));

/** Vragen twee schermen tegelijk om de gegevens, dan opent hij toch maar één keer. */
let opent = null; const open = () => opent ??= verbind().finally(() => { opent = null; });
async function verbind() {
  await ingelogd;
  const u = auth.currentUser; need(u, 'Log eerst in');
  if (L?.uid === u.uid) return L.klaar;
  sluit();
  const hoofd = await isHoofd(u.email), ref = F.doc(db, 'users', u.uid); let me = await wacht(F.getDoc(ref));
  if (!me.exists() && hoofd) { await nieuwBedrijf({ name: 'MijnBOR', plan: 'stad' }, { id: u.uid, name: 'Hoofdbeheer', email: u.email }); me = await wacht(F.getDoc(ref)); }
  if (!me.exists()) { await F.signOut(auth); throw new Error('Dit account hoort niet bij een organisatie. Vraag je beheerder om je toe te voegen.'); }
  if (me.data().uit || me.data().dicht) { await F.signOut(auth); throw new Error('Dit account staat uit. Vraag je beheerder om hulp.'); }
  if (HULP) return verbindHulp(u, me.data(), hoofd);
  const ikke = d => ({ id: u.uid, ...d, rechten: d.role === 'beheerder' ? rechtenVan('beheerder') : d.rechten ?? rechtenVan(d.role), hoofd });
  return openen(L = { uid: u.uid, org: me.data().org, me: ikke(me.data()), stop: [], reeks: new Map(), rij: Promise.resolve() }, ref, ikke);
}
/** De app van een klant, met wat die klant zelf ook mag. De database controleert de toestemming bij elke vraag opnieuw. */
async function verbindHulp(u, zelf, hoofd) {
  const h = hoofd && (await wacht(F.getDoc(F.doc(db, 'hulp', HULP))).catch(() => null))?.data(); if (!geldig(h)) return verlaat();
  const ref = F.doc(db, 'users', h.uid), g = (await wacht(F.getDoc(ref))).data(); if (!g || g.org !== HULP || g.uit || g.dicht) return verlaat();
  const ikke = d => ({ id: h.uid, org: HULP, name: zelf.name, email: u.email, role: 'hulp', rol: d.role, tot: d.tot, hoofd: false, hulp: { naam: d.name, ticket: h.ticket, doen: h.doen, tot: h.tot } });
  setTimeout(verlaat, h.tot - Date.now()); return openen(L = { uid: u.uid, org: HULP, me: ikke(g), helpt: h, stop: [], reeks: new Map(), rij: Promise.resolve() }, ref, ikke);
}
async function openen(l, ref, ikke) {
  // Legingen veranderen niet meer. Wat deze browser al heeft, wordt niet opnieuw opgehaald.
  const eerder = await winkel('readonly', k => k.get('acties')), acties = new Map(eerder?.org === l.org ? eerder.l.map(a => [a.id, a]) : []), vanaf = Math.max(Date.now() - LEER, ...[...acties.values()].map(a => a.ts - 36e5));
  // heel: pas klaar als de lijst compleet is. Firestore geeft het begin soms al door.
  const volg = (naam, bron, zet, heel = false) => new Promise((klaar, nee) => { const luister = () => l.stop.push(F.onSnapshot(bron, { includeMetadataChanges: heel }, s => {
    if (heel && l[naam] && !s.docChanges().length) { if (!s.metadata.fromCache) klaar(); return; }
    l[naam] = zet(s); if (!heel || !s.metadata.fromCache) klaar();
    if (l.alles) naam === 'sensoren' ? bijwerken(l).then(() => ping()) : ping();
  }, e => { nee(e); if (l.helpt) return verlaat(); if (l.alles && L === l && !/permission-denied|unauthenticated/.test(e.code)) return void setTimeout(() => L === l && luister(), 8000); /* een storing: blijf open en luister zo weer */ if (l.alles) { sluit(); F.signOut(auth).finally(() => location.reload()); } })); luister(); });
  const lijst = s => s.docs.map(d => ({ ...d.data({ serverTimestamps: 'estimate' }), id: Number(d.id) || d.id }));
  l.klaar = wacht(Promise.all([
    // Een andere rol of een uitgezet account werkt meteen, ook als de app al open is.
    volg('me', ref, s => { const d = s.data(); if (l.helpt && (!d || d.uit || d.dicht || d.org !== l.org)) { verlaat(); return l.me; } if (!d || d.uit || d.dicht || d.org !== l.org) { sluit(); F.signOut(auth).finally(() => location.reload()); return l.me; } return ikke(d); }),
    volg('info', F.doc(db, 'orgs', l.org), s => { const d = s.data(); return d && { ...d, name: nieuweNaam(d.name) }; }),
    volg('hulp', F.doc(db, 'hulp', l.org), s => { const h = s.data() ?? null; if (l.helpt && (!geldig(h) || h.uid !== l.helpt.uid || h.doen !== l.helpt.doen || h.tot !== l.helpt.tot)) verlaat(); return h; }).catch(e => { if (l.helpt) throw e; }), // vlak na een update kunnen de regels nog even de oude zijn
    !l.helpt && volg('hulpvraag', F.doc(db, 'hulpvraag', l.uid), s => s.data() ?? null).catch(() => {}),
    volg('projects', col('projects'), lijst), volgAssets(l, volg),
    volg('gebieden', col('gebieden'), s => { l.gebieden = lijst(s); if (l.alle) zeef(l); return l.gebieden; }).catch(e => { if (e.code !== 'permission-denied') throw e; l.gebieden = []; }), // vlak na een update kunnen de regels nog even de oude zijn
    volg('veegroutes', F.query(col('veegroutes'), F.where('status', '==', 'open')), s => lijst(s).map(x => ({ ...x, ts: ms(x.ts) }))).catch(e => { if (e.code !== 'permission-denied') throw e; l.veegroutes = []; }),
    ...['problemen', 'ritten', 'klussen'].map(n => volg(n, F.query(col(n), F.where('status', '==', 'open')), s => lijst(s).map(x => ({ ...x, ts: ms(x.ts) })))),
    volg('bewoners', F.query(F.collection(db, 'bewoners'), F.where('org', '==', l.org), F.where('status', '==', 'open')), s => lijst(s).map(x => ({ ...x, ts: ms(x.ts) }))),
    volg('stijl', F.doc(db, 'stijl', l.org), s => s.data() ?? null), volg('push', F.doc(db, 'openbaar', 'push'), s => s.data()?.sleutel ?? null),
    volg('acties', F.query(col('acties'), F.where('ts', '>', F.Timestamp.fromMillis(vanaf))), s => {
      for (const a of lijst(s)) acties.set(a.id, { ...a, ts: ms(a.ts) });
      const nu = [...acties.values()].filter(a => a.ts > Date.now() - LEER); if (!s.metadata.hasPendingWrites) winkel('readwrite', k => k.put({ org: l.org, l: nu }, 'acties')); return nu;
    }),
    volg('sensoren', F.query(F.collection(db, 'sensoren'), F.where('org', '==', l.org)), s => new Map(s.docs.map(d => [d.id, { ...d.data(), gezien: ms(d.data().gezien) }]))),
  ]).then(() => bijwerken(l))).then(() => { l.alles = true; if (l.me.role === 'beheerder') { ruimOp(); rolBij(l).catch(e => console.warn('Rollen:', e.message)); } });
  l.klaar.catch(() => { if (l.helpt) verlaat(); else if (L === l) sluit(); });
  return l.klaar;
}
/* ---------- assets en hun codes bewaren op dit toestel: daarna komt alleen binnen wat er is veranderd ---------- */
// Elke wijziging krijgt de tijd van de server mee (gw), en wat is verwijderd laat een briefje achter in 'weg'. Eens per week wordt alles een keer helemaal opgehaald.
const MARGE = 30e3, OPNIEUW = 7 * DAG, naTijd = t => F.where('gw', '>', F.Timestamp.fromMillis(Math.max(0, t - MARGE)));
/** Wie aan een gebied is gekoppeld, werkt alleen met wat daarbinnen ligt. l.alle blijft alles, voor de limiet en de kopie op dit toestel. */
const zeef = l => { l.perk = perkVan(l.me?.id, l.gebieden); l.devices = l.perk ? l.alle.filter(l.perk) : l.alle; };
const inPerk = p => need(!L.perk || L.perk(p), BUITEN);
async function volgAssets(l, volg) {
  const alle = async q => { const s = await F.getDocs(q); if (s.metadata.fromCache) throw Object.assign(new Error('Geen verbinding'), { code: 'unavailable' }); return s.docs; };
  const DEV = F.collection(db, 'orgs', l.org, 'devices'), BORD = F.collection(db, 'borden'), VAN = F.where('org', '==', l.org), bewaard = await winkel('readonly', k => k.get('assets')), goed = bewaard?.org === l.org && bewaard.sinds > Date.now() - OPNIEUW;
  const k = l.kluis = { d: new Map(goed ? bewaard.d.map(x => [x.id, x]) : []), b: new Map(goed ? bewaard.b.map(x => [x.id, x]) : []), tot: goed ? bewaard.tot : 0, sinds: goed ? bewaard.sinds : Date.now() }; let wekker;
  const lees = s => { const { gw, ...v } = s.data({ serverTimestamps: 'estimate' }), t = ms(gw) ?? 0; if (!s.metadata.hasPendingWrites) k.tot = Math.max(k.tot, t); return { ...v, gw: t }; };
  const zet = { d: s => k.d.set(Number(s.id), { ...lees(s), id: Number(s.id) }), b: s => { const { gezien, laatste, ...v } = lees(s); k.b.set(s.id, { ...v, id: s.id }); } };
  k.klaar = () => { l.alle = [...k.d.values()]; zeef(l); l.borden = [...k.b.values()]; clearTimeout(wekker); wekker = setTimeout(() => { if (L === l) winkel('readwrite', w => w.put({ org: l.org, sinds: k.sinds, tot: k.tot, d: l.alle, b: l.borden }, 'assets')); }, 1500); };
  if (!goed) { const [d, b] = await Promise.all([alle(DEV), alle(F.query(BORD, VAN))]); d.forEach(zet.d); b.forEach(zet.b); }
  const start = k.tot; k.klaar();
  /** Een wijziging die toch niet doorging, of iets dat verdween: kijk wat er nu echt staat. */
  // Verdwijnen er veel tegelijk, dan heeft het briefje in 'weg' ze meestal al weggehaald. Alleen wat na even wachten nog over is, wordt opgezocht.
  const vragen = new Map(); let straks; const kijkna = (soort, ref) => { vragen.set(ref.path, [soort, ref]); clearTimeout(straks); straks = setTimeout(async () => {
    const lijst = [...vragen.values()].filter(([t, r]) => k[t].has(t === 'd' ? Number(r.id) : r.id)); vragen.clear(); if (!lijst.length) return;
    await Promise.all(lijst.map(async ([t, r]) => { const y = await F.getDoc(r).catch(() => null); if (!y || L !== l) return; if (y.exists()) zet[t](y); else k[t].delete(t === 'd' ? Number(y.id) : y.id); })); if (L === l) { k.klaar(); ping(); }
  }, 700); };
  const bij = (soort, s) => { for (const c of s.docChanges()) if (c.type === 'removed') kijkna(soort, c.doc.ref); else zet[soort](c.doc); k.klaar(); return true; };
  await Promise.all([
    volg('nieuwD', F.query(DEV, naTijd(start)), s => bij('d', s), true),
    volg('nieuwB', F.query(BORD, VAN, naTijd(start)), s => bij('b', s), true).catch(e => { // de index hiervoor wordt na de eerste keer online zetten nog opgebouwd
      if (e.code !== 'failed-precondition') throw e; return volg('nieuwB', F.query(BORD, VAN), s => { k.b.clear(); s.docs.forEach(zet.b); k.klaar(); return true; }, true);
    }),
    volg('nieuwW', F.query(F.collection(db, 'orgs', l.org, 'weg'), naTijd(start)), s => {
      for (const c of s.docChanges()) { const soort = c.doc.id[0], id = c.doc.id.slice(1), t = ms(c.doc.data({ serverTimestamps: 'estimate' }).gw) ?? 0; if (c.type === 'removed') { kijkna(soort, soort === 'd' ? F.doc(DEV, id) : F.doc(BORD, id)); continue; }
        const sleutel = soort === 'd' ? Number(id) : id; if (!c.doc.metadata.hasPendingWrites) k.tot = Math.max(k.tot, t); if ((k[soort].get(sleutel)?.gw ?? 0) <= t) k[soort].delete(sleutel); }
      k.klaar(); return true;
    }, true),
  ]);
}
/** Wat je zelf net hebt opgeslagen, staat meteen goed. De server bevestigt het daarna. */
const meteen = (soort, id, o) => { const k = L?.kluis; if (!k) return; if (o) k[soort].set(id, { ...k[soort].get(id), ...o, id }); else k[soort].delete(id); k.klaar(); };
const TIJD = () => ({ gw: F.serverTimestamp() }), briefje = (batch, soort, id) => batch.set(docIn('weg', soort + id), TIJD());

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
  return (d.codes ?? []).flatMap(c => (L.reeks.get(c.code)?.p ?? []).filter(([t]) => t >= c.van && t < (c.tot ?? Infinity)))
    .sort((a, b) => a[0] - b[0]).map(([t, mm, accu, sig]) => ({ t, ...(sig != null && { signaal: sig }), cm: mm === null || d.type !== 'bin' ? undefined : mm / 10, values: duid(d.type, d.config, mm, accu) }));
}
const acks = () => L.acties.filter(a => a.alert);
/** De voorspelling kost rekentijd, dus alleen opnieuw bij een nieuwe meting of een andere grens. */
const eerder = new Map();
function voorspeld(d, p, rules) {
  const k = [p.at(-1)?.t, p.length, d.config.depth_cm, d.config.full_cm, ...rules.filter(r => r.type === d.type).map(r => r.value + '/' + r.enabled)].join(), o = eerder.get(d.id);
  if (o?.k === k) return o.v; const v = verwacht(d, p, rules); eerder.set(d.id, { k, v }); return v;
}
/** Een bak rekent met zijn legingen. Hangt er nog een sensor in die meet, dan telt die. */
const gezien = d => L.sensoren.get(d.codes?.at(-1)?.code)?.gezien ?? 0, meet = d => !!d.codes?.length && gezien(d) > Math.max(Date.now() - VERS, d.type === 'bin' ? bezoekVan(d.id).at(-1)?.ts ?? 0 : 0); // wat iemand daarna aantikt, gaat voor
const schat = new Map();
function geschat(d, rules) {
  const legingen = bezoekVan(d.id), gemeld = volGemeld({ open: s => L[s] }, d.id), k = JSON.stringify([Math.floor(Date.now() / 6e4), d.config.vol_dagen, legingen.map(v => [v.ts, v.vol, v.kijk]), gemeld, rules.filter(r => r.type === 'bin').map(r => [r.value, r.enabled])]), o = schat.get(d.id);
  if (o?.k === k) return o.v; const v = bekijkBak(d, { legingen, gemeld, rules }); schat.set(d.id, { k, v }); return v;
}
const reeks = d => meet(d) ? punten(d) : d.type === 'bin' ? geschat(d, regels()).punten : [];
function bekijk(d, rules) {
  const vast = { id: d.id, project: d.project, type: d.type, name: d.name, lat: d.lat, lng: d.lng, config: d.config, ...(d.codes?.length && { gekoppeld: true }) };
  if (d.type === 'bin' && !meet(d)) { const g = geschat(d, rules); return { d: { ...vast, ...g.d }, alerts: g.alerts.map(a => opgepakt(a, acks())) }; }
  if (!meet(d) && TYPES[d.type].taak) { const g = bekijkBeurt(d, { bezoeken: bezoekVan(d.id) }); return { d: { ...vast, ...g.d }, alerts: g.alerts.map(a => opgepakt(a, acks())) }; }
  if (!meet(d)) return { d: { ...vast, last: {}, last_seen: null, eta: null }, alerts: [] };
  const p = punten(d), last = {}; for (const x of p) Object.assign(last, x.values);
  return { d: { ...vast, last, last_seen: gezien(d), geleegd: bezoekVan(d.id).filter(v => !v.kijk).at(-1)?.ts ?? null, eta: voorspeld(d, p, rules) }, alerts: meldingen(d, p, rules, null).map(a => opgepakt(a, acks())) };
}
const { compare } = new Intl.Collator('nl'), alles = () => { const r = regels(); return [...L.devices].sort((a, b) => compare(a.name, b.name)).map(d => bekijk(d, r)); };

/* ---------- controles ---------- */
/** Ik, met wat er in ons abonnement zit. */
const ik = () => ({ ...L.me, rechten: L.helpt ? hulpRechten(rechtenVan(L.me.rol, L.info.rollen), L.helpt.doen) : rechtenVan(L.me.role, L.info.rollen), zonder: L.info.zonder ?? [] });
const mag = recht => need(heeft(ik(), recht), 'Hiervoor heb je geen rechten');
const naam = (v, wat = 'een naam') => { v = String(v ?? '').trim(); need(v, `Vul ${wat} in`); need(v.length <= 120, 'Deze naam is te lang'); return v; };
const plek = b => { need(Number.isFinite(b.lat) && Math.abs(b.lat) <= 90 && Number.isFinite(b.lng) && Math.abs(b.lng) <= 180, 'Deze plek klopt niet'); return { lat: b.lat, lng: b.lng }; };
const GEGEVENS = ['nummer', 'merk', 'jaar', 'staat', 'notitie', 'taak', 'dagen', 'laatst', 'sinds', 'bgt', 'vorm'];
const conf = (type, c) => { const v = c.vol_dagen; need(v == null || (Number.isInteger(v) && v >= 1 && v <= 60), 'Kies 1 tot 60 dagen'); return { ...Object.fromEntries(Object.entries(c).filter(([k]) => !GEGEVENS.includes(k))), ...(type === 'bin' && { vol_dagen: v ?? null }), ...gegevens(type, c, need) }; };
const wachtwoord = v => { need(typeof v === 'string' && v.length >= 10, 'Kies een wachtwoord van minstens 10 tekens'); return v; };
const vind = (l, id) => { const x = l.find(y => String(y.id) === String(id)); need(x, 'Niet gevonden'); return x; };
const project = b => ({ kind: b.kind, name: naam(b.name), ...plek(b), zoom: kaartZoom(b.zoom) });

const RANGES = { '24h': [DAG, 30 * 60e3], '7d': [7 * DAG, 2 * 3600e3], '30d': [30 * DAG, 8 * 3600e3] }, bereik = q => RANGES[q.get('range')] ?? RANGES['24h'];

/* ---------- problemen, rondes, stickers en rapporten (shared/extra.js) ---------- */
const plekVan = (soort, id) => ['bewoners', 'borden'].includes(soort) ? F.doc(db, soort, String(id)) : docIn(soort, id);
const bron = soort => soort === 'bewoners' ? [F.collection(db, 'bewoners'), F.where('org', '==', L.org)] : [col(soort)];
const uit = s => s.docs.map(d => { const v = d.data(); return { ...v, id: Number(d.id) || d.id, ts: ms(v.ts), klaar_ts: ms(v.klaar_ts) }; });
const vul = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === NU ? F.serverTimestamp() : v])), NU = Symbol('nu');
const bezoek = a => ({ device: a.visit, by: a.by, ts: a.op ?? a.ts, vol: a.vol ?? null, ...(a.kijk && { kijk: true }), ...(a.vak && { vak: a.vak, heel: !!a.heel }), ...(a.foto && { foto: a.foto, id: String(a.id) }) });
const bezoeken = () => [...L.acties.filter(a => a.visit).map(bezoek), ...wachtrij.filter(w => w.uid === L.uid && w.pad.endsWith('/visit')).map(w => ({ device: Number(w.pad.split('/')[2]), by: L.me.name, ts: w.op, vol: w.body.vol ?? null, ...(w.body.kijk && { kijk: true }), ...(w.body.vak && { vak: w.body.vak, heel: !!w.body.heel }) }))].sort((a, b) => a.ts - b.ts);
/** Alle bezoeken per asset, één keer uitgezocht zolang er niets bij komt. */
let perAsset = null; const bezoekVan = id => {
  const k = `${wachtrij.length}/${wachtrij.at(-1)?.op}`; if (perAsset?.a !== L.acties || perAsset.k !== k) { perAsset = { a: L.acties, k, m: new Map() }; for (const v of bezoeken()) { const l = perAsset.m.get(v.device); if (l) l.push(v); else perAsset.m.set(v.device, [v]); } }
  return perAsset.m.get(id) ?? [];
};
const kistje = () => ({
  NU, me: ik(), perk: L.perk, id: nieuwId, devices: () => L.devices, projects: () => L.projects,
  open: soort => L[soort], klaar: async soort => uit(await wacht(F.getDocs(F.query(...bron(soort), F.orderBy('klaar_ts', 'desc'), F.limit(50))))),
  tussen: async (soort, van, tot) => uit(await wacht(F.getDocs(F.query(...bron(soort), F.where('ts', '>=', F.Timestamp.fromMillis(van)), F.where('ts', '<', F.Timestamp.fromMillis(tot)))))),
  zet: async (soort, id, o) => {
    if (soort === 'fotos' && await bestanden.zet(L.org, id, o.data)) return;
    try { await wacht(F.setDoc(plekVan(soort, id), { ...vul(o), ...(soort === 'borden' && { org: L.org, ...TIJD() }) })); if (soort === 'borden') meteen('b', id, { ...o, org: L.org }); } // al aangekomen bij een eerdere poging? dan is het goed
    catch (e) { if (e.code !== 'permission-denied' || !['fotos', 'problemen', 'keuringen', 'veeglog', 'veegsporen'].includes(soort) || !(await F.getDoc(plekVan(soort, id))).exists()) throw e; }
  },
  wijzig: async (soort, id, o) => { await wacht(F.updateDoc(plekVan(soort, id), { ...vul(o), ...(soort === 'borden' && TIJD()) })); if (soort === 'borden') meteen('b', id, o); },
  weg: async (soort, id) => { if (soort === 'fotos') await bestanden.weg(L.org, id); if (soort !== 'borden') return wacht(F.deleteDoc(plekVan(soort, id))); const batch = F.writeBatch(db); batch.delete(plekVan(soort, id)); briefje(batch, 'b', id); await wacht(batch.commit()); meteen('b', id); },
  foto: async id => { const f = await bestanden.haal(L.org, id); if (f) return f; const s = await wacht(F.getDoc(docIn('fotos', id))); need(s.exists(), 'Deze foto is er niet meer'); return s.data().data; },
  bestellingen: async alle => (await wacht(F.getDocs(alle ? F.collection(db, 'bestellingen') : F.query(F.collection(db, 'bestellingen'), F.where('org', '==', L.org))))).docs.map(d => ({ ...d.data(), id: d.id, ts: ms(d.data().ts) ?? Date.now() })), bestelling: async id => (await wacht(F.getDoc(F.doc(db, 'bestellingen', id)))).data() ?? null,
  maakBestelling: (id, o) => wacht(F.setDoc(F.doc(db, 'bestellingen', id), { ...o, org: L.org, ts: F.serverTimestamp() })), wijzigBestelling: (id, o) => wacht(F.updateDoc(F.doc(db, 'bestellingen', id), o)), orgnaam: () => L.info.name,
  plaatprijs: async () => (await wacht(F.getDoc(F.doc(db, 'openbaar', 'prijzen')))).data()?.plaatje ?? TARIEF.plaatje, kosteninstel: async () => (await wacht(F.getDoc(docIn('instel', 'kosten')))).data() ?? null, zetKosteninstel: o => wacht(F.setDoc(docIn('instel', 'kosten'), o)),
  instel: async naam => (await wacht(F.getDoc(docIn('instel', naam)))).data() ?? null, zetInstel: (naam, o) => wacht(F.setDoc(docIn('instel', naam), o)), van: async (soort, id, veld = 'device') => uit(await wacht(F.getDocs(F.query(...bron(soort), F.where(veld, '==', id))))), een: async (soort, id) => (await wacht(F.getDoc(docIn(soort, id)))).data() ?? null,
  stijl: o => wacht(F.setDoc(F.doc(db, 'stijl', L.org), { ...o, naam: L.info.name })),
  oud: async (soort, voor) => uit(await wacht(F.getDocs(F.query(...bron(soort), F.where('klaar_ts', '<', F.Timestamp.fromMillis(voor)), F.orderBy('klaar_ts', 'desc'), F.limit(100))))),
  bezoeken: async (van, tot) => { // ouder dan een half jaar staat niet in deze browser
    const eerst = Date.now() - LEER, l = bezoeken(); if (van >= eerst) return l;
    const s = await wacht(F.getDocs(F.query(col('acties'), F.where('ts', '>=', F.Timestamp.fromMillis(van - 14 * DAG)), F.where('ts', '<', F.Timestamp.fromMillis(Math.min(tot, eerst))))));
    return [...s.docs.map(d => ({ ...d.data(), id: d.id, ts: ms(d.data().ts) })).filter(a => a.visit).map(bezoek), ...l].sort((a, b) => a.ts - b.ts);
  },
});

/** De rechten staan ook bij elke gebruiker, zodat de database ze zelf controleert. Kwamen er in een nieuwe versie rechten bij, dan zet de app van de beheerder ze hier goed. */
async function rolBij(l) {
  const scheef = (await F.getDocs(F.query(F.collection(db, 'users'), F.where('org', '==', l.org)))).docs.map(d => [d.ref, d.data(), rechtenVan(d.data().role, l.info.rollen)]).filter(([r, u, goed]) => r.id !== l.uid && u.role !== 'beheerder' && (u.rechten ?? []).join() !== goed.join());
  if (!scheef.length) return; const batch = F.writeBatch(db); for (const [r, , rechten] of scheef.slice(0, 450)) batch.update(r, { rechten }); await batch.commit();
}
/** Haalt oude, opgeloste meldingen weg, hooguit één keer per dag. */
async function ruimOp() {
  if (await winkel('readonly', k => k.get('opgeruimd')) > Date.now() - DAG) return;
  await opruimen(kistje()).then(async () => { // briefjes van wat allang weg is; elk toestel haalt elke week alles opnieuw op
    if (!heeft(ik(), 'weg')) return; const s = await F.getDocs(F.query(col('weg'), F.where('gw', '<', F.Timestamp.fromMillis(Date.now() - 3 * OPNIEUW)), F.limit(400))); if (s.empty) return; const batch = F.writeBatch(db); s.docs.forEach(d => batch.delete(d.ref)); await batch.commit();
  }).then(() => winkel('readwrite', k => k.put(Date.now(), 'opgeruimd'))).catch(e => console.warn('Opruimen:', e.message));
}

/* ---------- zonder internet: werk bewaren en later versturen ---------- */
let wachtrij = [], bezigRij = null;
const WACHTBAAR = /^\/(devices\/\d+\/visit|problemen|problemen\/\d+\/klaar|klussen\/\d+\/klaar|alerts\/[\w-]+\/ack|keuringen\/\d+|veegroutes\/\d+\/klaar)$/;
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

/* ---------- gebruikers, rollen en bedrijven (shared/team.js) ---------- */
/** Maakt een inlogaccount via een tweede, tijdelijke verbinding: anders zou je zelf ingelogd raken als je collega. */
async function maakLogin(email, bewaar) {
  const password = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(12)))).replace(/[+/]/g, 'x'), tweede = F.initializeApp(FIREBASE, 'collega-' + nieuwId()), a2 = F.getAuth(tweede);
  if (auth.emulatorConfig) F.connectAuthEmulator(a2, 'http://127.0.0.1:9099', { disableWarnings: true });
  const { user } = await F.createUserWithEmailAndPassword(a2, email, password); let uit;
  try { uit = await bewaar(user); } catch (e) { await F.deleteUser(user).catch(() => {}); throw e; } // anders blijft er een half account achter
  await F.signOut(a2); return { ...uit, password };
}
async function nieuwBedrijf(o, u, nieuw = 0) {
  const ref = F.doc(F.collection(db, 'orgs')), batch = F.writeBatch(db); batch.set(ref, { ...o, owner: u.id }); batch.set(F.doc(db, 'users', u.id), { org: ref.id, name: u.name, email: u.email, role: 'beheerder', ...(nieuw && { nieuw }), ...(o.tot && { tot: o.tot }) });
  await wacht(batch.commit()); return { id: ref.id };
}
const offerte = d => { const o = d.data(); return { ...o, id: d.id, antwoord: o.antwoord && { ...o.antwoord, ts: ms(o.antwoord.ts) ?? Date.now() } }; };
const ticket = d => ({ ...d.data(), id: d.id, ts: ms(d.data().ts) ?? Date.now(), laatst: ms(d.data().laatst) ?? Date.now() });
const teamkast = () => {
  const lees = async bron => Promise.all((await wacht(F.getDocs(bron))).docs.map(persoon)), persoon = async d => ({ id: d.id, ...d.data(), hoofd: await isHoofd(d.data().email) }), U = F.collection(db, 'users'), van = id => F.doc(db, 'users', String(id));
  const los = async (soort, id) => (await wacht(F.getDoc(F.doc(db, soort, id)))).data() ?? null, elk = async soort => Object.fromEntries((await wacht(F.getDocs(F.collection(db, soort)))).docs.map(d => [d.id, d.data()]));
  const bij = (org, o, l, p) => { if (l.length > 450) throw new Error('Dit zijn te veel gebruikers tegelijk'); const batch = F.writeBatch(db); batch.update(F.doc(db, 'orgs', org.id), o); l.forEach(u => batch.update(van(u.id), p)); return wacht(batch.commit()); };
  return {
    me: ik(), users: async org => (await lees(org === null ? U : F.query(U, F.where('org', '==', org)))).sort((a, b) => a.name.localeCompare(b.name, 'nl')),
    user: async id => { const s = await wacht(F.getDoc(van(id))).catch(() => null); return s?.exists() ? persoon(s) : null; }, org: async id => { const s = await wacht(F.getDoc(F.doc(db, 'orgs', String(id)))); return s.exists() ? { id: s.id, ...s.data() } : null; },
    orgs: async () => (await wacht(F.getDocs(F.collection(db, 'orgs')))).docs.map(d => ({ id: d.id, ...d.data(), name: nieuweNaam(d.data().name) })),
    maakUser: (org, u) => maakLogin(u.email, async user => { await wacht(F.setDoc(van(user.uid), { org: org.id, name: u.name, email: user.email, role: u.role, rechten: u.rechten, nieuw: 2, ...(org.dicht && { dicht: true }), ...(org.tot && { tot: org.tot }) })); }),
    gebieden: () => L.gebieden, nieuwId, zetGebieden: (l, wie) => { const batch = F.writeBatch(db); for (const [id, g] of l) if (g) batch.set(docIn('gebieden', id), g); else batch.delete(docIn('gebieden', id)); for (const [uid, v] of wie) batch.update(van(uid), { gebied: v }); return wacht(batch.commit()); },
    zetUser: (u, o) => wacht(F.updateDoc(van(u.id), o)), wegUser: u => wacht(F.deleteDoc(van(u.id))), reset: async u => { await F.sendPasswordResetEmail(auth, u.email); return { mail: true }; },
    zetRollen: (org, rollen, l, rechten) => bij(org, { rollen }, l, { rechten }), maakOrg: (o, u) => maakLogin(u.email, user => nieuwBedrijf(o, { id: user.uid, name: u.name, email: user.email }, 2)), zetOrg: (org, o, l) => bij(org, o, l, { dicht: o.dicht, tot: o.tot }),
    tarief: async () => { const [t, o] = await Promise.all([los('tarief', 'nu'), los('openbaar', 'prijzen')]); if (t && (!o || 'contact' in o)) F.setDoc(F.doc(db, 'openbaar', 'prijzen'), openbaar(t)).catch(() => {}); return t; }, // opgeslagen voordat het inlogscherm prijzen had
    zetTarief: t => { const b = F.writeBatch(db); b.set(F.doc(db, 'tarief', 'nu'), t); b.set(F.doc(db, 'openbaar', 'prijzen'), openbaar(t)); return wacht(b.commit()); },
    tickets: async ({ uid, klaar }) => (await wacht(F.getDocs(F.query(F.collection(db, 'tickets'), ...(uid ? [F.where('uid', '==', uid), F.where('org', '==', L.me.org)] : [klaar ? F.where('status', '==', 'klaar') : F.where('status', 'in', ['open', 'antwoord'])]))))).docs.map(ticket),
    ticket: async id => { const s = await wacht(F.getDoc(F.doc(db, 'tickets', id))).catch(() => null); return s?.exists() ? ticket(s) : null; }, wegTicket: id => wacht(F.deleteDoc(F.doc(db, 'tickets', id))),
    maakTicket: o => wacht(F.setDoc(F.doc(db, 'tickets', String(nieuwId())), { ...o, ts: F.serverTimestamp(), laatst: F.serverTimestamp() })), zetTicket: (t, o, nieuws) => wacht(F.updateDoc(F.doc(db, 'tickets', t.id), { ...o, ...(nieuws && { laatst: F.serverTimestamp() }) })),
    momenten: async vrij => (await wacht(F.getDocs(vrij ? F.query(F.collection(db, 'momenten'), F.where('uid', '==', '')) : F.collection(db, 'momenten')))).docs.map(d => d.data()),
    zetMomenten: async (aan, uit) => { const b = F.writeBatch(db); aan.forEach(ts => b.set(F.doc(db, 'momenten', String(ts)), { ts, uid: '', ticket: '' })); uit.forEach(ts => b.delete(F.doc(db, 'momenten', String(ts)))); await wacht(b.commit()); },
    boek: async (t, o, { oud, nieuw }) => {
      const b = F.writeBatch(db), M = ts => F.doc(db, 'momenten', String(ts)); if (nieuw) b.update(M(nieuw), { uid: t.uid, ticket: t.id }); if (oud) { const s = await wacht(F.getDoc(M(oud))).catch(() => null); if (s?.data()?.ticket === t.id) b.update(M(oud), { uid: '', ticket: '' }); }
      b.update(F.doc(db, 'tickets', t.id), { ...o, laatst: F.serverTimestamp() }); try { await wacht(b.commit()); } catch (e) { throw nieuw && ['permission-denied', 'not-found'].includes(e.code) ? new Error('Deze tijd is net bezet. Kies een andere.') : e; }
    },
    hulp: async org => (await wacht(F.getDoc(F.doc(db, 'hulp', String(org))))).data() ?? null, hulpen: async () => (await wacht(F.getDocs(F.collection(db, 'hulp')))).docs.map(d => ({ ...d.data(), org: d.id })), zetHulp: (org, h) => { const b = F.writeBatch(db); b.set(F.doc(db, 'hulp', org), h); b.delete(F.doc(db, 'hulpvraag', h.uid)); return wacht(b.commit()); },
    vraag: uid => los('hulpvraag', uid), vragen: async () => Object.values(await elk('hulpvraag')), zetVraag: (t, v) => wacht(F.setDoc(F.doc(db, 'hulpvraag', t.uid), v)), wegVraag: uid => wacht(F.deleteDoc(F.doc(db, 'hulpvraag', uid))), wegHulp: org => wacht(F.deleteDoc(F.doc(db, 'hulp', org))),
    interesse: async () => (await wacht(F.getDocs(F.collection(db, 'interesse')))).docs.map(d => ({ ...d.data(), id: d.id, ts: d.data().ts?.toMillis() ?? Date.now() })), zetInteresse: (id, o) => wacht(F.updateDoc(F.doc(db, 'interesse', id), o)), wegInteresse: id => wacht(F.deleteDoc(F.doc(db, 'interesse', id))),
    offertes: async () => (await wacht(F.getDocs(F.collection(db, 'offertes')))).docs.map(offerte), offerte: async id => { const s = await wacht(F.getDoc(F.doc(db, 'offertes', id))); return s.exists() ? offerte(s) : null; }, wegOfferte: id => wacht(F.deleteDoc(F.doc(db, 'offertes', id))),
    zetOfferte: (id, o) => wacht(F.setDoc(F.doc(db, 'offertes', id), o)), wijzigOfferte: (id, o) => wacht(F.updateDoc(F.doc(db, 'offertes', id), o)), offertegegevens: () => los('tarief', 'offerte'), zetOffertegegevens: g => wacht(F.setDoc(F.doc(db, 'tarief', 'offerte'), g)),
    facturen: async () => (await wacht(F.getDocs(F.collection(db, 'facturen')))).docs.map(d => ({ ...d.data(), id: d.id })), mijnFacturen: async () => (await wacht(F.getDocs(F.query(F.collection(db, 'facturen'), F.where('org', '==', L.org))))).docs.map(d => ({ ...d.data(), id: d.id })), kanMailen: true,
    gebruik: () => los('tarief', 'gebruik'), pushkeus: () => los('tarief', 'push'), zetPushkeus: o => wacht(F.setDoc(F.doc(db, 'tarief', 'push'), o)), kanPush: true,
    factuurinstel: () => los('tarief', 'factuur'), zetFactuurinstel: o => wacht(F.setDoc(F.doc(db, 'tarief', 'factuur'), o, { merge: true })),
    zetGeheim: (soort, inhoud, toon) => { const b = F.writeBatch(db), ref = F.doc(db, 'geheim', soort); if (inhoud) b.set(ref, inhoud); else b.delete(ref); b.set(F.doc(db, 'tarief', 'factuur'), { [soort]: toon }, { merge: true }); return wacht(b.commit()); },
    factuurtaak: async t => {
      const ref = F.doc(db, 'factuurtaak', L.uid); await wacht(F.setDoc(ref, { ...t, ts: F.serverTimestamp() })); let stop, wekker;
      const d = await new Promise((ja, nee) => { wekker = setTimeout(() => nee(new Error('De server antwoordt niet. Zet eerst de nieuwste versie live: npm run firebase:push')), 90000); stop = F.onSnapshot(ref, s => { if (s.data()?.klaar) ja(s.data()); }, nee); }).finally(() => { clearTimeout(wekker); stop?.(); }); if (d.fout) throw new Error(d.fout); return d.uit;
    },
    nieuwId, mails: async () => (await wacht(F.getDocs(F.collection(db, 'mail')))).docs.map(d => ({ ...d.data(), id: d.id })), mail: async id => { const s = await wacht(F.getDoc(F.doc(db, 'mail', id))); return s.exists() ? { ...s.data(), id: s.id } : null; }, maakMail: (id, o) => wacht(F.setDoc(F.doc(db, 'mail', id), o)),
    zetMails: l => { const b = F.writeBatch(db); l.forEach(([id, o]) => b.update(F.doc(db, 'mail', id), o)); return wacht(b.commit()); }, wegMails: l => { const b = F.writeBatch(db); l.forEach(id => b.delete(F.doc(db, 'mail', id))); return wacht(b.commit()); },
    contract: id => los('contracten', id), wens: id => los('aanvragen', id), contracten: () => elk('contracten'), wensen: () => elk('aanvragen'), zetContract: (id, c) => wacht(F.setDoc(F.doc(db, 'contracten', id), c)), zetWens: (id, w) => wacht(w ? F.setDoc(F.doc(db, 'aanvragen', id), w) : F.deleteDoc(F.doc(db, 'aanvragen', id))),
  };
};

/* ---------- pushberichten ---------- */
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const pushId = async s => b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s.endpoint))).slice(0, 40).replace(/[-_]/g, 'x');
const abonnement = async () => (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription();
const pushAf = async () => { const s = await abonnement().catch(() => null); if (!s) return; await wacht(F.deleteDoc(docIn('push', await pushId(s)))).catch(() => {}); await s.unsubscribe(); };

const table = [
  ['GET', /^\/state$/, () => {
    const x = alles();
    return zicht(binnen({ now: Date.now(), me: ik(), hulp: geldig(L.hulp) && !L.helpt && (L.me.role === 'beheerder' || L.hulp.uid === L.uid) ? L.hulp : null, hulpvraag: geldig(L.hulpvraag) ? L.hulpvraag : null, tiles: 'pdok', push: L.push, ...extraStand(kistje(), bezoeken()), org: { name: L.info.name, ...abonnementVan({}, L.info), limiet: limiet(L.info), rollen: L.info.rollen ?? {}, demo: false, kleur: L.stijl?.kleur ?? KLEUR, logo: L.stijl?.logo ?? '' },
      projects: L.projects.map(p => ({ ...p })), devices: x.map(y => y.d), alerts: x.flatMap(y => y.alerts.filter(a => !a.closed)).sort((a, b) => b.opened - a.opened), rules: regels() }));
  }],
  ['GET', /^\/alerts$/, () => mag('zmeld') && alles().flatMap(y => y.alerts.filter(a => a.closed)).sort((a, b) => b.closed - a.closed).slice(0, 100)],
  ['GET', /^\/trend$/, (_, b, q) => {
    mag('zdash|zanalyse');
    const [span, s] = bereik(q), stap = Math.max(s, 3600e3), p = L.devices.filter(d => String(d.project) === q.get('project') && d.type === q.get('type')).flatMap(reeks);
    return vakken(p, q.get('metric'), Date.now() - span, stap, Math.floor(Date.now() / stap) * stap);
  }],
  ['GET', /^\/devices\/(\d+)\/series$/, (id, b, q) => { mag('zgesch'); const [span, stap] = bereik(q); return vakken(reeks(vind(L.devices, id)), q.get('metric'), Date.now() - span, stap); }],
  ['GET', /^\/devices\/(\d+)$/, id => mag('zgesch') && ({ alerts: bekijk(vind(L.devices, id), regels()).alerts.slice(0, 20), commands: [], visits: zonderNamen(ik(), [...bezoekVan(Number(id))].reverse().slice(0, 20)) })],
  ['POST', /^\/devices$/, async (_, b) => {
    mag('plaats'); need(isAsset(b.type), 'Kies wat je wilt plaatsen');
    need(L.alle.length < limiet(L.info).devices, vol(L.info, 'devices'));
    const id = nieuwId(), bord = heeftCode(b.type) ? nieuwBord() : undefined, batch = F.writeBatch(db), d = { type: b.type, project: vind(L.projects, b.project).id, name: naam(b.name), ...plek(b), config: conf(b.type, b.config ?? {}) }; inPerk(d);
    batch.set(docIn('devices', id), { ...d, ...TIJD() }); const kaartje = { org: L.org, device: id, naam: TYPES[d.type].label, soort: d.type }; if (bord) batch.set(F.doc(db, 'borden', bord), { ...kaartje, ...TIJD() });
    await wacht(batch.commit()); meteen('d', id, d); if (bord) meteen('b', bord, kaartje); return { id, bord };
  }],
  ['POST', /^\/devices\/lijst$/, async (_, b) => { // een hele lijst uit een bestand
    mag('plaats'); const l = b.lijst, project = vind(L.projects, b.project).id; need(Array.isArray(l) && l.length > 0 && l.length <= LIJST, `Stuur 1 tot ${LIJST} assets tegelijk`); need(L.alle.length + l.length <= limiet(L.info).devices, vol(L.info, 'devices'));
    const nu = nieuwId(), rij = l.map((o, i) => { need(isAsset(o?.type), 'Kies wat je wilt plaatsen'); const id = nu + i * 1000; return { id, bord: heeftCode(o.type) ? nieuwBord() : null, d: { type: o.type, project, name: naam(o.name), ...plek(o), config: conf(o.type, o.config ?? {}) } }; }), ids = [], delen = [], buiten = L.perk ? rij.filter(r => !L.perk(r.d)).length : 0; need(!buiten, `${buiten === 1 ? '1 asset ligt' : `${buiten} assets liggen`} buiten je gebied`);
    for (let i = 0; i < rij.length; i += 10) delen.push(rij.slice(i, i + 10)); // de regels zoeken per QR-code de asset op, en dat mag maar een paar keer per keer
    const uit = await Promise.allSettled(delen.map(async deel => {
      const batch = F.writeBatch(db), kaartje = r => ({ org: L.org, device: r.id, naam: TYPES[r.d.type].label, soort: r.d.type }); for (const r of deel) { batch.set(docIn('devices', r.id), { ...r.d, ...TIJD() }); if (r.bord) batch.set(F.doc(db, 'borden', r.bord), { ...kaartje(r), ...TIJD() }); }
      await wacht(batch.commit()); for (const r of deel) { meteen('d', r.id, r.d); if (r.bord) meteen('b', r.bord, kaartje(r)); ids.push(r.id); }
    })); const mis = uit.find(u => u.status === 'rejected'); if (mis && !ids.length) throw mis.reason; return { ids, ...(mis && { mis: mis.reason.message }) };
  }],
  ['PATCH', /^\/devices\/(\d+)$/, async (id, b) => {
    mag('pas'); const d = vind(L.devices, id), batch = F.writeBatch(db);
    const anders = { name: naam(b.name ?? d.name), ...plek({ lat: b.lat ?? d.lat, lng: b.lng ?? d.lng }), config: conf(d.type, { ...d.config, ...b.config }) }; inPerk(anders); batch.update(docIn('devices', id), { ...anders, ...TIJD() });
    const bord = L.borden.find(x => x.device === d.id); if (bord && bord.naam !== TYPES[d.type].label) batch.update(F.doc(db, 'borden', bord.id), { naam: TYPES[d.type].label, ...TIJD() }); // openbaar: alleen de soort
    await wacht(batch.commit()); meteen('d', d.id, anders); return ok;
  }],
  ['POST', /^\/devices\/terug$/, async (_, b) => { // een net ingelezen lijst ongedaan maken
    mag('weg'); need(Array.isArray(b.ids) && b.ids.length > 0 && b.ids.length <= LIJST, `Stuur 1 tot ${LIJST} assets tegelijk`); const ids = new Set(b.ids.map(Number)), batch = F.writeBatch(db), borden = L.borden.filter(y => ids.has(y.device));
    for (const id of ids) { need(!vind(L.devices, id).codes?.length, 'Aan een van deze assets hangt al een sensor. Verwijder die eerst zelf.'); batch.delete(docIn('devices', id)); briefje(batch, 'd', id); } for (const y of borden) { batch.delete(F.doc(db, 'borden', y.id)); briefje(batch, 'b', y.id); }
    await wacht(batch.commit()); borden.forEach(y => meteen('b', y.id)); ids.forEach(id => meteen('d', id)); return ok;
  }],
  ['DELETE', /^\/devices\/(\d+)$/, async id => {
    mag('weg');
    const codes = [...new Set((vind(L.devices, id).codes ?? []).map(c => c.code))].filter(c => L.sensoren.get(c)?.device === Number(id));
    for (const code of codes) for (;;) { // eerst de metingen, in porties
      const l = await wacht(F.getDocs(F.query(F.collection(db, 'sensoren', code, 'metingen'), F.limit(400)))); if (l.empty) break;
      const batch = F.writeBatch(db); l.docs.forEach(m => batch.delete(m.ref)); await wacht(batch.commit());
    }
    const batch = F.writeBatch(db); codes.forEach(c => batch.delete(F.doc(db, 'sensoren', c))); batch.delete(docIn('devices', id)); briefje(batch, 'd', id); const oud = L.borden.filter(x => x.device === Number(id)); oud.forEach(x => { batch.delete(F.doc(db, 'borden', x.id)); briefje(batch, 'b', x.id); }); await wacht(batch.commit()); oud.forEach(x => meteen('b', x.id)); meteen('d', Number(id));
    codes.forEach(c => { L.reeks.delete(c); winkel('readwrite', k => k.delete(c)); }); return ok;
  }],
  ['POST', /^\/devices\/(\d+)\/visit$/, async (id, b) => { mag('werk'); const vol = b?.vol ?? null, kijk = b?.kijk === true, nr = /^\d{1,17}$/.test(b?.id ?? '') ? b.id : String(nieuwId()); need(kijk ? isVol(vol) : vol === null || isVol(vol), 'Kies hoe vol de bak was'); const d = vind(L.devices, id), vak = b?.vak ?? null; need(vak === null || delenVan(d.config.vorm).some(v => v.k === vak), 'Dit vak hoort niet meer bij het veld'); const foto = await zetFotos(kistje(), nr, b); await zetActie({ ...b, id: nr }, { visit: Number(id), ...(foto && { foto }), ...(vol !== null && { vol }), ...(kijk && { kijk }), ...(vak && { vak, ...(b.heel === true && { heel: true }) }) }); if (d.type !== 'bin' && !vak) { const laatst = Math.max(d.config.laatst ?? 0, b?.op ?? Date.now()); await wacht(F.updateDoc(docIn('devices', id), { 'config.laatst': laatst, ...TIJD() })); meteen('d', d.id, { config: { ...d.config, laatst } }); } if (!kijk || vol < 100) await geleegd(kistje(), Number(id), b?.op); return ok; }],
  ['POST', /^\/alerts\/([\w-]+)\/ack$/, async (id, b) => { mag('werk'); if (L.perk) vind(L.devices, id.split('-')[0]); return zetActie(b, { alert: id }); }],
  ['POST', /^\/projects$/, async (_, b) => {
    mag('project'); need(L.projects.length < limiet(L.info).projects, vol(L.info, 'projects'));
    const id = nieuwId(); await wacht(F.setDoc(docIn('projects', id), project(b))); return { id };
  }],
  ['PUT', /^\/projects\/(\d+)$/, async (id, b) => { mag('project'); await wacht(F.updateDoc(docIn('projects', id), project(b))); return ok; }],
  ['DELETE', /^\/projects\/(\d+)$/, async id => { mag('project'); need(!L.alle.some(d => String(d.project) === id), 'Verwijder eerst de assets in dit project'); await wacht(F.deleteDoc(docIn('projects', id))); return ok; }],
  ['PUT', /^\/rules\/([\w-]+)$/, async (id, b) => {
    mag('regels'); const r = regels().find(x => x.id === id), m = METRICS[r?.metric]; need(r, 'Regel niet gevonden');
    const value = b.value ?? r.value; need(Number.isFinite(value) && value >= m.min && value <= m.max, `${m.label} moet tussen ${m.min} en ${m.max} liggen`);
    await wacht(F.updateDoc(F.doc(db, 'orgs', L.org), { rules: { ...L.info.rules, [id]: { value, enabled: (b.enabled ?? r.enabled) ? 1 : 0 } } })); return ok;
  }],
  ['PUT', /^\/org$/, async (_, b) => { mag('stijl'); await wacht(F.updateDoc(F.doc(db, 'orgs', L.org), { name: naam(b.name) })); await wacht(F.setDoc(F.doc(db, 'stijl', L.org), { kleur: L.stijl?.kleur ?? KLEUR, logo: L.stijl?.logo ?? '', naam: naam(b.name) })); return ok; }],
  ['POST', /^\/password$/, async (_, b) => {
    const nieuw = wachtwoord(b.password); need(nieuw !== b.current, 'Kies een ander wachtwoord dan je huidige');
    await F.reauthenticateWithCredential(auth.currentUser, F.EmailAuthProvider.credential(auth.currentUser.email, b.current)).catch(e => { throw ['auth/invalid-credential', 'auth/wrong-password'].includes(e.code) ? new Error('Je huidige wachtwoord klopt niet') : e; });
    await F.updatePassword(auth.currentUser, nieuw); if (L.me.nieuw === 2) await wacht(F.updateDoc(F.doc(db, 'users', L.uid), { nieuw: 1 })); return ok;
  }],
  ['POST', /^\/gezien$/, async () => { if (L.me.nieuw === 1) await wacht(F.updateDoc(F.doc(db, 'users', L.uid), { nieuw: 0 })); return ok; }], // de uitleg bekeken of overgeslagen
  ['GET', /^\/push$/, async () => { const s = await abonnement(); if (!s) return { aan: false }; const d = await wacht(F.getDoc(docIn('push', await pushId(s)))).catch(() => null); return { aan: !!d?.exists(), wat: d?.data()?.wat }; }],
  ['POST', /^\/push$/, async (_, b) => {
    need(L.push, 'Pushberichten staan nog niet aan op de server'); need(await Notification.requestPermission() === 'granted', 'Je hebt meldingen geweigerd. Zet ze aan bij de instellingen van je telefoon of browser.');
    const reg = await navigator.serviceWorker.ready, sleutel = Uint8Array.from(atob(L.push.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
    const s = await reg.pushManager.getSubscription() ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: sleutel });
    await wacht(F.setDoc(docIn('push', await pushId(s)), { uid: L.uid, endpoint: s.endpoint, p256dh: b64(s.getKey('p256dh')), auth: b64(s.getKey('auth')), wat: b.wat === 'alles' ? 'alles' : 'dringend', ts: F.serverTimestamp() })); return ok;
  }],
  ['POST', /^\/push\/test$/, async (_, b) => { // een bericht naar iedereen met meldingen aan, of alleen naar jezelf; wacht op de uitslag van de server
    need(L.me.hoofd, 'Alleen het hoofdaccount kan dit versturen'); const tekst = String(b.tekst ?? '').trim(); need(tekst.length <= 150, 'Houd het bericht onder 150 tekens'); const kop = String(b.kop ?? '').trim(); need(kop.length <= 40, 'Houd de koptekst onder 40 tekens'); need(!kop || tekst, 'Typ ook een bericht'); const na = b.na ? 10 : 0, ref = F.doc(db, 'pushtest', L.uid); await wacht(F.setDoc(ref, { org: L.org, na, allen: !!b.allen, tekst, kop, ts: F.serverTimestamp() }));
    let stop, t; try { return await new Promise((ja, nee) => { t = setTimeout(() => nee(new Error('De server antwoordt niet. Zet eerst de nieuwste versie live: npm run firebase:push')), (na + (b.allen ? 180 : 40)) * 1000); stop = F.onSnapshot(ref, s => { const d = s.data(); if (d?.klaar) ja({ goed: d.goed, fout: d.fout }); }, nee); }); } finally { clearTimeout(t); stop?.(); }
  }],
  ['DELETE', /^\/push$/, async () => { await pushAf(); return ok; }],
  ['POST', /^\/logout$/, async () => {
    if (wachtrij.some(w => w.uid === L?.uid)) { await verstuurRij(); need(!wachtrij.some(w => w.uid === L?.uid), 'Er ligt nog werk klaar dat niet verstuurd is. Zorg voor internet en probeer het opnieuw.'); }
    if (L) await pushAf(); sluit(); await winkel('readwrite', k => k.clear()); await F.signOut(auth); return ok; }],
];
const zonder = { // werkt ook als je niet bent ingelogd
  'GET /public': () => ({ signup: false, reset: true }),
  'GET /prijzen': async () => (await wacht(F.getDoc(F.doc(db, 'openbaar', 'prijzen')))).data() ?? openbaar(TARIEF),
  'POST /interesse': async b => { // hooguit één per vijf seconden, van iedereen samen; zie firestore.rules
    need(navigator.onLine, 'Je hebt nu geen internet. Probeer het zo opnieuw.'); const v = interesseVan(b);
    for (let n = 0; ; n++) {
      const id = String(nieuwId()), batch = F.writeBatch(db); batch.set(F.doc(db, 'interesse', id), { ...v, ts: F.serverTimestamp(), status: 'nieuw', notitie: '' }); batch.set(F.doc(db, 'openbaar', 'interesse'), { gezien: F.serverTimestamp(), laatste: id });
      try { await wacht(batch.commit()); return ok; } catch (e) { if (e.code !== 'permission-denied') throw e; if (n > 1) throw new Error('Het is even druk. Probeer het over een minuut opnieuw.'); await new Promise(r => setTimeout(r, 5500)); }
    }
  },
  'POST /login': async b => { await F.signInWithEmailAndPassword(auth, b.email.trim(), b.password); await open(); return { ok: true, nieuw: L.me.nieuw ?? 0 }; },
  'POST /reset': async b => { await F.sendPasswordResetEmail(auth, b.email.trim()); return ok; },
  'POST /register': async b => { // alleen voor het hoofdaccount, de eerste keer
    need(await isHoofd(b.email), 'Je kunt niet zelf een account maken. Vraag je beheerder of MijnBOR.'); const name = naam(b.name, 'je naam'), org = naam(b.org, 'de naam van je organisatie'); wachtwoord(b.password);
    const { user } = await F.createUserWithEmailAndPassword(auth, b.email.trim(), b.password); await nieuwBedrijf({ name: org, plan: 'stad' }, { id: user.uid, name, email: user.email });
    await open(); return ok;
  },
};
/** De offerte achter de link in de mail. De klant heeft geen account. */
const briefRoute = {
  GET: async code => { const s = await wacht(F.getDoc(F.doc(db, 'offertes', code))); need(s.exists(), 'Deze offerte is niet gevonden. Controleer de link.'); return voorKlant(offerte(s)); },
  POST: async (code, b) => { need(navigator.onLine, 'Je hebt nu geen internet. Probeer het zo opnieuw.'); const a = antwoordVan(b); beantwoordbaar(await briefRoute.GET(code), a.antwoord.versie); await wacht(F.updateDoc(F.doc(db, 'offertes', code), { ...a, antwoord: { ...a.antwoord, ts: F.serverTimestamp() } })); return ok; },
};
const factuurRoute = async code => { const s = await wacht(F.getDoc(F.doc(db, 'facturen', code))); need(s.exists(), 'Deze factuur is niet gevonden. Controleer de link.'); return { ...s.data(), id: s.id }; };
/** De pagina achter de QR-code op een asset. Een bewoner heeft geen account. */
const bordRoute = {
  GET: async code => {
    const b = await wacht(F.getDoc(F.doc(db, 'borden', code))); need(b.exists(), 'Deze code is niet meer in gebruik'); need(!b.data().blok, GEBLOKKEERD);
    const s = (await wacht(F.getDoc(F.doc(db, 'stijl', b.data().org)))).data(); return { type: b.data().soort ?? 'bin', org: s?.naam ?? '', kleur: s?.kleur ?? KLEUR, logo: s?.logo ?? '' };
  },
  POST: async (code, body) => {
    const v = bewonerMelding(body), ref = F.doc(db, 'borden', code), b = (await wacht(F.getDoc(ref))).data(), id = String(nieuwId()), batch = F.writeBatch(db); need(b, 'Deze code is niet meer in gebruik'); need(!b.blok, GEBLOKKEERD);
    batch.set(F.doc(db, 'bewoners', id), { ...v, org: b.org, bord: code, device: b.device, ts: F.serverTimestamp(), status: 'open' }); batch.update(ref, { gezien: F.serverTimestamp(), laatste: id });
    try { await wacht(batch.commit()); } catch (e) { throw e.code === 'permission-denied' ? new Error('Er is net al iets gemeld over deze plek. Probeer het over een minuut opnieuw.') : e; } return ok;
  },
};
let standWekker;
/** Zonder internet laat de app de laatst bewaarde stand zien. Uitloggen wist die. */
async function stand() {
  const terug = async () => { await ingelogd; const b = auth.currentUser && await winkel('readonly', k => k.get('stand')); return b?.uid === auth.currentUser?.uid ? b.s : null; };
  if (!navigator.onLine && !L?.alles) { const s = await terug(); if (s) return s; }
  try { await open(); } catch (e) { const s = (e.weg || /unavailable|network-request-failed/.test(e.code)) && await terug(); if (s) return s; throw e; }
  await rijGelezen; if (navigator.onLine && wachtrij.some(w => w.uid === L.uid)) verstuurRij();
  const l = L, s = table[0][2](); clearTimeout(standWekker); standWekker = setTimeout(() => { if (L === l) winkel('readwrite', k => k.put({ uid: l.uid, s: { ...s, bewaard: s.now } }, 'stand')); }, l.devices.length > 1000 ? 2500 : 0); return s;
}
/** Alles wat MijnBOR in het account van een klant doet, komt eerst in het logboek van het ticket. Lukt dat niet, dan gebeurt het ook niet. */
let logrij = Promise.resolve();
const hulpLog = wat => logrij = logrij.catch(() => {}).then(async () => { const ref = F.doc(db, 'tickets', L.helpt.ticket), t = (await wacht(F.getDoc(ref))).data(); need(t, 'Het ticket bestaat niet meer'); need((t.log?.length ?? 0) < 300, 'Het logboek van dit ticket is vol. Maak een nieuw ticket.'); await wacht(F.updateDoc(ref, { log: [...t.log ?? [], { ts: Date.now(), wat }] })); });
async function route(method, path, body) {
  const [pad, vraag] = path.split('?'), q = new URLSearchParams(vraag);
  if (L.helpt) {
    if (method === 'DELETE' && pad === '/hulp') { await wacht(F.deleteDoc(F.doc(db, 'hulp', L.org))).catch(() => {}); return verlaat(); }
    need(hulpMag(method, pad, L.helpt.doen), GEENHULP); if (method !== 'GET') await hulpLog(hulpTekst(method, pad, L.devices.find(d => String(d.id) === /^\/devices\/(\d+)/.exec(pad)?.[1])?.name));
  }
  for (const [m, re, fn] of table) { const x = m === method && re.exec(pad); if (x) return await fn(x[1], body, q); }
  const e = await extraRoute(kistje(), method, pad, body, q) ?? await teamRoute(teamkast(), method, pad, body); if (e) return e.uit;
  throw new Error('Dit kan niet in deze versie');
}
window.borCloud = {
  project: FIREBASE.projectId, meld: MELD, live: f => { ping = f; },
  api: async (method, path, body) => {
    try {
      const [pad] = path.split('?'), bord = /^\/bord\/(\w+)$/.exec(pad), los = zonder[`${method} ${pad}`];
      if (los) return await los(body);
      const brief = /^\/offerte\/(\w+)$/.exec(pad); if (brief) { need(leesBord(brief[1]), 'Deze link klopt niet'); return await briefRoute[method](brief[1], body); }
      const fac = method === 'GET' && /^\/factuur\/(\w+)$/.exec(pad); if (fac) { need(leesBord(fac[1]), 'Deze link klopt niet'); return await factuurRoute(fac[1]); }
      if (bord) { need(leesBord(bord[1]), 'Deze code klopt niet'); return await bordRoute[method](bord[1], body); }
      if (pad === '/state') return await stand();
      if (method === 'POST' && !HULP && !navigator.onLine && WACHTBAAR.test(pad)) return await achteraan(pad, body);
      need(method === 'GET' || navigator.onLine, 'Dit kan niet zonder internet');
      await open(); return await route(method, path, body);
    } catch (e) { throw leesbaar(e); }
  },
};
await import('./app.js');
