// Wat een asset per jaar kost aan werk, materiaal en reparaties, en wanneer een nieuwe goedkoper is. Bedragen in centen.
// Alles komt uit wat het bedrijf zelf invult en uit het werk dat is afgevinkt. Is iets niet ingevuld, dan staat er geen bedrag.
import { TAKEN, TYPES } from './types.js';
import { heelKlaar, dagenVan, taakVan } from './beurt.js';

const DAG = 864e5, need = (goed, msg) => { if (!goed) throw new Error(msg); };
/** Problemen die een reparatie zijn. Vol of afval ernaast is gewoon werk. */
const STUK = ['kapot', 'gevaar', 'graffiti', 'groen', 'anders'];
const bedrag = (v, wat) => { if (v === null || v === undefined || v === '') return null; need(Number.isInteger(v) && v >= 0 && v <= 1e8, `${wat} klopt niet`); return v; };
export const VELDEN = { min: 'Minuten per keer', mat: 'Materiaal per keer', rep: 'Eén reparatie', koop: 'Een nieuwe kopen en plaatsen', jaren: 'Gaat zo lang mee' };
/** Controleert de instellingen: { uur, soorten: { bin: { min, mat, rep, koop, jaren } } }. */
export function kostenVan(b) {
  const soorten = {}; for (const [t, o] of Object.entries(b?.soorten ?? {})) {
    if (!Object.hasOwn(TYPES, t) || !o) continue; const n = TYPES[t].label, heel = (v, max, wat) => { if (v === null || v === undefined || v === '') return null; need(Number.isInteger(v) && v >= 0 && v <= max, `${wat} bij ${n} klopt niet`); return v; };
    const r = { min: heel(o.min, 1440, 'Het aantal minuten'), mat: bedrag(o.mat, `Materiaal bij ${n}`), rep: bedrag(o.rep, `Reparatie bij ${n}`), koop: bedrag(o.koop, `De prijs van een nieuwe bij ${n}`), jaren: heel(o.jaren, 200, 'Het aantal jaren') || null }; if (Object.values(r).some(v => v !== null)) soorten[t] = r;
  }
  return { uur: bedrag(b?.uur, 'Het uurtarief'), soorten };
}
/** Is er genoeg ingevuld om bij deze soort iets te berekenen? */
const kan = (i, o) => !!o && (o.min > 0 && i.uur > 0 || o.mat > 0 || o.rep > 0 || o.koop > 0 && o.jaren > 0);
/**
 * De kosten van één asset over een jaar. bezoeken en reparaties: van het laatste jaar, alleen van deze asset.
 * Staat de asset korter dan een jaar in de app, dan rekent hij het werk om naar een heel jaar. In de eerste twee maanden telt het ritme uit de planning.
 */
export function kostVan(d, { bezoeken, reparaties }, inst, nu = Date.now()) {
  const o = inst.soorten[d.type]; if (!kan(inst, o)) return null; const l = bezoeken.filter(heelKlaar), eerste = Math.min(nu, ...l.map(v => v.ts), ...reparaties.map(p => p.ts)), dagen = Math.min(365, (nu - eerste) / DAG), ritme = d.type === 'bin' ? null : dagenVan(d);
  const plan = dagen < 60 && ritme, keer = plan ? 365 / ritme : l.length ? dagen < 60 ? null : l.length / dagen * 365 : 0, per = Math.round((o.min ?? 0) / 60 * (inst.uur ?? 0) + (o.mat ?? 0)), werk = keer === null ? null : Math.round(keer * per), rep = reparaties.length * (o.rep ?? 0), afschrijf = o.koop && o.jaren ? Math.round(o.koop / o.jaren) : 0;
  const jaar = d.config?.jaar, oud = jaar ? new Date(nu).getFullYear() - jaar : null;
  return { keer: keer === null ? null : Math.round(keer), plan: !!plan, per, werk, rep, reparaties: reparaties.length, afschrijf, totaal: werk === null ? null : werk + rep + afschrijf, oud, jaren: o.jaren, advies: advies({ rep, afschrijf, oud, jaren: o.jaren, reparaties: reparaties.length }) };
}
/** Vervangen loont als alleen al het repareren meer kost dan een nieuwe per jaar. Eén reparatie kan pech zijn, dus het moeten er twee zijn. */
function advies({ rep, afschrijf, oud, jaren, reparaties }) {
  if (afschrijf && rep > afschrijf && reparaties >= 2) return 'vervang'; if (jaren && oud !== null && oud >= jaren) return 'oud'; return null;
}
export const ADVIES = { vervang: ['Een nieuwe is goedkoper', 'Repareren kostte dit jaar meer dan een nieuwe per jaar kost'], oud: ['Aan het eind van zijn levensduur', 'Zet vervangen alvast op de begroting'] };
export const kostenRoutes = [
  ['GET', /^\/assetkosten$/, 'zanalyse', async (k, _, b, q) => {
    const nu = Date.now(), van = nu - 365 * DAG, inst = kostenVan(await k.kosteninstel()), per = new Map(), bij = id => { if (!per.has(id)) per.set(id, { bezoeken: [], reparaties: [] }); return per.get(id); };
    const [bez, eigen, bewoner] = await Promise.all([k.bezoeken(van, nu), k.tussen('problemen', van, nu), k.tussen('bewoners', van, nu)]); for (const v of bez) if (v.ts >= van) bij(v.device).bezoeken.push(v); for (const p of [...eigen, ...bewoner]) if (p.device && p.status === 'klaar' && STUK.includes(p.soort)) bij(p.device).reparaties.push(p);
    const lijst = k.devices().filter(d => !d.config.public && String(d.project) === q.get('project')).map(d => ({ id: d.id, type: d.type, naam: d.name, taak: d.type === 'bin' ? TAKEN.legen?.[0] ?? 'Legen' : TAKEN[taakVan(d)]?.[0], ...(kostVan(d, bij(d.id), inst, nu) ?? { leeg: true }) })); return { inst, lijst };
  }],
  ['PUT', /^\/assetkosten$/, 'beheerder', async (k, _, b) => { await k.zetKosteninstel(kostenVan(b)); return { ok: true }; }],
];
