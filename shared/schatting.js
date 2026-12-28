// Schat zonder sensor hoe vol een bak is. De app leert van elke leging: hoe lang was het geleden, en hoe vol was de bak toen?
import { rulesFor } from './types.js';
import { meldingen, nlTijd } from './toets.js';

const UUR = 3600e3, DAG = 24 * UUR;
/** Wat een medewerker kiest bij het legen. */
export const VOL = { 0: 'Leeg', 25: 'Kwart', 50: 'Half', 75: 'Driekwart', 100: 'Vol' };
export const isVol = v => Object.hasOwn(VOL, v) && Number.isInteger(v);
/** Zo ver kijkt de app terug om te leren. */
export const LEER = 180 * DAG;
/** Hoe lang een meting telt van een sensor die er al hing. Daarna rekent de app verder met legingen. */
export const VERS = 26 * UUR;
/** Zoveel legingen na elkaar zijn nodig als niemand heeft opgegeven hoe snel de bak vult. */
const NODIG = 2;

/** Op volgorde, en een tweede tik binnen een uur is een verbetering van de eerste. */
export function opVolgorde(legingen) {
  const uit = [];
  for (const l of [...legingen].sort((a, b) => a.ts - b.ts)) { const v = uit.at(-1); if (v && l.ts - v.ts < UUR) { if (l.vol != null) uit[uit.length - 1] = { ...l, ts: v.ts }; } else uit.push(l); }
  return uit;
}
const dagen = new Map();
const dagVan = u => { let d = dagen.get(u); if (d === undefined) { if (dagen.size > 2e4) dagen.clear(); dagen.set(u, d = nlTijd(u * UUR).dag); } return d; };
/** Uren per weekdag tussen twee tijden. */
function perDag(a, b) { const uit = Array(7).fill(0); for (let u = Math.floor(a / UUR); u * UUR < b; u++) uit[dagVan(u)] += (Math.min(b, (u + 1) * UUR) - Math.max(a, u * UUR)) / UUR; return uit; }

/** Hoe snel een bak vult, in % per uur voor elke weekdag. l: legingen van opVolgorde. nodig: hoeveel legingen er nog moeten komen. */
export function leer(l, vol_dagen, now = Date.now()) {
  const stuk = [];
  for (let i = 1; i < l.length; i++) { const duur = l[i].ts - l[i - 1].ts; if (l[i].vol != null && duur <= 60 * DAG) stuk.push({ vol: l[i].vol, u: perDag(l[i - 1].ts, l[i].ts), w: .5 ** ((now - l[i].ts) / (45 * DAG)) }); }
  const nodig = vol_dagen ? 0 : Math.max(0, NODIG - stuk.length); if (nodig) return { tempo: null, nodig };
  // Wat iemand bij het plaatsen heeft opgegeven, telt mee als één leging.
  const v = vol_dagen ? { a: 100, b: 24 * vol_dagen } : { a: 0, b: 0 }, som = (f, s) => stuk.reduce((t, x) => t + x.w * f(x), s), uren = x => x.u.reduce((a, b) => a + b, 0);
  let gem = som(x => x.vol, v.a) / som(uren, v.b), t = Array(7).fill(gem);
  for (let keer = 0; keer < 40 && gem > 0; keer++) {
    const op = Array(7).fill(0), ur = Array(7).fill(0); let tel = v.a, nm = v.b;
    for (const x of stuk) {
      const dacht = x.u.reduce((s, u, k) => s + u * t[k], 0); if (!dacht) continue;
      const vol = x.vol === 100 ? Math.min(200, Math.max(100, dacht)) : x.vol; // een volle bak kan al eerder vol zijn geweest
      x.u.forEach((u, k) => { op[k] += x.w * u * t[k] * vol / dacht; ur[k] += x.w * u; }); tel += x.w * vol; nm += x.w * uren(x);
    }
    // Weinig gezien op deze dag? Dan vooral het gemiddelde van de werkdagen of van het weekend, en anders dat van de hele week.
    gem = tel / nm; const deel = l => (l.reduce((s, k) => s + op[k], 0) + gem * 36) / (l.reduce((s, k) => s + ur[k], 0) + 36), g = [deel([0, 1, 2, 3, 4]), deel([5, 6])];
    t = t.map((_, k) => (op[k] + g[+(k > 4)] * 96) / (ur[k] + 96));
  }
  return { tempo: t, nodig: 0 };
}

