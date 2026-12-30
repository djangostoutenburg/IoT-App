// Gebruikers, rollen en bedrijven. Eén uitwerking voor Firebase, de eigen server en de proefversie; k is de opslag.
import { pushRoutes } from './pushkeus.js';
import { factuurRoutes, klantVan, vooruit } from './factuur.js';
import { dagVan } from './plan.js';
import { gebiedRoutes, uitGebieden } from './gebied.js';
import { abonnementVan, contractVan, limiet, vol, PLANS } from './abonnement.js';
import { BEWAAR, opvolging } from './interesse.js';
import { offerteRoutes } from './offerte.js';
import { ticketRoutes } from './tickets.js';
import { mailRoutes } from './mail.js';
import { gebruikRoutes } from './gebruik.js';
import { TARIEF, tariefVan } from './prijs.js';
import { ROLLEN_MAX, alleRollen, heeft, rechtenVan, schoon } from './rechten.js';

const need = (goed, msg) => { if (!goed) throw new Error(msg); };
const naam = (v, wat = 'een naam', max = 120) => { v = String(v ?? '').trim(); need(v, `Vul ${wat} in`); need(v.length <= max, 'Deze naam is te lang'); return v; };
const mail = v => { v = String(v ?? '').trim(); need(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 200, 'Dit e-mailadres klopt niet'); return v; };
const rolIn = (org, role) => { need(alleRollen(org.rollen).some(r => r.id === role), 'Kies een rol'); return role; };
const magRollen = org => need(!org.zonder?.includes('rollen'), 'Rollen aanpassen zit niet in jullie abonnement');
const toon = ({ id, name, email, role, uit, hoofd }) => ({ id, name, email, role, uit: !!uit, hoofd: !!hoofd });
/** De gebruiker waar het om gaat: een collega, of voor het hoofdaccount iemand van elk bedrijf. */
async function doel(k, id) {
  const u = await k.user(id); need(u && (String(u.org) === String(k.me.org) || k.me.hoofd), 'Niet gevonden');
  need(!u.hoofd || String(u.id) === String(k.me.id), 'Het hoofdaccount kun je niet aanpassen'); return u;
}
const rolnaam = (l, v, id) => { const n = naam(v, 'een naam voor de rol', 40); need(!l.some(r => r.id !== id && r.naam.toLowerCase() === n.toLowerCase()), 'Er is al een rol met deze naam'); return n; };

const contractMet = (b, oud) => { const c = contractVan(b); return { ...c, factuur: klantVan(b.factuur, c, oud?.factuur) }; };
const tariefNu = async k => { const t = await k.tarief(); return t ? tariefVan(t) : TARIEF; };

