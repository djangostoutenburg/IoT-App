// Alleen voor de losse voorbeeldversie (npm run preview): bootst de server na met een momentopname.
import { TYPES, rulesFor, violates } from './shared/types.js';
const snap = await (await fetch('data/snapshot.json')).json(); // echte metingen, met hun echte tijden
const S = snap.state, details = snap.details, history = snap.history;
const pts = l => l.map(([ts, value]) => ({ ts, value }));
let ping = () => {}, next = 1e6;
const dev = id => S.devices.find(d => d.id === +id), det = id => details[id] ??= { alerts: [], commands: [], visits: [] };
function check(d) {
  for (const m of TYPES[d.type].metrics) {
    const v = d.last[m], hit = v !== undefined && rulesFor(S.rules, d.type, d.config, m).filter(r => violates(r, v)).sort((a, b) => (b.severity === 'crit') - (a.severity === 'crit'))[0];
    const i = S.alerts.findIndex(a => a.device === d.id && a.metric === m);
    if (!hit && i >= 0) S.alerts.splice(i, 1);
    else if (hit && i >= 0) Object.assign(S.alerts[i], { severity: hit.severity, value: v });
    else if (hit) S.alerts.unshift({ id: next++, device: d.id, metric: m, severity: hit.severity, value: v, opened: Date.now() });
  }
}
const ok = { ok: true };
const table = [
  ['GET', /^\/state$/, () => ({ ...structuredClone(S), now: Date.now() })],
  ['GET', /^\/trend\?project=(\d+)&type=(\w+)&metric=(\w+)&range=(\w+)/, (p, t, m, r) => pts(snap.trend[p]?.[t]?.[m]?.[r] ?? [])],
  ['GET', /^\/alerts$/, () => history], ['GET', /^\/users$/, () => [S.me]],
  ['GET', /^\/devices\/(\d+)\/series\?metric=(\w+)&range=(\w+)/, (id, m, r) => pts(snap.series[id]?.[m]?.[r] ?? [])],
  ['GET', /^\/devices\/(\d+)$/, id => structuredClone(det(id))],
  ['POST', /^\/alerts\/(\d+)\/ack$/, id => { Object.assign(S.alerts.find(a => a.id === +id), { ack_by: S.me.name, ack_at: Date.now() }); return ok; }],
  ['POST', /^\/devices\/(\d+)\/visit$/, id => { det(id).visits.unshift({ by: S.me.name, ts: Date.now() }); return ok; }],
  ['DELETE', /^\/devices\/(\d+)$/, id => { S.devices.splice(S.devices.indexOf(dev(id)), 1); S.alerts = S.alerts.filter(a => a.device !== +id); return ok; }],
  ['POST', /^\/projects$/, b => { const id = next++; S.projects.push({ id, ...b }); return { id }; }],
  ['PUT', /^\/projects\/(\d+)$/, (id, b) => { Object.assign(S.projects.find(p => p.id === +id), b); return ok; }],
  ['DELETE', /^\/projects\/(\d+)$/, id => { const gone = new Set(S.devices.filter(d => d.project === +id).map(d => d.id)); S.projects = S.projects.filter(p => p.id !== +id); S.devices = S.devices.filter(d => !gone.has(d.id)); S.alerts = S.alerts.filter(a => !gone.has(a.device)); return ok; }],
  ['POST', /^\/devices$/, b => { const id = next++; S.devices.push({ id, eta: null, last: {}, last_seen: null, ...b }); return { id, key: 'pp_voorbeeld' }; }],
  ['PUT', /^\/rules\/(\d+)$/, (id, b) => {
    const r = S.rules.find(x => x.id === +id); if (b.value !== undefined && !Number.isFinite(b.value)) throw new Error('Vul een getal in'); Object.assign(r, b);
    S.devices.filter(d => d.type === r.type).forEach(check); ping(); return ok;
  }],
];
window.borPreview = {
  taken: S.now, kaart: snap.kaart,
  live: f => { ping = f; },
  api: async (method, path, body) => {
    for (const [m, re, fn] of table) { const x = m === method && re.exec(path); if (x) return fn(...x.slice(1), body); }
    throw new Error('Dit werkt alleen in de echte app, niet in dit voorbeeld');
  },
};
await import('./app.js');
