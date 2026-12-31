// Rollen en rechten: wie mag wat. Eén lijst voor het scherm, de eigen server en Firebase; firestore.rules controleert dezelfde namen.
import { verlopen } from './abonnement.js';

/** Begint een recht met een z, dan gaat het over zien. De rest gaat over doen. */
export const RECHTEN = {
  zmeld: ['Schermen', 'Meldingen', 'Welke assets vol, te laat of aan de beurt zijn'],
  zronde: ['Schermen', 'Rondes', 'De kortste weg langs het werk'],
  zplan: ['Schermen', 'Planning', 'Welk werk op welke dag valt'],
  zprob: ['Schermen', 'Problemen', 'Wat collega’s en bewoners hebben gemeld, met foto'],
  zlijst: ['Schermen', 'Lijst met alle assets', 'Op de kaart blijven ze altijd zichtbaar'],
  zdash: ['Schermen', 'Dashboard', 'Cijfers en grafieken van het project'],
  zanalyse: ['Schermen', 'Analyse', 'Welke bakken vaker of minder vaak geleegd moeten worden'],
  zregels: ['Schermen', 'Slimme regels', 'De grenzen bekijken, niet aanpassen'],
  zproject: ['Schermen', 'Projecten en gemeentes', 'Het overzicht. Wisselen van project kan altijd'],
  zgesch: ['Gegevens', 'Geschiedenis van een asset', 'Logboek, verloop en eerdere beurten'],
  zteam: ['Gegevens', 'Werk van collega’s', 'Zonder dit ziet iemand alleen eigen werk en werk dat nog van niemand is'],
  znamen: ['Gegevens', 'Namen van collega’s', 'Zonder dit staat er ‘een collega’ bij wat een ander heeft gedaan'],
  werk: ['Buiten', 'Werk afvinken', 'Legen, maaien, water geven, controleren en rondes rijden'],
  vrij: ['Buiten', 'Zelf rondes samenstellen', 'Zonder dit rijdt iemand alleen rondes die aan diegene zijn gegeven'],
  meld: ['Buiten', 'Problemen melden', 'Met een foto en de plek'],
  oplos: ['Buiten', 'Problemen oplossen', 'Ook meldingen van bewoners afhandelen'],
  ronde: ['Buiten', 'Werk plannen en verdelen', 'De planning aanpassen, klussen maken en rondes aan collega’s geven'],
  plaats: ['Assets', 'Assets plaatsen', 'Zelf prikken of kiezen uit de BGT'],
  pas: ['Assets', 'Assets aanpassen', 'Naam, plek, taak en hoe vaak'],
  weg: ['Assets', 'Verwijderen', 'Assets en opgeloste problemen'],
  code: ['Assets', 'QR-stickers en NFC-tags', 'Afdrukken en koppelen'],
  blok: ['Assets', 'QR-codes blokkeren', 'Of vervangen door een nieuwe code'],
  export: ['Beheer', 'Rapporten en downloads', 'Het maandrapport en lijsten als bestand'],
  project: ['Beheer', 'Projecten aanpassen', 'Aanmaken, aanpassen en verwijderen'],
  regels: ['Beheer', 'Slimme regels aanpassen', 'Vanaf welke grens je een melding krijgt'],
  stijl: ['Beheer', 'Naam en huisstijl', 'Naam, kleur en logo van de organisatie'],
  ticket: ['Beheer', 'Hulp vragen aan MijnBOR', 'Zelf een ticket maken'],
};
export const ALLES = Object.keys(RECHTEN);
export const kijkt = r => r[0] === 'z';
/** Wie iets mag doen, moet het ook kunnen zien. */
export const HOORTBIJ = { oplos: ['zprob'], ronde: ['zplan', 'zteam', 'znamen', 'zronde', 'vrij'], vrij: ['zronde'], project: ['zproject'], regels: ['zregels'] };
const KIJKEN = ALLES.filter(kijkt), VAST = { kijker: ['Kijker', [...KIJKEN, 'export', 'ticket']], medewerker: ['Medewerker', ['zmeld', 'zronde', 'zplan', 'werk', 'meld', 'ticket']], beheerder: ['Beheerder', ALLES] };
export const ROLLEN_MAX = 12;
export const schoon = l => { const heb = new Set(Array.isArray(l) ? l.flatMap(r => [r, ...(Object.hasOwn(HOORTBIJ, r) ? HOORTBIJ[r] : [])]) : []); return ALLES.filter(r => heb.has(r)); };
/** v: de versie waarin een rol is opgeslagen. In 3 kwam vrij erbij; een eigen rol die werk afvinkt, mocht dat al. Een rol van voor er rechten om te zien waren, heeft geen v. Een eigen rol houdt wat hij kon; de vaste medewerker krijgt de kleinere standaard om te zien. */
const vrijVan = (id, r) => id !== 'medewerker' && r.rechten?.includes('werk') ? ['vrij'] : [];
const vanRol = (id, r) => r.v >= 3 ? schoon(r.rechten) : r.v === 2 ? schoon([...r.rechten, ...vrijVan(id, r)]) : schoon([...vrijVan(id, r), ...r.rechten ?? [], ...(r.rechten?.includes('meld') && id !== 'medewerker' ? ['oplos'] : []), 'ticket', ...(id === 'medewerker' ? VAST.medewerker[1].filter(kijkt) : [...KIJKEN, 'export'])]);
/** Alle rollen van een organisatie. Een beheerder mag altijd alles, zodat niemand zichzelf buitensluit. */
export function alleRollen(rollen = {}) {
  const eigen = Object.entries(rollen ?? {}).filter(([k]) => !Object.hasOwn(VAST, k)).map(([id, r]) => ({ id, naam: r.naam, rechten: vanRol(id, r), eigen: true })).sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
  return [...Object.entries(VAST).map(([id, [naam, r]]) => ({ id, naam, rechten: id === 'beheerder' || !rollen?.[id] ? schoon(r) : vanRol(id, rollen[id]), eigen: false })), ...eigen];
}
export const rechtenVan = (role, rollen) => alleRollen(rollen).find(r => r.id === role)?.rechten ?? [];
/** Mag deze gebruiker dit? 'kijker' is iedereen die is ingelogd, 'beheerder' alleen de beheerder, 'hoofd' alleen het hoofdaccount. a|b: een van beide is genoeg.
 *  Is het abonnement afgelopen, dan kan iedereen alleen nog kijken en hulp vragen. */
