// Maakt de facturen en verstuurt ze. De klant maakt het bedrag over met het factuurnummer als betaalkenmerk; het hoofdaccount zet hem op betaald. Draait in functions/ en op de eigen server, nooit in de browser.
// De opslag k: gegevens(), klanten(), teVersturen(), openstaand(), bestelling(id), tx({ org, factuur, bestelling }, fn), mailer(), link(id), meld(soort, factuur).
// tx geeft fn de laatste stand en schrijft wat eruit komt in één keer weg: { nieuw, nr, contract, wijzig, wijzigBestelling }.
import { factuurPdf } from './factuurpdf.js';
import { creditFactuur, herinnerNu, herinnerd, ontbreekt, opFactuur, teLaat, totaal, volgendeFactuur } from './factuur.js';
import { efactuur, eNaam, kanE } from './efactuur.js';

const need = (goed, msg) => { if (!goed) throw new Error(msg); };
const UUR = 3600e3, euro = c => `€ ${(c / 100).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const datum = dag => new Date(dag + 'T12:00:00Z').toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/* ---------- de mail ---------- */
const veilig = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** Onderwerp en tekst. herinner: de klant is te laat; 2 of meer is de tweede keer of vaker. */
export function brief(f, link, herinner = false) {
  const t = totaal(f), credit = f.soort === 'credit', hallo = `Beste ${f.aan.tav || f.aan.naam},`, weer = herinner > 1, erbij = kanE(f) ? 'De factuur zit bij deze mail als pdf en als e-factuur (UBL).' : 'De factuur zit als pdf bij deze mail.';
  const regels = credit ? [`Hierbij creditfactuur ${f.nr}. Factuur ${f.bij} van ${euro(-t.in)} vervalt hiermee.`, 'Heb je die factuur al betaald? Dan krijg je het bedrag terug.']
    : herinner ? [`Factuur ${f.nr} van ${euro(t.in)} moest op ${datum(f.verval)} betaald zijn. ${weer ? 'We hebben je daar al eerder over gemaild, maar de betaling' : 'We hebben de betaling'} nog niet gezien. Wil je hem deze week overmaken?`, ...(weer ? ['Lukt betalen niet, of klopt er iets niet aan de factuur? Laat het ons weten door op deze mail te antwoorden.'] : []), 'Heb je net betaald? Dan hoef je niets te doen.']
    : [f.los ? `Hierbij factuur ${f.nr} voor ${f.regels.map(r => r.tekst).join(', ')}.` : `Hierbij factuur ${f.nr} voor BOR-IoT, van ${datum(f.periode.van)} tot en met ${datum(f.periode.tot)}.`, `Het bedrag is ${euro(t.in)}. Wil je dat betalen voor ${datum(f.verval)}?`];
  const hoe = credit ? '' : `Maak het bedrag over naar ${f.van.iban.replace(/(.{4})(?=.)/g, '$1 ')} op naam van ${f.van.naam}. Zet dit betaalkenmerk erbij: ${f.nr}.`, knop = credit ? null : link ? ['Bekijk de factuur', link] : null, slot = ['Met vriendelijke groet,', f.van.naam];
  return { aan: f.aan.email, onderwerp: credit ? `Creditfactuur ${f.nr} van ${f.van.naam}` : herinner ? `${weer ? 'Nieuwe herinnering' : 'Herinnering'}: factuur ${f.nr} van ${f.van.naam}` : `Factuur ${f.nr} van ${f.van.naam}`,
    tekst: [hallo, ...regels, ...(knop ? [`${knop[0]}: ${knop[1]}`] : []), ...(hoe ? [hoe] : []), erbij, slot.join('\n')].join('\n\n'),
    html: `<div style="font:16px/1.55 Arial,sans-serif;color:#16301f;max-width:560px"><p style="font-size:19px;font-weight:bold;color:#0b3d1e;border-bottom:3px solid #14803a;padding-bottom:12px">${veilig(f.van.naam)}</p><p>${veilig(hallo)}</p>${regels.map(r => `<p>${veilig(r)}</p>`).join('')}${knop ? `<p style="margin:24px 0"><a href="${veilig(knop[1])}" style="background:#14803a;color:#fff;text-decoration:none;font-weight:bold;padding:13px 22px;border-radius:10px;display:inline-block">${knop[0]}</a></p>` : ''}${hoe ? `<p>${veilig(hoe)}</p>` : ''}<p>${erbij}</p><p>${slot.map(veilig).join('<br>')}</p></div>` };
}
/** Wat er misging, in gewone taal. De klant kan dit niet zien staan, maar er komt voor de zekerheid nooit een adres of wachtwoord in. */
export const mailFout = e => ({ EAUTH: 'Inloggen bij je mailserver lukte niet. Kijk de gebruikersnaam en het wachtwoord na.', EENVELOPE: 'De mailserver weigert het adres van de klant of van jou.', ECONNECTION: 'Je mailserver is niet bereikbaar', ETIMEDOUT: 'Je mailserver geeft geen antwoord', EDNS: 'Deze mailserver bestaat niet', ESOCKET: 'Je mailserver is niet bereikbaar' })[e?.code] ?? 'Versturen lukte niet';
const post = async (k, stuur, f, herinner) => { const link = k.link(f.id); await stuur({ ...brief(f, link, herinner), antwoord: f.van.email, naam: f.van.naam, bijlagen: [{ naam: `${f.soort === 'credit' ? 'creditfactuur' : 'factuur'}-${f.nr}.pdf`, inhoud: factuurPdf(f, link), soort: 'application/pdf' }, ...(kanE(f) ? [{ naam: eNaam(f), inhoud: efactuur(f), soort: 'application/xml' }] : [])] }); };

/* ---------- versturen ---------- */
const magNu = (m, nu) => m.status === 'wacht' || m.status === 'bezig' && nu - m.ts > UUR || m.status === 'fout' && m.pogingen < 5 && nu - m.ts > UUR * .9;
/** Verstuurt de mail. Eén keer: wie hem oppakt, zet hem eerst op bezig. */
async function lever(k, f, nu, stuur) {
  if (!stuur) { await k.tx({ factuur: f.id }, s => s.factuur.mail.status === 'wacht' ? { wijzig: { mail: { ...s.factuur.mail, status: 'zelf' } } } : null); return 'zelf'; }
  const mijn = await k.tx({ factuur: f.id }, s => magNu(s.factuur.mail, nu) ? { wijzig: { mail: { status: 'bezig', pogingen: s.factuur.mail.pogingen + 1, ts: nu, fout: '' } } } : null); if (!mijn) return 'al';
  const pogingen = mijn.wijzig.mail.pogingen, klaar = (status, fout = '') => k.tx({ factuur: f.id }, () => ({ wijzig: { mail: { status, pogingen, ts: nu, fout } } }));
  try { await post(k, stuur, f); } catch (e) { console.warn('Mail', e.code ?? e.message); await klaar('fout', mailFout(e)); return 'fout'; }
  await klaar('verstuurd'); return 'verstuurd';
}
/** Stuurt een herinnering. Eerst opschrijven, dan pas mailen: zo krijgt de klant hem nooit twee keer. Mislukt het, dan gaat dat weer terug. */
async function maan(k, id, nu, stuur, mag) {
  let f; const mijn = await k.tx({ factuur: id }, s => { f = s.factuur; return f && mag(f) ? { wijzig: { herinnerd: nu, herinneringen: herinnerd(f) + 1 } } : null; }); if (!mijn) return 'al';
  try { await post(k, stuur, f, herinnerd(f) + 1); } catch (e) { console.warn('Herinnering', e.code ?? e.message); await k.tx({ factuur: id }, () => ({ wijzig: { herinnerd: f.herinnerd ?? 0, herinneringen: herinnerd(f), hermis: { n: (f.hermis?.n ?? 0) + 1, ts: nu, fout: mailFout(e) } } })); return 'fout'; }
  if (f.hermis) await k.tx({ factuur: id }, () => ({ wijzig: { hermis: null } })); return 'herinnerd';
}
/** De ronde: nieuwe facturen maken en alles versturen wat nog weg moet. Twee keer draaien kan geen kwaad. */
export async function factuurRonde(k, nu = Date.now()) {
  const geg = await k.gegevens(), uit = { gemaakt: 0, verstuurd: 0, herinnerd: 0, fout: 0, zelf: 0, mist: ontbreekt(geg) }; if (uit.mist.length) return uit;
  for (const org of await k.klanten()) for (let i = 0; i < 14; i++) { const r = await k.tx({ org }, s => volgendeFactuur(s, geg, nu)); if (!r) break; if (r.nieuw) { uit.gemaakt++; await k.meld?.('nieuw', r.nieuw); } }
  const [stuur, l] = await Promise.all([k.mailer(), k.teVersturen()]);
  for (const f of l.filter(y => magNu(y.mail, nu)).slice(0, 100)) { const r = await lever(k, f, nu, stuur); if (r in uit) uit[r]++; }
  if (stuur && geg.herinner?.aan) for (const f of (await k.openstaand()).filter(y => herinnerNu(y, geg.herinner, nu)).slice(0, 100)) { const r = await maan(k, f.id, nu, stuur, y => herinnerNu(y, geg.herinner, nu)); if (r in uit) uit[r]++; }
  return uit;
}
/** Wat het hoofdaccount met een knop laat doen. */
export async function factuurtaak(k, { soort, id }, nu = Date.now()) {
  if (soort === 'nu') return factuurRonde(k, nu);
  if (soort === 'mailtest') { const stuur = await k.mailer(), g = await k.gegevens(); need(stuur, 'Vul eerst je mailserver in'); try { await stuur({ aan: k.eigenMail, naam: g.naam, onderwerp: 'Testmail van BOR-IoT', tekst: 'Je mailserver werkt. Facturen gaan vanaf nu via dit adres de deur uit.' }); } catch (e) { throw new Error(mailFout(e)); } return { ok: true }; }
  const pas = fn => k.tx({ factuur: id }, s => { need(s.factuur, 'Deze factuur bestaat niet'); return fn(s.factuur, s); });
  if (soort === 'betaald') { await pas(f => { need(f.status === 'open', 'Deze factuur staat niet open'); return { wijzig: { status: 'betaald', betaald: { ts: nu } } }; }); return { ok: true }; }
  if (soort === 'open') { await pas(f => { need(f.status === 'betaald', 'Deze factuur staat niet op betaald'); return { wijzig: { status: 'open', betaald: null } }; }); return { ok: true }; }
  if (soort === 'gemaild') { await pas(f => ({ wijzig: { mail: { ...f.mail, status: 'verstuurd', ts: nu, fout: '' } } })); return { ok: true }; }
  if (soort === 'credit') { const r = await pas((f, s) => creditFactuur(s, nu)); return { id: r.nieuw.id, nr: r.nieuw.nr, mail: await lever(k, r.nieuw, nu, await k.mailer()) }; }
  if (soort === 'bestel') {
    const b = await k.bestelling(id); need(b, 'Deze bestelling bestaat niet'); const geg = await k.gegevens(), r = await k.tx({ org: b.org, bestelling: id }, s => opFactuur(s, geg, nu));
    if (r.nieuw) { await k.meld?.('nieuw', r.nieuw); await lever(k, r.nieuw, nu, await k.mailer()); } return r.wijzigBestelling.factuur;
  }
  const stuur = await k.mailer(); need(stuur, 'Vul eerst je mailserver in');
  if (soort === 'mail') { let f; await pas(y => { f = { ...y, mail: { status: 'wacht', pogingen: 0, ts: 0, fout: '' } }; return { wijzig: { mail: f.mail } }; }); const r = await lever(k, f, nu, stuur); need(r === 'verstuurd', 'Versturen lukte niet. Bij de factuur staat waarom.'); return { ok: true }; }
  if (soort === 'herinner') { await pas(y => { need(teLaat(y), 'Deze factuur is nog niet te laat'); return null; }); need(await maan(k, id, nu, stuur, y => teLaat(y)) === 'herinnerd', 'Versturen lukte niet. Bij de factuur staat waarom.'); return { ok: true }; }
  throw new Error('Dit kan niet');
}
