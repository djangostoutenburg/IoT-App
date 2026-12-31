import { interesseVan } from '../shared/interesse.js';
import { antwoordVan, beantwoordbaar, nieuweNaam, voorKlant } from '../shared/offerte.js';
import { TARIEF, openbaar } from '../shared/prijs.js';
import { all, get, run, tx } from './db.js';
import { alleBestellingen, alleFacturen, doeTaak, leesBestelling, leesFactuur, leesInstel, maakBestelling, wijzigBestelling, zetInstel } from './factuur.js';
import { WEKEN, telling, weekVak } from '../shared/gebruik.js';
import { isFoto, zetFotos } from '../shared/foto.js';
import { kaartZoom, KINDS, METRICS, TYPES, heeftCode, LIJST } from '../shared/types.js';
import { bekijkBeurt, gegevens } from '../shared/beurt.js';
import { vakkenVan } from '../shared/vorm.js';
import { opgepakt, vakken } from '../shared/toets.js';
import { LEER, VERS, bekijkBak, isVol } from '../shared/schatting.js';
import { BEGIN, afstanden, leesCode, meetwijze, offlineAfter, ritme, vast } from '../shared/bord.js';
import { GEBLOKKEERD, KLEUR, bewonerMelding, extraRoutes, extraStand, geleegd, leesBord, nieuwBord, volGemeld } from '../shared/extra.js';
import { sha, newToken, hashPassword, checkPassword, startSession, cookie, sidOf, limited, hoofdMail } from './auth.js';
import { zicht, zonderNamen, alleRollen, heeft } from '../shared/rechten.js';
import { limiet, vol } from '../shared/abonnement.js';
import { BUITEN, binnen, perkVan } from '../shared/gebied.js';
import { teamRoutes } from '../shared/team.js';
import { geldig } from '../shared/hulp.js';
import { ingest, changed, reevaluate } from './ingest.js';
import { setPublic, sync } from './sources.js';
import { checkWebhook, postWebhook } from './notify.js';

export class Fail extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const need = (ok, msg, status = 400) => { if (!ok) throw new Fail(status, msg); };
const str = (v, label, max = 120) => {
  need(typeof v === 'string' && v.trim(), `Vul ${label} in`);
  need(v.trim().length <= max, `${label} is te lang`);
  return v.trim();
};
const num = (v, lo, hi, label) => { need(typeof v === 'number' && v >= lo && v <= hi, `${label} moet tussen ${lo} en ${hi} liggen`); return v; };
const email = v => { v = str(v, 'een e-mailadres', 200).toLowerCase(); need(/^\S+@\S+\.\S+$/.test(v), 'Dit e-mailadres klopt niet'); return v; };
const password = v => { need(typeof v === 'string' && v.length >= 10 && v.length <= 200, 'Kies een wachtwoord van minstens 10 tekens'); return v; };

export function createOrg(name, extra = {}) {
  const id = Number(run('INSERT INTO orgs(name,plan,demo,created) VALUES(?,?,?,?)', name, extra.plan ?? 'proef', extra.demo ?? 0, Date.now()).lastInsertRowid);
  for (const [type, t] of Object.entries(TYPES)) for (const r of t.rules)
    run('INSERT INTO rules(org,type,metric,op,value,severity) VALUES(?,?,?,?,?,?)', id, type, r.metric, r.op, r.value, r.severity);
  createProject(id, extra.project ?? { kind: 'project', name, lat: 52.0907, lng: 5.1214 });
  return id;
}
export const createProject = (org, p) => Number(run('INSERT INTO projects(org,kind,name,lat,lng,zoom,public_on,created) VALUES(?,?,?,?,?,?,?,?)', org, p.kind, p.name, p.lat, p.lng, p.zoom ?? null, p.public ? 1 : 0, Date.now()).lastInsertRowid);
const project = (org, id) => get('SELECT * FROM projects WHERE id = ? AND org = ?', Number(id), org) ?? need(false, 'Project niet gevonden', 404);
const projectOf = b => { need(Object.hasOwn(KINDS, b.kind ?? ''), 'Kies een soort'); return { kind: b.kind, name: str(b.name, 'een naam'), lat: num(b.lat, -90, 90, 'Breedtegraad'), lng: num(b.lng, -180, 180, 'Lengtegraad'), zoom: kaartZoom(b.zoom) }; };
const refill = id => sync(id).catch(e => console.warn('Openbare bron:', e.message));

/** Wie aan een gebied is gekoppeld, komt alleen bij wat daarbinnen ligt. */
const perk = user => perkVan(user.id, all("SELECT id, data FROM zaken WHERE org = ? AND soort = 'gebieden'", user.org).map(r => ({ ...JSON.parse(r.data), id: Number(r.id) })));
const inPerk = (user, p) => { const f = perk(user); need(!f || f(p), BUITEN, 403); };
/** De nummers van de assets in het gebied, als JSON voor een zoekvraag. null: alles. */
const mijnIds = user => { const f = perk(user); return f && JSON.stringify(all('SELECT id, lat, lng FROM devices WHERE org = ?', user.org).filter(f).map(d => d.id)); }, HIER = '(?1 IS NULL OR d.id IN (SELECT value FROM json_each(?1)))';
const device = (user, id) => { const d = get('SELECT * FROM devices WHERE id = ? AND org = ?', Number(id), user.org) ?? need(false, 'Apparaat niet gevonden', 404); inPerk(user, d); return d; };
const view = d => ({ id: d.id, project: d.project, type: d.type, name: d.name, lat: d.lat, lng: d.lng, dev_eui: d.dev_eui, config: JSON.parse(d.config),
  gezet: d.gezet, last: JSON.parse(d.last), last_seen: d.last_seen, eta: d.eta });

function config(type, c = {}) {
  const r = c.every_h === undefined ? null : ritme(c, need), wens = c.offline_h === undefined ? undefined : num(c.offline_h, 1, 720, 'Offline na (uur)');
  const out = { offline_h: r ? offlineAfter(r, wens) : wens ?? 6, ...r };
  if (type === 'bin') {
    const dagen = c.vol_dagen; need(dagen == null || (Number.isInteger(dagen) && dagen >= 1 && dagen <= 60), 'Kies 1 tot 60 dagen'); out.vol_dagen = dagen ?? null;
    Object.assign(out, afstanden({ depth_cm: c.depth_cm ?? 100, full_cm: c.full_cm ?? 0 }, need), meetwijze(c, need));
  }
  Object.assign(out, gegevens(type, c, need));
  if (TYPES[type].waters) {
    const a = c.auto ?? {};
    out.auto = { on: !!a.on, below: num(a.below ?? 20, 0, 100, 'Grens voor bodemvocht'), liters: num(a.liters ?? 40, 1, 500, 'Aantal liters') };
  }
  return out;
}
const eui = v => {
  if (!v) return null;
  v = String(v).replace(/[^0-9a-f]/gi, '').toUpperCase();
  need(v.length === 16, 'Een DevEUI bestaat uit 16 hexadecimale tekens');
  return v;
};
const codeOf = v => { if (!v) return null; const c = leesCode(v); need(c, 'Deze sensorcode klopt niet, kijk hem nog eens na'); return c; };
const unique = fn => { try { return fn(); } catch (e) { if (/UNIQUE/.test(e.message)) throw new Fail(409, /key_hash/.test(e.message) ? 'Deze sensor is al gekoppeld' : 'Dit bestaat al'); throw e; } };

