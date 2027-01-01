// Assets zonder sensor: wanneer is de volgende beurt? De app telt vanaf de laatste keer dat iemand aantikte dat het werk gedaan is.
import { TAKEN, TYPES } from './types.js';
import { DELEN, isBgtLijst } from './bgt.js';
import { kenmerken } from './kenmerk.js';
import { delenVan, isVorm, vakkenVan } from './vorm.js';

const DAG = 864e5;
export const STAAT = { goed: 'Goed', matig: 'Matig', slecht: 'Slecht' };
/** Zolang van tevoren staat een asset op 'bijna aan de beurt'. */
const vooraf = dagen => Math.min(7, dagen / 4) * DAG;
export const taakVan = d => d.config?.taak ?? TYPES[d.type].taak;
export const dagenVan = d => taakVan(d) === 'geen' ? null : d.config?.dagen ?? TYPES[d.type].dagen;
/** Waarmee deze asset zijn stand aangeeft: met een sensor de meting, een bak zijn vulgraad en de rest de tijd sinds de laatste beurt. */
export const primair = d => d.beurt ? 'beurt' : TYPES[d.type].primary;
/** Wat je aantikt als het werk klaar is. */
export const gedaan = d => d.beurt ? TAKEN[d.beurt.taak][1] : TYPES[d.type].visit;

/** Controleert wat iemand over een asset invult. Geeft alleen terug wat is ingevuld. */
export function gegevens(type, c, need, now = Date.now()) {
  const uit = {}, tekst = (k, wat, max) => { const v = String(c[k] ?? '').trim(); need(v.length <= max, `${wat} is te lang, houd het onder ${max} tekens`); if (v) uit[k] = v; };
  tekst('nummer', 'Het nummer', 60); tekst('merk', TYPES[type].merk ?? 'Merk of type', 80); tekst('notitie', 'De notitie', 500);
  if (c.jaar != null) { need(Number.isInteger(c.jaar) && c.jaar >= 1500 && c.jaar <= new Date(now).getFullYear() + 1, 'Dit jaartal klopt niet'); uit.jaar = c.jaar; }
  if (c.staat) { need(Object.hasOwn(STAAT, c.staat), 'Kies hoe de asset eraan toe is'); uit.staat = c.staat; }
  Object.assign(uit, kenmerken(type, c, need));
  if (c.bgt != null) { need(isBgtLijst(c.bgt), 'Dit nummer uit de BGT klopt niet'); uit.bgt = c.bgt; }
  if (c.vorm != null) { need(isVorm(c.vorm), 'De vorm van deze asset klopt niet'); uit.vorm = c.vorm; }
  if (c.delen != null && uit.vorm) { // een eigen naam of notitie bij een deel, zoals één vak van een grasveld
    need(typeof c.delen === 'object' && !Array.isArray(c.delen), 'De gegevens van de delen kloppen niet'); const er = new Set(delenVan(uit.vorm).map(d => d.k)), l = [];
    for (const [k, o] of Object.entries(c.delen)) { if (!er.has(k)) continue; const naam = String(o?.naam ?? '').trim(), notitie = String(o?.notitie ?? '').trim(); need(naam.length <= 80, 'De naam is te lang, houd het onder 80 tekens'); need(notitie.length <= 300, 'De notitie is te lang, houd het onder 300 tekens'); const { beheer, niveau, kenmerk } = kenmerken(type, o ?? {}, need), heeft = { ...(naam && { naam }), ...(notitie && { notitie }), ...(beheer && { beheer }), ...(niveau && { niveau }), ...(kenmerk && { kenmerk }) }; if (Object.keys(heeft).length) l.push([k, heeft]); }
    need(l.length <= DELEN, 'Je kunt bij 5000 delen iets invullen'); if (l.length) uit.delen = Object.fromEntries(l);
  }
  if (!TYPES[type].taak) return uit;
  if (c.taak != null) { need(Object.hasOwn(TAKEN, c.taak), 'Kies wat er moet gebeuren'); uit.taak = c.taak; }
  if (c.dagen != null) { need(Number.isInteger(c.dagen) && c.dagen >= 1 && c.dagen <= 3650, 'Kies 1 dag tot 10 jaar'); uit.dagen = c.dagen; }
  for (const k of ['laatst', 'sinds']) if (c[k] != null) { need(Number.isFinite(c[k]) && c[k] > 0 && c[k] <= now + DAG, 'De datum van de laatste keer ligt in de toekomst'); uit[k] = Math.round(c[k]); }
  return uit;
}

/** Telt dit bezoek als klaar werk? Eén vak van een grasveld nog niet, het laatste vak wel. */
export const heelKlaar = v => !v.kijk && (!v.vak || !!v.heel);
/** De stand op een moment: 'crit' te laat, 'warn' bijna, 'ok', of null als het nog nooit gedaan is. */
export const opTijd = (ts, dagen, now = Date.now()) => !ts ? null : !dagen ? 'ok' : now >= ts + dagen * DAG ? 'crit' : now >= ts + dagen * DAG - vooraf(dagen) ? 'warn' : 'ok';
/** Alles over één asset zonder sensor. bezoeken: [{ ts, by, vak }]; vak: alleen dat deel van een grasveld. Zelfde vorm als bekijkBak. */
export function bekijkBeurt(d, { bezoeken = [] } = {}, now = Date.now()) {
  const taak = taakVan(d), dagen = dagenVan(d), c = d.config ?? {}, heel = bezoeken.filter(v => !v.vak).reduce((a, v) => v.ts >= a.ts ? { ts: v.ts, by: v.by } : a, { ts: c.laatst ?? 0 }),
    per = bezoeken.reduce((m, v) => v.vak && v.ts > (m.get(v.vak)?.ts ?? heel.ts) ? m.set(v.vak, { ts: v.ts, by: v.by }) : m, new Map()),
    vakken = (taak === 'maaien' ? vakkenVan(c.vorm) : per.size ? delenVan(c.vorm) : []).map(({ k }) => ({ k, ...(per.get(k) ?? heel) })),
    vorige = (vakken.length ? Math.min(...vakken.map(v => v.ts)) : heel.ts) || null, begin = vorige ?? c.sinds ?? null;
  const eta = dagen && begin ? begin + dagen * DAG : null, bijna = eta && eta - vooraf(dagen), alerts = [];
  if (eta && now >= bijna) { const laat = now >= eta, t = laat ? eta : bijna; alerts.push({ id: `${d.id}-beurt`, device: d.id, metric: 'beurt', severity: laat ? 'crit' : 'warn', value: null, opened: t, since: t, closed: null }); }
  const deel = eta ? Math.round(Math.min(100, Math.max(0, (now - begin) / (dagen * DAG) * 100)) * 10) / 10 : undefined;
  // Nieuw blijft nieuw tot de eerste beurt in zicht komt. Alleen bijhouden: altijd in orde.
  return { d: { beurt: { taak, dagen, vorige, ...(vakken.length && { vakken }) }, last: !dagen ? { beurt: 0 } : deel !== undefined && (vorige || alerts.length) ? { beurt: deel } : {}, last_seen: vorige, geleegd: vorige, eta }, punten: [], alerts };
}
