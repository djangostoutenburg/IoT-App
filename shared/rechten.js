// Rollen en rechten: wie mag wat. Eén lijst voor het scherm, de eigen server en Firebase; firestore.rules controleert dezelfde namen.
import { verlopen } from './abonnement.js';

export const RECHTEN = {
  werk: ['Buiten', 'Werk afvinken', 'Legen, maaien, water geven, controleren en rondes rijden'],
  meld: ['Buiten', 'Problemen melden en oplossen', 'Ook meldingen van bewoners afhandelen'],
  ronde: ['Buiten', 'Werk plannen en verdelen', 'De planning aanpassen, klussen maken en rondes aan collega’s geven'],
  plaats: ['Assets', 'Assets plaatsen', 'Zelf prikken of kiezen uit de BGT'],
  pas: ['Assets', 'Assets aanpassen', 'Naam, plek, taak en hoe vaak'],
  weg: ['Assets', 'Verwijderen', 'Assets en opgeloste problemen'],
  code: ['Stickers', 'QR-stickers en NFC-tags', 'Afdrukken en koppelen'],
  blok: ['Stickers', 'QR-codes blokkeren', 'Of vervangen door een nieuwe code'],
  project: ['Beheer', 'Projecten en gemeentes', 'Aanmaken, aanpassen en verwijderen'],
  regels: ['Beheer', 'Slimme regels', 'Vanaf welke grens je een melding krijgt'],
  stijl: ['Beheer', 'Naam en huisstijl', 'Naam, kleur en logo van de organisatie'],
};
export const ALLES = Object.keys(RECHTEN);
const VAST = { kijker: ['Kijker', []], medewerker: ['Medewerker', ['werk', 'meld', 'plaats', 'pas', 'code']], beheerder: ['Beheerder', ALLES] };
export const ROLLEN_MAX = 12;
/** Alle rollen van een organisatie. Een beheerder mag altijd alles, zodat niemand zichzelf buitensluit. */
export function alleRollen(rollen = {}) {
  const eigen = Object.entries(rollen ?? {}).filter(([k]) => !Object.hasOwn(VAST, k)).map(([id, r]) => ({ id, naam: r.naam, rechten: schoon(r.rechten), eigen: true })).sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
  return [...Object.entries(VAST).map(([id, [naam, r]]) => ({ id, naam, rechten: id === 'beheerder' ? r : schoon(rollen?.[id]?.rechten ?? r), eigen: false })), ...eigen];
}
export const schoon = l => ALLES.filter(r => Array.isArray(l) && l.includes(r));
export const rechtenVan = (role, rollen) => alleRollen(rollen).find(r => r.id === role)?.rechten ?? [];
/** Mag deze gebruiker dit? 'kijker' is iedereen die is ingelogd, 'beheerder' alleen de beheerder, 'hoofd' alleen het hoofdaccount. a|b: een van beide is genoeg. Is het abonnement afgelopen, dan kan iedereen alleen nog kijken. */
export const heeft = (me, r) => r.split('|').some(y => y === 'kijker' || (y === 'hoofd' ? !!me.hoofd : y !== 'beheerder' && (verlopen(me.tot) || me.zonder?.includes(y)) ? false : me.role === 'beheerder' || (y !== 'beheerder' && (me.rechten ?? VAST[me.role]?.[1] ?? []).includes(y))));

/** Het hoofdaccount van BOR-IoT, als sha256 van het e-mailadres. Alleen dit account maakt bedrijven aan. Staat ook in firestore.rules. */
export const HOOFD = '7d742823349955ca3af87761976ba980baa42b51cc49292af17d2ebc54b48be5';
export async function isHoofd(email, hash = HOOFD) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(email ?? '').trim().toLowerCase()));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('') === hash;
}
