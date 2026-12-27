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
/** Het omgekeerde, voor de demosensor. */
export const naarMm = (type, conf, v) => Math.round(type === 'tree' ? v * 10 : (conf.depth_cm - v / 100 * (conf.depth_cm - conf.full_cm)) * 10);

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

const NLTIJD = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Amsterdam', weekday: 'short', hour: 'numeric', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit' });
const DAGEN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** Dag van de week (0 = maandag), uur en datum in Nederlandse tijd. */
export const nlTijd = t => { const p = Object.fromEntries(NLTIJD.formatToParts(t).map(x => [x.type, x.value])); return { dag: DAGEN.indexOf(p.weekday), uur: +p.hour, datum: `${p.year}-${p.month}-${p.day}` }; };
/** Wat er met één bak gebeurde. Advies 'vaker' als de bak meer dan 5% van de tijd overvol was. punten: [{ ts, value }] van de vulgraad, oplopend. grens: vanaf hier is de bak overvol. */
export function rapport(punten, grens = 85) {
  const legingen = [], druk = Array.from({ length: 7 }, () => Array(6).fill(0)); // per weekdag, blokken van vier uur
  let gestegen = 0, tijd = 0, overvol = 0, begin = 0;
  const stuk = eind => { if (eind > begin) { gestegen += Math.max(0, punten[eind].value - punten[begin].value); tijd += punten[eind].ts - punten[begin].ts; } };
  for (let i = 1; i < punten.length; i++) {
    const a = punten[i - 1], b = punten[i], duur = b.ts - a.ts;
    if (a.value >= grens) overvol += Math.min(duur, 864e5);
    // Een flinke daling is een leging; kleinere dalingen zijn inzakkend afval.
    if (a.value - b.value >= 20) { legingen.push({ ts: b.ts, van: a.value, naar: b.value }); stuk(i - 1); begin = i; } else if (b.value - a.value >= 1 && duur <= 6 * 3600e3) { const t = nlTijd(a.ts + duur / 2); druk[t.dag][Math.floor(t.uur / 4)] += b.value - a.value; }
  }
  if (punten.length) stuk(punten.length - 1);
  const dagen = tijd / 864e5, deel = punten.length > 1 ? overvol / (punten.at(-1).ts - punten[0].ts) : 0, bij = legingen.length ? legingen.reduce((s, l) => s + l.van, 0) / legingen.length : null;
  return { metingen: punten.length, legingen, bij, per_dag: dagen >= 1 ? gestegen / dagen : null, overvol_uur: overvol / 3600e3, druk,
    advies: punten.length < 6 || dagen < 3 ? 'wacht' : deel > .05 ? 'vaker' : legingen.length > 1 && bij < 50 ? 'minder' : 'goed' };
}
