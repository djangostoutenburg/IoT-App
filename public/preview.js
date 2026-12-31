import { KLEUR, extraRoute, extraStand, geleegd, nieuwBord, volGemeld, zetFotos } from './shared/extra.js';
import { bekijkBak, isVol } from './shared/schatting.js';
import { bekijkBeurt, gegevens } from './shared/beurt.js';
import { vakkenVan } from './shared/vorm.js';
import { heeftCode, isAsset } from './shared/types.js';
import { teamRoute } from './shared/team.js';
import { opgepakt, vakken } from './shared/toets.js';
// De app zonder server. Voor de losse versie (npm run preview): begint leeg en bewaart wat je maakt in deze browser.
// Voor de demo (demo.js): begint met voorbeelden en bewaart niets.
const DEMO = window.borDemo, VRIJ = !!DEMO?.vrij, NIET = DEMO ? 'Dit kan niet in de demo' : 'Dit werkt pas als de app op een server staat', { state, kaart } = DEMO ?? await (await fetch('data/snapshot.json')).json();
const KEY = 'bor-iot-eigen', keep = DEMO?.keep ?? (() => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } })();
const S = { ...state, projects: keep.projects ?? [], devices: keep.devices ?? [], rules: state.rules.map(r => ({ ...r, ...keep.rules?.[r.id] })) }, visits = keep.visits ?? {};
let next = keep.next ?? 1, ping = () => {};
const zaken = keep.zaken ?? {}, NU = Symbol('nu'), vul = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === NU ? Date.now() : v])), lijst = s => zaken[s] ?? [];
Object.assign(S.org, { kleur: KLEUR, logo: '', rollen: keep.rollen ?? {} }, keep.stijl); S.me.org = 0; const team = keep.team ?? [];
/** Gebruikers in de proefversie: alleen om te bekijken hoe het werkt, niemand kan ermee inloggen. */
const teamkast = { me: S.me, users: () => [S.me, ...team], user: id => [S.me, ...team].find(u => String(u.id) === String(id)), org: () => ({ id: 0, ...S.org }), maakUser: (_, u) => { need(![S.me, ...team].some(y => y.email === u.email), 'Er is al een account met dit e-mailadres'); team.push({ ...u, id: 'g' + next++, org: 0 }); return { proef: true }; },
  zetUser: (u, o) => { Object.assign(u, o); }, wegUser: u => { team.splice(team.indexOf(u), 1); }, reset: () => { throw new Error(NIET); },
  tickets: () => structuredClone(lijst('tickets')), ticket: id => structuredClone(lijst('tickets').find(t => t.id === id)), maakTicket: o => { need(DEMO, NIET); (zaken.tickets ??= []).push({ ...o, id: 't' + next++, ts: Date.now(), laatst: Date.now() }); }, zetTicket: (t, o, nieuws) => { Object.assign(lijst('tickets').find(y => y.id === t.id), o, nieuws && { laatst: Date.now() }); },
  momenten: () => structuredClone(lijst('momenten')), boek: (t, o, { oud, nieuw }) => { for (const m of lijst('momenten')) { if (m.ts === oud) Object.assign(m, { uid: '', ticket: '' }); if (m.ts === nieuw) Object.assign(m, { uid: t.uid, ticket: t.id }); } teamkast.zetTicket(t, o, true); },
  hulp: () => null, hulpen: () => [], vraag: () => null, vragen: () => [], wegHulp: () => {}, zetHulp: () => { throw new Error(NIET); },
  contract: () => null, mijnFacturen: () => [], wens: () => keep.wens ?? null, zetWens: (_, w) => { keep.wens = w; }, zetRollen: (_, rollen) => { S.org.rollen = rollen; } };
const kast = { NU, me: S.me, id: () => next++, devices: () => S.devices, projects: () => S.projects, open: s => lijst(s).filter(x => x.status !== 'klaar'), klaar: async s => lijst(s).filter(x => x.status === 'klaar'),
  tussen: async (s, van, tot) => lijst(s).filter(x => x.ts >= van && x.ts < tot), zet: async (s, id, o) => { (zaken[s] ??= []).push({ ...vul(o), id }); }, wijzig: async (s, id, o) => { Object.assign(lijst(s).find(x => String(x.id) === String(id)), vul(o)); },
  weg: async (s, id) => { zaken[s] = lijst(s).filter(x => String(x.id) !== String(id)); }, foto: async id => lijst('fotos').find(x => String(x.id) === String(id))?.data, bezoeken: async () => [...(keep.eerder ?? []), ...bezoeken()], stijl: async o => { Object.assign(S.org, o); },
  kosteninstel: async () => keep.kosten ?? null, zetKosteninstel: async o => { keep.kosten = o; }, instel: async naam => (naam === 'kosten' ? keep.kosten : keep.instel?.[naam]) ?? null, zetInstel: async (naam, o) => { (keep.instel ??= {})[naam] = o; }, van: async (s, id, veld = 'device') => lijst(s).filter(x => x[veld] === id), een: async (s, id) => lijst(s).find(x => String(x.id) === String(id)) ?? null, bestellingen: async () => [], plaatprijs: async () => 0 };
