// Wat het werk oplevert: hoe elke asset ervoor stond op elke dag van het laatste halfjaar, een cijfer per wijk, en wat er bespaard is.
// Alles komt uit wat medewerkers aantikken. Weet de app iets niet, dan telt het niet mee.
import { dagenVan, heelKlaar, opTijd, taakVan } from './beurt.js';
import { kostenVan } from './assetkosten.js';
import { KEURING, keurInstel } from './keuring.js';
import { maandBegin } from './maandrapport.js';
import { dagVan } from './plan.js';
import { ruweKm } from './slim.js';
import { delenVan, vakkenVan } from './vorm.js';

const DAG = 864e5, need = (ok, msg) => { if (!ok) throw new Error(msg); }, ZWAAR = Object.keys(KEURING);
export const TERUG = 180, VENSTER = 30;
/** kg CO2 per liter diesel, van bron tot uitlaat (co2emissiefactoren.nl, diesel B7). */
export const CO2_LITER = 3.262, LITER = 10, MINUTEN = 3;
const VIES = ['vies', 'naast', 'vol'], STUK = ['kapot', 'graffiti', 'groen', 'anders'];

/* ---------- hoe het ervoor stond ---------- */
/**
 * De stand van elke asset per dag. st: 0 onbekend, 1 goed, 2 binnenkort, 3 te laat of vol. vies, stuk, eng: een open melding. keur: 0 onbekend, 1 op tijd, 2 te laat. er: of er toen al iemand was geweest.
 * bezoeken: [device, ts, ingevuld % of -1, vak]. problemen: [device, soort, ts, klaar_ts]. keuringen: [device, dag, soort, uitslag].
 */
export function standen({ assets, bezoeken, problemen = [], keuringen = [], keurinst }, nu = Date.now()) {
  const per = l => { const m = new Map(); for (const y of l) m.get(y[0])?.push(y) ?? m.set(y[0], [y]); return m; }, B = per([...bezoeken].sort((a, b) => a[1] - b[1])), P = per(problemen), K = per([...keuringen].sort((a, b) => a[1].localeCompare(b[1]))), inst = keurInstel(keurinst);
  let eerst = nu; for (const [, ts] of bezoeken) if (ts < eerst) eerst = ts; const n = Math.min(TERUG, Math.max(1, Math.floor((nu - eerst) / DAG) + 1)), dagen = Array.from({ length: n }, (_, i) => nu - (n - 1 - i) * DAG), uit = new Map();
  for (const d of assets) {
    const rij = () => new Uint8Array(n), a = { st: rij(), er: rij(), vies: rij(), stuk: rij(), eng: rij(), keur: rij(), taak: taakVan(d) }, bin = d.type === 'bin', l = B.get(d.id) ?? [], c = d.config ?? {}, om = bin ? null : dagenVan(d), tempo = bin ? d.per_dag ?? (c.vol_dagen ? 100 / c.vol_dagen : null) : null, vakken = a.taak === 'maaien' ? vakkenVan(c.vorm).length : !bin && l.some(b => b[3]) ? delenVan(c.vorm).length : 0, vk = new Map();
    let i = 0, heel = null, vul = 0; const ks = K.get(d.id) ?? [], begin = [c.laatst, c.sinds].filter(Boolean);
    for (let t = 0; t < n; t++) {
      const nuT = dagen[t]; while (i < l.length && l[i][1] <= nuT) { const [, ts, stand, vak] = l[i++]; if (vak) vk.set(vak, ts); else { heel = ts; vul = stand > 0 ? stand : 0; vk.clear(); } }
      const last = vakken && vk.size >= vakken ? Math.min(...vk.values()) : heel ?? begin.find(y => y <= nuT) ?? null; if (heel || vk.size) a.er[t] = 1;
      if (bin) { if (heel && tempo) { const p = vul + (nuT - heel) / DAG * tempo; a.st[t] = p >= 100 ? 3 : p >= 80 ? 2 : 1; } } else if (last) a.st[t] = { ok: 1, warn: 2, crit: 3 }[opTijd(last, om, nuT)] ?? 0;
      if (ks.length) { const dag = dagVan(nuT), er = ks.filter(k => k[1] <= dag); if (er.length) { a.er[t] = 1; a.keur[t] = ZWAAR.some(s => { const k = inst[s] && er.findLast(y => ZWAAR.indexOf(y[2]) >= ZWAAR.indexOf(s)); return k && nuT > Date.parse(k[1] + 'T12:00Z') + (inst[s] + 1) * DAG; }) ? 2 : 1; if (er.at(-1)[3] === 'dicht') a.eng[t] = 1; } }
    }
    for (const [, soort, ts, klaar] of P.get(d.id) ?? []) { const w = soort === 'gevaar' ? 'eng' : VIES.includes(soort) ? 'vies' : STUK.includes(soort) ? 'stuk' : null; if (w) for (let t = 0; t < n; t++) if (dagen[t] >= ts) { a.er[t] = 1; if (!klaar || klaar > dagen[t]) a[w][t] = 1; } }
    const vandaag = { ok: 1, warn: 2, crit: 3 }[d.status]; if (a.st[n - 1] && vandaag) a.st[n - 1] = vandaag; // vandaag hetzelfde als op de kaart
    uit.set(d.id, a);
  }
  return { dagen, per: uit };
}
/** De kleur van een asset op een dag: 0 onbekend, 1 goed, 2 let op, 3 nu doen. */
export const kleurOp = (a, t) => a.eng[t] || a.stuk[t] || a.st[t] === 3 ? 3 : a.vies[t] || a.keur[t] === 2 || a.st[t] === 2 ? 2 : a.st[t] || a.er[t] ? 1 : 0;

