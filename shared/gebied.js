// Gebieden: wie aan een gebied is gekoppeld, ziet en beheert alleen de assets die daarbinnen liggen. Een gebied bestaat uit wijken, buurten, gemeentes of zelf getekende vlakken.
// { id, naam, kleur, delen: [{ naam, code, vorm }], leden: [gebruiker] }. Wie in geen enkel gebied staat, werkt overal. Een beheerder ook.
import { binnenRing, isVlak, leesVorm } from './vorm.js';

export const KLEUREN = ['#14803a', '#1668b8', '#c2410c', '#7c3aed', '#be185d', '#0f766e', '#a16207', '#475569'];
export const GEBIEDEN_MAX = 100, DELEN_MAX = 150, GROOT = 4e5;
const need = (goed, msg) => { if (!goed) throw new Error(msg); }, tel = (n, een, meer) => `${n} ${n === 1 ? een : meer}`;

const gelezen = new Map();
/** De vlakken van een vorm, met hun kader. Eén keer uitgerekend per vorm. */
function vlakken(v) {
  let l = gelezen.get(v); if (l) return l;
  l = (leesVorm(v, GROOT) ?? []).filter(d => d.soort === 'V').map(({ ringen }) => { let a = 90, b = 180, c = -90, e = -180; for (const [y, x] of ringen[0]) { a = Math.min(a, y); c = Math.max(c, y); b = Math.min(b, x); e = Math.max(e, x); } return { ringen, a, b, c, e }; });
  if (gelezen.size > 2000) gelezen.clear(); gelezen.set(v, l); return l;
}
/** Ligt deze plek { lat, lng } in dit gebied? Een gat in een vlak telt niet mee. */
export const inVlak = (vorm, p) => vlakken(vorm).some(v => p.lat >= v.a && p.lat <= v.c && p.lng >= v.b && p.lng <= v.e && v.ringen.reduce((in_, r) => binnenRing(r, [p.lat, p.lng]) ? !in_ : in_, false));
export const inGebieden = (gebieden, p) => gebieden.some(g => g.delen.some(d => inVlak(d.vorm, p)));

export const gebiedenVan = (uid, gebieden) => (gebieden ?? []).filter(g => g.leden.includes(String(uid)));
let laatste = null;
/** De grens van deze gebruiker: null als iemand overal werkt, anders een functie die van een plek zegt of hij erbinnen ligt. */
export function perkVan(uid, gebieden) {
  const mijn = gebiedenVan(uid, gebieden); if (!mijn.length) return null;
  const k = mijn.map(g => g.id + g.delen.map(d => d.vorm).join()).join('|'); if (laatste?.k === k) return laatste.f;
  const weet = new Map(), f = p => { const s = p.lat + ',' + p.lng; let v = weet.get(s); if (v === undefined) { if (weet.size > 60000) weet.clear(); weet.set(s, v = inGebieden(mijn, p)); } return v; };
  laatste = { k, f }; return f;
}
export const BUITEN = 'Deze plek ligt buiten je gebied';
/** Werk geven aan iemand met een gebied kan alleen voor assets die daarbinnen liggen. */
export function magGeven(k, voor, naam, assets) {
  if (!voor) return; const l = k.open('gebieden'), perk = perkVan(voor, l); if (!perk) return; const n = assets.filter(d => !perk(d)).length;
  need(!n, `${naam || 'Deze collega'} werkt alleen in ${gebiedenVan(voor, l).map(g => g.naam).join(' en ')}. ${n === 1 ? '1 asset ligt' : `${n} assets liggen`} daarbuiten.`);
}
/** Haalt uit de toestand wat buiten het gebied van deze gebruiker ligt. */
export function binnen(s) {
  const perk = perkVan(s.me.id, s.gebieden); if (!perk) return s;
  const devices = s.devices.filter(perk), ids = new Set(devices.map(d => d.id)), er = x => ids.has(x.device), mijn = x => String(x.voor) === String(s.me.id);
  return { ...s, gebieden: gebiedenVan(s.me.id, s.gebieden), devices, alerts: s.alerts.filter(er), visits: s.visits.filter(er), problemen: s.problemen.filter(p => p.device ? er(p) : perk(p)), borden: Object.fromEntries(Object.entries(s.borden).filter(([id]) => ids.has(Number(id)))),
    klussen: s.klussen.filter(k => k.device == null ? !k.titel || !k.voor || mijn(k) : er(k)), ritten: s.ritten.map(r => ({ ...r, stops: r.stops.filter(id => ids.has(id)) })).filter(r => r.stops.length),
    veegroutes: (s.veegroutes ?? []).filter(r => mijn(r) || perk(r)) };
}

