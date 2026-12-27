// Echte metingen uit openbare bronnen: Sensor.Community, Luchtmeetnet en Rijkswaterstaat.
import { readFileSync } from 'node:fs';
import { all, get, run, tx } from './db.js';
import { ingest, changed } from './ingest.js';
import { km } from '../shared/route.js';

const RADIUS = { community: 8, air: 12, water: 13 }, MAX = { climate: 20, air: 15, water: 6 };
const stations = JSON.parse(readFileSync(new URL('./public-stations.json', import.meta.url)));
const RWS = 'https://ddapi20-waterwebservices.rijkswaterstaat.nl/ONLINEWAARNEMINGENSERVICES/';
const WATER = { Compartiment: { Code: 'OW' }, Grootheid: { Code: 'WATHTE' }, Hoedanigheid: { Code: 'NAP' } };
const H = 3600e3;

async function json(url, body) {
  const r = await fetch(url, { signal: AbortSignal.timeout(25e3), headers: { 'user-agent': 'bor-iot/0.1', ...(body && { 'content-type': 'application/json' }) }, ...(body && { method: 'POST', body: JSON.stringify(body) }) });
  if (r.status === 204) return {};
  if (!r.ok) throw new Error(`${new URL(url).host} gaf ${r.status}`);
  return r.json();
}
const near = (at, list, max, n) => list.map(s => ({ ...s, d: km(at, s) })).filter(s => s.d <= max).sort((a, b) => a.d - b.d).slice(0, n);
const median = l => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];

/** Maakt van de ruwe lijst één meetpunt per plek. Alleen buiten, en zonder temperaturen die niet kunnen kloppen. */
export function parseCommunity(data, at) {
  const places = new Map(), KEY = { temperature: 'temperature', humidity: 'humidity', P2: 'pm25', noise_LAeq: 'noise' };
  // Een DS18B20 is vaak een losse voeler; een combinatiesensor op dezelfde plek gaat voor.
  const sorted = [...data].sort((a, b) => (b.sensor.sensor_type.name === 'DS18B20') - (a.sensor.sensor_type.name === 'DS18B20') || a.timestamp.localeCompare(b.timestamp));
  for (const x of sorted) {
    const l = x.location;
    if (Number(l.indoor)) continue;
    const p = places.get(l.id) ?? places.set(l.id, { id: l.id, lat: +l.latitude, lng: +l.longitude, ts: 0, v: {}, from: {} }).get(l.id);
    for (const s of x.sensordatavalues) { const k = KEY[s.value_type], n = parseFloat(s.value); if (k && Number.isFinite(n)) { p.v[k] = Math.round(n * 10) / 10; p.from[k] = `${x.sensor.sensor_type.name.toLowerCase()}_sensor_${x.sensor.id}`; } }
    p.ts = Math.max(p.ts, Date.parse(x.timestamp.replace(' ', 'T') + 'Z'));
  }
  const list = [...places.values()], mid = median(list.map(p => p.v.temperature).filter(v => v !== undefined));
  const climate = list.filter(p => Math.abs(p.v.temperature - mid) <= 5).map(p => ({ ...p, type: 'climate', v: { temperature: p.v.temperature, ...(p.v.humidity > 5 && p.v.humidity <= 100 && { humidity: p.v.humidity }) } }));
  const air = list.filter(p => p.v.pm25 >= 0 && p.v.pm25 < 500).map(p => ({ ...p, type: 'air', v: { pm25: p.v.pm25, ...(p.v.noise > 20 && { noise: p.v.noise }) } }));
  return [...near(at, climate, RADIUS.community, MAX.climate), ...near(at, air, RADIUS.community, MAX.air)]
    .map(p => ({ key: `sc:${p.id}:${p.type}`, type: p.type, lat: p.lat, lng: p.lng, source: 'Sensor.Community', offline_h: 3, file: p.from[p.type === 'air' ? 'pm25' : 'temperature'], points: [{ ts: p.ts, ...p.v }] }));
}

