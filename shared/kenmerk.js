// Wat een gemeente of aannemer in een bestek over een asset vastlegt: het soort beheer, het kwaliteitsniveau, waar je op moet letten, wie het doet en onder welk bestek.
import { TYPES } from './types.js';
import { delenVan, leesVorm } from './vorm.js';

/** Het soort beheer per soort asset: [naam, uitleg, om de hoeveel dagen dat meestal gebeurt]. Die dagen zijn alleen een voorstel. */
export const BEHEER = {
  gras: { gazon: ['Gazon', 'Kort en strak', 7], intensief: ['Intensief', 'Vaak gemaaid', 14], extensief: ['Extensief', 'Een paar keer per jaar', 182], ruw: ['Ruw gras', 'Mag hoog worden', 182], bloemrijk: ['Bloemrijk', 'Maaien na de bloei', 182], berm: ['Berm', 'Langs de weg', 182], oever: ['Oever of talud', 'Langs water of een helling', 365], speel: ['Speelgras', 'Om op te spelen', 14] },
  haag: { strak: ['Strak geschoren', 'Vaste hoogte en breedte', 182], los: ['Losgroeiend', 'Weinig snoeien', 365], blok: ['Blokhaag', 'Breed vak', 182] },
  plantvak: { heester: ['Heesters', '', 91], bodem: ['Bodembedekkers', '', 61], vast: ['Vaste planten', '', 30], rozen: ['Rozen', '', 30], wissel: ['Wisselperk', 'Elk seizoen nieuw', 14], bos: ['Bosplantsoen', '', 365], kruid: ['Kruiden en inheems', '', 182] },
  tree: { laan: ['Laanboom', ''], solitair: ['Vrijstaand', ''], jong: ['Jonge aanplant', 'Nog water nodig'], knot: ['Knotboom', ''], lei: ['Leiboom', ''], vorm: ['Vormboom', ''], fruit: ['Fruitboom', ''], bos: ['Bosboom', ''] },
  bloembak: { wissel: ['Wisselbeplanting', 'Elk seizoen nieuw'], vast: ['Vaste beplanting', ''] },
  veld: { gras: ['Natuurgras', ''], kunst: ['Kunstgras', ''], hard: ['Verhard', ''] },
};
// Vaste volgorde, nagerekend op kleurenblindheid. Geen rood, oranje of fel groen: die betekenen te laat, bijna en net gedaan.
const KLEUREN = ['#0e9f8e', '#1d4ed8', '#a3820a', '#7c3aed', '#d1369b', '#8a5a14', '#0891c9', '#5b6b1a'];
/** De kleur van dit soort beheer op de kaart, of undefined als er niets is ingevuld. */
export const beheerKleur = (type, beheer) => KLEUREN[Object.keys(BEHEER[type] ?? {}).indexOf(beheer)];
const GROEN = { afvoer: 'Maaisel of snoeisel afvoeren', natuur: 'Beschermde planten of dieren', exoot: 'Duizendknoop of andere exoten' }, OVERAL = { verkeer: 'Verkeersmaatregelen nodig', bereik: 'Moeilijk bereikbaar' };
const EIGEN = {
  gras: { rand: 'Randen en obstakels bijmaaien', bollen: 'Bollen, maaien na de bloei', fasen: 'In delen maaien', talud: 'Steil talud', nat: 'Drassige grond', hond: 'Hondenveld', hand: 'Alleen met de hand' },
  haag: { broed: 'Eerst op nesten controleren', zicht: 'Laag houden voor het zicht' },
  plantvak: { onkruid: 'Onkruid weghalen', water: 'Water geven bij droogte', broed: 'Eerst op nesten controleren', zicht: 'Laag houden voor het zicht' },
  tree: { veilig: 'Veiligheidscontrole (VTA)', takvrij: 'Takvrij boven de weg', monument: 'Monumentaal of beschermd', rups: 'Eikenprocessierups', ziek: 'Ziekte of aantasting', wortel: 'Wortels drukken de stoep omhoog', kabels: 'Kabels of leidingen dichtbij', broed: 'Eerst op nesten controleren' },
};
/** Wat je kunt aanvinken bij deze soort: { sleutel: tekst }. */
export const vinkjes = type => ({ ...EIGEN[type], ...(TYPES[type]?.groep === 'groen' && GROEN), ...OVERAL });
/** De kwaliteitsniveaus van het CROW. */
export const NIVEAU = { 'A+': 'A+, zeer hoog', A: 'A, hoog', B: 'B, basis', C: 'C, laag', D: 'D, zeer laag' };