const RANGES = { '24h': [864e5, 30 * 60e3], '7d': [7 * 864e5, 2 * 3600e3], '30d': [30 * 864e5, 8 * 3600e3] };
const range = q => RANGES[q.get('range')] ?? RANGES['24h'];
const metricOf = m => { need(Object.hasOwn(METRICS, m ?? ''), 'Onbekende meetwaarde'); return m; };
const typeOf = t => { need(Object.hasOwn(TYPES, t ?? ''), 'Onbekend type'); return t; };
const csv = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?[\d.]+$/.test(s)) s = "'" + s; return /[";\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };

/** Problemen, rondes en stickers (shared/extra.js) in de database van deze server. */
const NU = Symbol('nu'), vul = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === NU ? Date.now() : v]));
const zaak = r => ({ ...JSON.parse(r.data), id: r.soort === 'borden' ? r.id : Number(r.id) });
let laatsteId = 0;
const kast = user => { const grens = user.org ? perk(user) : null; return {
  perk: grens,
  NU, me: user, id: () => laatsteId = Math.max(Date.now() * 1000, laatsteId + 1), devices: () => { const l = all('SELECT * FROM devices WHERE org = ?', user.org).map(view); return grens ? l.filter(grens) : l; }, projects: () => all('SELECT * FROM projects WHERE org = ?', user.org),
  open: s => all("SELECT * FROM zaken WHERE org = ? AND soort = ? AND (status IS NULL OR status = 'open')", user.org, s).map(zaak),
  klaar: s => all("SELECT * FROM zaken WHERE org = ? AND soort = ? AND status = 'klaar' ORDER BY ts DESC LIMIT 50", user.org, s).map(zaak),
  tussen: (s, van, tot) => all('SELECT * FROM zaken WHERE org = ? AND soort = ? AND ts >= ? AND ts < ?', user.org, s, van, tot).map(zaak),
  zet: (s, id, o) => { o = vul(o); run('INSERT INTO zaken(soort,id,org,ts,status,data) VALUES(?,?,?,?,?,?)', s, String(id), user.org, o.ts ?? Date.now(), o.status ?? null, JSON.stringify(o)); changed(user.org); },
  wijzig: (s, id, o) => { const r = get("SELECT * FROM zaken WHERE soort = ? AND id = ? AND org = ? AND (status IS NULL OR status = 'open')", s, String(id), user.org) ?? need(false, 'Niet gevonden', 404), v = { ...JSON.parse(r.data), ...vul(o) }; run('UPDATE zaken SET data = ?, status = ? WHERE soort = ? AND id = ?', JSON.stringify(v), v.status ?? r.status, s, r.id); changed(user.org); },
  weg: (s, id) => { run('DELETE FROM zaken WHERE soort = ? AND id = ? AND org = ?', s, String(id), user.org); changed(user.org); },
  foto: id => JSON.parse((get("SELECT data FROM zaken WHERE soort = 'fotos' AND id = ? AND org = ?", String(id), user.org) ?? need(false, 'Deze foto is er niet meer', 404)).data).data,
  bestellingen: alle => alleBestellingen(alle ? undefined : user.org), bestelling: leesBestelling, maakBestelling: (id, o) => maakBestelling({ ...o, id, org: user.org, ts: Date.now() }), wijzigBestelling, orgnaam: () => get('SELECT name FROM orgs WHERE id = ?', user.org).name,
  plaatprijs: () => tariefVanHoofd().plaatje, kosteninstel: () => leesInstel('kosten' + user.org), zetKosteninstel: o => zetInstel('kosten' + user.org, o), instel: async naam => leesInstel(naam + user.org), zetInstel: (naam, o) => zetInstel(naam + user.org, o),
  van: async (s, id, veld = 'device') => all("SELECT * FROM zaken WHERE org = ? AND soort = ? AND json_extract(data, ?) = ?", user.org, s, '$.' + veld, id).map(zaak),
  een: async (s, id) => { const r = get('SELECT * FROM zaken WHERE soort = ? AND id = ? AND org = ?', s, String(id), user.org); return r ? zaak(r) : null; },
  stijl: o => { run('UPDATE orgs SET stijl = ? WHERE id = ?', JSON.stringify(o), user.org); changed(user.org); },
  bezoeken: van => bezoeken(user.org, van - 14 * 864e5),
}; };
const bezoeken = (org, van = Infinity) => all('SELECT v.id, v.device, v.by, v.ts, v.vol, v.kijk, v.vak, v.heel, v.foto FROM visits v JOIN devices d ON d.id = v.device WHERE d.org = ? AND v.ts > ? ORDER BY v.ts', org, Math.min(van, Date.now() - LEER)).map(metFoto);
const metFoto = ({ id, foto, ...v }) => ({ ...v, ...(foto && { foto, id: 'b' + id }) });
/** Een bak zonder metende sensor rekent met zijn legingen, een andere asset met de tijd sinds de laatste beurt. */
const schatbaar = d => (d.type === 'bin' || !!TYPES[d.type].taak) && !d.source && !(d.last_seen > Math.max(Date.now() - VERS, get('SELECT MAX(ts) AS ts FROM visits WHERE device = ?', d.id)?.ts ?? 0)); // wat iemand daarna aantikt, gaat voor
function schat(org, k, lijst) {
  const v = bezoeken(org), rules = all('SELECT * FROM rules WHERE org = ? AND enabled = 1', org), acks = k.open('acks'), per = new Map(), vol = new Set([...k.open('problemen'), ...k.open('bewoners')].map(p => p.device)); for (const x of v) { const l = per.get(x.device); if (l) l.push(x); else per.set(x.device, [x]); }
  return new Map(lijst.filter(schatbaar).map(d => { const r = d.type !== 'bin' ? bekijkBeurt(view(d), { bezoeken: per.get(d.id) ?? [] }) : bekijkBak(view(d), { legingen: per.get(d.id) ?? [], gemeld: vol.has(d.id) ? volGemeld(k, d.id) : [], rules }); return [d.id, { ...r, alerts: r.alerts.map(a => opgepakt(a, acks)) }]; }));
}
const bord = code => get("SELECT z.*, o.name org_naam, o.stijl, d.type FROM zaken z JOIN orgs o ON o.id = z.org JOIN devices d ON d.id = json_extract(z.data, '$.device') WHERE z.soort = 'borden' AND z.id = ?", leesBord(code) ?? '') ?? need(false, 'Deze code is niet meer in gebruik', 404);
/** Voor wie de sticker scant. */
const open = code => { const b = bord(code); need(!JSON.parse(b.data).blok, GEBLOKKEERD, 403); return b; };

