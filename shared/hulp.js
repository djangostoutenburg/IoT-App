// Meekijken: een klant laat MijnBOR toe in het eigen account. Het hoofdaccount vraagt, de klant accepteert, en allebei zetten het uit.
// firestore.rules controleert dezelfde grenzen.
import { kijkt } from './rechten.js';

/** Vangnet: vergeet iedereen het uit te zetten, dan stopt het na een dag. */
export const VANGNET = 864e5;
/** Dit mag nooit tijdens meekijken, ook niet als de klant het zelf wel mag. */
export const NOOIT = ['weg', 'export', 'blok', 'stijl', 'ticket'];
/** Wat MijnBOR mag: nooit meer dan de klant zelf, en zonder toestemming om te helpen alleen kijken. */
export const hulpRechten = (rechten, doen) => rechten.filter(r => !NOOIT.includes(r) && (doen || kijkt(r)));
export const geldig = (h, nu = Date.now()) => !!h && h.tot > nu;
/** Alleen deze onderdelen zijn bereikbaar. Wachtwoord, gebruikers aanpassen, abonnement, tickets en verwijderen dus niet. */
const KIJK = /^\/(state|alerts|trend|devices|problemen|ritten|klussen|users)(\/|$)/, DOE = /^\/(alerts|devices|problemen|ritten|klussen|planning|verdeling|borden|projects|rules)(\/|$)/;
export const hulpMag = (methode, pad, doen) => methode === 'GET' ? KIJK.test(pad) : doen && methode !== 'DELETE' && DOE.test(pad) && !/^\/devices\/(\d+\/key|terug)$/.test(pad);
export const GEENHULP = 'Dit kan niet tijdens het meekijken';
const WAT = { alerts: 'Melding', devices: 'Asset', problemen: 'Probleem', ritten: 'Ronde', klussen: 'Klus', planning: 'Planning', verdeling: 'Vaste verdeling', borden: 'QR-code of NFC-tag', projects: 'Project', rules: 'Slimme regel' };
/** Wat er in het logboek van het ticket komt te staan. naam: de asset waar het over gaat. */
export function hulpTekst(methode, pad, naam) {
  if (pad === '/devices/lijst') return 'Assets uit een bestand toegevoegd'; const [, soort, id, actie] = pad.split('/'), doe = actie === 'visit' ? 'werk afgevinkt' : actie === 'klaar' ? 'afgerond' : actie === 'ack' ? 'opgepakt' : methode === 'POST' && !id && !['planning', 'verdeling'].includes(soort) ? 'toegevoegd' : 'aangepast';
  return `${WAT[soort] ?? soort} ${doe}${naam ? `: ${naam}` : ''}`.slice(0, 200);
}
