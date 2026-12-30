// Gebruiken bedrijven de app nog? Alleen aantallen: nooit wie wat deed. De server telt één keer per dag (functions/index.js), de eigen server telt meteen.
const DAG = 864e5; export const WEKEN = 8;
/**
 * Maakt van losse getallen de stand van één bedrijf.
 * weken: afgevinkt werk en meldingen per week, de laatste week achteraan. begin: wanneer het bedrijf klant werd. gezien: per gebruiker wanneer die de app het laatst opende (0 is nooit).
 */
export const telling = ({ assets, weken, gezien, laatst }, nu = Date.now()) => ({ assets, weken, laatst: Math.max(laatst ?? 0, ...gezien, 0), users: gezien.length, actief: gezien.filter(t => t > nu - 30 * DAG).length, ts: nu });
const som = l => l.reduce((s, n) => s + n, 0);
export const STANDEN = { stil: 'Gebruikt de app niet meer', minder: 'Gebruikt de app minder', start: 'Nog niet op gang', nieuw: 'Net begonnen', goed: 'Gebruikt de app goed' };
export const bellen = s => ['stil', 'minder', 'start'].includes(s);
/** Hoe het gaat en waarom. */
export function oordeel(g, nu = Date.now()) {
  const oud = g.begin ? (nu - g.begin) / DAG : Infinity, weg = g.laatst ? Math.floor((nu - g.laatst) / DAG) : null, kort = som(g.weken.slice(-4)), lang = som(g.weken.slice(0, -4)), dagen = `Al ${weg} dagen niemand in de app`;
  if (oud < 14) return { stand: 'nieuw', waarom: g.assets ? `${g.assets} assets in de eerste weken` : 'Nog geen assets, maar ze zijn pas net begonnen' };
  if (!g.assets) return { stand: 'start', waarom: 'Er staat nog geen enkele asset in' }; if (weg === null) return { stand: 'start', waarom: 'Nog niemand heeft de app geopend' };
  if (weg >= 21) return { stand: 'stil', waarom: dagen }; if (lang >= 8 && kort < lang / 2) return { stand: 'minder', waarom: `${kort} keer werk gedaan in 4 weken, daarvoor ${lang} keer` };
  if (weg >= 10) return { stand: 'minder', waarom: dagen }; if (oud < 45) return { stand: 'nieuw', waarom: `${kort} keer werk gedaan in 4 weken` };
  return { stand: 'goed', waarom: `${kort} keer werk gedaan in 4 weken` };
}
/** Welke bedrijven sinds de vorige telling zijn gaan afhaken. Zonder vorige telling is er niets nieuws. */
export const nieuwStil = (oud, nieuw, nu = Date.now()) => Object.keys(nieuw).filter(id => { const s = oud?.[id] && oordeel(nieuw[id], nu).stand; return ['stil', 'minder'].includes(s) && !['stil', 'minder'].includes(oordeel(oud[id], oud[id].ts).stand); });
/** In welke week een moment valt: 0 is de oudste. Buiten de periode is -1. */
export const weekVak = (ts, nu = Date.now()) => { const w = WEKEN - 1 - Math.floor((nu - ts) / (7 * DAG)); return w >= 0 && w < WEKEN ? w : -1; };
export const gebruikRoutes = [['GET', /^\/gebruik$/, 'hoofd', async k => (await k.gebruik()) ?? { ts: 0, orgs: {} }]];