/** Gebruikers, rollen en bedrijven (shared/team.js) in de database van deze server. */
const abo = id => { const o = get('SELECT plan, abo FROM orgs WHERE id = ?', Number(id)), { extra = {}, zonder = [], vanaf = 0, tot = 0, contract = null, wens = null, tarief = null, offerte = null } = JSON.parse(o?.abo ?? '{}'); return { plan: o?.plan, extra, zonder, vanaf, tot, contract, wens, tarief, offerte }; };
const zetAbo = (id, n) => { const { plan: _, ...oud } = abo(id); run('UPDATE orgs SET abo = ? WHERE id = ?', JSON.stringify({ ...oud, ...n }), Number(id)); changed(Number(id)); };
const bedrijf = o => o && { ...o, ...(({ contract, wens, tarief, offerte, ...a }) => a)(abo(o.id)), rollen: JSON.parse(o.rollen ?? '{}') }, persoon = u => u && { ...u, hoofd: hoofdMail(u.email) }, U = 'SELECT id, org, name, email, role, uit FROM users';
const ticket = r => r && { ...JSON.parse(r.data), id: r.id, status: r.status, laatst: r.laatst };
const leesOfferte = id => { const r = get('SELECT data FROM offertes WHERE id = ?', id); return r && { ...JSON.parse(r.data), id }; }, zetInOfferte = (id, o) => { const { id: _, ...oud } = leesOfferte(id); run('UPDATE offertes SET data = ? WHERE id = ?', JSON.stringify({ ...oud, ...o }), id); };
const delen = ({ extra, zonder, vanaf, tot }) => ({ extra, zonder, vanaf, tot }), perOrg = wat => Object.fromEntries(all('SELECT id FROM orgs').map(o => [o.id, abo(o.id)[wat]]));
const vraagVan = uid => { const r = get('SELECT data FROM hulpvraag WHERE uid = ?', String(uid)); return r ? JSON.parse(r.data) : null; };
const hulpVan = org => { const h = get('SELECT * FROM hulp WHERE org = ?', Number(org)); return h ? { ...h, doen: !!h.doen } : null; };
export const stopHulp = org => { run('DELETE FROM hulp WHERE org = ?', Number(org)); changed(Number(org)); return { ok: true }; };
export function hulpLog(user, tekst, pad) {
  const t = get('SELECT data FROM tickets WHERE id = ?', user.hulp.ticket), d = t && JSON.parse(t.data); need(d, 'Het ticket bestaat niet meer'); need((d.log?.length ?? 0) < 300, 'Het logboek van dit ticket is vol. Maak een nieuw ticket.');
  const naam = get('SELECT name FROM devices WHERE id = ? AND org = ?', Number(/^\/devices\/(\d+)/.exec(pad)?.[1] ?? 0), user.org)?.name; run('UPDATE tickets SET data = ? WHERE id = ?', JSON.stringify({ ...d, log: [...d.log ?? [], { ts: Date.now(), wat: tekst(naam) }] }), user.hulp.ticket);
}
/** Hoeveel elk bedrijf de app gebruikt. Deze versie rekent het meteen uit. Wie inlogt, blijft een week ingelogd; daaruit volgt wanneer iemand er het laatst was. */
const gebruikNu = (nu = Date.now()) => ({ ts: nu, orgs: Object.fromEntries(all('SELECT id, created FROM orgs WHERE demo = 0').map(({ id, created }) => {
  const werk = [...all('SELECT v.ts FROM visits v JOIN devices d ON d.id = v.device WHERE d.org = ? AND v.ts > ?', id, nu - WEKEN * 7 * 864e5), ...all("SELECT ts FROM zaken WHERE org = ? AND soort = 'problemen' AND ts > ?", id, nu - WEKEN * 7 * 864e5)].map(r => r.ts), weken = Array(WEKEN).fill(0); for (const t of werk) { const w = weekVak(t, nu); if (w >= 0) weken[w]++; }
  return [id, { ...telling({ assets: get('SELECT COUNT(*) AS n FROM devices WHERE org = ? AND source IS NULL', id).n, weken, laatst: Math.max(0, ...werk), gezien: all('SELECT u.gezien AS t FROM users u WHERE u.org = ? AND u.uit = 0', id).map(r => r.t ?? 0) }, nu), begin: created }];
})) });
const tariefVanHoofd = () => { const h = all(U).map(persoon).find(u => u.hoofd); return (h && abo(h.org).tarief) ?? TARIEF; };
const leesMail = id => { const r = get('SELECT data FROM mail WHERE id = ?', id); return r && { ...JSON.parse(r.data), id }; };
const team = me => {
  const maak = async (org, u) => { const password = newToken('').slice(0, 14), hash = await hashPassword(password); return { password, voeg: o => unique(() => run('INSERT INTO users(org,email,name,pass,role,nieuw) VALUES(?,?,?,?,?,2)', o, email(u.email), u.name, hash, u.role)) }; };
  return {
    me, users: org => (org === null ? all(U + ' ORDER BY name') : all(U + ' WHERE org = ? ORDER BY name', Number(org))).map(persoon), user: id => persoon(get(U + ' WHERE id = ?', Number(id))),
    org: id => bedrijf(get('SELECT id, name, plan, rollen, dicht FROM orgs WHERE id = ?', Number(id))), orgs: () => all('SELECT id, name, plan, rollen, dicht FROM orgs WHERE demo = 0').map(o => bedrijf({ ...o, name: nieuweNaam(o.name) })),
    maakUser: async (org, u) => { const m = await maak(org, u); m.voeg(org.id); return { password: m.password }; },
    zetUser: (u, o) => { run('UPDATE users SET name = ?, role = ?, uit = ? WHERE id = ?', o.name, o.role ?? u.role, (o.uit ?? u.uit) ? 1 : 0, u.id); if (o.uit) run('DELETE FROM sessions WHERE user = ?', u.id); changed(u.org); },
    reset: async u => { const password = newToken('').slice(0, 14); run('UPDATE users SET pass = ?, nieuw = CASE WHEN nieuw IN (1, 2) THEN 2 ELSE 3 END WHERE id = ?', await hashPassword(password), u.id); run('DELETE FROM sessions WHERE user = ?', u.id); return { password }; },
    wegUser: u => run('DELETE FROM users WHERE id = ?', u.id), zetRollen: (org, rollen) => { run('UPDATE orgs SET rollen = ? WHERE id = ?', JSON.stringify(rollen), org.id); changed(org.id); },
    tarief: () => abo(me.org).tarief, zetTarief: tarief => zetAbo(me.org, { tarief }),
    tickets: ({ uid, klaar }) => (uid ? all('SELECT * FROM tickets WHERE uid = ?', uid) : all(`SELECT * FROM tickets WHERE status ${klaar ? '=' : '<>'} 'klaar'`)).map(ticket), ticket: id => ticket(get('SELECT * FROM tickets WHERE id = ?', id)), wegTicket: id => run('DELETE FROM tickets WHERE id = ?', id),
    maakTicket: o => run('INSERT INTO tickets(id,uid,status,laatst,data) VALUES(?,?,?,?,?)', String(kast({}).id()), o.uid, o.status, Date.now(), JSON.stringify({ ...o, ts: Date.now() })),
    zetTicket: (t, o, nieuws) => run('UPDATE tickets SET status = ?, laatst = ?, data = ? WHERE id = ?', o.status ?? t.status, nieuws ? Date.now() : t.laatst, JSON.stringify({ ...t, ...o }), t.id),
    momenten: vrij => all(`SELECT ts, uid, ticket FROM momenten ${vrij ? "WHERE uid = ''" : ''}`).map(m => ({ ...m })), zetMomenten: (aan, uit) => tx(() => { aan.forEach(ts => run('INSERT OR IGNORE INTO momenten(ts) VALUES(?)', ts)); uit.forEach(ts => run('DELETE FROM momenten WHERE ts = ?', ts)); }),
    boek: (t, o, { oud, nieuw }) => tx(() => {
      if (nieuw && !run("UPDATE momenten SET uid = ?, ticket = ? WHERE ts = ? AND uid = ''", t.uid, t.id, nieuw).changes) throw new Error('Deze tijd is net bezet. Kies een andere.'); if (oud) run("UPDATE momenten SET uid = '', ticket = '' WHERE ts = ? AND ticket = ?", oud, t.id);
      run('UPDATE tickets SET status = ?, laatst = ?, data = ? WHERE id = ?', o.status ?? t.status, Date.now(), JSON.stringify({ ...t, ...o }), t.id);
    }),
    hulp: hulpVan, hulpen: () => all('SELECT * FROM hulp').map(h => ({ ...h, doen: !!h.doen })), wegHulp: stopHulp, vraag: vraagVan, vragen: () => all('SELECT data FROM hulpvraag').map(r => JSON.parse(r.data)), zetVraag: (t, v) => { run('INSERT OR REPLACE INTO hulpvraag(uid,data) VALUES(?,?)', t.uid, JSON.stringify(v)); changed(Number(t.org)); },
    wegVraag: uid => { run('DELETE FROM hulpvraag WHERE uid = ?', uid); const u = get('SELECT org FROM users WHERE id = ?', Number(uid)); if (u) changed(u.org); }, zetHulp: (org, h) => { run('DELETE FROM hulpvraag WHERE uid = ?', h.uid); run('INSERT OR REPLACE INTO hulp(org,uid,naam,ticket,doen,tot) VALUES(?,?,?,?,?,?)', Number(org), h.uid, h.naam, h.ticket, h.doen ? 1 : 0, h.tot); changed(Number(org)); },
    interesse: () => all('SELECT id, ts, data FROM interesse').map(r => ({ ...JSON.parse(r.data), id: r.id, ts: r.ts })), wegInteresse: id => run('DELETE FROM interesse WHERE id = ?', id),
    zetInteresse: (id, o) => { const r = get('SELECT data FROM interesse WHERE id = ?', id); if (!r) throw new Error('Deze aanvraag bestaat niet meer'); run('UPDATE interesse SET data = ? WHERE id = ?', JSON.stringify({ ...JSON.parse(r.data), ...o }), id); },
    offertes: () => all('SELECT id, data FROM offertes').map(r => ({ ...JSON.parse(r.data), id: r.id })), offerte: leesOfferte, wegOfferte: id => run('DELETE FROM offertes WHERE id = ?', id),
    zetOfferte: (id, o) => run('INSERT INTO offertes(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data = excluded.data', id, JSON.stringify(o)), wijzigOfferte: zetInOfferte, offertegegevens: () => abo(me.org).offerte, zetOffertegegevens: offerte => zetAbo(me.org, { offerte }),
    facturen: () => alleFacturen(), mijnFacturen: () => alleFacturen(me.org), gebruik: () => gebruikNu(), pushkeus: () => leesInstel('push'), zetPushkeus: o => zetInstel('push', o), kanPush: false, factuurinstel: () => leesInstel('factuur'), zetFactuurinstel: o => zetInstel('factuur', { ...leesInstel('factuur'), ...o }), kanMailen: false, factuurtaak: t => doeTaak(t),
    zetGeheim: (soort, inhoud, toon) => { zetInstel('geheim_' + soort, inhoud); zetInstel('factuur', { ...leesInstel('factuur'), [soort]: toon }); },
    gebieden: () => kast(me).open('gebieden'), zetGebieden: l => { tx(() => { for (const [id, g] of l) if (g) run("INSERT INTO zaken(soort,id,org,ts,data) VALUES('gebieden',?,?,?,?) ON CONFLICT(soort, id) DO UPDATE SET data = excluded.data", String(id), me.org, Date.now(), JSON.stringify(g)); else run("DELETE FROM zaken WHERE soort = 'gebieden' AND id = ? AND org = ?", String(id), me.org); }); changed(me.org); },
    nieuwId: () => kast({}).id(), mails: () => all('SELECT id, data FROM mail').map(r => ({ ...JSON.parse(r.data), id: r.id })), mail: leesMail, maakMail: (id, o) => run('INSERT INTO mail(id,data) VALUES(?,?)', id, JSON.stringify(o)),
    zetMails: l => tx(() => { for (const [id, o] of l) { const { id: _, ...oud } = leesMail(id); run('UPDATE mail SET data = ? WHERE id = ?', JSON.stringify({ ...oud, ...o }), id); } }), wegMails: l => tx(() => l.forEach(id => run('DELETE FROM mail WHERE id = ?', id))),
    contract: id => abo(id).contract, wens: id => abo(id).wens, contracten: () => perOrg('contract'), wensen: () => perOrg('wens'), zetContract: (id, contract) => zetAbo(id, { contract }), zetWens: (id, wens) => zetAbo(id, { wens }),
    maakOrg: async (o, u) => { const m = await maak(null, { ...u, role: 'beheerder' }), id = tx(() => { const nr = createOrg(o.name); run('UPDATE orgs SET plan = ? WHERE id = ?', o.plan, nr); zetAbo(nr, delen(o)); m.voeg(nr); return Number(nr); }); return { id, password: m.password }; },
    zetOrg: (o, n) => { run('UPDATE orgs SET name = ?, plan = ?, dicht = ? WHERE id = ?', n.name, n.plan, n.dicht ? 1 : 0, o.id); zetAbo(o.id, delen(n)); if (n.dicht) run('DELETE FROM sessions WHERE user IN (SELECT id FROM users WHERE org = ?)', o.id); changed(o.id); },
  };
};
const netjes = fn => async a => { try { return await fn(a); } catch (e) { throw e instanceof Fail || e.constructor !== Error ? e : new Fail(400, e.message); } };