/** Controleert wat is ingevuld en geeft alleen terug wat klopt en niet leeg is. */
export function kenmerken(type, c, need) {
  const uit = {}; if (c.beheer) { need(typeof c.beheer === 'string' && Object.hasOwn(BEHEER[type] ?? {}, c.beheer), 'Dit soort beheer kennen we niet'); uit.beheer = c.beheer; }
  if (c.niveau) { need(typeof c.niveau === 'string' && Object.hasOwn(NIVEAU, c.niveau), 'Kies een kwaliteitsniveau van A+ tot D'); uit.niveau = c.niveau; }
  if (c.kenmerk != null) { const er = vinkjes(type); need(Array.isArray(c.kenmerk) && c.kenmerk.length <= 30 && c.kenmerk.every(k => typeof k === 'string' && Object.hasOwn(er, k)), 'Dit kenmerk kennen we niet'); if (c.kenmerk.length) uit.kenmerk = [...new Set(c.kenmerk)]; }
  for (const [k, wat] of [['uitvoerder', 'De uitvoerder'], ['bestek', 'Het bestek']]) { const v = String(c[k] ?? '').trim(); need(v.length <= 80, `${wat} is te lang, houd het onder 80 tekens`); if (v) uit[k] = v; }
  return uit;
}
export const beheerNaam = (type, c) => BEHEER[type]?.[c?.beheer]?.[0];
export const vinkNamen = (type, c) => { const er = vinkjes(type); return (c?.kenmerk ?? []).map(k => er[k]).filter(Boolean); };

/** Het soort beheer als sleutel, zoals 'gras:bloemrijk'. Zonder keuze: 'gras:'. k: een deel met eigen gegevens. */
export const soortVan = (d, k) => `${d.type}:${d.config?.delen?.[k]?.beheer ?? d.config?.beheer ?? ''}`;
/** Alle soorten beheer binnen een asset. Een samengevoegd veld kan er meer hebben. */
export const soortenVan = d => { const eigen = Object.values(d.config?.delen ?? {}).filter(o => o.beheer); return !eigen.length ? [soortVan(d)] : [...new Set(delenVan(d.config.vorm).map(v => soortVan(d, v.k)))]; };
export const soortNaam = s => { const [t, b] = s.split(':'); return BEHEER[t]?.[b]?.[0] ?? 'Niet ingevuld'; };
/** Controleert voor welke soorten een ronde is. Leeg: voor alles. */
export function leesSoorten(l, need) { if (l == null) return null; need(Array.isArray(l) && l.length <= 20 && l.every(s => { const [t, b, ...r] = String(s).split(':'); return typeof s === 'string' && !r.length && Object.hasOwn(BEHEER, t) && (b === '' || Object.hasOwn(BEHEER[t], b)); }), 'Dit soort beheer kennen we niet'); return l.length ? [...new Set(l)] : null; }
/** Past een keuze toe op een asset, of op een paar delen ervan. weg: de plekken van de gekozen delen. Geeft wat er in de gegevens verandert, of null. beheer en niveau: undefined is niet wijzigen, null is leegmaken. */
export function anders({ d, weg }, { beheer, niveau, dagen }) {
  const o = { ...(beheer !== undefined && { beheer }), ...(niveau !== undefined && { niveau }) }; if (!Object.keys(o).length) return null;
  const l = d.config.vorm?.split('!') ?? [''], delen = structuredClone(d.config.delen ?? {});
  if (weg.size >= l.length) { const n = dagen && BEHEER[d.type]?.[beheer]?.[2]; for (const e of Object.values(delen)) for (const k of Object.keys(o)) delete e[k]; return { ...o, ...(n && d.config.taak !== 'geen' && { dagen: n }), ...(d.config.delen && { delen }) }; }
  const per = new Map(delenVan(d.config.vorm).map(v => [v.vorm, v.k])); for (const i of weg) { const k = per.get(l[i]); if (k) delen[k] = { ...delen[k], ...o }; } return { delen };
}

