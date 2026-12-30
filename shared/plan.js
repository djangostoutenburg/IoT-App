// De planning: welk werk op welke dag valt. De beurten komen uit de assets zelf; 'klussen' bevat wat iemand heeft verplaatst of toegewezen, en
// losse klussen. Een dag is altijd een Nederlandse datum als tekst: 2026-12-31.
import { zetFotos } from './foto.js';
import { magGeven } from './gebied.js';
import { TAKEN, TYPES } from './types.js';
import { heelKlaar, taakVan } from './beurt.js';
import { heeft, zonderNamen } from './rechten.js';
import { nlTijd } from './toets.js';

export const dagVan = t => nlTijd(t).datum;
const utc = dag => Date.parse(dag + 'T00:00:00Z');
export const isDag = v => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && Number.isFinite(utc(v)) && new Date(utc(v)).toISOString().startsWith(v);
export const plusDag = (dag, n) => new Date(utc(dag) + n * 864e5).toISOString().slice(0, 10);
/** Hoeveel dagen b na a ligt. */
export const tussenDagen = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
/** De dag waarop een ronde gereden wordt. Rondes van voor de weekplanning hebben er geen: dan de dag waarop ze zijn gemaakt. */
export const ritDag = r => r.dag ?? dagVan(r.ts ?? Date.now());
export const maandag = dag => plusDag(dag, -((new Date(utc(dag)).getUTCDay() + 6) % 7));
/** Het weeknummer zoals op een Nederlandse kalender. */
export function weekVan(dag) { const donderdag = plusDag(maandag(dag), 3); return Math.floor(tussenDagen(donderdag.slice(0, 4) + '-01-01', donderdag) / 7) + 1; }
/** De zes weken die een maandblad laat zien, of minder als dat past. */
export function maandBlad(dag) { const een = dag.slice(0, 8) + '01', van = maandag(een), l = []; for (let d = van; l.length % 7 || d.slice(0, 7) <= dag.slice(0, 7); d = plusDag(d, 1)) l.push(d); return l; }

const laatst = d => d.beurt?.vorige ?? d.geleegd ?? 0;
/** Welke beurt van welke asset is verplaatst of toegewezen. Is het werk daarna gedaan, dan telt het niet meer. */
export function verplaatst(devices, klussen) {
  const uit = new Map(), alle = new Map(devices.map(d => [d.id, d]));
  for (const k of klussen) { if (k.titel || k.device == null) continue; const d = alle.get(k.device); if (d && k.ts > laatst(d) && !(uit.get(d.id)?.ts > k.ts)) uit.set(d.id, k); }
  return uit;
}

/** Wie een asset of een soort werk altijd doet: { taak of 'd' + nummer van de asset: { voor, voor_naam } } per project. */
export function vastVan(klussen) { const uit = new Map(); for (const k of klussen) if (k.vast && !(uit.get(k.project)?.ts > k.ts)) uit.set(k.project, k); return new Map([...uit].map(([p, k]) => [p, k.vast])); }
/** Wie dit doet. Wat voor deze keer is gekozen, gaat voor de vaste medewerker van de asset, en die weer voor die van het soort werk. */
export function wieVan(d, taak, plan, vast) { if (plan?.voor) return { voor: plan.voor, voor_naam: plan.voor_naam, vast: false }; const v = vast?.get(d?.project), w = v?.['d' + d?.id] ?? v?.[taak]; return w ? { ...w, vast: true } : null; }
const taakVoor = d => d.type === 'bin' ? 'legen' : taakVan(d);

/** Alles van dag 'van' tot en met 'tot'. grens: vanaf hoeveel % een bak vol is.
 *  Geeft { dagen: { dag: { open, klaar } }, laat, zonder }. Een item: { sleutel, d, klus, taak, dag, laat, plan, wie, straks }.
 *  straks: een volgende beurt die pas vaststaat als de vorige is gedaan. */