// [methode, pad, recht (null = openbaar), afhandeling]
export const routes = [
  ...teamRoutes.map(([m, re, recht, fn]) => [m, re, recht, netjes(({ user, id, body }) => fn(team(user), id, body))]),
  ...extraRoutes.map(([m, re, rol, fn]) => [m, re, rol, async ({ user, id, body, query }) => { try { return await fn(kast(user), id, body, query); } catch (e) { throw e instanceof Fail || e.constructor !== Error ? e : new Fail(400, e.message); } }]),
  ['GET', /^\/bord\/(\w+)$/, null, ({ id, ip }) => { need(!limited('bord:' + ip, 60, 60e3), 'Te veel verzoeken', 429); const b = open(id); return { type: b.type, org: b.org_naam, kleur: KLEUR, logo: '', ...JSON.parse(b.stijl ?? '{}') }; }],
  ['POST', /^\/bord\/(\w+)$/, null, ({ id, ip, body }) => {
    need(!limited('meld:' + ip, 10, 600e3), 'Te veel meldingen, probeer het later opnieuw', 429); const b = open(id); let v; try { v = bewonerMelding(body); } catch (e) { need(false, e.message); }
    need(!limited('bord1:' + b.id, 1, 60e3), 'Er is net al iets gemeld over deze plek. Probeer het over een minuut opnieuw.', 429);
    run('INSERT INTO zaken(soort,id,org,ts,status,data) VALUES(?,?,?,?,?,?)', 'bewoners', String(kast({}).id()), b.org, Date.now(), 'open', JSON.stringify({ ...v, bord: b.id, device: JSON.parse(b.data).device, ts: Date.now(), status: 'open' })); changed(b.org);
    return { ok: true };
  }],
  // De offerte achter de link in de mail; de klant heeft geen account.
  ['GET', /^\/offerte\/(\w+)$/, null, ({ id, ip }) => { need(!limited('offerte:' + ip, 60, 60e3), 'Te veel verzoeken', 429); const o = leesOfferte(id); need(o, 'Deze offerte is niet gevonden. Controleer de link.', 404); return voorKlant(o); }],
  ['POST', /^\/offerte\/(\w+)$/, null, netjes(({ id, ip, body }) => { need(!limited('akkoord:' + ip, 20, 600e3), 'Te veel verzoeken', 429); const a = antwoordVan(body); beantwoordbaar(leesOfferte(id), a.antwoord.versie); zetInOfferte(id, { ...a, antwoord: { ...a.antwoord, ts: Date.now() } }); return { ok: true }; })],
  ['GET', /^\/factuur\/(\w+)$/, null, ({ id, ip }) => { need(!limited('offerte:' + ip, 60, 60e3), 'Te veel verzoeken', 429); const f = leesFactuur(id); need(f, 'Deze factuur is niet gevonden. Controleer de link.', 404); return f; }],
  ['GET', '/api/prijzen', null, () => { return openbaar(tariefVanHoofd()); }],
  ['POST', '/api/interesse', null, netjes(({ ip, body }) => {
    const v = interesseVan(body); need(!limited('interesse:' + ip, 5, 3600e3), 'Je hebt al een paar aanvragen gedaan. Probeer het later opnieuw.', 429);
    run('INSERT INTO interesse(id,ts,data) VALUES(?,?,?)', String(kast({}).id()), Date.now(), JSON.stringify({ ...v, status: 'nieuw', notitie: '' })); return { ok: true };
  })],
  ['GET', '/api/public', null, () => ({ demo: !!process.env.DEMO, signup: process.env.OPEN_REGISTRATION === '1' })],

  ['POST', '/api/register', null, async ({ body, ip, setCookie }) => {
    need(!limited('reg:' + ip, 10, 3600e3), 'Te veel pogingen, probeer het later opnieuw', 429);
    need(process.env.OPEN_REGISTRATION === '1' || hoofdMail(email(body.email)), 'Je kunt niet zelf een account maken. Vraag je beheerder of MijnBOR.', 403);
    const org = str(body.org, 'de naam van je organisatie'), name = str(body.name, 'je naam'), mail = email(body.email);
    const hash = await hashPassword(password(body.password));
    const uid = unique(() => tx(() => {
      const id = createOrg(org); if (hoofdMail(mail)) run("UPDATE orgs SET plan = 'stad' WHERE id = ?", id);
      return run('INSERT INTO users(org,email,name,pass,role) VALUES(?,?,?,?,?)', id, mail, name, hash, 'beheerder').lastInsertRowid;
    }));
    setCookie(startSession(Number(uid)));
    return { ok: true };
  }],
  ['POST', '/api/login', null, async ({ body, ip, setCookie }) => {
    const mail = email(body.email);
    need(!limited('ip:' + ip, 60, 900e3) && !limited('mail:' + mail, 12, 900e3), 'Te veel pogingen, wacht een kwartier', 429);
    const u = get('SELECT * FROM users WHERE email = ?', mail);
    need(await checkPassword(String(body.password ?? '').slice(0, 200), u?.pass), 'E-mailadres of wachtwoord klopt niet', 401);
    need(!u.uit && !get('SELECT dicht FROM orgs WHERE id = ?', u.org).dicht, 'Dit account staat uit. Vraag je beheerder om hulp.', 403);
    setCookie(startSession(u.id));
    return { ok: true, nieuw: u.nieuw };
  }],
  ['POST', '/api/demo-login', null, ({ setCookie }) => {
    need(process.env.DEMO, 'Niet gevonden', 404);
    setCookie(startSession(get("SELECT u.id FROM users u JOIN orgs o ON o.id = u.org WHERE o.demo = ? AND u.role = 'beheerder'", process.env.DEMO === 'sim' ? 1 : 2).id));
    return { ok: true };
  }],
  ['POST', '/api/logout', 'kijker', ({ req, setCookie }) => {
    run('DELETE FROM sessions WHERE hash = ?', sha(sidOf(req)));
    setCookie(cookie('', 0));
    return { ok: true };
  }],
  ['POST', '/api/password', 'kijker', async ({ user, body, setCookie }) => {
    need(!limited('pw:' + user.id, 10, 900e3), 'Te veel pogingen, wacht een kwartier', 429);
    const u = get('SELECT pass FROM users WHERE id = ?', user.id);
    need(await checkPassword(String(body.current ?? '').slice(0, 200), u.pass), 'Je huidige wachtwoord klopt niet');
    need(body.password !== body.current, 'Kies een ander wachtwoord dan je huidige');
    run('UPDATE users SET pass = ?, nieuw = CASE nieuw WHEN 2 THEN 1 WHEN 3 THEN 0 ELSE nieuw END WHERE id = ?', await hashPassword(password(body.password)), user.id);
    run('DELETE FROM sessions WHERE user = ?', user.id);
    setCookie(startSession(user.id));
    return { ok: true };
  }],
  ['POST', '/api/gezien', 'kijker', ({ user }) => { run('UPDATE users SET nieuw = 0 WHERE id = ? AND nieuw = 1', user.id); return { ok: true }; }], // de uitleg bekeken of overgeslagen

  ['GET', '/api/state', 'kijker', ({ user }) => {
    if (!user.hulp) run('UPDATE users SET gezien = ? WHERE id = ? AND COALESCE(gezien, 0) < ?', Date.now(), user.id, Date.now() - 36e5);
    const o = get('SELECT * FROM orgs WHERE id = ?', user.org), k = kast(user), l = all('SELECT * FROM devices WHERE org = ? ORDER BY name', user.org), g = schat(user.org, k, l);
    return zicht(binnen({
      ...extraStand(k, bezoeken(user.org)), now: Date.now(), me: { id: user.id, name: user.name, email: user.email, role: user.role, rechten: user.rechten, hoofd: user.hoofd, tot: user.tot, zonder: user.zonder, nieuw: user.nieuw, ...(user.hulp && { hulp: user.hulp }) }, hulp: (h => !user.hulp && geldig(h) && (user.role === 'beheerder' || h.uid === String(user.id)) ? { naam: h.naam, uid: h.uid, ticket: h.ticket, doen: h.doen, tot: h.tot } : null)(hulpVan(user.org)), hulpvraag: (v => !user.hulp && geldig(v) ? v : null)(vraagVan(user.id)),
      org: { kleur: KLEUR, logo: '', ...JSON.parse(o.stijl ?? '{}'), name: nieuweNaam(o.name), ...(({ contract, wens, tarief, offerte, ...a }) => a)(abo(o.id)), limiet: limiet(abo(o.id)), rollen: JSON.parse(o.rollen ?? '{}'), demo: o.demo === 1, has_token: !!o.token_hash, sensor: { ...BEGIN, ...JSON.parse(o.sensor ?? '{}') },
        webhook_url: user.role === 'beheerder' ? o.webhook_url : null },
      tiles: process.env.TILE_URL || 'pdok',
      projects: all('SELECT id, kind, name, lat, lng, zoom, public_on public FROM projects WHERE org = ? ORDER BY name', user.org),
      devices: l.map(d => ({ ...view(d), ...g.get(d.id)?.d })),
      alerts: [...all('SELECT * FROM alerts WHERE org = ? AND closed IS NULL', user.org).filter(a => !g.has(a.device)), ...[...g.values()].flatMap(x => x.alerts.filter(a => !a.closed))].sort((a, b) => b.opened - a.opened),
      rules: all('SELECT id,type,metric,op,value,severity,enabled FROM rules WHERE org = ? ORDER BY id', user.org),
    }));
  }],
  ['GET', '/api/trend', 'zdash|zanalyse', ({ user, query }) => {
    // Hele uren, en het lopende tijdvak telt nog niet mee: dan heeft pas een deel van de apparaten gemeten.
    const p = project(user.org, query.get('project')), type = typeOf(query.get('type')), [span, s] = range(query), step = Math.max(s, 3600e3), metric = query.get('metric') ?? TYPES[type].primary;
    need(TYPES[type].metrics.includes(metric), 'Onbekende meetwaarde');
    if (type === 'bin') { const g = schat(user.org, kast(user), all('SELECT * FROM devices WHERE project = ? AND type = ?', p.id, type).filter(d => perk(user)?.(d) ?? true)); if (g.size) return vakken([...g.values()].flatMap(x => x.punten), metric, Date.now() - span, step); }
    return all(`SELECT r.ts / CAST(?2 AS INTEGER) * CAST(?2 AS INTEGER) ts, AVG(r.value) value FROM readings r JOIN devices d ON d.id = r.device
      WHERE d.project = ?3 AND d.type = ?4 AND r.metric = ?5 AND r.ts > ?6 AND r.ts < ?7 AND ${HIER} GROUP BY 1 ORDER BY 1`,
      mijnIds(user), step, p.id, type, metric, Date.now() - span, Math.floor(Date.now() / step) * step);
  }],

  ['POST', '/api/projects', 'project', ({ user, body }) => {
    const p = projectOf(body), a = abo(user.org), max = limiet(a).projects;
    need(!body.public || !limited('pub:' + user.org, 12, 600e3), 'Wacht even voor je weer openbare sensoren ophaalt', 429);
    need(get('SELECT COUNT(*) n FROM projects WHERE org = ?', user.org).n < max, vol(a, 'projects'), 402);
    const id = createProject(user.org, { ...p, public: body.public });
    changed(user.org); if (body.public) refill(id);
    return { id };
  }],
  ['PUT', '/api/projects/:id', 'project', ({ user, id, body }) => {
    const old = project(user.org, id), p = projectOf(body), moved = old.lat !== p.lat || old.lng !== p.lng, on = !!body.public;
    const redo = on && (moved || !old.public_on);
    need(!redo || !limited('pub:' + user.org, 12, 600e3), 'Wacht even voor je weer openbare sensoren ophaalt', 429);
    run('UPDATE projects SET kind = ?, name = ?, lat = ?, lng = ?, zoom = ? WHERE id = ?', p.kind, p.name, p.lat, p.lng, p.zoom, old.id);
    if (redo || on !== !!old.public_on) setPublic(old.id, on); // op een nieuwe plek horen andere sensoren
    changed(user.org); if (redo) refill(old.id);
    return { ok: true };
  }],
  ['DELETE', '/api/projects/:id', 'project', ({ user, id }) => {
    const p = project(user.org, id);
    need(get('SELECT COUNT(*) n FROM projects WHERE org = ?', user.org).n > 1, 'Je hebt minstens één project nodig');
    need(!get('SELECT 1 FROM devices WHERE project = ? AND source IS NULL', p.id), 'Verwijder eerst de eigen apparaten in dit project');
    run('DELETE FROM projects WHERE id = ?', p.id);
    changed(user.org);
    return { ok: true };
  }],

  ['POST', '/api/devices', 'plaats', ({ user, body }) => {
    const p = project(user.org, body.project ?? get('SELECT MIN(id) id FROM projects WHERE org = ?', user.org).id);
    const type = typeOf(body.type), name = str(body.name, 'een naam');
    const lat = num(body.lat, -90, 90, 'Breedtegraad'), lng = num(body.lng, -180, 180, 'Lengtegraad');
    inPerk(user, { lat, lng }); const conf = config(type, body.config), dev = eui(body.dev_eui), code = codeOf(body.code), key = code ?? newToken('pp_');
    const id = tx(() => {
      const a = abo(user.org), max = limiet(a).devices;
      need(get('SELECT COUNT(*) n FROM devices WHERE org = ? AND source IS NULL', user.org).n < max, vol(a, 'devices'), 402);
      return unique(() => run('INSERT INTO devices(org,project,type,name,lat,lng,key_hash,dev_eui,config,created) VALUES(?,?,?,?,?,?,?,?,?,?)',
        user.org, p.id, type, name, lat, lng, sha(key), dev, JSON.stringify(conf), Date.now()).lastInsertRowid);
    });
    const bord = heeftCode(type) ? nieuwBord() : undefined; if (bord) kast(user).zet('borden', bord, { device: Number(id), naam: TYPES[type].label, soort: type });
    changed(user.org);
    return { id: Number(id), bord, ...(!code && { key }) };
  }],
  // Een hele lijst in één keer, bijvoorbeeld uit een ingelezen bestand. Alles of niets.
  ['POST', '/api/devices/lijst', 'plaats', ({ user, body }) => {
    const p = project(user.org, body.project), l = body.lijst; need(Array.isArray(l) && l.length > 0 && l.length <= LIJST, `Stuur 1 tot ${LIJST} assets tegelijk`);
    const rijen = l.map(b => { const type = typeOf(b?.type); need(TYPES[type].groep, 'Kies wat je wilt plaatsen'); return { type, name: str(b.name, 'een naam'), lat: num(b.lat, -90, 90, 'Breedtegraad'), lng: num(b.lng, -180, 180, 'Lengtegraad'), conf: JSON.stringify(config(type, b.config)) }; });
    const grens = perk(user), buiten = grens ? rijen.filter(r => !grens(r)).length : 0; need(!buiten, `${buiten === 1 ? '1 asset ligt' : `${buiten} assets liggen`} buiten je gebied`, 403);
    const ids = tx(() => {
      const a = abo(user.org); need(get('SELECT COUNT(*) n FROM devices WHERE org = ? AND source IS NULL', user.org).n + l.length <= limiet(a).devices, vol(a, 'devices'), 402); const k = kast(user);
      return rijen.map(r => { const id = Number(run('INSERT INTO devices(org,project,type,name,lat,lng,key_hash,config,created) VALUES(?,?,?,?,?,?,?,?,?)', user.org, p.id, r.type, r.name, r.lat, r.lng, sha(newToken('pp_')), r.conf, Date.now()).lastInsertRowid); if (heeftCode(r.type)) k.zet('borden', nieuwBord(), { device: id, naam: TYPES[r.type].label, soort: r.type }); return id; });
    });
    changed(user.org); return { ids };
  }],
  ['GET', '/api/devices/:id', 'zgesch', ({ user, id }) => {
    const d = device(user, id), g = schat(user.org, kast(user), [d]).get(d.id);
    return {
      alerts: g?.alerts.slice(0, 20) ?? all('SELECT * FROM alerts WHERE device = ? ORDER BY opened DESC LIMIT 20', d.id),
      commands: all('SELECT * FROM commands WHERE device = ? ORDER BY created DESC LIMIT 20', d.id),
      visits: zonderNamen(user, all('SELECT * FROM visits WHERE device = ? ORDER BY ts DESC LIMIT 20', d.id).map(metFoto)),
    };
  }],
  ['GET', '/api/devices/:id/series', 'zgesch', ({ user, id, query }) => {
    const d = device(user, id), [span, step] = range(query), g = schat(user.org, kast(user), [d]).get(d.id);
    if (g) return vakken(g.punten, metricOf(query.get('metric')), Date.now() - span, step);
    return all('SELECT ts / CAST(? AS INTEGER) * CAST(? AS INTEGER) ts, AVG(value) value FROM readings WHERE device = ? AND metric = ? AND ts > ? GROUP BY 1 ORDER BY 1',
      step, step, d.id, metricOf(query.get('metric')), Date.now() - span);
  }],
  ['PATCH', '/api/devices/:id', 'pas', ({ user, id, body }) => {
    const d = device(user, id);
    need(!d.source, 'Een openbare sensor kun je niet aanpassen');
    inPerk(user, { lat: num(body.lat ?? d.lat, -90, 90, 'Breedtegraad'), lng: num(body.lng ?? d.lng, -180, 180, 'Lengtegraad') });
    const code = codeOf(body.code); // een andere sensor op dezelfde plek
    unique(() => run('UPDATE devices SET key_hash = COALESCE(?, key_hash), name = ?, lat = ?, lng = ?, dev_eui = ?, config = ? WHERE id = ?', code && sha(code),
      str(body.name ?? d.name, 'een naam'), num(body.lat ?? d.lat, -90, 90, 'Breedtegraad'), num(body.lng ?? d.lng, -180, 180, 'Lengtegraad'),
      body.dev_eui === undefined ? d.dev_eui : eui(body.dev_eui), JSON.stringify(config(d.type, { ...JSON.parse(d.config), ...body.config })), d.id));
    if (body.config?.every_h !== undefined) run('UPDATE devices SET gezet = ? WHERE id = ?', Date.now(), d.id);
    changed(user.org);
    return { ok: true };
  }],
  // Een net ingelezen lijst ongedaan maken.
  ['POST', '/api/devices/terug', 'weg', ({ user, body }) => {
    const l = body.ids; need(Array.isArray(l) && l.length > 0 && l.length <= LIJST, `Stuur 1 tot ${LIJST} assets tegelijk`);
    tx(() => { for (const id of l) { const d = device(user, num(id, 1, 1e15, 'Nummer')); need(!d.source, 'Dit is een openbare sensor'); run("DELETE FROM zaken WHERE org = ? AND soort = 'borden' AND json_extract(data, '$.device') = ?", user.org, d.id); run('DELETE FROM devices WHERE id = ?', d.id); } });
    changed(user.org); return { ok: true };
  }],
  ['DELETE', '/api/devices/:id', 'weg', ({ user, id }) => {
    const d = device(user, id);
    if (d.source) run('INSERT OR IGNORE INTO project_skip VALUES(?,?)', d.project, d.source); // komt anders vanzelf terug
    run("DELETE FROM zaken WHERE org = ? AND soort = 'borden' AND json_extract(data, '$.device') = ?", user.org, d.id); run('DELETE FROM devices WHERE id = ?', d.id);
    changed(user.org);
    return { ok: true };
  }],
  ['POST', '/api/devices/:id/key', 'beheerder', ({ user, id }) => {
    const key = newToken('pp_');
    run('UPDATE devices SET key_hash = ? WHERE id = ?', sha(key), device(user, id).id);
    return { key };
  }],
  ['POST', '/api/devices/:id/visit', 'werk', async ({ user, id, body }) => {
    const vol = body.vol ?? null, kijk = body.kijk === true, d = device(user, id); need(kijk ? isVol(vol) : vol === null || isVol(vol), 'Kies hoe vol de bak was');
    const vak = body.vak ?? null; need(vak === null || vakkenVan(view(d).config.vorm).some(v => v.k === vak), 'Dit vak hoort niet meer bij het veld');
    need([body.voor, body.na].every(f => !f || isFoto(f)), 'Deze foto kan niet gebruikt worden'); const rij = run('INSERT INTO visits(device,by,ts,vol,kijk,vak,heel) VALUES(?,?,?,?,?,?,?)', d.id, user.name, Date.now(), vol, kijk ? 1 : null, vak, vak && body.heel === true ? 1 : null), foto = await zetFotos(kast(user), 'b' + rij.lastInsertRowid, body); if (foto) run('UPDATE visits SET foto = ? WHERE id = ?', foto, rij.lastInsertRowid); if (d.type !== 'bin' && !vak) run("UPDATE devices SET config = json_set(config, '$.laatst', ?) WHERE id = ?", Date.now(), d.id); if (!kijk || vol < 100) await geleegd(kast(user), d.id);
    changed(user.org);
    return { ok: true };
  }],
  ['POST', '/api/devices/:id/water', 'werk', ({ user, id, body }) => {
    const d = device(user, id);
    need(TYPES[d.type].waters, 'Dit apparaat kan geen water geven');
    need(!d.dev_eui, 'Een klep via LoRaWAN aansturen kan nog niet', 409);
    const liters = num(body.liters, 1, 500, 'Aantal liters');
    need(!get("SELECT 1 FROM commands WHERE device = ? AND status = 'queued'", d.id), 'Er staat al een opdracht klaar', 409);
    run('INSERT INTO commands(device,liters,by,created) VALUES(?,?,?,?)', d.id, liters, user.name, Date.now());
    changed(user.org);
    return { ok: true };
  }],

  ['GET', '/api/alerts', 'zmeld', ({ user }) => {
    const mag = perk(user), l = all('SELECT * FROM devices WHERE org = ?', user.org).filter(d => !mag || mag(d)), er = new Set(l.map(d => d.id)), g = schat(user.org, kast(user), l);
    return [...all('SELECT a.* FROM alerts a WHERE a.org = ? AND closed IS NOT NULL ORDER BY closed DESC LIMIT 100', user.org).filter(a => er.has(a.device) && !g.has(a.device)), ...[...g.values()].flatMap(x => x.alerts.filter(a => a.closed))].sort((a, b) => b.closed - a.closed).slice(0, 100);
  }],
  ['POST', /^\/alerts\/(\d+-(?:fill|beurt))\/ack$/, 'werk', ({ user, id }) => { device(user, id.split('-')[0]); const k = kast(user); k.zet('acks', k.id(), { alert: id, by: user.name, ts: Date.now() }); return { ok: true }; }],
  ['POST', '/api/alerts/:id/ack', 'werk', ({ user, id }) => {
    const a = get('SELECT device FROM alerts WHERE id = ? AND org = ?', Number(id), user.org); if (a) device(user, a.device);
    const r = run('UPDATE alerts SET ack_by = ?, ack_at = ? WHERE id = ? AND org = ? AND ack_by IS NULL', user.name, Date.now(), Number(id), user.org);
    need(r.changes, 'Deze melding is al opgepakt', 409);
    changed(user.org);
    return { ok: true };
  }],
  ['PUT', '/api/rules/:id', 'regels', ({ user, id, body }) => {
    const r = get('SELECT * FROM rules WHERE id = ? AND org = ?', Number(id), user.org) ?? need(false, 'Regel niet gevonden', 404);
    const m = METRICS[r.metric];
    run('UPDATE rules SET value = ?, enabled = ? WHERE id = ?', num(body.value ?? r.value, m.min, m.max, m.label), (body.enabled ?? r.enabled) ? 1 : 0, r.id);
    tx(() => reevaluate(user.org, r.type));
    changed(user.org);
    return { ok: true };
  }],

  ['PUT', '/api/org', 'stijl', ({ user, body }) => {
    const hook = !heeft(user, 'beheerder') ? get('SELECT webhook_url FROM orgs WHERE id = ?', user.org).webhook_url : body.webhook_url ? str(body.webhook_url, 'een webhook', 1000) : null;
    if (hook) { const e = checkWebhook(hook); need(!e, e); }
    run('UPDATE orgs SET name = ?, webhook_url = ? WHERE id = ?', str(body.name, 'een naam'), hook, user.org);
    changed(user.org);
    return { ok: true };
  }],
  // Beginwaarden voor nieuwe sensoren, gekozen voor het programma naar Arduino gaat.
  ['PUT', '/api/org/sensor', 'pas', ({ user, body }) => {
    const c = { ...BEGIN, ...body };
    run('UPDATE orgs SET sensor = ? WHERE id = ?', JSON.stringify({ ...afstanden(c, need), ...ritme(c, need), ...vast(c, need) }), user.org);
    changed(user.org);
    return { ok: true };
  }],
  ['POST', '/api/org/webhook-test', 'beheerder', async ({ user }) => {
    need(!limited('hook:' + user.org, 5, 60e3), 'Wacht even voor je opnieuw test', 429);
    const o = get('SELECT name, webhook_url FROM orgs WHERE id = ?', user.org);
    need(o.webhook_url, 'Sla eerst een webhook op');
    need(await postWebhook(o.webhook_url, { text: `Testbericht van MijnBOR voor ${o.name}` }), 'De webhook gaf geen goed antwoord', 502);
    return { ok: true };
  }],
  ['POST', '/api/org/token', 'beheerder', ({ user }) => {
    const token = newToken('ppo_');
    run('UPDATE orgs SET token_hash = ? WHERE id = ?', sha(token), user.org);
    changed(user.org);
    return { token };
  }],
  ['GET', '/api/export.csv', 'export', ({ user, query, res }) => {
    const p = project(user.org, query.get('project')), type = typeOf(query.get('type')), [span] = range(query);
    const rows = all(`SELECT d.name, r.metric, r.ts, r.value FROM devices d JOIN readings r ON r.device = d.id
      WHERE d.project = ?2 AND d.type = ?3 AND r.ts > ?4 AND ${HIER} ORDER BY d.name, r.metric, r.ts LIMIT 500000`, mijnIds(user), p.id, type, Date.now() - span);
    res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="mijnbor-${type}.csv"` });
    res.end('\ufeffnaam;meetwaarde;eenheid;tijd (UTC);waarde\r\n' + rows.map(r =>
      [r.name, METRICS[r.metric].label, METRICS[r.metric].unit, new Date(r.ts).toISOString(), String(r.value).replace('.', ',')].map(csv).join(';')).join('\r\n'));
  }],

  // Sensoren: eigen sleutel per apparaat, of één token per organisatie voor The Things Stack.
  ['POST', '/api/v1/measurements', null, ({ req, body, ip }) => {
    const key = req.headers['x-device-key'] ?? bearer(req);
    const d = key && get('SELECT * FROM devices WHERE key_hash = ?', sha(String(key)));
    if (!d) { need(!limited('bad:' + ip, 60, 60e3), 'Te veel verzoeken', 429); need(false, 'Onbekende apparaatsleutel', 401); }
    need(!limited('dev:' + d.id, 60, 60e3), 'Maximaal 60 berichten per minuut', 429);
    const r = ingest(d, body);
    need(!r.error, r.error, 422);
    return r;
  }],
  ['POST', '/api/v1/ttn', null, ({ req, body, ip }) => {
    const token = bearer(req), org = token && get('SELECT id FROM orgs WHERE token_hash = ?', sha(token));
    if (!org) { need(!limited('bad:' + ip, 60, 60e3), 'Te veel verzoeken', 429); need(false, 'Onbekend token', 401); }
    if (!body.uplink_message) return { ok: true, ignored: 'geen uplink' };
    const d = get('SELECT * FROM devices WHERE org = ? AND dev_eui = ?', org.id, String(body.end_device_ids?.dev_eui ?? '').toUpperCase());
    need(d, 'Geen apparaat met deze DevEUI', 404);
    need(!limited('dev:' + d.id, 60, 60e3), 'Maximaal 60 berichten per minuut', 429);
    const r = ingest(d, body.uplink_message.decoded_payload);
    need(!r.error, r.error, 422);
    return { ok: true, stored: r.stored };
  }],
];
const bearer = req => /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