export const teamRoutes = [
  ...offerteRoutes(tariefNu),
  ...factuurRoutes, ...pushRoutes, ...gebruikRoutes,
  ...ticketRoutes,
  ...mailRoutes,
  ...gebiedRoutes,
  ['GET', /^\/users$/, 'beheerder|ronde', async k => { const l = (await k.users(k.me.org)).map(toon); return heeft(k.me, 'beheerder') ? l : l.filter(u => !u.uit).map(({ id, name, role }) => ({ id, name, role })); }],
  ['POST', /^\/users$/, 'beheerder', async (k, _, b) => {
    const org = b.org && k.me.hoofd ? await k.org(b.org) : await k.org(k.me.org); need(org, 'Niet gevonden');
    need((await k.users(org.id)).length < limiet(org).users, vol(org, 'users')); const role = rolIn(org, b.role); return k.maakUser(org, { name: naam(b.name), email: mail(b.email), role, rechten: rechtenVan(role, org.rollen) });
  }],
  ['PATCH', /^\/users\/(\w+)$/, 'beheerder', async (k, id, b) => {
    const u = await doel(k, id), org = await k.org(u.org), zelf = String(u.id) === String(k.me.id), role = b.role === undefined ? u.role : rolIn(org, b.role), uit = b.uit === undefined ? !!u.uit : b.uit === true;
    need(!zelf || role === u.role && !uit, 'Je kunt je eigen rol niet aanpassen of jezelf uitzetten. Vraag dat een andere beheerder.');
    await k.zetUser(u, { name: naam(b.name ?? u.name), ...(!zelf && { role, uit, rechten: rechtenVan(role, org.rollen) }) }); if (role === 'beheerder' && String(u.org) === String(k.me.org)) await uitGebieden(k, u.id); return { ok: true };
  }],
  ['POST', /^\/users\/(\w+)\/reset$/, 'beheerder', async (k, id) => { const u = await doel(k, id); need(String(u.id) !== String(k.me.id), 'Je eigen wachtwoord wijzig je bij Instellingen'); return k.reset(u); }],
  ['DELETE', /^\/users\/(\w+)$/, 'beheerder', async (k, id) => { const u = await doel(k, id); need(String(u.id) !== String(k.me.id), 'Je kunt jezelf niet verwijderen'); if (String(u.org) === String(k.me.org)) await uitGebieden(k, u.id); await k.wegUser(u); return { ok: true }; }],

  ['POST', /^\/rollen$/, 'beheerder', async (k, _, b) => {
    const org = await k.org(k.me.org), l = alleRollen(org.rollen); magRollen(org); need(l.length < ROLLEN_MAX, `Je kunt ${ROLLEN_MAX} rollen hebben`);
    const id = 'r' + Date.now().toString(36); await k.zetRollen(org, { ...org.rollen, [id]: { naam: rolnaam(l, b.naam), rechten: schoon(b.rechten), v: 3 } }, []); return { id };
  }],
  ['PUT', /^\/rollen\/(\w+)$/, 'beheerder', async (k, id, b) => {
    const org = await k.org(k.me.org), l = alleRollen(org.rollen), r = l.find(y => y.id === id); magRollen(org); need(r, 'Niet gevonden'); need(id !== 'beheerder', 'Een beheerder mag altijd alles');
    const rechten = schoon(b.rechten); await k.zetRollen(org, { ...org.rollen, [id]: { ...(r.eigen && { naam: rolnaam(l, b.naam, id) }), rechten, v: 3 } }, (await k.users(org.id)).filter(u => u.role === id), rechten); return { ok: true };
  }],
  ['DELETE', /^\/rollen\/(\w+)$/, 'beheerder', async (k, id) => {
    const org = await k.org(k.me.org), r = alleRollen(org.rollen).find(y => y.id === id); need(r?.eigen, 'Deze rol kun je niet verwijderen');
    const n = (await k.users(org.id)).filter(u => u.role === id).length; need(!n, `Geef eerst ${n === 1 ? 'de gebruiker' : `de ${n} gebruikers`} met deze rol een andere rol`);
    const { [id]: _, ...rest } = org.rollen; await k.zetRollen(org, rest, []); return { ok: true };
  }],

  ['GET', /^\/bedrijven$/, 'hoofd', async k => {
    const [orgs, users, contracten, wensen] = await Promise.all([k.orgs(), k.users(null), k.contracten(), k.wensen()]);
    return orgs.map(o => ({ id: o.id, name: o.name, ...abonnementVan({}, o), contract: contracten[o.id] ?? null, wens: wensen[o.id] ?? null, dicht: !!o.dicht, eigen: String(o.id) === String(k.me.org), rollen: alleRollen(o.rollen).map(({ id, naam }) => ({ id, naam })), users: users.filter(u => String(u.org) === String(o.id)).map(toon) })).sort((a, b) => b.eigen - a.eigen || !!b.wens - !!a.wens || a.name.localeCompare(b.name, 'nl'));
  }],
  ['POST', /^\/bedrijven$/, 'hoofd', async (k, _, b) => {
    const o = { name: naam(b.name, 'de naam van het bedrijf'), ...abonnementVan(b) }, c = contractMet(b.contract ?? {}), r = await k.maakOrg(o, { name: naam(b.persoon, 'de naam van de beheerder'), email: mail(b.email) });
    if (c.prijs !== null || c.kenmerk || c.factuur) await k.zetContract(r.id, c); return r;
  }],
  ['PATCH', /^\/bedrijven\/(\w+)$/, 'hoofd', async (k, id, b) => {
    const o = await k.org(id); need(o, 'Niet gevonden'); const dicht = b.dicht === undefined ? !!o.dicht : b.dicht === true; need(!dicht || String(o.id) !== String(k.me.org), 'Je eigen organisatie kun je niet blokkeren');
    const a = abonnementVan(b, o), c = b.contract === undefined ? null : contractMet(b.contract, await k.contract(id)); need(!a.tot || String(o.id) !== String(k.me.org), 'Je eigen organisatie heeft geen einddatum');
    // Blokkeren en de einddatum staan ook bij elke gebruiker, zodat de database ze zelf kan controleren.
    await k.zetOrg(o, { name: naam(b.name ?? o.name, 'de naam van het bedrijf'), ...a, dicht }, dicht !== !!o.dicht || a.tot !== (o.tot ?? 0) ? await k.users(o.id) : []);
    if (c) await k.zetContract(o.id, c.factuur && o.dicht && !dicht ? { ...c, factuur: vooruit(c.factuur, c.per, dagVan(Date.now())) } : c); return { ok: true };
  }],
  ['DELETE', /^\/bedrijven\/(\w+)\/wens$/, 'hoofd', async (k, id) => { await k.zetWens(id, null); return { ok: true }; }],
  ['GET', /^\/tarief$/, 'hoofd', async k => { const t = await k.tarief(); return { tarief: t ? tariefVan(t) : TARIEF, eigen: !!t }; }],
  ['PUT', /^\/tarief$/, 'hoofd', async (k, _, b) => { await k.zetTarief(tariefVan(b)); return { ok: true }; }],
  // Aanvragen vanaf het inlogscherm. Wat ouder is dan een jaar, gaat weg.
  ['GET', /^\/interesse$/, 'hoofd', async k => { const alle = await k.interesse(), oud = alle.filter(a => a.ts < Date.now() - BEWAAR); await Promise.all(oud.map(a => k.wegInteresse(a.id))); return alle.filter(a => !oud.includes(a)).sort((a, b) => b.ts - a.ts); }],
  ['PATCH', /^\/interesse\/(\w+)$/, 'hoofd', async (k, id, b) => { await k.zetInteresse(id, opvolging(b)); return { ok: true }; }],
  ['DELETE', /^\/interesse\/(\w+)$/, 'hoofd', async (k, id) => { await k.wegInteresse(id); return { ok: true }; }],

  // Voor de beheerder van een bedrijf.
  ['GET', /^\/abonnement$/, 'beheerder', async k => { const o = await k.org(k.me.org); return { ...abonnementVan({}, o), limiet: limiet(o), users: (await k.users(o.id)).length, contract: await k.contract(o.id), wens: await k.wens(o.id) }; }],
  ['POST', /^\/abonnement\/wens$/, 'beheerder', async (k, _, b) => {
    need(Object.hasOwn(PLANS, b.plan ?? ''), 'Kies een abonnement'); const tekst = String(b.tekst ?? '').trim(); need(tekst.length <= 300, 'Je bericht is te lang');
    await k.zetWens(k.me.org, { plan: b.plan, tekst, by: k.me.name, ts: Date.now() }); return { ok: true };
  }],
  ['DELETE', /^\/abonnement\/wens$/, 'beheerder', async k => { await k.zetWens(k.me.org, null); return { ok: true }; }],
];
export async function teamRoute(k, method, pad, body) {
  for (const [m, re, recht, fn] of teamRoutes) { const x = m === method && re.exec(pad); if (!x) continue; need(heeft(k.me, recht), 'Hiervoor heb je geen rechten'); return { uit: await fn(k, x[1], body ?? {}) }; }
  return null;
}
