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
/** Wanneer de bak vol is, op basis van de laatste vier dagen. */
export function verwacht(device, punten, rules) {
  const m = TYPES[device.type].primary, r = rulesFor(rules, device.type, device.config, m).find(x => x.severity === 'crit'), laatste = punten.at(-1)?.t;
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
