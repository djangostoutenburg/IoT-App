// Offertes. Het hoofdaccount maakt er een met één klik; de klant opent hem via een link met een code die niet te raden is en geeft daar akkoord.
import { reken } from './prijs.js';
import { nieuwBord } from './extra.js';

const need = (goed, msg) => { if (!goed) throw new Error(msg); };
const DAG = 864e5, tekst = (v, max, wat, moet = true) => { v = String(v ?? '').trim(); need(v || !moet, `Vul ${wat} in`); need(v.length <= max, `${wat[0].toUpperCase() + wat.slice(1)} is te lang`); return v; };
const heel = (v, van, tot, wat) => { const n = Number(v); need(Number.isInteger(n) && n >= van && n <= tot, `${wat} klopt niet`); return n; };
const mailadres = (v, moet) => { v = tekst(v, 200, 'het e-mailadres', moet); need(!v || /^[^\s@?&]+@[^\s@?&]+\.[^\s@?&]+$/.test(v), 'Het e-mailadres klopt niet'); return v; };
export const OSTAND = { open: 'Wacht op antwoord', akkoord: 'Akkoord', nee: 'Afgewezen', weg: 'Ingetrokken' };
/** Niet geaccepteerde offertes gaan na een jaar weg. */
export const BEWAAR_OFFERTE = 365 * DAG;
/** Jouw gegevens boven elke offerte. Niets is verplicht; wat leeg is, staat er niet op. */
export const GEGEVENS = { naam: 'MijnBOR', adres: '', plaats: '', kvk: '', btwnr: '', email: '', tel: '', btw: 21, dagen: 30, afspraken: '' };
/** De app heette eerst anders. Wat nog met de oude naam is opgeslagen, krijgt overal de nieuwe; eerder verstuurde stukken blijven zoals ze waren. */
export const nieuweNaam = n => n === ['BOR', 'IoT'].join('-') ? GEGEVENS.naam : n;
const metNaam = g => g?.naam ? { ...g, naam: nieuweNaam(g.naam) } : g;
export function gegevensVan(b = {}) {
  return { naam: tekst(b.naam, 120, 'de naam van je bedrijf'), adres: tekst(b.adres, 120, 'je adres', false), plaats: tekst(b.plaats, 120, 'je postcode en plaats', false), kvk: tekst(b.kvk, 30, 'je KvK-nummer', false), btwnr: tekst(b.btwnr, 30, 'je btw-nummer', false),
    email: mailadres(b.email, false), tel: tekst(b.tel, 30, 'je telefoonnummer', false), btw: Number(b.btw) === 0 ? 0 : 21, dagen: heel(b.dagen ?? 30, 1, 365, 'Het aantal dagen'), afspraken: tekst(b.afspraken, 2000, 'de afspraken', false) };
}
/** De inhoud van een offerte. Alles wordt vastgelegd, zodat een nieuw tarief een verstuurde offerte niet verandert. */
export function offerteVan(b, tarief, geg, nu = Date.now()) {
  const assets = heel(b.assets, 1, 100000, 'Het aantal assets'), users = heel(b.users || 1, 1, 100000, 'Het aantal gebruikers'), per = b.per === 'jaar' ? 'jaar' : 'maand', eigen = b.eigen ?? null; if (eigen !== null) heel(eigen, 0, 1e8, 'De prijs');
  const u = reken({ assets, users }, tarief), extra = b.extra?.bedrag ? { tekst: tekst(b.extra.tekst, 120, 'waar het eenmalige bedrag voor is'), bedrag: heel(b.extra.bedrag, -1e8, 1e8, 'Het eenmalige bedrag') } : null, dagen = heel(b.dagen ?? geg.dagen, 1, 365, 'Het aantal dagen');
  const n = heel(b.plaatjes?.n ?? b.plaatjes ?? 0, 0, 100000, 'Het aantal 3D-plaatjes'); need(!n || tarief.plaatje > 0, 'Vul bij Prijzen eerst in wat een 3D-plaatje kost');
  return { org: tekst(b.org, 120, 'de naam van de klant'), naam: tekst(b.naam, 120, 'de contactpersoon'), email: mailadres(b.email, true), assets, users, per, eigen, bedrag: eigen ?? (per === 'jaar' ? u.jaar : u.maand),
    som: eigen === null ? { regels: u.regels, opMinimum: u.opMinimum, minimum: tarief.minimum, korting: tarief.korting, maand: u.maand, jaar: u.jaar } : null, plaatjes: n ? { n, prijs: tarief.plaatje, bedrag: n * tarief.plaatje } : null, extra, tekst: tekst(b.tekst, 1000, 'je bericht', false), btw: geg.btw, dagen, ts: nu, tot: nu + dagen * DAG, van: geg };
}
/** Btw en totaal van een bedrag in centen. */
export const metBtw = (c, btw) => { const b = Math.round(c * btw / 100); return { ex: c, btw: b, in: c + b }; };
export const verloopt = (o, nu = Date.now()) => o.status === 'open' && o.tot < nu;
export const standVan = o => verloopt(o) ? 'Verlopen' : OSTAND[o.status];
/** Wat de klant terugstuurt. versie: de versie die op het scherm stond, zodat niemand akkoord geeft op iets anders. */
export function antwoordVan(b = {}) { need(['akkoord', 'nee'].includes(b.status), 'Kies wat je wilt doen'); return { status: b.status, antwoord: { naam: tekst(b.naam, 120, 'je naam'), tekst: tekst(b.tekst, 500, 'je bericht', false), versie: heel(b.versie, 1, 1e6, 'De offerte') } }; }
/** Kan deze offerte nog beantwoord worden? Geeft anders een duidelijke fout. */
export function beantwoordbaar(o, versie) {
  need(o && o.status !== 'weg', 'Deze offerte is niet meer geldig. Neem contact op voor een nieuwe.'); need(o.status === 'open', 'Deze offerte is al beantwoord'); need(!verloopt(o), 'Deze offerte is verlopen. Neem contact op voor een nieuwe.');
  need(versie === undefined || o.versie === versie, 'De offerte is net aangepast. Laad de pagina opnieuw.'); return o;
}