/* ---------- het cijfer ---------- */
const VAK = ['er', 'schoon', 'laat', 'vies', 'nakijk', 'nalaat', 'stuk', 'eng', 'keur', 'keurlaat'];
/** Telt de dagen van deze assets bij elkaar op, zodat een cijfer over elke maand meteen klaar is. */
export function samenvat(r, ids) {
  const n = r.dagen.length, s = Object.fromEntries(VAK.map(v => [v, new Float64Array(n + 1)]));
  for (const id of ids) { const a = r.per.get(id); if (!a) continue; const kijk = a.taak === 'controle' || a.taak === 'onderhoud'; for (let t = 0; t < n; t++) { if (!a.er[t] && !a.st[t]) continue; const o = t + 1; s.er[o]++; s.vies[o] += a.vies[t]; s.stuk[o] += a.stuk[t]; s.eng[o] += a.eng[t]; if (a.taak !== 'geen' && a.st[t]) { s[kijk ? 'nakijk' : 'schoon'][o]++; if (a.st[t] === 3) s[kijk ? 'nalaat' : 'laat'][o]++; } if (a.keur[t]) { s.keur[o]++; if (a.keur[t] === 2) s.keurlaat[o]++; } } }
  for (const v of VAK) for (let t = 1; t <= n; t++) s[v][t] += s[v][t - 1]; return s;
}
const rond = v => Math.round(v * 10) / 10, punt = v => rond(Math.min(10, Math.max(1, v)));
/**
 * Het cijfer over de 30 dagen tot en met dag t. Alles in orde is een 10. Van elke 5% die te laat is gaat 1 punt af, van elke 2% die vies, kapot of gevaarlijk is ook.
 * Een onderdeel zonder gegevens is null en telt niet mee.
 */
export function cijfer(s, t) {
  const a = Math.max(0, t + 1 - VENSTER), som = v => s[v][t + 1] - s[v][a], er = som('er'), deel = (x, y) => y ? x / y : 0; if (!er) return { schoon: null, heel: null, veilig: null, totaal: null };
  const c = { schoon: som('schoon') || som('vies') ? punt(10 - 20 * deel(som('laat'), som('schoon')) - 50 * som('vies') / er) : null, heel: punt(10 - 20 * deel(som('nalaat'), som('nakijk')) - 50 * som('stuk') / er), veilig: punt(10 - 20 * deel(som('keurlaat'), som('keur')) - 50 * som('eng') / er) }, l = Object.values(c).filter(v => v !== null);
  return { ...c, totaal: rond(l.reduce((x, y) => x + y, 0) / l.length) };
}
/** Het verschil met 30 dagen eerder, of null als dat nog te kort is. */
export const verschil = (s, t) => { if (t < 2 * VENSTER - 1) return null; const nu = cijfer(s, t).totaal, toen = cijfer(s, t - VENSTER).totaal; return nu === null || toen === null ? null : rond(nu - toen); };
export const oordeel = c => c === null ? 0 : c >= 7.5 ? 1 : c >= 5.5 ? 2 : 3;

/* ---------- de besparing ---------- */
const maandVan = ts => dagVan(ts).slice(0, 7);
/** Per maand: hoeveel legingen, en hoeveel dagen er tussen zat. Alleen de tijd tussen twee legingen telt: stopt iemand met aantikken, dan is dat dus geen besparing. */
export function legMaanden(bezoeken) {
  const vorige = new Map(), uit = {}; for (const v of [...bezoeken].sort((a, b) => a.ts - b.ts)) { if (v.kijk) continue; const w = vorige.get(v.device); if (w !== undefined && v.ts - w < DAG / 4) continue; vorige.set(v.device, v.ts); const d = (v.ts - w) / DAG; if (w === undefined || d > 60) continue; const m = uit[maandVan(v.ts)] ??= [0, 0]; m[0]++; m[1] += d; }
  for (const m of Object.values(uit)) m[1] = rond(m[1]); return uit;
}
/** inst: { vast, km, min, liter }. auto: wat de app zelf schat. null als er nog niets te rekenen valt. */
export function besparing(maanden, inst, auto = {}) {
  const l = Object.entries(maanden).sort(([a], [b]) => a.localeCompare(b)); if (!inst.vast || !l.length) return null; const n = l.reduce((s, [, m]) => s + m[0], 0), dagen = l.reduce((s, [, m]) => s + m[1], 0), minder = Math.round(dagen * inst.vast / 7 - n);
  const km = minder * (inst.km ?? auto.km ?? 0), min = minder * (inst.min ?? auto.min ?? MINUTEN); return { sinds: l[0][0], legingen: n, minder, km: Math.round(km), uur: Math.round(min / 60), co2: Math.round(km * (inst.liter ?? LITER) / 100 * CO2_LITER) };
}
const getal = (v, max, wat) => { if (v === null || v === undefined || v === '') return null; need(typeof v === 'number' && v >= 0 && v <= max, `${wat} klopt niet`); return Math.round(v * 100) / 100; };
export const resultaatInstel = b => ({ vast: getal(b?.vast, 28, 'Het aantal keer per week'), km: getal(b?.km, 50, 'Het aantal kilometers'), min: getal(b?.min, 240, 'Het aantal minuten'), liter: getal(b?.liter, 100, 'Het verbruik') });

