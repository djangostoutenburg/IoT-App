// Facturen. Uit het contract van een bedrijf komt elke maand of elk jaar vanzelf een factuur. Een factuur ligt daarna vast: een fout herstel je met een creditfactuur.
// Dit bestand rekent en controleert; factuurwerk.js maakt en verstuurt ze, op de eigen server of in functions/.
import { nieuwBord } from './extra.js';
import { GEGEVENS, gegevensVan, metBtw, nieuweNaam } from './offerte.js';
import { dagVan, isDag, plusDag, tussenDagen } from './plan.js';
import { nlTijd } from './toets.js';
import { eVan } from './efactuur.js';

const need = (goed, msg) => { if (!goed) throw new Error(msg); };
const tekst = (v, max, wat, moet = true) => { v = String(v ?? '').trim(); need(v || !moet, `Vul ${wat} in`); need(v.length <= max, `${wat[0].toUpperCase() + wat.slice(1)} is te lang`); return v; };
const mailadres = (v, wat, moet) => { v = tekst(v, 200, wat, moet); need(!v || /^[^\s@?&,;<>"]+@[^\s@?&,;<>"]+\.[^\s@?&,;<>"]+$/.test(v), 'Het e-mailadres klopt niet'); return v; };
const twee = n => String(n).padStart(2, '0');

/* ---------- wat er bij een bedrijf hoort ---------- */
/** Een maand of een jaar later. anker: de dag van de maand waarop het begon, zodat 31 januari via 28 februari weer 31 maart wordt. */
export function erbij(dag, per, anker = Number(dag.slice(8))) {
  const [j, m] = dag.split('-').map(Number), n = m - 1 + (per === 'jaar' ? 12 : 1), jaar = j + Math.floor(n / 12), maand = n % 12;
  return `${jaar}-${twee(maand + 1)}-${twee(Math.min(anker, new Date(Date.UTC(jaar, maand + 1, 0)).getUTCDate()))}`;
}
/** De eerste factuurdag die nog niet voorbij is. Voor een bedrijf dat een tijd geblokkeerd was: over die tijd komt geen factuur. */
export function vooruit(f, per, vandaag) { let d = f.volgende; while (d && d < vandaag) d = erbij(d, per, f.dag); return { ...f, volgende: d }; }
/** Aan wie de factuur gaat, wanneer de volgende komt en wat er eenmalig bij komt. c is het contract, oud wat er al stond. */
export function klantVan(b, c, oud = null, nu = Date.now()) {
  if (!b) return oud; const aan = b.aan === true, vandaag = dagVan(nu), volgende = b.volgende || '';
  const extra = (Array.isArray(b.extra) ? b.extra : []).filter(e => e?.tekst || e?.bedrag).map(e => { const t = tekst(e.tekst, 120, 'waar het eenmalige bedrag voor is'); need(Number.isInteger(e.bedrag) && e.bedrag && Math.abs(e.bedrag) <= 1e8, `Vul een bedrag in bij ${t}`); return { tekst: t, bedrag: e.bedrag }; }); need(extra.length <= 5, 'Er passen vijf eenmalige bedragen op een factuur');
  const f = { aan, naam: tekst(b.naam, 120, 'de naam op de factuur', aan), tav: tekst(b.tav, 120, 'de afdeling of persoon', false), adres: tekst(b.adres, 120, 'het adres voor de factuur', aan), plaats: tekst(b.plaats, 120, 'de postcode en plaats voor de factuur', aan), email: mailadres(b.email, 'het e-mailadres voor de factuur', aan), volgende, dag: 0, extra, e: eVan(b.e, { kenmerk: c.kenmerk, plaats: b.plaats }) };
  need(!volgende || isDag(volgende), 'De factuurdatum klopt niet'); f.dag = volgende && volgende === oud?.volgende ? oud.dag : Number(volgende.slice(8)) || 0;
  if (aan) {
    need(c.prijs > 0, 'Vul eerst de prijs in. Zonder prijs kan er geen factuur komen.'); need(volgende, 'Kies wanneer de eerste factuur komt'); need(c.prijs + extra.reduce((s, e) => s + e.bedrag, 0) > 0, 'Met deze korting blijft er niets over om te betalen');
    if (!oud?.aan || volgende !== oud.volgende) { const terug = tussenDagen(volgende, vandaag); need(terug <= (c.per === 'jaar' ? 365 : 31), 'De eerste factuur ligt te ver terug. Kies een datum van de laatste maand of later.'); need(terug >= -800, 'De eerste factuur ligt te ver weg'); }
  }
  return f;
}

/* ---------- jouw eigen gegevens ---------- */
export const INSTEL = { iban: '', termijn: 14 };
/** Vanzelf herinneren: na zoveel dagen te laat, dan elke zoveel dagen weer, tot het maximum. */
export const HERINNER = { aan: true, na: 7, weer: 14, max: 2 };
export function herinnerVan(b = {}) { const heel = (k, van, tot, wat) => { const n = Number(b[k] ?? HERINNER[k]); need(Number.isInteger(n) && n >= van && n <= tot, `${wat} is ${van} tot ${tot}`); return n; }; return { aan: (b.aan ?? HERINNER.aan) === true, na: heel('na', 1, 60, 'Het aantal dagen na de vervaldatum'), weer: heel('weer', 7, 60, 'Het aantal dagen tussen twee herinneringen'), max: heel('max', 1, 5, 'Het aantal herinneringen') }; }
export const ibanGoed = v => /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(v) && [...(v.slice(4) + v.slice(0, 4))].reduce((r, c) => Number(String(r) + parseInt(c, 36)) % 97, 0) === 1;
export const mooiIban = v => v.replace(/(.{4})(?=.)/g, '$1 ');
export function instelVan(b) { const iban = String(b.iban ?? '').replace(/[\s.-]/g, '').toUpperCase(), termijn = Number(b.termijn ?? 14); need(ibanGoed(iban), 'Je rekeningnummer (IBAN) klopt niet'); need(Number.isInteger(termijn) && termijn >= 1 && termijn <= 90, 'De betaaltermijn is 1 tot 90 dagen'); return { iban, termijn }; }
/** Wat er volgens de regels op een factuur moet staan en nog leeg is. Zolang er iets mist, gaat er geen factuur uit. */
export const ontbreekt = g => [['naam', 'de naam van je bedrijf'], ['adres', 'je adres'], ['plaats', 'je postcode en plaats'], ['kvk', 'je KvK-nummer'], ...(g.btw ? [['btwnr', 'je btw-nummer']] : []), ['iban', 'je rekeningnummer']].filter(([k]) => !g[k]).map(([, n]) => n);
export function mailVan(b) {
  const host = tekst(b.host, 200, 'de uitgaande mailserver').toLowerCase(), poort = Number(b.poort); need(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) && /[a-z]/.test(host), 'De mailserver klopt niet. Het is iets als smtp.jouwprovider.nl.'); need([465, 587].includes(poort), 'Kies poort 465 of 587');
  return { host, poort, gebruiker: tekst(b.gebruiker, 200, 'de gebruikersnaam'), wachtwoord: tekst(b.wachtwoord, 300, 'het wachtwoord'), afzender: mailadres(b.afzender, 'het e-mailadres van de afzender', true) };
}

/* ---------- de factuur zelf ---------- */
export const totaal = f => metBtw(f.regels.reduce((s, r) => s + r.bedrag, 0), f.btw);
export const teLaat = (f, vandaag = dagVan(Date.now())) => f.status === 'open' && f.verval < vandaag;
/** Hoe vaak er al is herinnerd. Oude facturen hebben alleen de datum. */
export const herinnerd = f => f.herinneringen ?? (f.herinnerd ? 1 : 0);
/** De dag waarop de volgende herinnering vanzelf uitgaat, of null. Alleen als de klant de factuur ook echt heeft gekregen. */
export function herinnerDag(f, h) { const n = herinnerd(f); return !h.aan || f.soort !== 'factuur' || f.status !== 'open' || f.mail.status !== 'verstuurd' || n >= h.max ? null : n ? plusDag(dagVan(f.herinnerd), h.weer) : plusDag(f.verval, h.na); }
/** In het weekend gaat er niets uit. Lukt mailen niet, dan proberen we het later nog een paar keer. */
export const herinnerNu = (f, h, nu = Date.now()) => { const d = herinnerDag(f, h), m = f.hermis; return !!d && d <= dagVan(nu) && nlTijd(nu).dag < 5 && (!m || m.n < 5 && nu - m.ts > 36e5 * .9); };
export const standVan = f => f.soort === 'credit' ? 'Creditfactuur' : f.status === 'betaald' ? 'Betaald' : f.status === 'credit' ? 'Gecrediteerd' : teLaat(f) ? 'Te laat' : 'Open';
const nummer = (nr, vandaag) => { const jaar = Number(vandaag.slice(0, 4)), n = nr?.jaar === jaar ? nr.n + 1 : 1; return { nr: { jaar, n }, tekst: `F${jaar}-${String(n).padStart(4, '0')}` }; };
/**
 * De factuur die nu aan de beurt is, of null. stand: { org, contract, nr, dubbel } zoals het in de opslag staat; wat eruit komt, gaat er in één keer weer in.
 * dubbel: voor deze periode is er al een factuur die geldt. Dan schuift alleen de datum op.
 */
export function volgendeFactuur({ org, contract: c, nr, dubbel }, geg, nu = Date.now()) {
  const f = c?.factuur, vandaag = dagVan(nu); if (!f?.aan || !(c.prijs > 0) || !org || org.dicht || !f.volgende || f.volgende > vandaag || org.tot && f.volgende > dagVan(org.tot) || ontbreekt(geg).length) return null;
  const van = f.volgende, na = erbij(van, c.per, f.dag || undefined), contract = { ...c, factuur: { ...f, volgende: na, extra: dubbel ? f.extra : [] } }; if (dubbel) return { contract };
  return { contract, ...maak(org, c, nr, geg, nu, { per: c.per, periode: { van, tot: plusDag(na, -1) }, regels: [{ tekst: `Abonnement MijnBOR, 1 ${c.per}`, bedrag: c.prijs }, ...f.extra] }) };
}
function maak(org, c, nr, geg, nu, wat) {
  const f = c.factuur, vandaag = dagVan(nu), n = nummer(nr, vandaag), { afspraken, dagen, btw, herinner, ...wie } = geg;
  return { nr: n.nr, nieuw: { id: nieuwBord(), org: org.id, orgnaam: org.name, nr: n.tekst, soort: 'factuur', van: wie, aan: { naam: f.naam, tav: f.tav, adres: f.adres, plaats: f.plaats, email: f.email, ...(f.e && { e: f.e }) }, kenmerk: c.kenmerk ?? '', ...wat, btw, ts: nu, dag: vandaag, verval: plusDag(vandaag, geg.termijn), status: 'open', betaald: null, mail: { status: 'wacht', pogingen: 0, ts: 0, fout: '' } } };
}
/**
 * Zet een bestelling op de rekening. Betaalt het bedrijf per maand, dan komt hij op de volgende factuur. Anders (per jaar, of zonder automatische factuur) komt er meteen een losse factuur.
 * Geeft wat er in de opslag moet, net als volgendeFactuur.
 */
export function opFactuur({ org, contract: c, nr, bestelling: b }, geg, nu = Date.now()) {
  need(b, 'Deze bestelling bestaat niet'); need(['nieuw', 'print'].includes(b.status), 'Deze bestelling is al klaar'); const f = c?.factuur, bedrag = b.aantal * b.prijs, af = o => ({ wijzigBestelling: { status: 'verstuurd', klaar: nu, factuur: o } }); if (!bedrag) return af(null);
  need(org, 'Dit bedrijf bestaat niet meer'); const tekst = n => `${n} ${n === 1 ? '3D-plaatje' : '3D-plaatjes'} met QR-code`;
  if (f?.aan && c.per === 'maand' && !org.dicht && f.volgende && !(org.tot && f.volgende > dagVan(org.tot))) {
    const al = f.extra.findIndex(e => /^\d+ 3D-plaatjes? met QR-code$/.test(e.tekst) && e.bedrag > 0), extra = al < 0 ? [...f.extra, { tekst: tekst(b.aantal), bedrag }] : f.extra.map((e, i) => i === al ? { tekst: tekst(parseInt(e.tekst, 10) + b.aantal), bedrag: e.bedrag + bedrag } : e);
    return { contract: { ...c, factuur: { ...f, extra } }, ...af({ dag: f.volgende }) };
  }
  need(f?.naam && f.adres && f.plaats && f.email, `Vul eerst bij Bedrijven de factuurgegevens van ${org.name} in: naam, adres, plaats en e-mail`); const mist = ontbreekt(geg); need(!mist.length, `Vul eerst bij Facturen in: ${mist.join(', ')}`);
  const r = maak(org, c, nr, geg, nu, { los: true, per: '', periode: { van: dagVan(nu), tot: dagVan(nu) }, regels: [{ tekst: tekst(b.aantal), bedrag }] }); return { ...r, ...af({ nr: r.nieuw.nr }) };
}
/** Draait een factuur helemaal terug. De oude blijft staan, want een nummer mag niet verdwijnen. */
export function creditFactuur({ factuur: f, nr }, nu = Date.now()) {
  need(f, 'Deze factuur bestaat niet'); need(f.soort === 'factuur' && f.status !== 'credit', 'Deze factuur is al gecrediteerd'); const vandaag = dagVan(nu), n = nummer(nr, vandaag), { id, herinnerd, herinneringen, hermis, ...oud } = f, weg = ['verstuurd', 'bezig'].includes(f.mail.status), mail = { status: weg ? 'wacht' : 'niet', pogingen: 0, ts: 0, fout: '' }; // is de factuur nooit verstuurd, dan hoeft de klant ook de creditfactuur niet te krijgen
  return { nr: n.nr, wijzig: { status: 'credit', ...(!weg && { mail }) }, nieuw: { ...oud, id: nieuwBord(), nr: n.tekst, soort: 'credit', bij: f.nr, regels: f.regels.map(r => ({ ...r, bedrag: -r.bedrag })), ts: nu, dag: vandaag, verval: '', status: 'klaar', betaald: null, mail } };
}
/** Wat vast binnenkomt per maand, in centen: jaarbetalers tellen voor een twaalfde. */
export const vastPerMaand = l => Math.round(l.filter(c => c?.factuur?.aan && c.prijs > 0).reduce((s, c) => s + (c.per === 'jaar' ? c.prijs / 12 : c.prijs), 0));

/* ---------- routes; k is de opslag, zie team.js ---------- */
export const TAKEN = ['nu', 'betaald', 'open', 'credit', 'mail', 'herinner', 'gemaild', 'mailtest', 'bestel'];
export const alleGegevens = (g, i) => { const { nr, ...geg } = g ?? {}, { mail, herinner, ...ins } = i ?? {}; return { ...GEGEVENS, ...geg, naam: nieuweNaam(geg.naam || GEGEVENS.naam), ...INSTEL, ...ins, herinner: herinnerVan(herinner) }; };
const nieuwste = l => l.sort((a, b) => b.ts - a.ts || b.nr.localeCompare(a.nr));
export const factuurRoutes = [
  ['GET', /^\/facturen$/, 'hoofd', async k => { const [l, g, i] = await Promise.all([k.facturen(), k.offertegegevens(), k.factuurinstel()]), gegevens = alleGegevens(g, i); return { lijst: nieuwste(l), gegevens, mist: ontbreekt(gegevens), mail: i?.mail ?? null, kanMailen: !!k.kanMailen }; }],
  ['PUT', /^\/facturen\/gegevens$/, 'hoofd', async (k, _, b) => { const oud = await k.offertegegevens() ?? {}, ins = instelVan(b), g = gegevensVan({ ...GEGEVENS, ...oud, ...b }), mist = ontbreekt({ ...g, ...ins }); need(!mist.length, `Vul ook ${mist.join(' en ')} in`); await k.zetOffertegegevens({ ...oud, ...g }); await k.zetFactuurinstel(ins); return { ok: true }; }],
  ['PUT', /^\/facturen\/herinner$/, 'hoofd', async (k, _, b) => { await k.zetFactuurinstel({ herinner: herinnerVan(b) }); return { ok: true }; }],
  ['PUT', /^\/facturen\/mail$/, 'hoofd', async (k, _, b) => { need(k.kanMailen, 'Mailen kan alleen in de versie op Firebase'); const m = mailVan(b), { wachtwoord, ...toon } = m; await k.zetGeheim('mail', m, toon); return { ok: true }; }],
  ['DELETE', /^\/facturen\/(mail)$/, 'hoofd', async (k, wat) => { await k.zetGeheim(wat, null, null); return { ok: true }; }],
  ['POST', /^\/facturen\/taak$/, 'hoofd', async (k, _, b) => { need(TAKEN.includes(b.soort), 'Dit kan niet'); need(['nu', 'mailtest'].includes(b.soort) || /^[0-9A-Z]{16}$/.test(b.id ?? ''), 'Deze factuur bestaat niet'); return k.factuurtaak({ soort: b.soort, id: b.id ?? '' }); }],
  ['GET', /^\/abonnement\/facturen$/, 'beheerder', async k => nieuwste(await k.mijnFacturen())],
];
