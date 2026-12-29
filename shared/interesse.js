// Aanvragen van wie nog geen klant is: een offerte, een demo of een vraag. Het formulier staat op het inlogscherm; alleen het hoofdaccount leest ze.
const need = (goed, msg) => { if (!goed) throw new Error(msg); };
export const WENS = { offerte: 'Offerte', demo: 'Demo', vraag: 'Vraag' };
export const STAND = { nieuw: 'Nieuw', bezig: 'Contact gehad', klant: 'Klant geworden', nee: 'Gaat niet door' };
/** Waar de demo is. */
export const PLEK = { online: 'Online', locatie: 'Op locatie' };
/** Na een jaar gaan de gegevens weg. */
export const BEWAAR = 365 * 864e5;
const kort = (v, max, wat, moet = true) => { v = String(v ?? '').trim(); need(v || !moet, `Vul ${wat} in`); need(v.length <= max, `${wat[0].toUpperCase() + wat.slice(1)} is te lang`); return v; };
const heel = v => { if (v === undefined || v === null || v === '') return 0; const n = Number(v); need(Number.isInteger(n) && n >= 0 && n <= 100000, 'Vul een aantal in van 1 tot 100.000'); return n; };
/** Controleert het formulier. Een gast vult naam, organisatie en e-mailadres in; de rest mag leeg. */
export function interesseVan(b = {}) {
  need(Object.hasOwn(WENS, b.soort ?? ''), 'Kies wat je wilt aanvragen');
  const email = kort(b.email, 200, 'je e-mailadres'); need(/^[^\s@?&]+@[^\s@?&]+\.[^\s@?&]+$/.test(email), 'Dit e-mailadres klopt niet');
  const tel = kort(b.tel, 30, 'je telefoonnummer', false); need(!tel || /^\+?[\d\s()-]{6,30}$/.test(tel), 'Dit telefoonnummer klopt niet');
  const plek = b.soort === 'demo' ? b.plek || 'online' : ''; need(!plek || Object.hasOwn(PLEK, plek), 'Kies waar je de demo wilt');
  return { soort: b.soort, plek, naam: kort(b.naam, 120, 'je naam'), org: kort(b.org, 120, 'de naam van je organisatie'), email, tel, tekst: kort(b.tekst, 1000, 'je bericht', false), assets: heel(b.assets), users: heel(b.users), plaatjes: b.soort === 'offerte' ? heel(b.plaatjes) : 0 };
}
/** Wat het hoofdaccount bijhoudt bij een aanvraag. */
export function opvolging(b = {}) { need(Object.hasOwn(STAND, b.status ?? ''), 'Kies hoe het ervoor staat'); return { status: b.status, notitie: kort(b.notitie, 1000, 'je notitie', false) }; }
