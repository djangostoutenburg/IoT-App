// Facturen op Firebase: de opslag en de mail voor shared/factuurwerk.js.
import nodemailer from 'nodemailer';
import { alleGegevens } from './shared/factuur.js';
import { APP } from './shared/firebase.js';

const TEST = !!process.env.FUNCTIONS_EMULATOR;
/** De mail gaat via de mailserver van het hoofdaccount zelf, altijd over een beveiligde verbinding. */
export function mailer(s) {
  const t = nodemailer.createTransport({ host: s.host, port: s.poort, secure: s.poort === 465, requireTLS: !TEST && s.poort !== 465, ignoreTLS: TEST, auth: { user: s.gebruiker, pass: s.wachtwoord }, connectionTimeout: 20000, greetingTimeout: 20000, socketTimeout: 30000 });
  return m => t.sendMail({ from: { name: m.naam, address: s.afzender }, to: { name: '', address: m.aan }, ...(m.antwoord && { replyTo: m.antwoord }), subject: m.onderwerp, text: m.tekst, html: m.html, disableFileAccess: true, disableUrlAccess: true, ...(m.bijlagen && { attachments: m.bijlagen.map(b => ({ filename: b.naam, content: Buffer.from(b.inhoud), contentType: b.soort })) }) });
}
export function opslag(db, meld, eigenMail = '') {
  const los = async pad => (await db.doc(pad).get()).data() ?? null, lijst = async q => (await q.get()).docs.map(d => ({ ...d.data(), id: d.id })), F = db.collection('facturen'), NR = db.doc('tarief/factuurnr');
  return {
    eigenMail, meld, gegevens: async () => alleGegevens(await los('tarief/offerte'), await los('tarief/factuur')),
    klanten: async () => (await db.collection('contracten').where('factuur.aan', '==', true).get()).docs.map(d => d.id),
    teVersturen: () => lijst(F.where('mail.status', 'in', ['wacht', 'bezig', 'fout'])),
    openstaand: () => lijst(F.where('status', '==', 'open')), bestelling: id => los('bestellingen/' + id),
    tx: ({ org, factuur, bestelling }, fn) => db.runTransaction(async t => {
      const lees = async pad => (await t.get(db.doc(pad))).data() ?? null, contract = org ? await lees('contracten/' + org) : null, o = org ? await lees('orgs/' + org) : null, nr = (await t.get(NR)).data(), f = factuur ? await lees('facturen/' + factuur) : null, b = bestelling ? await lees('bestellingen/' + bestelling) : null;
      const dubbel = !!contract?.factuur?.volgende && (await t.get(F.where('org', '==', org).where('periode.van', '==', contract.factuur.volgende))).docs.some(d => d.data().soort === 'factuur' && !d.data().los && d.data().status !== 'credit');
      const uit = fn({ org: o && { id: org, name: o.name, tot: o.tot ?? 0, dicht: !!o.dicht }, contract, nr, factuur: f && { ...f, id: factuur }, bestelling: b, dubbel }); if (!uit) return null;
      if (uit.nr) t.set(NR, uit.nr); if (uit.nieuw) { const { id, ...n } = uit.nieuw; t.create(F.doc(id), n); } if (uit.wijzig) t.update(F.doc(factuur), uit.wijzig); if (uit.wijzigBestelling) t.update(db.doc('bestellingen/' + bestelling), uit.wijzigBestelling); if (uit.contract) t.set(db.doc('contracten/' + org), uit.contract); return uit;
    }),
    mailer: async () => { const s = await los('geheim/mail'); return s && mailer(s); },
    link: id => `${APP}/?f=${id}`,
  };
}