/* ---------- vakjes voor de database ---------- */
// Firestore kan niet rekenen met vlakken. Daarom krijgt elke gebruiker met een gebied een lijst vakjes die het gebied raken; firestore.rules kijkt of een asset in zo'n vakje ligt.
const FIJN = [2000, 1000, 500, 200, 100, 50, 20, 10, 5, 1], VAKJES = 800;
export const vakje = (p, maat) => `${Math.floor(p.lat * maat)}_${Math.floor(p.lng * maat)}`;
function raakt(vormen, maat, max) {
  const uit = new Set();
  for (const v of vormen) for (const { ringen, a, b, c, e } of vlakken(v)) {
    if ((c - a) * maat * (e - b) * maat > max * 40) return null;
    for (const r of ringen) r.forEach(([ay, ax], i) => { // de rand: elk vakje waar een lijnstuk door loopt
      const [by, bx] = r[(i + 1) % r.length], p = [ay * maat, ax * maat], q = [by * maat, bx * maat], t = [0, 1];
      for (const j of [0, 1]) { const d = q[j] - p[j]; if (d) for (let n = Math.ceil(Math.min(p[j], q[j])); n <= Math.max(p[j], q[j]); n++) t.push((n - p[j]) / d); }
      t.sort((g, h) => g - h); for (let n = 1; n < t.length; n++) { const m = (t[n - 1] + t[n]) / 2; uit.add(`${Math.floor(p[0] + (q[0] - p[0]) * m)}_${Math.floor(p[1] + (q[1] - p[1]) * m)}`); }
      uit.add(vakje({ lat: ay, lng: ax }, maat));
    });
    if (uit.size > max) return null;
    for (let y = Math.floor(a * maat); y <= c * maat; y++) for (let x = Math.floor(b * maat); x <= e * maat; x++) if (!uit.has(`${y}_${x}`) && inVlak(v, { lat: (y + .5) / maat, lng: (x + .5) / maat })) uit.add(`${y}_${x}`);
    if (uit.size > max) return null;
  }
  return [...uit];
}
/** { maat, cel } voor bij de gebruiker, of null als iemand overal werkt. */
export function vakjesVan(uid, gebieden) {
  const l = gebiedenVan(uid, gebieden); if (!l.length) return null; const vormen = l.flatMap(g => g.delen.map(d => d.vorm));
  for (const maat of FIJN) { const cel = raakt(vormen, maat, VAKJES); if (cel) return { maat, cel }; }
  throw new Error('Dit gebied is te groot');
}