export const resultaatRoutes = [
  // kort=1: alleen de besparing, voor het grote scherm.
  ['GET', /^\/resultaat$/, 'zanalyse', async (k, _, b, q) => {
    const nu = Date.now(), van = nu - TERUG * DAG, p = String(q.get('project')), assets = k.devices().filter(d => String(d.project) === p && !d.config.public), mijn = new Map(assets.map(d => [d.id, d])), stil = f => Promise.resolve().then(f).catch(() => []);
    const [opslag, geld, alle] = await Promise.all([k.instel('resultaat'), stil(() => k.instel('kosten')), k.bezoeken(van, nu + DAG)]), hier = alle.filter(v => mijn.has(v.device) && (v.kijk || heelKlaar(v))), bakken = assets.filter(d => d.type === 'bin'), inst = resultaatInstel(opslag), maanden = legMaanden(hier.filter(v => mijn.get(v.device).type === 'bin')), vast = { ...opslag?.maanden }, eigen = Object.entries(vast).filter(([s]) => s.startsWith(p + '_')); let nieuw = false;
    // Een maand die voorbij is, wordt bewaard. Zo blijft de teller kloppen als de losse bezoeken ouder zijn dan een half jaar.
    if (k.me.role === 'beheerder' && !k.me.hulp && !k.perk) for (const [m, [n, d]] of Object.entries(maanden)) { const [j, mm] = m.split('-').map(Number), s = `${p}_${m}`; if (maandBegin(j, mm) < van || maandBegin(j, mm + 1) > nu - 7 * DAG || (vast[s]?.[1] ?? 0) >= d) continue; vast[s] = [n, d]; nieuw = true; }
    if (nieuw) await stil(() => k.zetInstel('resultaat', { ...inst, maanden: vast })); for (const [s, m] of eigen) { const naam = s.slice(p.length + 1); if ((maanden[naam]?.[1] ?? 0) < m[1]) maanden[naam] = m; }
    const deel = bakken.slice(0, 300), auto = { km: deel.length > 1 ? Math.round(ruweKm(deel) / deel.length * 100) / 100 : 0, min: kostenVan(Array.isArray(geld) ? null : geld).soorten.bin?.min ?? MINUTEN }, kop = { inst, auto, bakken: bakken.length, som: besparing(maanden, inst, auto), legingen: Object.values(maanden).reduce((s, m) => s + m[0], 0) }; if (q.get('kort')) return kop;
    const [eig, bew, open1, open2, keur, keurinst] = await Promise.all([stil(() => k.tussen('problemen', van, nu + DAG)), stil(() => k.tussen('bewoners', van, nu + DAG)), stil(() => k.open('problemen')), stil(() => k.open('bewoners')), stil(() => k.tussen('keuringen', nu - 400 * DAG, nu + DAG)), stil(() => k.instel('keuring'))]);
    const uniek = new Map([...open1, ...open2, ...eig, ...bew].filter(y => mijn.has(y.device)).map(y => [String(y.id), y]));
    return { ...kop, bezoeken: hier.map(v => [v.device, v.ts, v.kijk ? v.vol ?? -1 : -1, ...(v.vak ? [v.vak] : [])]), problemen: [...uniek.values()].map(y => [y.device, y.soort, y.ts, y.status === 'klaar' ? y.klaar_ts ?? y.ts : 0]), keuringen: keur.filter(y => mijn.has(y.device)).map(y => [y.device, y.dag, y.soort, y.uitslag]), keurinst: keurInstel(Array.isArray(keurinst) ? null : keurinst) };
  }],
  ['PUT', /^\/resultaatinstel$/, 'beheerder', async (k, _, b) => { await k.zetInstel('resultaat', { ...resultaatInstel(b), maanden: (await k.instel('resultaat'))?.maanden ?? {} }); return { ok: true }; }],
];
