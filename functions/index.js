// Pushberichten. Draait alleen met het Blaze-abonnement; zonder dit werkt de rest van de app gewoon.
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { onDocumentCreated, onDocumentUpdated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { setGlobalOptions } from 'firebase-functions/v2';
import * as webpush from 'web-push';
import { LEER, berichtBetaald, berichtBewoner, berichtFactuur, berichtInteresse, berichtKlus, berichtOchtend, berichtOfferte, berichtRit, berichtTest, berichtTicket, bijMeting, goedAdres, regels, beurtenVandaag, voor, volleBakken } from './push.js';
import { heeft, isHoofd, rechtenVan } from './shared/rechten.js';
import { planVandaag, werkVoor } from './shared/plan.js';
import { perkVan } from './shared/gebied.js';
import { betalingen, factuurRonde, factuurtaak } from './shared/factuurwerk.js';
import { nlTijd } from './shared/toets.js';
import { opslag } from './factuur.js';

initializeApp(); setGlobalOptions({ region: 'europe-west1', maxInstances: 3, memory: '256MiB' }); // een grens aan de kosten
const db = getFirestore(), geheim = db.doc('geheim/push');

async function sleutels() {
  const s = await geheim.get(); if (s.exists) return s.data();
  const k = webpush.generateVAPIDKeys();
  await db.runTransaction(async t => { if ((await t.get(geheim)).exists) return; t.set(geheim, k); t.set(db.doc('openbaar/push'), { sleutel: k.publicKey }); });
  return (await geheim.get()).data();
}
/** recht: alleen naar wie dit mag zien. Geeft per toestel terug of het bericht is aangenomen: 0 is goed, anders de foutcode. */
async function stuur(org, bericht, filter = () => true, recht = 'kijker') {
  const l = (await db.collection(`orgs/${org}/push`).get()).docs.filter(d => voor(bericht, d.data()) && filter(d.data())); if (!l.length) return [];
  const k = await sleutels(), rollen = recht === 'kijker' ? {} : (await db.doc('orgs/' + org).get()).data()?.rollen, vapid = { subject: `https://${process.env.GCLOUD_PROJECT}.web.app`, publicKey: k.publicKey, privateKey: k.privateKey };
  const { ernst, ...inhoud } = bericht;
  return (await Promise.all(l.map(async d => {
    const s = d.data(), u = await db.doc('users/' + s.uid).get();
    if (u.data()?.org !== org || !goedAdres(s.endpoint)) { await d.ref.delete(); return; } // collega verwijderd
    if (u.data().uit || u.data().dicht) return; // account staat uit
    if (!heeft({ role: u.data().role, rechten: rechtenVan(u.data().role, rollen) }, recht)) return;
    if (process.env.FUNCTIONS_EMULATOR) { console.log('PUSH', JSON.stringify(inhoud)); return 0; }
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(inhoud), { vapidDetails: vapid, TTL: 6 * 3600, urgency: 'high' }); return 0; }
    catch (e) { if ([404, 410].includes(e.statusCode)) await d.ref.delete(); else console.warn('Push mislukt', e.statusCode ?? e.message); return e.statusCode ?? 1; }
  }))).filter(c => c !== undefined);
}
/** Wie aan een gebied is gekoppeld, krijgt alleen bericht over assets daarbinnen. */
const gebieden = async org => (await db.collection(`orgs/${org}/gebieden`).get()).docs.map(d => ({ ...d.data(), id: d.id }));
const inGebied = async (org, d) => { const l = await gebieden(org); return s => perkVan(s.uid, l)?.(d) ?? true; };
async function naarHoofd(bericht) { for (const u of (await db.collection('users').get()).docs) if (await isHoofd(u.data().email)) await stuur(u.data().org, bericht, s => s.uid === u.id); }
/** Leest de plek en de regels bij een sensor. Een sensor die is vervangen, telt niet meer. */
async function plek(code, s) {
  const [d, o] = await Promise.all([db.doc(`orgs/${s.org}/devices/${s.device}`).get(), db.doc('orgs/' + s.org).get()]);
  return d.exists && d.data().codes?.at(-1)?.code === code ? { device: { ...d.data(), id: s.device }, rules: regels(o.data()?.rules) } : null;
}
export const meting = onDocumentUpdated('sensoren/{code}', async e => {
  const na = e.data.after.data(), voorheen = e.data.before.data(); if (!na.actief || na.laatste === voorheen.laatste) return;
  const p = await plek(e.params.code, na); if (!p) return;
  const ref = db.doc('pushstand/' + e.params.code);
  const bericht = await db.runTransaction(async t => {
    const oud = (await t.get(ref)).data(); if (oud?.laatste === na.laatste) return null; // Firebase kan hetzelfde bericht twee keer aanbieden
    const r = bijMeting(p.device, na, oud?.stand ?? {}, p.rules); t.set(ref, { laatste: na.laatste, stand: r.stand }); return r.bericht;
  });
  if (bericht) await stuur(na.org, bericht, await inGebied(na.org, p.device), 'zmeld');
});
export const ronde = onDocumentCreated('orgs/{org}/ritten/{id}', async e => { const r = e.data.data(), van = (await db.collection('users').where('org', '==', e.params.org).where('name', '==', r.by).get()).docs.map(d => d.id); if (!van.includes(r.voor)) await stuur(e.params.org, berichtRit(r), s => s.uid === r.voor); });
export const klus = onDocumentCreated('orgs/{org}/klussen/{id}', async e => { const k = e.data.data(); if (!k.titel || !k.voor || (await db.doc('users/' + k.voor).get()).data()?.name === k.by) return; await stuur(e.params.org, berichtKlus(k), s => s.uid === k.voor); });
export const bewoner = onDocumentCreated('bewoners/{id}', async e => { const b = e.data.data(), d = await db.doc(`orgs/${b.org}/devices/${b.device}`).get(); if (d.exists) await stuur(b.org, berichtBewoner(b, d.data().name), await inGebied(b.org, d.data()), 'zprob'); });
/** Iemand vraagt op het inlogscherm een offerte of demo aan: een bericht naar het hoofdaccount. */
export const interesse = onDocumentCreated('interesse/{id}', e => naarHoofd(berichtInteresse(e.data.data())));
/** De klant geeft antwoord op een offerte. */
export const offerte = onDocumentUpdated('offertes/{id}', async e => { const na = e.data.after.data(); if (na.status !== e.data.before.data().status && ['akkoord', 'nee'].includes(na.status)) await naarHoofd(berichtOfferte(na)); });
/** Een nieuw ticket of een reactie van een klant gaat naar het hoofdaccount, een antwoord naar de klant. */
export const ticket = onDocumentCreated('tickets/{id}', e => naarHoofd(berichtTicket(e.data.data(), `Ticket van ${e.data.data().orgnaam}`)));
export const ticketnieuws = onDocumentUpdated('tickets/{id}', async e => {
  const na = e.data.after.data(), van = e.data.before.data(), erbij = na.berichten.length > van.berichten.length, laatste = na.berichten.at(-1);
  if (erbij && laatste.van === 'klant') return naarHoofd(berichtTicket(na, `Ticket van ${na.orgnaam}`));
  if (!na.gelezen && (erbij || na.status !== van.status)) await stuur(na.org, berichtTicket(na, na.status === 'klaar' ? 'Opgelost' : 'Antwoord op je ticket'), s => s.uid === na.uid);
});
/** Het hoofdaccount stuurt een bericht naar iedereen met meldingen aan, bij alle bedrijven, of alleen naar zichzelf: meteen of na 10 seconden zodat je de app kunt sluiten. */
export const pushtest = onDocumentWritten({ document: 'pushtest/{uid}', timeoutSeconds: 300 }, async e => {
  const d = e.data.after.data(), uid = e.params.uid; if (!d || d.klaar) return; const u = (await db.doc('users/' + uid).get()).data(); if (!u || u.org !== d.org || !await isHoofd(u.email)) return;
  if (d.na) await new Promise(r => setTimeout(r, 10000)); const l = [], bericht = berichtTest(d.ts.toMillis(), d.tekst, d.kop); // vaste tag: biedt Firebase het twee keer aan, dan zie je het toch maar één keer
  if (!d.allen) l.push(...await stuur(d.org, bericht, s => s.uid === uid));
  else for (const orgs = (await db.collection('orgs').select().get()).docs.map(o => o.id); orgs.length;) l.push(...(await Promise.all(orgs.splice(0, 5).map(o => stuur(o, bericht)))).flat());
  await e.data.after.ref.set({ ...d, klaar: true, goed: l.filter(c => !c).length, fout: l.filter(Boolean) });
});
/** Facturen: elk uur kijken of er een aan de beurt is en of er betaald is. Versturen gebeurt overdag. */
const factuurpost = async (soort, f) => { try { if (soort === 'nieuw') await stuur(String(f.org), berichtFactuur(f), () => true, 'beheerder'); else await naarHoofd(berichtBetaald(f)); } catch (e) { console.warn('Bericht bij factuur', e.message); } };
export const facturen = onSchedule({ schedule: '10 * * * *', timeZone: 'Europe/Amsterdam', timeoutSeconds: 540 }, async () => { const k = opslag(db, factuurpost); await betalingen(k); const { uur } = nlTijd(Date.now()); if (uur >= 8 && uur < 20) await factuurRonde(k); });
/** Een knop van het hoofdaccount bij Facturen. De uitslag komt in hetzelfde document. */
export const factuurknop = onDocumentWritten({ document: 'factuurtaak/{uid}', timeoutSeconds: 300 }, async e => {
  const d = e.data.after.data(), ref = e.data.after.ref; if (!d || d.klaar) return; const u = (await db.doc('users/' + e.params.uid).get()).data(); if (!u || !await isHoofd(u.email)) return;
  if (!await db.runTransaction(async t => { const n = (await t.get(ref)).data(); if (!n || n.bezig || n.klaar || !n.ts.isEqual(d.ts)) return false; t.update(ref, { bezig: true }); return true; })) return; // Firebase kan hetzelfde twee keer aanbieden
  let uit; try { uit = { uit: await factuurtaak(opslag(db, factuurpost, u.email), d), fout: '' }; } catch (err) { console.warn('Factuurtaak', err.message); uit = { uit: null, fout: err.constructor === Error && !err.code ? err.message : 'Dit lukte niet. Probeer het zo nog een keer.' }; }
  await ref.set({ ...d, klaar: true, ...uit });
});
/** Elk kwartier: sleutels klaarzetten, zodat iedereen meldingen kan aanzetten. */
export const klok = onSchedule('every 15 minutes', async () => { await sleutels(); });
/** Elke ochtend om 7 uur: welke bakken zijn waarschijnlijk vol, en welke andere assets zijn vandaag aan de beurt? */
export const ochtend = onSchedule({ schedule: '0 7 * * *', timeZone: 'Europe/Amsterdam' }, async () => {
  const nu = Date.now(), ms = d => ({ ...d.data(), id: Number(d.id) || d.id, ts: d.data().ts?.toMillis() });
  for (const o of (await db.collection('orgs').get()).docs) {
    if ((await o.ref.collection('push').limit(1).get()).empty) continue; // niemand krijgt meldingen
    const vol = q => q.where('status', '==', 'open').where('soort', '==', 'vol').get(), [d, l, kl, p, b] = await Promise.all([o.ref.collection('devices').get(), o.ref.collection('acties').where('ts', '>', Timestamp.fromMillis(nu - LEER)).get(), o.ref.collection('klussen').where('status', '==', 'open').get(), vol(o.ref.collection('problemen')), vol(db.collection('bewoners').where('org', '==', o.id))]);
    const alle = d.docs.map(y => ({ ...y.data(), id: Number(y.id) })), acties = l.docs.map(ms), klussen = kl.docs.map(ms), gemeld = [...p.docs, ...b.docs].map(ms), wetten = regels(o.data().rules), leden = (await db.collection('users').where('org', '==', o.id).get()).docs;
    const kaart = await gebieden(o.id);
    for (const u of leden) { // een beheerder ziet al het werk, een ander alleen het eigen werk en wat nog niet is verdeeld
      const perk = perkVan(u.id, kaart), mijn = u.data().role === 'beheerder' ? { assets: alle, klussen } : werkVoor(u.id, perk ? alle.filter(perk) : alle, klussen), plan = planVandaag(mijn.assets, mijn.klussen, acties, nu), eigen = mijn.assets.filter(y => !plan.elders.has(y.id));
      const beurten = [...plan.extra, ...beurtenVandaag(eigen, acties, nu)], bakken = volleBakken(eigen, acties, gemeld, wetten, nu);
      if (bakken.length || beurten.length) await stuur(o.id, berichtOchtend(bakken, beurten), s => s.uid === u.id);
    }
  }
});
