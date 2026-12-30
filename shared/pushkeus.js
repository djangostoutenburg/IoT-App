// Welke pushberichten er uitgaan, naar wie en wanneer. Het hoofdaccount kiest dit voor alle bedrijven; functions/index.js houdt zich eraan.
import { nlTijd } from './toets.js';

/** wie: je kunt kiezen tussen iedereen die het mag zien en alleen beheerders. dring: gaat ook door in stille uren. uit: staat standaard uit. */
export const GROEPEN = {
  hoofd: ['Voor jou', 'Alleen het hoofdaccount krijgt deze berichten.'],
  buiten: ['Van buiten', 'Voor bedrijven: wat er buiten aan de hand is.'],
  werk: ['Werk', 'Voor bedrijven: wat er te doen is.'],
  account: ['Account en hulp', 'Voor bedrijven: facturen, bestellingen en tickets.'],
};
export const SOORTEN = {
  aanvraag: { groep: 'hoofd', ic: 'kaartje', naam: 'Nieuwe aanvraag', uitleg: 'Iemand vraagt een offerte of demo aan', kop: 'Nieuwe aanvraag', tekst: 'Offerte: Gemeente Voorbeeld' },
  offerteja: { groep: 'hoofd', ic: 'check', naam: 'Akkoord op een offerte', uitleg: 'Een klant tekent je offerte', kop: 'Akkoord op je offerte', tekst: 'Gemeente Voorbeeld, offerte 2027-004' },
  offertenee: { groep: 'hoofd', ic: 'x', naam: 'Offerte afgewezen', uitleg: 'Een klant wil de offerte niet', kop: 'Offerte afgewezen', tekst: 'Gemeente Voorbeeld, offerte 2027-004' },
  ticketnieuw: { groep: 'hoofd', ic: 'ticket', naam: 'Nieuw ticket', uitleg: 'Een klant vraagt om hulp', kop: 'Ticket van Gemeente Voorbeeld', tekst: 'De sticker print niet' },
  ticketreactie: { groep: 'hoofd', ic: 'antwoord', naam: 'Reactie op een ticket', uitleg: 'Een klant antwoordt op jouw bericht', kop: 'Ticket van Gemeente Voorbeeld', tekst: 'De sticker print niet' },
  factuurlaat: { groep: 'hoofd', ic: 'clock', naam: 'Factuur te laat', uitleg: 'De dag nadat een klant had moeten betalen', kop: 'Factuur te laat', tekst: 'F2027-0012 van Gemeente Voorbeeld' },
  factuurfout: { groep: 'hoofd', ic: 'let', naam: 'Factuur niet gemaild', uitleg: 'Het versturen van een factuur lukte niet', kop: 'Factuur niet gemaild', tekst: '1 factuur kon niet worden verstuurd' },
  bestelling: { groep: 'hoofd', ic: 'laag', naam: 'Bestelling van 3D-plaatjes', uitleg: 'Een klant bestelt plaatjes', kop: 'Nieuwe bestelling', tekst: 'Gemeente Voorbeeld: 40 plaatjes' },
  afhaken: { groep: 'hoofd', ic: 'chart', naam: 'Klant haakt af', uitleg: 'Een bedrijf gebruikt de app ineens veel minder', kop: 'Klant haakt af', tekst: 'Gemeente Voorbeeld: al 21 dagen niemand in de app' },
  bewoner: { groep: 'buiten', ic: 'qr', naam: 'Melding van een bewoner', uitleg: 'Iemand scant een QR-code en meldt iets', wie: true, kop: 'Melding van een bewoner', tekst: 'Prullenbak bij het park: vol' },
  probleem: { groep: 'buiten', ic: 'let', naam: 'Probleem van een collega', uitleg: 'Een collega meldt iets in de app', wie: true, uit: true, kop: 'Probleem gemeld', tekst: 'Schommel: kapot of beschadigd' },
  vol: { groep: 'buiten', ic: 'bin', naam: 'Bak is vol', uitleg: 'Een sensor meet dat een bak vol is', wie: true, dring: true, kop: 'Prullenbak bij het park', tekst: 'De bak is vol: 92%' },
  bijna: { groep: 'buiten', ic: 'bin', naam: 'Bak is bijna vol', uitleg: 'Een sensor meet dat een bak vol begint te raken', wie: true, kop: 'Prullenbak bij het park', tekst: 'De bak is bijna vol: 76%' },
  droog: { groep: 'buiten', ic: 'tree', naam: 'Boom heeft water nodig', uitleg: 'Een sensor meet dat de grond te droog is', wie: true, kop: 'Jonge eik aan de dijk', tekst: 'De boom heeft water nodig: 14%' },
  meting: { groep: 'buiten', ic: 'chart', naam: 'Andere metingen', uitleg: 'Zoals warmte, waterstand of geluid boven de grens', wie: true, kop: 'Meetpunt plein', tekst: 'Temperatuur 38,5 °C' },
  accu: { groep: 'buiten', ic: 'accu', naam: 'Accu bijna leeg', uitleg: 'Een sensor moet worden opgeladen', wie: true, kop: 'Prullenbak bij het park', tekst: 'Accu 12%' },
  ochtendvol: { groep: 'werk', ic: 'bin', naam: 'Volle bakken in de ochtend', uitleg: 'Elke dag om 7 uur: welke bakken waarschijnlijk vol zijn', wie: true, kop: '3 bakken zijn waarschijnlijk vol', tekst: 'Bak park, Bak plein, Bak station' },
  ochtendwerk: { groep: 'werk', ic: 'calendar', naam: 'Werk van vandaag', uitleg: 'Elke dag om 7 uur: wat er aan de beurt is', wie: true, kop: '2 assets zijn aan de beurt', tekst: 'Glijbaan (controleren), Jonge eik (water geven)' },
  ronde: { groep: 'werk', ic: 'route', naam: 'Nieuwe ronde', uitleg: 'Voor wie de ronde krijgt', kop: 'Nieuwe ronde voor jou', tekst: 'Centrum, 8 stops. Uitgezet door Sam.' },
  klus: { groep: 'werk', ic: 'klus', naam: 'Nieuwe klus', uitleg: 'Voor wie de klus krijgt', kop: 'Nieuwe klus voor jou', tekst: 'Bank schilderen, dinsdag 12 januari. Van Sam.' },
  factuur: { groep: 'account', ic: 'kaartje', naam: 'Nieuwe factuur', uitleg: 'Voor de beheerders van dat bedrijf', kop: 'Nieuwe factuur', tekst: 'F2027-0012, te betalen voor 26-01-2027' },
  bestelklaar: { groep: 'account', ic: 'laag', naam: 'Plaatjes verstuurd', uitleg: 'Voor de beheerders die 3D-plaatjes bestelden', kop: 'Je plaatjes zijn onderweg', tekst: '40 plaatjes naar Plein 1, Voorbeeldstad' },
  ticketantwoord: { groep: 'account', ic: 'antwoord', naam: 'Antwoord op een ticket', uitleg: 'Voor wie het ticket maakte', kop: 'Antwoord op je ticket', tekst: 'Je ticket: De sticker print niet' },
  ticketklaar: { groep: 'account', ic: 'check', naam: 'Ticket opgelost', uitleg: 'Voor wie het ticket maakte', kop: 'Opgelost', tekst: 'Je ticket: De sticker print niet' },
};
const heel = (v, d) => Number.isInteger(v) && v >= 0 && v <= 23 ? v : d;
/** Maakt van wat is opgeslagen altijd een volledige keuze. Een nieuwe soort krijgt vanzelf de standaard. */
export function keusVan(b) {
  const s = b?.soorten ?? {}, stil = b?.stil ?? {}, bool = (v, d) => typeof v === 'boolean' ? v : d;
  return {
    soorten: Object.fromEntries(Object.entries(SOORTEN).map(([id, o]) => { const e = Object.hasOwn(s, id) ? s[id] : null; return [id, { aan: bool(e?.aan, !o.uit), dring: bool(e?.dring, !!o.dring), ...(o.wie && { wie: e?.wie === 'beheerder' ? 'beheerder' : 'allen' }) }]; })),
    stil: { aan: bool(stil.aan, false), van: heel(stil.van, 21), tot: heel(stil.tot, 7), weekend: bool(stil.weekend, false) },
    zonder: [...new Set((Array.isArray(b?.zonder) ? b.zonder : []).map(String).filter(i => i.length <= 128))].slice(0, 2000),
  };
}
/** Gaat deze soort uit naar dit bedrijf? Berichten voor het hoofdaccount zelf hangen niet af van een bedrijf. */
export const magUit = (keus, soort, org) => !!keus.soorten[soort]?.aan && (SOORTEN[soort].groep === 'hoofd' || !keus.zonder.includes(String(org)));
/** Is het nu stil? Van en tot mogen over middernacht heen gaan; gelijk betekent geen stille uren. */
export function isStil({ stil }, nu) {
  if (!stil.aan) return false; const { dag, uur } = nlTijd(nu); if (stil.weekend && dag >= 5) return true;
  return stil.van < stil.tot ? uur >= stil.van && uur < stil.tot : stil.van > stil.tot && (uur >= stil.van || uur < stil.tot);
}
export const wachtNog = (keus, soort, nu) => !keus.soorten[soort]?.dring && isStil(keus, nu);
/** Wat er na de stille uren op één toestel komt: één bericht zoals het was, meer berichten samengevat. Het ochtendbericht van een andere dag is dan oud nieuws. */
export function naStilte(keus, l, nu) {
  const goed = l.filter(m => magUit(keus, m.soort, m.org) && nu - m.ts < (m.soort.startsWith('ochtend') ? 12 : 96) * 36e5).sort((a, b) => a.ts - b.ts); if (!goed.length) return null;
  if (goed.length === 1) return goed[0].inhoud; const titels = [...new Set(goed.map(m => m.inhoud.titel))];
  return { titel: `${goed.length} berichten tijdens de stille uren`, tekst: titels.slice(0, 3).join(', ') + (titels.length > 3 ? ` en ${titels.length - 3} meer` : ''), naar: new Set(goed.map(m => m.inhoud.naar)).size === 1 ? goed[0].inhoud.naar : '#kaart', tag: 'stilte' };
}
export const pushRoutes = [
  ['GET', /^\/pushkeus$/, 'hoofd', async k => ({ keus: keusVan(await k.pushkeus()), kan: !!k.kanPush })],
  ['PUT', /^\/pushkeus$/, 'hoofd', async (k, _, b) => { const keus = keusVan(b); await k.zetPushkeus(keus); return { keus }; }],
];
