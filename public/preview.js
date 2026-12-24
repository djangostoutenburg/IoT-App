// Alleen voor de losse voorbeeldversie (npm run preview): bootst de server na met een momentopname.
import { TYPES, violates } from './shared/types.js';
const snap = await (await fetch('data/snapshot.json')).json(), shift = Date.now() - snap.state.now;
const move = o => { for (const k in o) if (['ts', 'opened', 'closed', 'last_seen', 'eta', 'created', 'done', 'ack_at'].includes(k) && o[k]) o[k] += shift; else if (o[k] && typeof o[k] === 'object') move(o[k]); return o; };
const S = move(snap.state), details = move(snap.details), history = move(snap.history);
const pts = l => l.map(([ts, value]) => ({ ts: ts + shift, value }));
let ping = () => {}, next = 1e6;
const dev = id => S.devices.find(d => d.id === +id), det = id => details[id] ??= { alerts: [], commands: [], visits: [] };
function check(d) {
  for (const m of TYPES[d.type].metrics) {
    const v = d.last[m], hit = v !== undefined && S.rules.filter(r => r.type === d.type && r.metric === m && r.enabled && violates(r, v)).sort((a, b) => (b.severity === 'crit') - (a.severity === 'crit'))[0];
    const i = S.alerts.findIndex(a => a.device === d.id && a.metric === m);
    if (!hit && i >= 0) S.alerts.splice(i, 1);
    else if (hit && i >= 0) Object.assign(S.alerts[i], { severity: hit.severity, value: v });
    else if (hit) S.alerts.unshift({ id: next++, device: d.id, metric: m, severity: hit.severity, value: v, opened: Date.now() });
  }
}
function measure(d, values) { Object.assign(d.last, values); d.last_seen = Date.now(); check(d); ping(); }
const ok = { ok: true };
const table = [
  ['GET', /^\/state$/, () => ({ ...structuredClone(S), now: Date.now() })],
  ['GET', /^\/trend\?type=(\w+)/, t => pts(snap.trend[t] ?? [])],
  ['GET', /^\/alerts$/, () => history], ['GET', /^\/users$/, () => [S.me]],
  ['GET', /^\/devices\/(\d+)\/series\?metric=(\w+)&range=(\w+)/, (id, m, r) => pts(snap.series[id]?.[m]?.[r] ?? [])],
  ['GET', /^\/devices\/(\d+)$/, id => structuredClone(det(id))],
  ['POST', /^\/alerts\/(\d+)\/ack$/, id => { Object.assign(S.alerts.find(a => a.id === +id), { ack_by: S.me.name, ack_at: Date.now() }); return ok; }],
  ['POST', /^\/devices\/(\d+)\/visit$/, id => { det(id).visits.unshift({ by: S.me.name, ts: Date.now() }); return ok; }],
  ['POST', /^\/devices\/(\d+)\/water$/, (id, b) => {
    const c = { created: Date.now(), by: S.me.name, liters: b.liters, status: 'queued' }, d = dev(id); det(id).commands.unshift(c);
    setTimeout(() => { c.status = 'done'; d.eta = null; measure(d, { soil: Math.min(48, d.last.soil + b.liters * 0.4) }); }, 5000);
    return ok;
  }],
  ['POST', /^\/devices$/, b => {
    const d = { id: next++, type: b.type, name: b.name, lat: b.lat, lng: b.lng, dev_eui: null, config: b.config, last: {}, last_seen: null, eta: null };
    S.devices.push(d);
    setTimeout(() => measure(d, { [TYPES[d.type].primary]: { bin: 42, tree: 31, climate: 6.5, air: 12, water: 74, energy: 9.5 }[d.type], battery: 95 }), 6000);
    return { id: d.id, key: 'pp_voorbeeldsleutel' };
  }],
  ['PATCH', /^\/devices\/(\d+)$/, (id, b) => { const d = dev(id); Object.assign(d, { name: b.name, lat: b.lat, lng: b.lng, config: { ...d.config, ...b.config } }); return ok; }],
  ['DELETE', /^\/devices\/(\d+)$/, id => { S.devices.splice(S.devices.indexOf(dev(id)), 1); S.alerts = S.alerts.filter(a => a.device !== +id); return ok; }],
  ['PUT', /^\/rules\/(\d+)$/, (id, b) => {
    const r = S.rules.find(x => x.id === +id); if (b.value !== undefined && !Number.isFinite(b.value)) throw new Error('Vul een getal in'); Object.assign(r, b);
    S.devices.filter(d => d.type === r.type).forEach(check); ping(); return ok;
  }],
];
window.peilPreview = {
  live: f => { ping = f; },
  api: async (method, path, body) => {
    for (const [m, re, fn] of table) { const x = m === method && re.exec(path); if (x) return fn(...x.slice(1), body); }
    throw new Error('Dit werkt alleen in de echte app, niet in dit voorbeeld');
  },
};
await import('./app.js');