/** Alles over één bak. legingen: [{ ts, vol }]. gemeld: wanneer iemand meldde dat hij vol is. acks: wie een melding oppakte. */
export function bekijkBak(d, { legingen = [], gemeld = [], rules }, now = Date.now()) {
  const l = opVolgorde(legingen.filter(x => x.ts <= now + UUR)), mijn = rulesFor(rules, 'bin', {}, 'fill'), grens = mijn.find(r => r.severity === 'crit')?.value ?? 85;
  const { tempo, nodig } = leer(l, d.config.vol_dagen, l.at(-1)?.ts ?? now), laatst = l.at(-1), vol = Math.min(...gemeld.filter(t => t > (laatst?.ts ?? 0))), isGemeld = Number.isFinite(vol);
  const punten = [], zet = (t, v) => punten.push({ t, values: { fill: Math.round(v * 10) / 10 } }), stap = 3 * UUR;
  for (let i = 0; i < l.length; i++) {
    const a = l[i], b = l[i + 1], eind = b?.ts ?? now; zet(a.ts + 1, 0); // net geleegd
    if (b && b.vol != null) { for (let t = a.ts + stap; t < eind; t += stap) zet(t, b.vol * (t - a.ts) / (eind - a.ts)); zet(eind, b.vol); continue; }
    if (tempo) { let v = 0; for (let t = a.ts, n; t < eind; t = n) { n = Math.min(eind, (Math.floor(t / UUR) + 1) * UUR); v += tempo[dagVan(Math.floor(t / UUR))] * (n - t) / UUR; if (isGemeld && n >= vol && !b) break; const was = punten.at(-1).values.fill; for (const g of mijn.map(r => r.value).filter(g => g > was && g < v).sort((x, y) => x - y)) zet(n - (v - g) / (v - was) * (n - Math.max(t, a.ts)), g); /* precies op de grens, zodat het tijdstip van een melding niet verschuift */ zet(n, Math.min(100, v)); } }
  }
  if (isGemeld) { zet(vol, 100); if (now > vol) zet(now, 100); }
  const waarde = isGemeld ? 100 : laatst && tempo ? punten.at(-1).values.fill : undefined;
  let eta = null;
  if (waarde < grens && tempo) for (let t = now, v = waarde, i = 0; i < 90 * 24; i++) { const r = tempo[dagVan(Math.floor(t / UUR))]; if (r > 0 && v + r >= grens) { eta = Math.round(t + (grens - v) / r * UUR); break; } v += r; t += UUR; }
  return { d: { geschat: true, gemeld: isGemeld ? vol : null, nodig: laatst ? nodig : Math.max(1, nodig + 1), geleegd: laatst?.ts ?? null, per_dag: tempo ? tempo.reduce((a, b) => a + b, 0) / 7 * 24 : null, last: waarde === undefined ? {} : { fill: waarde }, last_seen: Math.max(laatst?.ts ?? 0, isGemeld ? vol : 0) || null, eta },
    punten, alerts: meldingen({ ...d, type: 'bin' }, punten, rules, null, now) };
}

/** Wat er in een periode met een bak gebeurde. l: alle legingen van deze bak. */
export function legingRapport(l, van, tot, vol_dagen) {
  const alle = opVolgorde(l), hier = alle.filter(x => x.ts >= van && x.ts < tot), wel = hier.filter(x => x.vol != null), vol = wel.filter(x => x.vol === 100).length, bij = wel.length ? wel.reduce((s, x) => s + x.vol, 0) / wel.length : null;
  const { tempo } = leer(alle.filter(x => x.ts < tot), vol_dagen, Math.min(tot, Date.now()));
  return { legingen: hier.map(x => ({ ts: x.ts, van: x.vol ?? null, by: x.by })), bij, vol, per_dag: tempo ? tempo.reduce((a, b) => a + b, 0) / 7 * 24 : null,
    advies: wel.length < 3 ? 'wacht' : vol / wel.length > .34 ? 'vaker' : bij < 45 ? 'minder' : 'goed' };
}