export function planVan({ devices, klussen = [], klaar = [], visits = [], grens = 85, van, tot, vandaag }) {
  const dagen = {}, zonder = [], teLaat = [], plannen = verplaatst(devices, klussen), vast = vastVan(klussen), alle = new Map(devices.map(d => [d.id, d])); for (let d = van; d <= tot; d = plusDag(d, 1)) dagen[d] = { open: [], klaar: [] };
  const zet = i => { const dag = i.dag < vandaag ? vandaag : i.dag; i.laat = i.dag < vandaag ? tussenDagen(i.dag, vandaag) : 0; if (i.laat) teLaat.push(i); dagen[dag]?.open.push(i); return dag; };
  for (const d of devices) {
    if (d.config?.public || !(d.type === 'bin' || d.beurt?.dagen)) continue;
    const vol = !d.beurt && d.value >= grens, plan = plannen.get(d.id), zelf = vol ? vandaag : d.eta ? dagVan(d.eta) : null, dag = plan?.dag ?? (!d.beurt && zelf < vandaag ? vandaag : zelf);
    if (!zelf && !plan) { zonder.push(d); continue; }
    const taak = d.beurt ? taakVan(d) : 'legen', eerste = zet({ sleutel: 'b' + d.id, d, taak, dag, plan, vol, wie: wieVan(d, taak, plan, vast) }), stap = d.beurt ? d.beurt.dagen : d.per_dag > 0 ? Math.max(1, Math.round(grens / d.per_dag)) : 0;
    if (stap) for (let n = plusDag(eerste, stap); n <= tot; n = plusDag(n, stap)) dagen[n]?.open.push({ sleutel: 's' + d.id, d, taak, dag: n, laat: 0, straks: true, wie: wieVan(d, taak, null, vast) });
  }
  for (const k of klussen) if (k.titel) zet({ sleutel: 'k' + k.id, klus: k, d: alle.get(k.device), plan: k, dag: k.dag, wie: wieVan(null, null, k) });
  const gehad = new Set();
  for (const v of [...visits].sort((a, b) => b.ts - a.ts)) { const d = alle.get(v.device); if (!d || !heelKlaar(v)) continue; const dag = dagVan(v.ts); if (!dagen[dag] || gehad.has(dag + d.id)) continue; gehad.add(dag + d.id); dagen[dag].klaar.push({ d, taak: d.type === 'bin' ? 'legen' : taakVan(d), by: v.by, ts: v.ts, ...(v.foto && { foto: v.foto, id: v.id }) }); }
  for (const k of klaar) if (k.titel && k.klaar_ts) dagen[dagVan(k.klaar_ts)]?.klaar.push({ klus: k, d: alle.get(k.device), by: k.klaar_by, ts: k.klaar_ts, ...(k.foto && { foto: k.foto, id: k.id }) });
  const naam = i => i.klus?.titel ?? i.d.name; for (const x of Object.values(dagen)) x.open.sort((a, b) => b.laat - a.laat || !!b.klus - !!a.klus || naam(a).localeCompare(naam(b), 'nl', { numeric: true }));
  return { dagen, laat: teLaat, zonder };
}
/** Hetzelfde werk bij elkaar: [{ taak, naam, items }], losse klussen eerst. */
export function perTaak(items) {
  const g = new Map(); for (const i of items) { const k = i.klus ? 'klus' : i.taak; if (!g.has(k)) g.set(k, { taak: k, naam: i.klus ? 'Klussen' : TAKEN[k][0], items: [] }); g.get(k).items.push(i); }
  const orde = ['klus', ...Object.keys(TAKEN)]; return [...g.values()].sort((a, b) => orde.indexOf(a.taak) - orde.indexOf(b.taak));
}
/** Voor het ochtendbericht van één medewerker: alleen het eigen werk en wat nog niet is verdeeld. */
export function werkVoor(uid, assets, klussen) {
  const mijn = w => !w || String(w.voor) === String(uid), vast = vastVan(klussen), p = new Map(); for (const k of klussen) if (!k.titel && k.device != null && !(p.get(k.device)?.ts > k.ts)) p.set(k.device, k);
  return { assets: assets.filter(d => mijn(wieVan(d, taakVoor(d), p.get(d.id), vast))), klussen: klussen.filter(k => !k.titel || mijn(wieVan(null, null, k))) };
}
/** In het ochtendbericht: wat iemand voor vandaag heeft klaargezet, en welke assets juist op een andere dag staan. */
export function planVandaag(assets, klussen, acties, now) {
  const vandaag = dagVan(now), gedaan = new Map(); for (const a of acties) if (a.visit && !a.kijk && (!a.vak || a.heel)) gedaan.set(a.visit, Math.max(gedaan.get(a.visit) ?? 0, a.op ?? a.ts));
  const p = verplaatst(assets.map(d => ({ ...d, beurt: null, geleegd: gedaan.get(d.id) })), klussen);
  return { elders: new Set(p.keys()), extra: [...klussen.filter(k => k.titel && k.dag === vandaag).map(k => k.titel), ...assets.filter(d => p.get(d.id)?.dag === vandaag).map(d => `${d.name} (${(d.type === 'bin' ? 'legen' : TAKEN[taakVan(d)][0]).toLowerCase()})`)] };
}

