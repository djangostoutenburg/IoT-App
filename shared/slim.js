// Slimme rondes: welke bakken kun je deze keer overslaan? Rekent met wat de app per bak heeft geleerd (shared/schatting.js).
import { km } from './route.js';

const DAG = 864e5;
/**
 * Verdeelt bakken in nu meenemen en overslaan. tot: wanneer je weer langskomt.
 * Overslaan mag alleen als de bak dan volgens de schatting nog niet vol is. Weet de app het niet, dan gaat hij mee.
 */
export function slimKiezen(bakken, tot) {
  const mee = [], over = [];
  for (const d of bakken) {
    const reden = d.gemeld ? 'gemeld' : d.value === undefined || d.per_dag == null ? 'onbekend' : d.status === 'crit' ? 'vol' : d.eta === null || d.eta === undefined || d.eta > tot ? null : 'straks'; // zonder eta binnen 90 dagen niet vol
    if (reden) mee.push({ d, reden }); else over.push({ d, tot: d.eta ?? null });
  }
  return { mee, over: over.sort((a, b) => (a.tot ?? Infinity) - (b.tot ?? Infinity)) };
}
export const REDEN = { gemeld: 'gemeld als vol', onbekend: 'de app leert nog', vol: 'nu vol', straks: 'vol voor de volgende ronde' };
/** Ruwe lengte van een ronde in km: steeds naar de dichtstbijzijnde. Een weg is gemiddeld zo'n 30% langer dan de rechte lijn. */
export function ruweKm(l) { if (l.length < 2) return 0; const over = [...l]; let a = over.shift(), s = 0; while (over.length) { let b = 0, best = Infinity; over.forEach((d, i) => { const w = km(a, d); if (w < best) { best = w; b = i; } }); s += best; a = over.splice(b, 1)[0]; } return s * 1.3; }
/** Wat overslaan ongeveer scheelt. minuten: per bak, uit de kosten of anders 3. */
export function scheelt(alle, mee, minuten = 3) { if (alle.length > 400) return { stops: alle.length - mee.length, km: null, min: null }; const k = Math.max(0, ruweKm(alle) - ruweKm(mee)); return { stops: alle.length - mee.length, km: k, min: Math.round((alle.length - mee.length) * minuten + k / 25 * 60) }; }
/** Wanneer iemand deze bakken weer langskomt: de eerstvolgende andere ronde met deze bak, anders over zoveel dagen. */
export const weerLangs = (dagen, nu = Date.now()) => nu + dagen * DAG;
