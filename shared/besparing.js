// Wat scheelt het als je minder dagen hoeft te rijden? Rekent alleen met wat iemand zelf invult; de beginwaarden zijn aannames en staan zo op het scherm.
import { CO2_LITER } from './resultaat.js';

/** kost en eenheid: wat één wagen kost zonder brandstof en personeel, per uur, dag, week of maand. liter: diesel per dag. weken: hoeveel weken per jaar dit werk er is. */
export const WERK = {
  bak: { label: 'Prullenbakken legen', icon: 'bin', aan: true, nu: 5, straks: 3, wagens: 1, mensen: 1, wagen: 'Prullenbakauto', kost: 150, eenheid: 'dag', liter: 15, weken: 52, hoe: 'De app weet hoe snel elke bak vol raakt. Je rijdt alleen nog langs bakken die aan de beurt zijn.' },
  veeg: { label: 'Straten vegen', icon: 'veeg', aan: true, nu: 3, straks: 2, wagens: 1, mensen: 1, wagen: 'Veegwagen', kost: 300, eenheid: 'dag', liter: 35, weken: 52, hoe: 'De route ligt vast en je ziet welke kant al schoon is. Zo rijd je geen straat dubbel.' },
  gras: { label: 'Gras maaien', icon: 'gras', aan: false, nu: 3, straks: 2, wagens: 1, mensen: 1, wagen: 'Maaier', kost: 120, eenheid: 'dag', liter: 15, weken: 30, hoe: 'De app wijst vanzelf de weg naar het volgende veld en onthoudt wat al gemaaid is.' },
};
export const SAMEN = { loon: 45, uren: 8, diesel: 1.8 };
const getal = (v, max) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0; };

export const EENHEID = { uur: 'Uur', dag: 'Dag', week: 'Week', maand: 'Maand' }, WERKDAGEN = 5;
/** Hoeveel dagen er in een eenheid zitten. Een week is 5 werkdagen, een maand een twaalfde jaar. */
const inDagen = (e, s) => ({ uur: 1 / (getal(s.uren, 24) || 1), dag: 1, week: WERKDAGEN, maand: WERKDAGEN * 52 / 12 })[e] ?? 1;
/** Wat de wagen per dag kost, en andersom: dezelfde dagprijs in een andere eenheid. */
export const perDagVan = (w, s = SAMEN) => getal(w.kost, 1e6) / inDagen(w.eenheid, s);
export const omgerekend = (w, eenheid, s = SAMEN) => Math.round(perDagVan(w, s) * inDagen(eenheid, s) * 100) / 100;

/** Eén soort werk: dagen, uren, liters, geld en CO2 die je per jaar overhoudt. */
export function scheelt(w, s = SAMEN) {
  const per = getal(w.nu, 7) - Math.min(getal(w.nu, 7), getal(w.straks, 7)), dagen = per * getal(w.weken, 52) * getal(w.wagens, 100), uren = dagen * getal(w.mensen, 20) * getal(s.uren, 24), liter = dagen * getal(w.liter, 1000);
  const perDag = getal(w.mensen, 20) * getal(s.uren, 24) * getal(s.loon, 1000) + perDagVan(w, s) + getal(w.liter, 1000) * getal(s.diesel, 10);
  return { per, dagen, uren, liter, perDag, euro: dagen * perDag, co2: liter * CO2_LITER };
}
/** Alles wat aanstaat bij elkaar. */
export const samen = (l, s) => l.filter(w => w.aan).map(w => scheelt(w, s)).reduce((a, b) => ({ dagen: a.dagen + b.dagen, uren: a.uren + b.uren, liter: a.liter + b.liter, euro: a.euro + b.euro, co2: a.co2 + b.co2 }), { dagen: 0, uren: 0, liter: 0, euro: 0, co2: 0 });