/* ---------- bewaren: zie shared/extra.js ---------- */
const need = (ok, msg) => { if (!ok) throw new Error(msg); };
const kort = (v, max, wat) => { v = String(v ?? '').trim(); need(v.length <= max, `${wat} is te lang, houd het onder ${max} tekens`); return v; };
/** Dag en persoon. De dag mag voorbij zijn: wie werk verdeelt dat te laat is, laat de datum staan. */
const wanneer = b => { need(isDag(b.dag), 'Kies een datum'); const n = tussenDagen(dagVan(Date.now()), b.dag); need(Math.abs(n) <= 3660, 'Deze datum is te ver weg'); return { dag: b.dag, voor: b.voor ? String(b.voor) : '', voor_naam: b.voor ? kort(b.voor_naam, 120, 'De naam') : '' }; };
const klusVan = (k, b) => { const titel = kort(b.titel, 80, 'De klus'), d = b.device && k.devices().find(y => y.id === b.device); need(titel, 'Vul in wat er moet gebeuren'); need(!b.device || d, 'Deze asset bestaat niet meer'); if (d) magGeven(k, b.voor, b.voor_naam, [d]); return { titel, notitie: kort(b.notitie, 300, 'De notitie'), device: d?.id ?? null, ...wanneer(b) }; };
export const planRoutes = [
  ['POST', /^\/planning$/, 'ronde', async (k, _, b) => { // verplaatsen en toewijzen; zonder dag volgt de asset weer zijn eigen ritme
    const ids = [...new Set(b.devices ?? [])], l = ids.map(id => k.devices().find(d => d.id === id)); need(l.length && l.length <= 200, 'Kies 1 tot 200 assets'); need(l.every(Boolean), 'Een van deze assets bestaat niet meer');
    if (b.dag != null) magGeven(k, b.voor, b.voor_naam, l); const w = b.dag == null ? null : wanneer(b), oud = k.open('klussen').filter(y => !y.titel && ids.includes(y.device));
    if (w) await Promise.all(l.map(d => k.zet('klussen', k.id(), { titel: '', notitie: '', device: d.id, project: d.project, ...w, by: k.me.name, ts: k.NU, status: 'open' })));
    await Promise.all(oud.map(y => k.weg('klussen', y.id))); return { ok: true };
  }],
  ['POST', /^\/verdeling$/, 'ronde', async (k, _, b) => { // vaste medewerkers; null haalt er een weg
    need(k.projects().some(p => p.id === b.project), 'Project niet gevonden'); const oud = k.open('klussen').filter(y => y.vast && y.project === b.project), vast = { ...vastVan(oud).get(b.project) }, l = Object.entries(b.vast ?? {}); need(l.length, 'Er is niets gewijzigd');
    for (const [s, w] of l) {
      need(Object.hasOwn(TAKEN, s) || k.devices().some(d => 'd' + d.id === s && d.project === b.project), 'Deze asset bestaat niet meer');
      if (w?.voor && s[0] === 'd' && !Object.hasOwn(TAKEN, s)) magGeven(k, w.voor, w.voor_naam, k.devices().filter(d => 'd' + d.id === s)); if (w?.voor) vast[s] = { voor: String(w.voor).slice(0, 128), voor_naam: kort(w.voor_naam, 120, 'De naam') }; else delete vast[s];
    }
    for (const s of Object.keys(vast)) if (s[0] === 'd' && !Object.hasOwn(TAKEN, s) && !k.perk && !k.devices().some(d => 'd' + d.id === s)) delete vast[s]; // intussen verwijderd
    if (Object.keys(vast).length) await k.zet('klussen', k.id(), { titel: '', notitie: '', device: null, project: b.project, dag: dagVan(Date.now()), voor: '', voor_naam: '', vast, by: k.me.name, ts: k.NU, status: 'open' });
    await Promise.all(oud.map(y => k.weg('klussen', y.id))); return { ok: true };
  }],
  ['POST', /^\/klussen$/, 'ronde', async (k, _, b) => {
    const v = klusVan(k, b), p = k.devices().find(d => d.id === v.device)?.project ?? k.projects().find(y => y.id === b.project)?.id; need(p, 'Project niet gevonden');
    const id = k.id(); await k.zet('klussen', id, { ...v, project: p, by: k.me.name, ts: k.NU, status: 'open' }); return { id };
  }],
  ['PUT', /^\/klussen\/(\d+)$/, 'ronde', async (k, id, b) => { await k.wijzig('klussen', id, klusVan(k, b)); return { ok: true }; }],
  ['POST', /^\/klussen\/(\d+)\/klaar$/, 'werk|ronde', async (k, id, b) => { const foto = await zetFotos(k, id, b); await k.wijzig('klussen', id, { status: 'klaar', klaar_by: k.me.name, klaar_ts: k.NU, ...(foto && { foto }) }); return { ok: true }; }],
  ['DELETE', /^\/klussen\/(\d+)$/, 'ronde', async (k, id) => { await k.weg('klussen', id); return { ok: true }; }],
  ['GET', /^\/klussen\/klaar$/, 'zplan', async k => zonderNamen(k.me, (await k.klaar('klussen')).filter(y => y.titel && (heeft(k.me, 'zteam') || y.klaar_by === k.me.name)))],
];
