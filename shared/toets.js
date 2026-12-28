// Leidt uit de metingen af welke meldingen er zijn. Zonder server rekent elke browser dit zelf uit en komt op hetzelfde uit.
import { TYPES, rulesFor, violates } from './types.js';
import { forecast } from './forecast.js';

const RANK = { warn: 1, crit: 2 };
// Marge voorkomt dat een melding rond de grens blijft knipperen.
export const marge = metric => metric === 'temperature' ? 0.5 : 2;
/** Vulgraad in % uit de afstand tot het afval in cm. */
export const vulgraad = (cm, conf) => {
  const leeg = conf.depth_cm || 100, vol = conf.full_cm || 0;
  return Math.round(Math.min(100, Math.max(0, (leeg - cm) / (leeg - vol) * 100)) * 10) / 10;
};

/** Wat een bericht betekent. Een bak stuurt de afstand in mm, een boom het bodemvocht in tienden van procenten. */
export const duid = (type, conf, mm, accu) => ({ ...(mm != null && (type === 'tree' ? { soil: mm / 10 } : { fill: vulgraad(mm / 10, conf) })), ...(accu != null && { battery: accu }) });

/** punten: [{ t, values }] oplopend. gezien: tijd van het laatste bericht. Geeft open en gesloten meldingen, nieuwste eerst. */
export function meldingen(device, punten, rules, gezien, now = Date.now()) {
  const mine = rulesFor(rules, device.type, device.config), open = {}, out = [];
  for (const { t, values } of punten) for (const metric of TYPES[device.type].metrics) {
    const v = values[metric]; if (v === undefined) continue;
    const r = mine.filter(x => x.metric === metric), hit = r.filter(x => violates(x, v)).sort((a, b) => RANK[b.severity] - RANK[a.severity])[0], a = open[metric];
    if (hit) {
      if (!a) out.push(open[metric] = { id: `${device.id}-${metric}`, device: device.id, metric, severity: hit.severity, value: v, opened: t, since: t, closed: null });
      // Een verergering vraagt opnieuw aandacht: bevestigingen van voor 'since' tellen dan niet meer.
      else { if (RANK[hit.severity] > RANK[a.severity]) a.since = t; a.severity = hit.severity; a.value = v; }
    } else if (a && !r.some(x => violates(x, x.op === '>' ? v + marge(metric) : v - marge(metric)))) { a.closed = t; delete open[metric]; }
  }
  const stil = gezien && gezien + (device.config.offline_h ?? 6) * 3600e3;
  if (stil && now > stil) out.push({ id: `${device.id}-offline`, device: device.id, metric: 'offline', severity: 'warn', value: null, opened: stil, since: stil, closed: null });
  return out.reverse();
}
/** Zet erbij wie een melding heeft opgepakt. */
export function opgepakt(a, acks) {
  const k = acks.filter(x => x.alert === a.id && x.ts >= a.since && (!a.closed || x.ts <= a.closed)).sort((x, y) => x.ts - y.ts)[0];
  return { ...a, ack_by: k?.by ?? null, ack_at: k?.ts ?? null };
}
/** Volgt meldingen per meting, voor pushberichten. stand: { metric: ernst } van de vorige keer. nieuw: wat er nu bij komt of erger werd. */
export function meldStap(stand, values, rules, device) {
  const mine = rulesFor(rules, device.type, device.config), uit = { ...stand }, nieuw = [];
  for (const [metric, v] of Object.entries(values)) {
    const r = mine.filter(x => x.metric === metric), hit = r.filter(x => violates(x, v)).sort((a, b) => RANK[b.severity] - RANK[a.severity])[0];
    if (hit) { if ((RANK[hit.severity] ?? 0) > (RANK[uit[metric]] ?? 0)) nieuw.push({ metric, severity: hit.severity, value: v }); uit[metric] = hit.severity; }
    else if (uit[metric] && !r.some(x => violates(x, x.op === '>' ? v + marge(metric) : v - marge(metric)))) delete uit[metric];
  }
  return { stand: uit, nieuw };
}
const UUR = 3600e3, vakken42 = new Map();
const vakVan = u => { let v = vakken42.get(u); if (v === undefined) { const n = nlTijd(u * UUR); vakken42.set(u, v = n.dag * 6 + Math.floor(n.uur / 4)); } return v; };
/** Wanneer een bak vol is volgens zijn eigen weekritme: hoe snel hij per weekdag en dagdeel vult. Nodig: minstens twee weken metingen, anders null. */
export function weekritme(p, grens) {
  if (p.length < 20 || p.at(-1).ts - p[0].ts < 14 * 864e5) return null;
  const som = Array(42).fill(0), uren = Array(42).fill(0); let s = 0, n = 0;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i], uur = (b.ts - a.ts) / UUR, d = b.value - a.value;
    if (uur <= 0 || uur > 30 || d < -12) continue; // een leging of een gat telt niet mee
    for (let u = Math.floor(a.ts / UUR); u * UUR < b.ts; u++) { const deel = (Math.min(b.ts, (u + 1) * UUR) - Math.max(a.ts, u * UUR)) / UUR, k = vakVan(u); som[k] += d * deel / uur; uren[k] += deel; }
    s += d; n += uur;
  }
  const gem = s / n; if (!(gem > 0)) return null;
  const tempo = som.map((v, k) => Math.max(0, (v + gem * 4) / (uren[k] + 4))); // weinig gemeten? dan vooral het gemiddelde
  let v = p.at(-1).value, t = p.at(-1).ts; if (v >= grens) return null;
  for (let i = 0; i < 21 * 24; i++) { const r = tempo[vakVan(Math.floor(t / UUR))]; if (v + r >= grens) return Math.round(t + (grens - v) / r * UUR); v += r; t += UUR; }
  return null;
}
/** Wanneer de bak vol is: volgens zijn weekritme, of met minder dan twee weken metingen volgens de laatste vier dagen. */
export function verwacht(device, punten, rules) {
  const m = TYPES[device.type].primary, r = rulesFor(rules, device.type, device.config, m).find(x => x.severity === 'crit'), laatste = punten.at(-1)?.t;
  if (r && device.type === 'bin' && laatste) { const t = weekritme(punten.filter(p => p.values[m] !== undefined).map(p => ({ ts: p.t, value: p.values[m] })), r.value); if (t) return t; }
  return r && laatste ? forecast(punten.filter(p => p.t > laatste - 4 * 864e5 && p.values[m] !== undefined).map(p => ({ ts: p.t, value: p.values[m] })), r.value, r.op) : null;
}
/** Gemiddelden per tijdvak voor een grafiek. */
export function vakken(punten, metric, van, stap, tot = Infinity) {
  const b = new Map();
  for (const { t, values } of punten) {
    const v = values[metric]; if (v === undefined || t <= van || t >= tot) continue;
    const k = Math.floor(t / stap) * stap, x = b.get(k) ?? b.set(k, [0, 0]).get(k); x[0] += v; x[1]++;
  }
  return [...b].sort((a, b) => a[0] - b[0]).map(([ts, [s, n]]) => ({ ts, value: s / n }));
}

const NLTIJD = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Amsterdam', weekday: 'short', hour: 'numeric', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit' });
const DAGEN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** Dag van de week (0 = maandag), uur en datum in Nederlandse tijd. */
export const nlTijd = t => { const p = Object.fromEntries(NLTIJD.formatToParts(t).map(x => [x.type, x.value])); return { dag: DAGEN.indexOf(p.weekday), uur: +p.hour, datum: `${p.year}-${p.month}-${p.day}` }; };
