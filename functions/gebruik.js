// Telt één keer per dag hoeveel elk bedrijf de app gebruikt, en ruimt oude foto's op. Alleen aantallen: geen namen en niet wie wat deed.
import { getAuth } from 'firebase-admin/auth';
import { Timestamp } from 'firebase-admin/firestore';
import { WEKEN, nieuwStil, telling } from './shared/gebruik.js';
import { BEWAAR_FOTO } from './shared/foto.js';
import { BEWAAR_SPOOR } from './shared/spoor.js';

const DAG = 864e5, tel = async q => (await q.count().get()).data().count, moment = n => Timestamp.fromMillis(n);
/** Wanneer iedereen de app het laatst opende. Dat weet Firebase van het inloggen; op de telefoon blijft iemand ingelogd, maar de sleutel wordt elk uur dat je hem gebruikt vernieuwd. */
async function gezienVan(uids) {
  const uit = new Map(); for (let i = 0; i < uids.length; i += 100) for (const u of (await getAuth().getUsers(uids.slice(i, i + 100).map(uid => ({ uid })))).users) uit.set(u.uid, Math.max(0, ...[u.metadata.lastRefreshTime, u.metadata.lastSignInTime].filter(Boolean).map(t => Date.parse(t) || 0))); return uit;
}
async function eenBedrijf(o, users, gezien, nu) {
  const week = (soort, w) => tel(o.ref.collection(soort).where('ts', '>', moment(nu - (WEKEN - w) * 7 * DAG)).where('ts', '<=', moment(nu - (WEKEN - 1 - w) * 7 * DAG)));
  const [assets, laatste, ...n] = await Promise.all([tel(o.ref.collection('devices')), o.ref.collection('acties').orderBy('ts', 'desc').limit(1).get(), ...Array.from({ length: WEKEN }, async (_, w) => await week('acties', w) + await week('problemen', w))]);
  return { ...telling({ assets, weken: n, laatst: laatste.docs[0]?.data().ts?.toMillis() ?? 0, gezien: users.map(u => gezien.get(u) ?? 0) }, nu), begin: o.createTime.toMillis() };
}
/** Geeft de bedrijven die sinds gisteren zijn gaan afhaken, of null als er vandaag al is geteld. */
export async function telAlles(db, nu = Date.now()) {
  const ref = db.doc('tarief/gebruik'), oud = (await ref.get()).data(); if (oud && nu - oud.ts < 20 * 36e5) return null;
  const [orgs, users] = await Promise.all([db.collection('orgs').get(), db.collection('users').select('org', 'uit').get()]), gezien = await gezienVan(users.docs.map(u => u.id)), nieuw = {}, namen = {};
  for (const o of orgs.docs) try { // gaat het bij één bedrijf mis, dan tellen de andere gewoon mee
    nieuw[o.id] = await eenBedrijf(o, users.docs.filter(u => u.data().org === o.id && !u.data().uit).map(u => u.id), gezien, nu); namen[o.id] = o.data().name;
    for (const [soort, lang] of [['fotos', BEWAAR_FOTO], ['veegsporen', BEWAAR_SPOOR]]) { const weg = await o.ref.collection(soort).where('ts', '<', moment(nu - lang)).limit(200).get(); if (!weg.empty) { const b = db.batch(); weg.docs.forEach(d => b.delete(d.ref)); await b.commit(); } }
  } catch (e) { console.warn('Tellen', o.id, e.message); if (oud?.orgs[o.id]) nieuw[o.id] = oud.orgs[o.id]; }
  await ref.set({ ts: nu, orgs: nieuw }); const dicht = new Set(orgs.docs.filter(o => o.data().dicht || o.data().tot && o.data().tot < nu).map(o => o.id));
  return nieuwStil(oud?.orgs, nieuw, nu).filter(id => !dicht.has(id)).map(id => ({ id, naam: namen[id], g: nieuw[id] }));
}
