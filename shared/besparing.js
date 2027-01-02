// Wat scheelt het als je minder dagen hoeft te rijden? Rekent alleen met wat iemand zelf invult: geen verborgen bedragen. Niets ingevuld is 0 euro.
import { CO2_LITER } from './resultaat.js';

/** kost en eenheid: wat één wagen kost zonder brandstof en personeel. liter: diesel per wagen per dag. weken: hoeveel weken per jaar dit werk er is. */
export const WERK = {
  bak: { label: 'Prullenbakken legen', icon: 'bin', aan: true, nu: 5, straks: 3, wagens: 1, mensen: 1, wagen: 'Prullenbakauto', kost: 0, eenheid: 'dag', liter: 0, weken: 52, hoe: 'De app weet hoe snel elke bak vol raakt. Je rijdt alleen nog langs bakken die aan de beurt zijn.' },
  veeg: { label: 'Straten vegen', icon: 'veeg', aan: false, nu: 3, straks: 2, wagens: 1, mensen: 1, wagen: 'Veegwagen', kost: 0, eenheid: 'dag', liter: 0, weken: 52, hoe: 'De route ligt vast en je ziet welke kant al schoon is. Zo rijd je geen straat dubbel.' },
  gras: { label: 'Gras maaien', icon: 'gras', aan: false, nu: 3, straks: 2, wagens: 1, mensen: 1, wagen: 'Maaier', kost: 0, eenheid: 'dag', liter: 0, weken: 30, hoe: 'De app wijst vanzelf de weg naar het volgende veld en onthoudt wat al gemaaid is.' },
};
export const SAMEN = { loon: 0, uren: 8, diesel: 0 };
/** Alleen de wagen: personeel en brandstof tellen dan niet mee, ook niet als ze eerder zijn ingevuld. */
export const alleenWagen = s => ({ ...s, loon: 0, diesel: 0 });
/** Alleen als iemand er zelf om vraagt, en dan staat erbij dat het een voorbeeld is. */
export const VOORBEELD = { samen: { loon: 45, diesel: 1.8 }, bak: { kost: 150, liter: 15 }, veeg: { kost: 300, liter: 35 }, gras: { kost: 120, liter: 15 } };
const getal = (v, max) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0; };

export const EENHEID = { uur: 'Uur', dag: 'Dag', week: 'Week', maand: 'Maand' }, WERKDAGEN = 5;
/** Hoeveel dagen er in een eenheid zitten. Een week is 5 werkdagen, een maand een twaalfde jaar. */
const inDagen = (e, s) => ({ uur: 1 / (getal(s.uren, 24) || 1), dag: 1, week: WERKDAGEN, maand: WERKDAGEN * 52 / 12 })[e] ?? 1;
/** Wat de wagen per dag kost, en andersom: dezelfde dagprijs in een andere eenheid. */
export const perDagVan = (w, s = SAMEN) => w.eenheid === 'uur' && !getal(s.uren, 24) ? 0 : getal(w.kost, 1e6) / inDagen(w.eenheid, s);
export const omgerekend = (w, eenheid, s = SAMEN) => Math.round(perDagVan(w, s) * inDagen(eenheid, s) * 100) / 100;

/** Wat een jaar werk kost bij zoveel dagen per week, per post. */
export function jaar(w, perWeek, s = SAMEN) {
  const dagen = getal(perWeek, 7) * getal(w.weken, 52) * getal(w.wagens, 100), uren = dagen * getal(w.mensen, 20) * getal(s.uren, 24), liter = dagen * getal(w.liter, 1000);
  const r = { dagen, uren, liter, wagen: dagen * perDagVan(w, s), personeel: uren * getal(s.loon, 1000), brandstof: liter * getal(s.diesel, 10), co2: liter * CO2_LITER }; return { ...r, euro: r.wagen + r.personeel + r.brandstof };
}
const VAK = ['dagen', 'uren', 'liter', 'wagen', 'personeel', 'brandstof', 'co2', 'euro'], samenvoeg = (a, b, f) => Object.fromEntries(VAK.map(k => [k, f(a[k], b[k])]));
/** Eén soort werk: wat het nu kost, wat het straks kost en het verschil. */
export function scheelt(w, s = SAMEN) { const nu = jaar(w, w.nu, s), straks = jaar(w, Math.min(getal(w.nu, 7), getal(w.straks, 7)), s); return { nu, straks, minder: samenvoeg(nu, straks, (a, b) => a - b) }; }
/** Alles wat aanstaat bij elkaar. */
export function samen(l, s) {
  const nul = () => Object.fromEntries(VAK.map(k => [k, 0])), som = (a, b) => samenvoeg(a, b, (x, y) => x + y);
  return l.filter(w => w.aan).map(w => scheelt(w, s)).reduce((a, b) => ({ nu: som(a.nu, b.nu), straks: som(a.straks, b.straks), minder: som(a.minder, b.minder) }), { nu: nul(), straks: nul(), minder: nul() });
}
