// 3D-plaatjes bestellen. De klant kiest assets, het hoofdaccount print en verstuurt ze, en het bedrag gaat vanzelf op de rekening (factuur.js).
import { maakCode } from './bord.js';
import { TYPES, heeftCode } from './types.js';

const nieuwId = () => maakCode([...crypto.getRandomValues(new Uint8Array(15))].map(x => x & 31)); // zelfde vorm als een code op een sticker
const need = (goed, msg) => { if (!goed) throw new Error(msg); };
const kort = (v, max, wat, moet = true) => { v = String(v ?? '').trim(); need(v || !moet, `Vul ${wat} in`); need(v.length <= max, `${wat[0].toUpperCase() + wat.slice(1)} is te lang`); return v; };
export const MAX = 400, STAND = { nieuw: 'Besteld', print: 'Wordt gemaakt', verstuurd: 'Verstuurd', weg: 'Geannuleerd' };
export const plaatjes = n => `${n.toLocaleString('nl-NL')} ${n === 1 ? 'plaatje' : 'plaatjes'}`;
/** Aan wie en waarheen. */
export const adresVan = b => ({ naam: kort(b?.naam, 120, 'de naam'), adres: kort(b?.adres, 120, 'de straat en het huisnummer'), plaats: kort(b?.plaats, 120, 'de postcode en plaats') });

/** Routes voor de klant; k is de kast van extra.js. */
export const bestelRoutes = [
  ['GET', /^\/bestellingen$/, 'beheerder', async k => (await k.bestellingen(!!k.me.hoofd)).sort((a, b) => b.ts - a.ts)],
  ['POST', /^\/bestellingen$/, 'beheerder', async (k, _, b) => {
    const prijs = await k.plaatprijs(); need(prijs > 0, '3D-plaatjes zijn nu niet te bestellen'); need(b.prijs === prijs, 'De prijs is net veranderd. Open de pagina opnieuw.');
    const ids = new Set(b.devices ?? []); need(ids.size, 'Kies eerst voor welke assets'); need(ids.size <= MAX, `Je kunt ${MAX} plaatjes tegelijk bestellen`);
    const borden = new Map(k.open('borden').filter(y => !y.blok).map(y => [y.device, y.id])), l = k.devices().filter(d => ids.has(d.id) && heeftCode(d.type) && !d.config.public); need(l.length === ids.size, 'Een van deze assets bestaat niet meer. Kies opnieuw.'); need(l.every(d => borden.has(d.id)), 'Van een asset is de QR-code geblokkeerd. Zet die eerst weer aan.');
    const id = nieuwId(); await k.maakBestelling(id, { orgnaam: k.orgnaam(), by: k.me.name, stuks: l.map(d => ({ code: borden.get(d.id), naam: d.name.slice(0, 120), soort: d.type })), aantal: l.length, prijs, aan: adresVan(b.aan), tekst: kort(b.tekst, 300, 'je opmerking', false), status: 'nieuw' }); return { id };
  }],
  // De klant kan intrekken tot het printen begint; het hoofdaccount kan altijd annuleren zolang er nog niets verstuurd is.
  ['POST', /^\/bestellingen\/([0-9A-Z]{16})\/weg$/, 'beheerder', async (k, id) => { const b = await k.bestelling(id); need(b && (k.me.hoofd || String(b.org) === String(k.me.org)), 'Niet gevonden'); need(b.status === 'nieuw' || k.me.hoofd && b.status === 'print', 'Deze bestelling wordt al gemaakt. Neem contact op als je hem wilt stoppen.'); await k.wijzigBestelling(id, { status: 'weg' }); return { ok: true }; }],
  ['POST', /^\/bestellingen\/([0-9A-Z]{16})\/print$/, 'hoofd', async (k, id) => { const b = await k.bestelling(id); need(b?.status === 'nieuw', 'Deze bestelling staat niet meer open'); await k.wijzigBestelling(id, { status: 'print' }); return { ok: true }; }],
];
/** Hoeveel er van elke soort in een bestelling zitten: [['5 bankjes'], ...] in gewone taal. */
export const inhoud = b => { const m = new Map(); for (const s of b.stuks) m.set(s.soort, (m.get(s.soort) ?? 0) + 1); return [...m].sort((p, q) => q[1] - p[1]).map(([s, n]) => `${n} ${(n === 1 ? TYPES[s]?.label : TYPES[s]?.plural)?.toLowerCase() ?? 'overig'}`).join(', '); };