const vind = async (k, id) => { const o = await k.offerte(id); need(o, 'Deze offerte bestaat niet meer'); return o; };
const basis = async k => { const { nr, ...g } = await k.offertegegevens() ?? {}; return { geg: { ...GEGEVENS, ...metNaam(g) }, nr }; };
/** Routes voor het hoofdaccount; k is de opslag, zie team.js. */
export const offerteRoutes = tariefNu => [
  ['GET', /^\/offertes$/, 'hoofd', async k => {
    const alle = await k.offertes(), oud = alle.filter(o => o.status !== 'akkoord' && o.ts < Date.now() - BEWAAR_OFFERTE); await Promise.all(oud.map(o => k.wegOfferte(o.id)));
    return { gegevens: (await basis(k)).geg, eigen: !!(await k.offertegegevens())?.naam, lijst: alle.filter(o => !oud.includes(o)).sort((a, b) => b.ts - a.ts) };
  }],
  ['POST', /^\/offertes$/, 'hoofd', async (k, _, b) => {
    const { geg, nr } = await basis(k), o = offerteVan(b, await tariefNu(k), geg), jaar = new Date().getFullYear(), n = nr?.jaar === jaar ? nr.n + 1 : 1, id = nieuwBord();
    await k.zetOffertegegevens({ ...(await k.offertegegevens() ?? {}), nr: { jaar, n } }); // eerst het nummer: dan komt geen nummer twee keer voor
    const uit = { ...o, nr: `${jaar}-${String(n).padStart(3, '0')}`, versie: 1, status: 'open', antwoord: null, klant: false, aanvraag: /^\d{1,17}$/.test(b.aanvraag ?? '') ? b.aanvraag : '' }; await k.zetOfferte(id, uit); return { ...uit, id };
  }],
  ['PUT', /^\/offertes\/gegevens$/, 'hoofd', async (k, _, b) => { const g = gegevensVan(b); await k.zetOffertegegevens({ ...(await k.offertegegevens() ?? {}), ...g }); return { ok: true }; }],
  ['PUT', /^\/offertes\/(\w+)$/, 'hoofd', async (k, id, b) => { // aanpassen: zelfde nummer en link, nieuwe versie
    const oud = await vind(k, id); need(oud.status !== 'akkoord', 'De klant heeft al akkoord gegeven. Maak een nieuwe offerte.'); const { geg } = await basis(k);
    const o = { ...offerteVan(b, await tariefNu(k), geg), nr: oud.nr, versie: oud.versie + 1, status: 'open', antwoord: null, klant: false, aanvraag: oud.aanvraag }; await k.zetOfferte(id, o); return { ...o, id };
  }],
  ['PATCH', /^\/offertes\/(\w+)$/, 'hoofd', async (k, id, b) => {
    const o = await vind(k, id); if (b.klant === true) { need(o.status === 'akkoord', 'De klant heeft nog geen akkoord gegeven'); await k.wijzigOfferte(id, { klant: true }); return { ok: true }; }
    need(o.status === 'open' && b.status === 'weg', 'Dit kan niet meer'); await k.wijzigOfferte(id, { status: 'weg' }); return { ok: true };
  }],
  ['DELETE', /^\/offertes\/(\w+)$/, 'hoofd', async (k, id) => { const o = await vind(k, id); need(o.status !== 'akkoord', 'Een offerte met akkoord bewaar je als bewijs'); await k.wegOfferte(id); return { ok: true }; }],
];
/** Wat de klant ziet: de offerte zonder wat alleen voor jou is. */
export const voorKlant = ({ aanvraag, klant, id, ...o }) => o;