const bezoeken = () => Object.entries(visits).flatMap(([d, l]) => l.map(v => ({ device: +d, ...v }))).sort((a, b) => a.ts - b.ts);
const need = (ok, msg) => { if (!ok) throw new Error(msg); }, conf = (type, c) => ({ ...(type === 'bin' && { vol_dagen: c.vol_dagen ?? null }), ...gegevens(type, c, need) });
const bekijk = d => { const r = d.type !== 'bin' ? bekijkBeurt(d, { bezoeken: visits[d.id] }) : bekijkBak(d, { legingen: visits[d.id] ?? [], gemeld: volGemeld(kast, d.id), rules: S.rules }); return { ...r, alerts: r.alerts.map(a => opgepakt(a, lijst('acks'))) }; }, alles = () => S.devices.map(d => ({ d: { id: d.id, project: d.project, type: d.type, name: d.name, lat: d.lat, lng: d.lng, config: d.config, ...bekijk(d).d }, alerts: bekijk(d).alerts }));
const DUUR = { '24h': [864e5, 18e5], '7d': [7 * 864e5, 72e5], '30d': [30 * 864e5, 288e5] }, duur = p => DUUR[/range=(\w+)/.exec(p)[1]] ?? DUUR['7d'];
const save = () => { if (DEMO) return; try { localStorage.setItem(KEY, JSON.stringify({ projects: S.projects, devices: S.devices, visits, zaken, team, wens: keep.wens, kosten: keep.kosten, instel: keep.instel, rollen: S.org.rollen, stijl: { kleur: S.org.kleur, logo: S.org.logo }, next, rules: Object.fromEntries(S.rules.map(r => [r.id, { value: r.value, enabled: r.enabled }])) })); } catch { /* dan blijft het tot je ververst */ } };
const dev = id => S.devices.find(d => d.id === +id), ok = { ok: true };
const table = [
  ['GET', /^\/state$/, () => { const x = alles(); return structuredClone({ ...S, ...extraStand(kast, bezoeken()), devices: x.map(y => y.d), alerts: x.flatMap(y => y.alerts.filter(a => !a.closed)), now: Date.now() }); }],
  ['GET', /^\/trend\?project=(\d+)(.*)/, (id, q) => { const [span, stap] = duur(q), s = Math.max(stap, 36e5); return vakken(S.devices.filter(d => d.project === +id && d.type === 'bin').flatMap(d => bekijk(d).punten), 'fill', Date.now() - span, s); }],
  ['GET', /^\/alerts$/, () => alles().flatMap(y => y.alerts.filter(a => a.closed)).sort((a, b) => b.closed - a.closed).slice(0, 100)],
  ['POST', /^\/alerts\/([\w-]+)\/ack$/, id => { (zaken.acks ??= []).push({ alert: id, by: S.me.name, ts: Date.now() }); return ok; }],
  ['GET', /^\/devices\/(\d+)\/series\?(.*)/, (id, q) => { const [span, stap] = duur(q); return vakken(bekijk(dev(id)).punten, 'fill', Date.now() - span, stap); }],
  ['GET', /^\/devices\/(\d+)$/, id => ({ alerts: bekijk(dev(id)).alerts.slice(0, 20), commands: [], visits: structuredClone(visits[id] ?? []) })],
  ['POST', /^\/devices\/(\d+)\/visit$/, async (id, b) => { const vol = b?.vol ?? null, kijk = b?.kijk === true; if (kijk ? !isVol(vol) : vol !== null && !isVol(vol)) throw new Error('Kies hoe vol de bak was'); const d = dev(id), vak = b?.vak ?? null; if (vak !== null && !vakkenVan(d.config.vorm).some(v => v.k === vak)) throw new Error('Dit vak hoort niet meer bij het veld'); const nr = 'b' + next++, foto = await zetFotos(kast, nr, b); (visits[id] ??= []).unshift({ ...(foto && { foto, id: nr }), by: S.me.name, ts: Date.now(), vol, ...(kijk && { kijk }), ...(vak && { vak, ...(b.heel === true && { heel: true }) }) }); if (d.type !== 'bin' && !vak) d.config.laatst = Date.now(); if (!kijk || vol < 100) await geleegd(kast, +id); return ok; }],
  ['PATCH', /^\/devices\/(\d+)$/, (id, b) => { const d = dev(id); Object.assign(d, b, { config: conf(d.type, { ...d.config, ...b.config }) }); return ok; }],
  ['DELETE', /^\/devices\/(\d+)$/, id => { S.devices = S.devices.filter(d => d.id !== +id); delete visits[id]; zaken.borden = lijst('borden').filter(x => x.device !== +id); return ok; }],
  ['PUT', /^\/org$/, b => { need(DEMO, NIET); need(b.name?.trim(), 'Vul een naam in'); S.org.name = b.name.trim(); ping(); return ok; }],
  ['POST', /^\/projects$/, b => { const id = next++; S.projects.push({ id, ...b }); return { id }; }],
  ['PUT', /^\/projects\/(\d+)$/, (id, b) => { Object.assign(S.projects.find(p => p.id === +id), b); return ok; }],
  ['DELETE', /^\/projects\/(\d+)$/, id => { S.projects = S.projects.filter(p => p.id !== +id); return ok; }],
  ['POST', /^\/devices$/, b => { need(isAsset(b.type), 'Kies wat je wilt plaatsen'); const config = conf(b.type, b.config ?? {}), id = next++, bord = heeftCode(b.type) ? nieuwBord() : undefined; S.devices.push({ id, ...b, config }); if (bord) (zaken.borden ??= []).push({ id: bord, device: id, naam: b.name, soort: b.type }); return { id, bord }; }],
  ['POST', /^\/devices\/lijst$/, b => ({ ids: b.lijst.map(o => { need(isAsset(o.type), 'Kies wat je wilt plaatsen'); const id = next++; S.devices.push({ id, ...o, project: b.project, config: conf(o.type, o.config ?? {}) }); if (heeftCode(o.type)) (zaken.borden ??= []).push({ id: nieuwBord(), device: id, naam: o.name, soort: o.type }); return id; }) })],
  ['POST', /^\/devices\/terug$/, b => { S.devices = S.devices.filter(d => !b.ids.includes(d.id)); zaken.borden = (zaken.borden ?? []).filter(y => !b.ids.includes(y.device)); return ok; }],
  ['PUT', /^\/rules\/(\d+)$/, (id, b) => { if (b.value !== undefined && !Number.isFinite(b.value)) throw new Error('Vul een getal in'); Object.assign(S.rules.find(x => x.id === +id), b); ping(); return ok; }],
];
/** In de demo kun je kijken, werk afvinken, plannen, melden en een asset plaatsen. Aanpassen, verwijderen, stickers en beheer niet. */
const DEMO_MAG = /^\/(devices(\/\d+\/visit|\/lijst)?$|alerts\/|problemen|ritten|klussen|planning|verdeling|veegroutes\/\d+\/)/;
window.borPreview = {
  /** In een demo die je zelf geeft: een bewoner meldt dat een bak vol is. Kiest een bak in het gekozen project die nog niet vol is. */
  melding() {
    const vrij = S.devices.filter(d => d.type === 'bin' && !lijst('bewoners').some(b => b.device === d.id && b.status !== 'klaar')).map(d => ({ d, v: bekijk(d).d.value ?? 0 })).sort((a, b) => a.v - b.v), { d } = vrij[Math.floor(Math.random() * Math.min(5, vrij.length))] ?? {};
    need(d, 'Alle bakken zijn al gemeld'); (zaken.bewoners ??= []).push({ id: next++, soort: 'vol', tekst: 'Er past niets meer bij', device: d.id, bord: lijst('borden').find(b => b.device === d.id)?.id, ts: Date.now(), status: 'open' }); ping(); return d.name;
  },
  kaart, wijken: DEMO?.wijken ?? [], demo: !!DEMO, vrij: VRIJ, auto: VRIJ ? DEMO.auto : null, rondleiding: !!DEMO && !VRIJ, live: f => { ping = f; },
  api: async (method, path, body) => {
    if (DEMO && !VRIJ && method !== 'GET' && !DEMO_MAG.test(path)) throw new Error('Dit kan niet in de demo');
    for (const [m, re, fn] of table) { const x = m === method && re.exec(path); if (x) { const r = await fn(...x.slice(1), body); if (method !== 'GET') save(); return r; } }
    const [pad, vraag] = path.split('?'), e = await extraRoute(kast, method, pad, structuredClone(body), new URLSearchParams(vraag)) ?? await teamRoute(teamkast, method, pad, structuredClone(body)); if (e) { if (method !== 'GET') { save(); ping(); } return e.uit; }
    throw new Error(NIET);
  },
};
await import('./app.js');