/** Dagbestand uit het archief, teruggebracht tot gemiddelden per 10 minuten. */
export function parseArchive(csv, type) {
  const [head, ...rows] = csv.trim().split('\n').map(l => l.trim().split(';')), cols = (type === 'air' ? [['P2', 'pm25', 0, 500]] : [['temperature', 'temperature', -30, 50], ['humidity', 'humidity', 5, 100]]).map(([c, ...r]) => [head.indexOf(c), ...r]).filter(c => c[0] >= 0);
  const at = head.indexOf('timestamp'), sums = new Map();
  for (const r of rows) {
    const ts = Math.floor(Date.parse(r[at] + 'Z') / 600e3) * 600e3; if (!ts) continue;
    for (const [i, m, lo, hi] of cols) { const v = parseFloat(r[i]); if (v >= lo && v <= hi) { const k = m + ts, s = sums.get(k) ?? sums.set(k, { m, ts, n: 0, sum: 0 }).get(k); s.n++; s.sum += v; } }
  }
  return [...sums.values()].map(s => ({ ts: s.ts, metric: s.m, value: Math.round(s.sum / s.n * 10) / 10 }));
}
const dayOf = ts => new Date(ts).toISOString().slice(0, 10);
/** Vult de historie van Sensor.Community aan: bij de start een week, daarna elke dag de vorige dag. */
async function history(project, items) {
  const last = dayOf(Date.now() - 34 * H), jobs = []; // het archief van gisteren staat pas in de loop van de ochtend klaar
  for (const i of items) {
    const d = i.file && get('SELECT id, config FROM devices WHERE project = ? AND source = ?', project, i.key), done = d && JSON.parse(d.config).archive;
    if (!d || done >= last) continue;
    for (let t = Date.parse(last); t > Date.parse(last) - 7 * 24 * H && !(done >= dayOf(t)); t -= 24 * H) jobs.push({ d, i, day: dayOf(t) });
  }
  const failed = new Set();
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let j; (j = jobs.pop());) try {
      const r = await fetch(`https://archive.sensor.community/${j.day}/${j.day}_${j.i.file}.csv`, { signal: AbortSignal.timeout(20e3), headers: { 'user-agent': 'bor-iot/0.1' } });
      if (r.status === 404) continue; // die dag niets gemeten
      if (!r.ok) throw new Error(r.status);
      const pts = parseArchive(await r.text(), j.i.type);
      tx(() => { for (const p of pts) run('INSERT OR IGNORE INTO readings SELECT id, ?, ?, ? FROM devices WHERE id = ?', p.metric, p.ts, p.value, j.d.id); });
    } catch { failed.add(j.d.id); }
  }));
  for (const i of items) { const d = i.file && get('SELECT id FROM devices WHERE project = ? AND source = ?', project, i.key); if (d && !failed.has(d.id)) run("UPDATE devices SET config = json_set(config, '$.archive', ?) WHERE id = ?", last, d.id); }
}

async function street(p) {
  try {
    const d = await json(`https://api.pdok.nl/bzk/locatieserver/search/v3_1/reverse?lat=${p.lat}&lon=${p.lng}&rows=1&type=adres`);
    const m = /^(.+?) \d.*?, (?:\d{4} ?[A-Z]{2} )?(.+)$/.exec(d.response.docs[0].weergavenaam);
    return `${m[1]}, ${m[2]}`;
  } catch { return `Meetpunt ${p.key.split(':')[1]}`; }
}

async function luchtmeetnet(at, since) {
  const out = [];
  for (const s of near(at, stations.air.map(([id, name, lat, lng]) => ({ id, name, lat, lng })), RADIUS.air, 6)) {
    const key = 'lm:' + s.id, from = since(key), points = [];
    if (from > Date.now() - 1.2 * H) continue; // komt één keer per uur
    for (let page = 1, last = 1; page <= last && page <= 12; page++) {
      const d = await json(`https://api.luchtmeetnet.nl/open_api/measurements?station_number=${s.id}&formula=PM25&page=${page}&start=${new Date(from).toISOString().slice(0, 19)}Z&end=${new Date().toISOString().slice(0, 19)}Z`);
      last = d.pagination?.last_page ?? 1;
      for (const m of d.data ?? []) if (m.value >= 0) points.push({ ts: Date.parse(m.timestamp_measured), pm25: Math.round(m.value * 10) / 10 });
    }
    out.push({ key, type: 'air', name: s.name.replace('-', ', '), lat: s.lat, lng: s.lng, source: 'Luchtmeetnet', offline_h: 6, points });
  }
  return out;
}

