import { all, get, run, tx } from './db.js';
import { METRICS, TYPES, fmt, rulesFor, violates } from '../shared/types.js';
import { marge, vulgraad } from '../shared/toets.js';
import { forecast } from '../shared/forecast.js';
import { weekritme } from '../shared/toets.js';
import { slaapMinuten } from '../shared/bord.js';
import { postWebhook } from './notify.js';
import { EventEmitter } from 'node:events';

export const bus = new EventEmitter().setMaxListeners(0);
export const changed = org => bus.emit('change', org);
const RANK = { warn: 1, crit: 2 };

// Namen die gangbare sensoren en decoders gebruiken.
const ALIAS = { temp: 'temperature', soil_moisture: 'soil', moisture: 'soil', hum: 'humidity', batt: 'battery', battery_percent: 'battery',
  fill_level: 'fill', pm2_5: 'pm25', water_level: 'level', noise_db: 'noise', power_kw: 'power' };

// Afstand van de sensor tot het afval, in cm.
const distance = body => body?.distance_cm ?? (typeof body?.distance === 'number' ? body.distance / 10 : body?.distance_mm / 10);

export function normalize(device, body) {
  const out = {}, conf = JSON.parse(device.config);
  for (const [k, raw] of Object.entries(body ?? {})) {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) continue;
    const key = ALIAS[k] ?? k, m = Object.hasOwn(METRICS, key) && METRICS[key];
    if (m && TYPES[device.type].metrics.includes(key) && raw >= m.min && raw <= m.max) out[key] = raw;
  }
  const cm = distance(body);
  if (device.type === 'bin' && out.fill === undefined && Number.isFinite(cm) && cm >= 0) {
    out.fill = vulgraad(cm, conf);
  }
  return out;
}

export function describe(a) {
  if (a.metric === 'offline') return 'geen signaal meer';
  return `${METRICS[a.metric].label.toLowerCase()} ${fmt(a.metric, a.value)}`;
}

function notify(device, alert) {
  const org = get('SELECT webhook_url FROM orgs WHERE id = ?', device.org);
  if (!org.webhook_url) return;
  postWebhook(org.webhook_url, {
    text: `${alert.severity === 'crit' ? 'Kritiek' : 'Let op'}: ${device.name}, ${describe(alert)}`,
    device: { id: device.id, name: device.name, type: device.type, lat: device.lat, lng: device.lng },
    metric: alert.metric, value: alert.value, severity: alert.severity,
  });
}

function raise(device, metric, severity, value, ts) {
  const open = get('SELECT * FROM alerts WHERE device = ? AND metric = ? AND closed IS NULL', device.id, metric);
  if (!open) run('INSERT INTO alerts(org,device,metric,severity,value,opened) VALUES(?,?,?,?,?,?)', device.org, device.id, metric, severity, value, ts);
  else {
    // Een verergering vraagt opnieuw aandacht, dus vervalt de bevestiging.
    const worse = RANK[severity] > RANK[open.severity];
    run('UPDATE alerts SET severity = ?, value = ?, ack_by = ?, ack_at = ? WHERE id = ?',
      severity, value, worse ? null : open.ack_by, worse ? null : open.ack_at, open.id);
    if (!worse) return;
  }
  return { metric, severity, value };
}
const close = (device, metric, ts) => run('UPDATE alerts SET closed = ? WHERE device = ? AND metric = ? AND closed IS NULL', ts, device, metric);

/** Toetst de laatste waarden aan de regels. Geeft nieuwe meldingen terug. */
export function evaluate(device, values, ts) {
  const rules = rulesFor(all('SELECT * FROM rules WHERE org = ? AND type = ? AND enabled = 1', device.org, device.type), device.type, JSON.parse(device.config)), fresh = [];
  for (const metric of TYPES[device.type].metrics) {
    const v = values[metric];
    if (v === undefined) continue;
    const mine = rules.filter(r => r.metric === metric);
    const hit = mine.filter(r => violates(r, v)).sort((a, b) => RANK[b.severity] - RANK[a.severity])[0];
    if (hit) { const n = raise(device, metric, hit.severity, v, ts); if (n) fresh.push(n); continue; }
    // Marge van 2 punten voorkomt dat een melding rond de grens blijft knipperen.
    const near = mine.some(r => violates(r, r.op === '>' ? v + marge(metric) : v - marge(metric)));
    if (!near) close(device.id, metric, ts);
  }
  return fresh;
}