export const heeft = (me, r) => r.split('|').some(y => y === 'kijker' || (y === 'hoofd' ? !!me.hoofd : y !== 'beheerder' && (verlopen(me.tot) && !kijkt(y) && y !== 'ticket' || me.zonder?.includes(y)) ? false : me.role === 'beheerder' || (y !== 'beheerder' && (me.rechten ?? VAST[me.role]?.[1] ?? []).includes(y))));

/** Haalt namen van collega's weg voor wie die niet mag zien. Je eigen naam blijft staan. */
export const zonderNamen = (me, l) => heeft(me, 'znamen') ? l : l.map(o => { const n = { ...o }; for (const k of ['by', 'ack_by', 'klaar_by', 'voor_naam', 'laatst_by']) if (n[k] && n[k] !== me.name) n[k] = 'een collega'; return n; });
/** Haalt uit de toestand wat deze gebruiker niet mag zien. */
export function zicht(s) {
  const me = s.me, zonder = l => zonderNamen(me, l ?? []), uit = { ...s, visits: zonder(s.visits), alerts: zonder(s.alerts), problemen: heeft(me, 'zprob') ? zonder(s.problemen) : [], ritten: s.ritten ?? [], klussen: s.klussen ?? [], veegroutes: heeft(me, 'zronde') ? s.veegroutes ?? [] : [] };
  if (!heeft(me, 'znamen')) uit.devices = s.devices.map(d => d.beurt?.vakken?.length ? { ...d, beurt: { ...d.beurt, vakken: zonder(d.beurt.vakken) } } : d);
  if (!heeft(me, 'zteam')) { // van een ander: losse klussen en rondes weg; een toegewezen asset blijft bezet, maar zonder te zeggen door wie
    const mijn = w => !w.voor || String(w.voor) === String(me.id), dicht = w => mijn(w) ? w : { ...w, voor: 'x', voor_naam: 'een collega' };
    uit.ritten = uit.ritten.filter(mijn); uit.veegroutes = uit.veegroutes.filter(mijn); uit.klussen = uit.klussen.filter(k => !k.titel || mijn(k)).map(k => ({ ...dicht(k), ...(k.vast && { vast: Object.fromEntries(Object.entries(k.vast).map(([q, w]) => [q, dicht(w)])) }) }));
  }
  uit.ritten = zonder(uit.ritten); uit.veegroutes = zonder(uit.veegroutes).map(r => r.beurt ? { ...r, beurt: zonder([r.beurt])[0] } : r); uit.klussen = zonder(uit.klussen); return uit;
}

/** Het hoofdaccount van MijnBOR, als sha256 van het e-mailadres. Alleen dit account maakt bedrijven aan. Staat ook in firestore.rules. */
export const HOOFD = '63423c0c25da3e39172a2f2d2bb164ba68327c937520fa883021432fd93a67f8';
export async function isHoofd(email, hash = HOOFD) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(email ?? '').trim().toLowerCase()));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('') === hash;
}
