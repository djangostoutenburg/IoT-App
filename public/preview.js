import { KLEUR, extraRoute, extraStand } from './shared/extra.js';
// Alleen voor de losse versie zonder server (npm run preview): begint leeg en bewaart wat je maakt in deze browser.
const { state, kaart } = await (await fetch('data/snapshot.json')).json();
const KEY = 'bor-iot-eigen', keep = (() => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } })();
const S = { ...state, org: { ...state.org, sensor: { ...state.org.sensor, ...keep.sensor } }, projects: keep.projects ?? [], devices: keep.devices ?? [], rules: state.rules.map(r => ({ ...r, ...keep.rules?.[r.id] })) }, visits = keep.visits ?? {};
let next = keep.next ?? 1, ping = () => {};
const zaken = keep.zaken ?? {}, NU = Symbol('nu'), vul = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === NU ? Date.now() : v])), lijst = s => zaken[s] ?? [];
Object.assign(S.org, { kleur: KLEUR, logo: '' }, keep.stijl);
const kast = { NU, me: S.me, id: () => next++, devices: () => S.devices, projects: () => S.projects, grens: () => 85, open: s => lijst(s).filter(x => x.status !== 'klaar'), klaar: async s => lijst(s).filter(x => x.status === 'klaar'),
  tussen: async (s, van, tot) => lijst(s).filter(x => x.ts >= van && x.ts < tot), zet: async (s, id, o) => { (zaken[s] ??= []).push({ ...vul(o), id }); }, wijzig: async (s, id, o) => { Object.assign(lijst(s).find(x => x.id === +id), vul(o)); },
  weg: async (s, id) => { zaken[s] = lijst(s).filter(x => x.id !== +id); }, foto: async id => lijst('fotos').find(x => x.id === +id)?.data, berichten: async () => [], stijl: async o => { Object.assign(S.org, o); } };
const bezoeken = () => Object.entries(visits).flatMap(([d, l]) => l.map(v => ({ device: +d, ...v })));
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ projects: S.projects, devices: S.devices, sensor: S.org.sensor, visits, zaken, stijl: { kleur: S.org.kleur, logo: S.org.logo }, next, rules: Object.fromEntries(S.rules.map(r => [r.id, { value: r.value, enabled: r.enabled }])) })); } catch { /* dan blijft het tot je ververst */ } };
const dev = id => S.devices.find(d => d.id === +id), ok = { ok: true };
const table = [
  ['GET', /^\/state$/, () => structuredClone({ ...S, ...extraStand(kast, bezoeken()), now: Date.now() })],
  ['GET', /^\/trend\?/, () => []], ['GET', /^\/report\?/, () => []], ['GET', /^\/alerts$/, () => []], ['GET', /^\/users$/, () => [S.me]],
  ['GET', /^\/devices\/\d+\/series\?/, () => []],
  ['GET', /^\/devices\/(\d+)$/, id => ({ alerts: [], commands: [], visits: structuredClone(visits[id] ?? []) })],
  ['POST', /^\/devices\/(\d+)\/visit$/, id => { (visits[id] ??= []).unshift({ by: S.me.name, ts: Date.now() }); return ok; }],
  ['PATCH', /^\/devices\/(\d+)$/, (id, b) => { const d = dev(id); Object.assign(d, b, { config: { ...d.config, ...b.config } }); return ok; }],
  ['DELETE', /^\/devices\/(\d+)$/, id => { S.devices = S.devices.filter(d => d.id !== +id); delete visits[id]; return ok; }],
  ['POST', /^\/projects$/, b => { const id = next++; S.projects.push({ id, ...b }); return { id }; }],
  ['PUT', /^\/projects\/(\d+)$/, (id, b) => { Object.assign(S.projects.find(p => p.id === +id), b); return ok; }],
  ['DELETE', /^\/projects\/(\d+)$/, id => { S.projects = S.projects.filter(p => p.id !== +id); return ok; }],
  ['POST', /^\/devices$/, b => { if (S.devices.some(d => d.code === b.code)) throw new Error('Deze sensor is al gekoppeld'); const id = next++; S.devices.push({ id, eta: null, last: {}, last_seen: null, ...b }); return { id }; }],
  ['PUT', /^\/org\/sensor$/, b => { S.org.sensor = { ...S.org.sensor, ...b }; return ok; }],
  ['PUT', /^\/rules\/(\d+)$/, (id, b) => { if (b.value !== undefined && !Number.isFinite(b.value)) throw new Error('Vul een getal in'); Object.assign(S.rules.find(x => x.id === +id), b); ping(); return ok; }],
];
window.borPreview = {
  kaart, live: f => { ping = f; },
  api: async (method, path, body) => {
    for (const [m, re, fn] of table) { const x = m === method && re.exec(path); if (x) { const r = fn(...x.slice(1), body); if (method !== 'GET') save(); return r; } }
    const [pad, vraag] = path.split('?'), e = await extraRoute(kast, method, pad, structuredClone(body), new URLSearchParams(vraag)); if (e) { if (method !== 'GET') { save(); ping(); } return e.uit; }
    throw new Error('Dit werkt pas als de app op een server staat');
  },
};
await import('./app.js');