export function ingest(device, body, { quiet = false } = {}) {
  const now = Date.now();
  let ts = now;
  if (body?.ts !== undefined) {
    ts = typeof body.ts === 'number' ? body.ts : Date.parse(body.ts);
    if (!(ts <= now + 5 * 60e3 && ts >= now - 30 * 864e5)) return { error: 'ts ligt buiten het toegestane bereik (30 dagen terug tot nu)' };
    ts = Math.min(ts, now);
  }
  const values = normalize(device, body);
  const done = Array.isArray(body?.done) ? body.done.filter(Number.isInteger).slice(0, 50) : [];
  // Een leeg bericht mag: een klep haalt zo zijn opdrachten op. Onbegrepen inhoud niet.
  const known = ['ts', 'done'];
  if (!Object.keys(values).length && Object.keys(body ?? {}).some(k => !known.includes(k)))
    return { error: `Geen bruikbare meetwaarden. Verwacht voor dit type: ${TYPES[device.type].metrics.join(', ')}` };

  let fresh = [];
  const commands = tx(() => {
    for (const [m, v] of Object.entries(values)) run('INSERT OR REPLACE INTO readings VALUES(?,?,?,?)', device.id, m, ts, v);
    for (const id of done) run("UPDATE commands SET status = 'done', done = ? WHERE id = ? AND device = ? AND status = 'sent'", now, id, device.id);
    // Een nagezonden oude meting telt mee in de historie, maar niet voor de actuele status.
    if (ts >= (device.last_seen ?? 0)) {
      // De ruwe afstand gaat mee voor het instellen van een lege bak.
      const cm = distance(body), last = { ...JSON.parse(device.last), ...values, ...(device.type === 'bin' && Number.isFinite(cm) && cm >= 0 && { distance_cm: cm }) };
      run('UPDATE devices SET last = ?, last_seen = ?, eta = ? WHERE id = ?', JSON.stringify(last), ts, estimate(device, ts), device.id);
      close(device.id, 'offline', ts);
      fresh = evaluate(device, values, ts);
      autoWater(device, values, now);
    }
    if (!TYPES[device.type].waters) return [];
    const q = all("SELECT id, liters FROM commands WHERE device = ? AND status = 'queued'", device.id);
    if (q.length) run("UPDATE commands SET status = 'sent' WHERE device = ? AND status = 'queued'", device.id);
    return q.map(c => ({ id: c.id, type: 'water', liters: c.liters }));
  });
  if (!quiet) { for (const a of fresh) notify(device, a); changed(device.org); }
  const conf = JSON.parse(device.config); // de sensor slaapt zo lang als hier staat
  return { ok: true, stored: values, commands, ...(conf.every_h && { sleep_min: slaapMinuten(conf, values.fill, now) }) };
}

function estimate(device, ts) {
  const t = TYPES[device.type];
  if (device.type !== 'bin' && device.type !== 'tree') return null;
  const rule = get("SELECT * FROM rules WHERE org = ? AND type = ? AND metric = ? AND severity = 'crit' AND enabled = 1", device.org, device.type, t.primary);
  if (!rule) return null;
  const pts = all('SELECT ts, value FROM readings WHERE device = ? AND metric = ? AND ts > ? ORDER BY ts', device.id, t.primary, ts - 30 * 864e5);
  return (device.type === 'bin' && weekritme(pts, rule.value)) || forecast(pts.filter(p => p.ts > ts - 4 * 864e5), rule.value, rule.op);
}

function autoWater(device, values, now) {
  const auto = JSON.parse(device.config).auto;
  if (!TYPES[device.type].waters || !auto?.on || device.dev_eui || values.soil === undefined || values.soil > auto.below) return;
  // Water heeft tijd nodig om in te trekken: hooguit één automatische beurt per 6 uur.
  if (get('SELECT 1 FROM commands WHERE device = ? AND created > ?', device.id, now - 6 * 3600e3)) return;
  run('INSERT INTO commands(device,liters,by,created) VALUES(?,?,?,?)', device.id, auto.liters, 'Automatisch', now);
}

export function reevaluate(org, type) {
  for (const d of all('SELECT * FROM devices WHERE org = ? AND type = ? AND last_seen IS NOT NULL', org, type)) {
    const now = Date.now();
    // Metrics zonder overgebleven regel sluiten vanzelf in evaluate().
    evaluate(d, JSON.parse(d.last), now);
    run('UPDATE devices SET eta = ? WHERE id = ?', estimate(d, d.last_seen), d.id);
  }
}

export function checkOffline(now = Date.now()) {
  for (const d of all(`SELECT * FROM devices d WHERE last_seen IS NOT NULL
      AND last_seen < ? - COALESCE(json_extract(config, '$.offline_h'), 6) * 3600000
      AND NOT EXISTS(SELECT 1 FROM alerts a WHERE a.device = d.id AND a.metric = 'offline' AND a.closed IS NULL)`, now)) {
    notify(d, raise(d, 'offline', 'warn', null, now));
    changed(d.org);
  }
}
