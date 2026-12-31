// Het maandrapport per mail: in de eerste dagen van de maand krijgt elke klant een pdf over de vorige maand, via de mailserver van het hoofdaccount.
import { inflateSync, deflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { verlopen } from './shared/abonnement.js';
import { KLEUR, PROBLEEM } from './shared/extra.js';
import { mailFout } from './shared/factuurwerk.js';
import { FIREBASE } from './shared/firebase.js';
import { gebeurd, maandCijfers, maandFotos, maandMail, maandPdf, rapportInstel, vorigeMaand } from './shared/maandrapport.js';
import { nieuweNaam } from './shared/offerte.js';
import { mailer } from './factuur.js';

const DAG = 864e5, ms = d => { const v = d.data(); return { ...v, id: Number(d.id) || d.id, ts: v.ts?.toMillis?.() ?? v.ts, klaar_ts: v.klaar_ts?.toMillis?.() ?? v.klaar_ts }; }, t = n => Timestamp.fromMillis(n);
/** Wat shared/maandrapport.js nodig heeft, uit de database van één bedrijf. */
async function kast(db, o) {
  const [d, p] = await Promise.all([o.ref.collection('devices').get(), o.ref.collection('projects').get()]), devices = d.docs.map(y => ({ config: {}, ...y.data(), id: Number(y.id) }));
  const bron = s => s === 'bewoners' ? db.collection('bewoners').where('org', '==', o.id) : o.ref.collection(s);
  return {
    devices: () => devices, projects: () => p.docs.map(y => ({ ...y.data(), id: Number(y.id) || y.id })), instel: async naam => (await o.ref.collection('instel').doc(naam).get()).data() ?? null,
    tussen: async (s, van, tot) => (await bron(s).where('ts', '>=', t(van)).where('ts', '<', t(tot)).get()).docs.map(ms), klaar: async s => (await bron(s).orderBy('klaar_ts', 'desc').limit(200).get()).docs.map(ms),
    bezoeken: async (van, tot) => (await o.ref.collection('acties').where('ts', '>=', t(van - 14 * DAG)).where('ts', '<', t(tot)).get()).docs.map(y => ({ ...y.data(), id: y.id })).filter(a => a.visit).map(a => ({ id: a.id, device: a.visit, by: a.by, ts: a.op ?? a.ts.toMillis(), vol: a.vol ?? null, kijk: a.kijk, vak: a.vak, heel: a.heel, foto: a.foto })).sort((a, b) => a.ts - b.ts),
    foto: async id => {
      try { const [b] = await getStorage().bucket(FIREBASE.storageBucket).file(`orgs/${o.id}/fotos/${id}`).download(); return 'data:image/jpeg;base64,' + b.toString('base64'); } catch { return (await o.ref.collection('fotos').doc(String(id)).get()).data()?.data ?? null; } // foto's van voor de bestandsopslag staan in de database
    },
  };
}
/** Een png-logo (8 bits, met of zonder doorzicht) op wit, klaar voor de pdf. Een ander soort bestand: geen logo. */
export function logoVan(data) {
  if (/^data:image\/jpeg;/.test(data ?? '')) return data; if (!/^data:image\/png;/.test(data ?? '')) return null;
  try {
    const b = Buffer.from(data.split(',')[1], 'base64'), w = b.readUInt32BE(16), h = b.readUInt32BE(20), n = { 2: 3, 6: 4 }[b[25]]; if (b[24] !== 8 || !n || b[28] || w * h > 1e6) return null;
    const stukken = []; for (let i = 8; i < b.length;) { const l = b.readUInt32BE(i); if (b.toString('latin1', i + 4, i + 8) === 'IDAT') stukken.push(b.subarray(i + 8, i + 8 + l)); i += 12 + l; }
    const rauw = inflateSync(Buffer.concat(stukken), { maxOutputLength: (w * n + 1) * h }), rij = w * n, uit = Buffer.alloc(w * h * 3); let voor = Buffer.alloc(rij);
    for (let y = 0; y < h; y++) {
      const f = rauw[y * (rij + 1)], r = Buffer.from(rauw.subarray(y * (rij + 1) + 1, (y + 1) * (rij + 1)));
      for (let i = 0; i < rij; i++) { const a = i >= n ? r[i - n] : 0, o = voor[i], c = i >= n ? voor[i - n] : 0; let p = 0; if (f === 1) p = a; else if (f === 2) p = o; else if (f === 3) p = (a + o) >> 1; else if (f === 4) { const s = a + o - c, da = Math.abs(s - a), db = Math.abs(s - o), dc = Math.abs(s - c); p = da <= db && da <= dc ? a : db <= dc ? o : c; } r[i] = r[i] + p & 255; }
      for (let x = 0; x < w; x++) { const dek = n === 4 ? r[x * 4 + 3] / 255 : 1; for (let k = 0; k < 3; k++) uit[(y * w + x) * 3 + k] = Math.round(r[x * n + k] * dek + 255 * (1 - dek)); } voor = r;
    }
    return { data: deflateSync(uit).toString('latin1'), px: w, py: h };
  } catch { return null; }
}
/** Maakt de pdf's van één bedrijf. Een project waar niets is gebeurd, slaat hij over. */
async function pdfs(db, o, maand, kosten) {
  const k = await kast(db, o), stijl = (await db.doc('stijl/' + o.id).get()).data(), rijen = [], bijlagen = [];
  for (const p of k.projects().slice(0, 40)) { if (bijlagen.length >= 8) break; const r = await maandCijfers(k, p.id, maand, { kosten }); if (!gebeurd(r)) continue; const inhoud = maandPdf({ r, org: o.data().name, project: p.name, kleur: stijl?.kleur ?? KLEUR, logo: logoVan(stijl?.logo), fotos: await maandFotos(r, k.foto), soorten: PROBLEEM }); rijen.push({ project: p.name, r }); bijlagen.push({ naam: `maandrapport-${maand}-${p.name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project'}.pdf`, inhoud, soort: 'application/pdf' }); }
  return { rijen, bijlagen };
}
/** Stuurt wat nog niet is gestuurd. Per bedrijf en maand staat bij wie het al is aangekomen, dus nooit twee keer. Geeft de fout van de mailserver terug, of niets. */
export async function maandRonde(db, datum, stop) {
  const s = (await db.doc('geheim/mail').get()).data(); if (!s) return ''; const maand = vorigeMaand(datum), van = nieuweNaam((await db.doc('tarief/factuur').get()).data()?.naam || 'MijnBOR'), stuur = mailer(s), link = `https://${process.env.GCLOUD_PROJECT}.web.app/`; let fout = '';
  const [orgs, users] = await Promise.all([db.collection('orgs').get(), db.collection('users').get()]);
  for (const o of orgs.docs) {
    if (Date.now() > stop) break; const g = o.data(), ref = db.doc(`rapporten/${o.id}_${maand}`); if (g.dicht || verlopen(g.tot) || g.zonder?.includes('rapport')) continue;
    try { // gaat het bij één bedrijf mis, dan krijgt de rest het rapport gewoon
      const al = (await ref.get()).data() ?? { naar: [], keer: 0 }; if (al.klaar || al.keer >= 5) continue; const inst = rapportInstel((await o.ref.collection('instel').doc('rapport').get()).data());
      const naar = inst.aan ? [...new Set([...users.docs.map(u => u.data()).filter(u => u.org === o.id && u.role === 'beheerder' && !u.uit && !u.dicht).map(u => u.email?.toLowerCase()).filter(Boolean), ...inst.mee])] : []; if (!naar.length) { await ref.set({ ...al, klaar: true, ts: Date.now() }); continue; }
      await ref.set({ ...al, keer: al.keer + 1, ts: Date.now() }); const { rijen, bijlagen } = await pdfs(db, o, maand, inst.kosten); if (!rijen.length) { await ref.set({ ...al, klaar: true, leeg: true, ts: Date.now() }); continue; }
      const m = maandMail({ org: g.name, maand, rijen, link, van }), klaar = [...al.naar]; let mis = 0;
      for (const aan of naar) { const h = createHash('sha256').update(aan).digest('hex').slice(0, 24); if (klaar.includes(h)) continue; try { await stuur({ naam: van, aan, ...m, bijlagen }); klaar.push(h); await ref.update({ naar: klaar }); } catch (e) { mis++; fout ||= mailFout(e); if (['EAUTH', 'ECONNECTION', 'ETIMEDOUT', 'EDNS', 'ESOCKET'].includes(e.code)) { await ref.set({ ...al, naar: klaar, ts: Date.now() }); return fout; } } } // ligt de mailserver eruit, dan telt het niet als poging
      if (!mis) await ref.update({ klaar: true });
    } catch (e) { console.warn('Maandrapport', o.id, e.message); }
  }
  return fout;
}