/* ---------- bewaren: k is de opslag uit shared/team.js ---------- */
function gebiedIn(b, l, id) {
  const naam = String(b.naam ?? '').trim(); need(naam, 'Geef het gebied een naam'); need(naam.length <= 80, 'Deze naam is te lang'); need(!l.some(g => String(g.id) !== String(id) && g.naam.toLowerCase() === naam.toLowerCase()), 'Er is al een gebied met deze naam');
  need(KLEUREN.includes(b.kleur), 'Kies een kleur'); need(Array.isArray(b.delen) && b.delen.length, 'Kleur eerst een wijk of teken een vlak'); need(b.delen.length <= DELEN_MAX, `Een gebied kan uit ${DELEN_MAX} delen bestaan`);
  const delen = b.delen.map(d => { need(isVlak(d?.vorm, GROOT), 'Een van de vlakken klopt niet'); return { naam: String(d.naam ?? '').trim().slice(0, 80) || 'Eigen vlak', code: /^[A-Z]{2}[0-9A-Z]{4,8}$/.test(d.code ?? '') ? d.code : '', vorm: d.vorm }; });
  need(delen.reduce((s, d) => s + d.vorm.length, 0) <= GROOT, 'Dit gebied is te groot. Kies hele wijken of een gemeente in plaats van veel kleine delen'); return { naam, kleur: b.kleur, delen };
}
/** Alleen collega's die geen beheerder zijn: een beheerder werkt altijd overal. */
async function ledenIn(k, l) { const u = new Map((await k.users(k.me.org)).map(y => [String(y.id), y])), uit = [...new Set((l ?? []).map(String))].filter(id => u.has(id)); need(uit.every(id => u.get(id).role !== 'beheerder'), 'Een beheerder werkt altijd in alle gebieden'); return uit; }
/** Schrijft de gebieden en zet bij iedereen voor wie iets verandert de vakjes goed. nieuw: [[id, gebied of null]] */
async function schrijf(k, oud, nieuw, wie) {
  const na = [...oud.filter(g => !nieuw.some(([id]) => String(id) === String(g.id))), ...nieuw.filter(([, g]) => g).map(([id, g]) => ({ ...g, id }))]; await k.zetGebieden(nieuw, [...new Set(wie)].map(uid => [uid, vakjesVan(uid, na)]));
}
export async function uitGebieden(k, uid) { const l = await k.gebieden(), mijn = gebiedenVan(uid, l); if (mijn.length) await schrijf(k, l, mijn.map(({ id, ...g }) => [id, { ...g, leden: g.leden.filter(y => y !== String(uid)) }]), []); }

export const gebiedRoutes = [
  ['POST', /^\/gebieden$/, 'beheerder', async (k, _, b) => { const l = await k.gebieden(); need(l.length < GEBIEDEN_MAX, `Je kunt ${GEBIEDEN_MAX} gebieden hebben`); const id = k.nieuwId(), g = { ...gebiedIn(b, l), leden: await ledenIn(k, b.leden) }; await schrijf(k, l, [[id, g]], g.leden); return { id }; }],
  ['PUT', /^\/gebieden\/(\d+)$/, 'beheerder', async (k, id, b) => {
    const l = await k.gebieden(), oud = l.find(g => String(g.id) === id); need(oud, 'Dit gebied bestaat niet meer'); const g = { ...gebiedIn(b, l, id), leden: await ledenIn(k, b.leden) }; await schrijf(k, l, [[oud.id, g]], [...new Set([...oud.leden, ...g.leden])]); return { ok: true };
  }],
  // Eerst losmaken: anders zou iemand door het verwijderen ineens overal bij kunnen.
  ['DELETE', /^\/gebieden\/(\d+)$/, 'beheerder', async (k, id) => { const l = await k.gebieden(), g = l.find(y => String(y.id) === id); need(g, 'Dit gebied bestaat niet meer'); const er = await k.users(k.me.org), n = g.leden.filter(u => er.some(y => String(y.id) === u)).length; need(!n, `Haal eerst ${n === 1 ? 'de medewerker' : `de ${n} medewerkers`} uit dit gebied. Zonder gebied kan iemand overal bij.`); await schrijf(k, l, [[g.id, null]], []); return { ok: true }; }],
  ['PUT', /^\/users\/(\w+)\/gebieden$/, 'beheerder', async (k, uid, b) => {
    const [u] = await ledenIn(k, [uid]), l = await k.gebieden(), wil = new Set((b.gebieden ?? []).map(String)); need(u, 'Niet gevonden');
    const anders = l.filter(g => g.leden.includes(u) !== wil.has(String(g.id))).map(({ id, ...g }) => [id, { ...g, leden: wil.has(String(id)) ? [...g.leden, u] : g.leden.filter(y => y !== u) }]); if (anders.length) await schrijf(k, l, anders, [u]); return { ok: true };
  }],
];