async function rijkswaterstaat(at, since) {
  const out = [];
  for (const s of near(at, stations.water.map(([id, name, lat, lng]) => ({ id, name, lat, lng })), RADIUS.water, 14)) {
    if (out.length >= MAX.water) break;
    const key = 'rws:' + s.id, from = since(key);
    const d = await json(RWS + 'OphalenWaarnemingen', { Locatie: { Code: s.id }, AquoPlusWaarnemingMetadata: { AquoMetadata: WATER },
      Periode: { Begindatumtijd: new Date(from).toISOString().replace('Z', '+00:00'), Einddatumtijd: new Date().toISOString().replace('Z', '+00:00') } });
    const points = (d.WaarnemingenLijst ?? []).filter(w => w.AquoMetadata.ProcesType !== 'verwachting' && w.AquoMetadata.ProcesType !== 'astronomisch').flatMap(w => w.MetingenLijst)
      .map(m => ({ ts: Date.parse(m.Tijdstip), level: m.Meetwaarde?.Waarde_Numeriek })).filter(p => p.level > -500 && p.level < 1000);
    if (points.length) out.push({ key, type: 'water', name: s.name, lat: s.lat, lng: s.lng, source: 'Rijkswaterstaat', offline_h: 24, points });
  }
  return out;
}

const busy = new Map();
/** Haalt nieuwe metingen voor een project op; loopt het al, dan wacht je op die ronde. */
export function sync(id) {
  if (!busy.has(id)) busy.set(id, load(id).finally(() => busy.delete(id)));
  return busy.get(id);
}
async function load(id) {
  const p = get('SELECT * FROM projects WHERE id = ? AND public_on = 1', id);
  if (!p) return;
  const at = { lat: p.lat, lng: p.lng }, seen = key => get('SELECT last_seen FROM devices WHERE project = ? AND source = ?', id, key)?.last_seen;
  const since = key => Math.max(seen(key) ?? 0, Date.now() - 7 * 24 * H);
  const got = await Promise.allSettled([
    json(`https://data.sensor.community/airrohr/v1/filter/area=${p.lat},${p.lng},${RADIUS.community}`).then(d => parseCommunity(d, at)),
    luchtmeetnet(at, since), rijkswaterstaat(at, since)]);
  for (const g of got) if (g.status === 'rejected') console.warn('Openbare bron:', g.reason.message);
  const items = got.flatMap(g => g.value ?? []).filter(i => !get('SELECT 1 FROM project_skip WHERE project = ? AND source = ?', id, i.key));
  const fresh = items.filter(i => seen(i.key) === undefined && i.points.length), names = new Map();
  for (let i = 0; i < fresh.length; i += 5) await Promise.all(fresh.slice(i, i + 5).map(async f => names.set(f.key, f.name ?? await street(f))));
  // Intussen verwijderd, uitgezet of verplaatst? Dan horen deze sensoren er niet meer bij.
  if (!get('SELECT 1 FROM projects WHERE id = ? AND public_on = 1 AND lat = ? AND lng = ?', id, p.lat, p.lng)) return busy.delete(id), sync(id);
  for (const i of items) store(p, i, names.get(i.key));
  changed(p.org);
  await history(id, items);
  changed(p.org);
}

function store({ id, org }, i, name) {
  let d = get('SELECT * FROM devices WHERE project = ? AND source = ?', id, i.key);
  if (!d) {
    if (!name) return;
    run('INSERT INTO devices(org,project,type,name,lat,lng,config,source,created) VALUES(?,?,?,?,?,?,?,?,?)', org, id, i.type, name, i.lat, i.lng,
      JSON.stringify({ offline_h: i.offline_h, public: { source: i.source } }), i.key, Date.now());
    d = get('SELECT * FROM devices WHERE project = ? AND source = ?', id, i.key);
  }
  const pts = i.points.filter(p => p.ts > (d.last_seen ?? 0) && p.ts <= Date.now()).sort((a, b) => a.ts - b.ts), last = pts.pop();
  tx(() => { for (const { ts, ...v } of pts) for (const [m, x] of Object.entries(v)) run('INSERT OR REPLACE INTO readings VALUES(?,?,?,?)', d.id, m, ts, x); });
  if (last) ingest(d, last, { quiet: true });
}

/** Zet openbare sensoren aan of uit en begint met een schone lijst. */
export function setPublic(id, on) {
  run('UPDATE projects SET public_on = ? WHERE id = ?', on ? 1 : 0, id);
  run('DELETE FROM project_skip WHERE project = ?', id);
  run('DELETE FROM devices WHERE project = ? AND source IS NOT NULL', id);
}
export const syncAll = async () => { for (const p of all('SELECT id FROM projects WHERE public_on = 1')) await sync(p.id).catch(e => console.warn('Openbare bron:', e.message)); };