const kaal = s => String(s ?? '').normalize('NFD').toLowerCase().replace(/[^a-z]/g, '');
const ANDERS = { gras: [['bloemrijk', /bloem|kruidenrijk|ecolog/], ['ruw', /ruw/], ['extensief', /extensief/], ['gazon', /gazon|siergras/], ['oever', /oever|talud|slootkant/], ['berm', /berm/], ['speel', /speel|ligweide|trap/], ['intensief', /intensief/]], haag: [['blok', /blok/], ['los', /losgroei|vrijgroei|losse/], ['strak', /strak|geschoren|geknipt|knip|scheer/]], plantvak: [['bos', /bosplants|bosschage/], ['bodem', /bodembedek/], ['wissel', /wissel|eenjarig/], ['rozen', /^roos|rozen/], ['vast', /vasteplant/], ['heester', /heester|struik/], ['kruid', /kruid|inheems/]], tree: [['knot', /knot/], ['lei', /leiboom|leivorm|^lei/], ['vorm', /vormboom|gekandelaberd|^vorm/], ['fruit', /fruit/], ['jong', /jong|nieuweaanplant/], ['bos', /bosboom|bosplants/], ['solitair', /solitair|vrijstaand/], ['laan', /laan/]], bloembak: [['wissel', /wissel|eenjarig/], ['vast', /vast/]], veld: [['kunst', /kunst/], ['gras', /gras/], ['hard', /hard|asfalt|beton/]] };
/** Herkent het soort beheer uit een kolom van een gemeente of aannemer, zoals 'Gras extensief'. */
export const beheerUit = (type, tekst) => { const s = kaal(tekst); return s ? ANDERS[type]?.find(([, r]) => r.test(s))?.[0] ?? null : null; };
export const niveauUit = tekst => { const m = /^(?:niveau|crow|kwaliteit)?[\s:-]*(a\+|[a-d])(?:\b|$|[\s,(-])/i.exec(String(tekst ?? '').trim()); return m ? m[1].toUpperCase() : null; };

const gemeten = new Map();
/** De maten van een vorm: { opp } in vierkante meters en { lengte } in meters, of leeg bij een punt. */
export function maten(v) {
  if (!v) return {}; if (gemeten.has(v)) return gemeten.get(v); let opp = 0, lengte = 0;
  for (const { soort, ringen } of leesVorm(v) ?? []) {
    const [la, ln] = ringen[0]?.[0] ?? [52, 5], m = r => r.map(([a, b]) => [(b - ln) * 111320 * Math.cos(la * Math.PI / 180), (a - la) * 110574]);
    if (soort === 'V') ringen.forEach((r, i) => { const p = m(r), o = Math.abs(p.reduce((s, [x, y], j) => { const [x2, y2] = p[(j + 1) % p.length]; return s + x * y2 - x2 * y; }, 0)) / 2; opp += i ? -o : o; });
    if (soort === 'L') { const p = m(ringen[0]); for (let i = 1; i < p.length; i++) lengte += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); }
  }
  const uit = { ...(opp >= 1 && { opp: Math.round(opp) }), ...(lengte >= 1 && { lengte: Math.round(lengte) }) }; if (gemeten.size > 3000) gemeten.clear(); gemeten.set(v, uit); return uit;
}
export const maatTekst = v => { const { opp, lengte } = maten(v), nl = n => n.toLocaleString('nl-NL'); return [opp && `${nl(opp)} m²`, lengte && `${nl(lengte)} m`].filter(Boolean).join(' en '); };
