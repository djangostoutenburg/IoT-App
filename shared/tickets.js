// Tickets: een gebruiker meldt een probleem met de app of stelt een vraag, het hoofdaccount antwoordt en lost het op.
import { DUUR, geldig } from './hulp.js';

const need = (goed, msg) => { if (!goed) throw new Error(msg); };
export const SOORT = { storing: 'Iets werkt niet', vraag: 'Vraag', idee: 'Idee', abonnement: 'Abonnement of rekening' };
export const STAND = { open: 'Wacht op antwoord', antwoord: 'Beantwoord', klaar: 'Opgelost' };
/** Een opgelost ticket gaat na een jaar weg. */
export const BEWAAR = 365 * 864e5;
const BERICHTEN = 100, OPEN = 20;
const kort = (v, max, wat, moet = true) => { v = String(v ?? '').trim(); need(v || !moet, `Vul ${wat} in`); need(v.length <= max, `${wat[0].toUpperCase() + wat.slice(1)} is te lang`); return v; };
const bericht = (k, v) => ({ van: k.me.hoofd ? 'bor' : 'klant', naam: k.me.name, tekst: kort(v, 2000, 'je bericht'), ts: Date.now() });
/** Een belafspraak duurt een half uur en kan tot vier weken vooruit; het hoofdaccount zet tijden open tot een half jaar vooruit. */
export const HALFUUR = 18e5;
/** Zo lang blijft de vraag om mee te kijken staan. */
const VRAAGT = 864e5;
const VOORUIT = 28 * 864e5, EERST = 36e5, TIJD = { timeZone: 'Europe/Amsterdam' };
export const tijdstip = ts => `${new Date(ts).toLocaleDateString('nl-NL', { ...TIJD, weekday: 'long', day: 'numeric', month: 'long' })} om ${klok(ts)}`;
const klok = ts => new Date(ts).toLocaleTimeString('nl-NL', { ...TIJD, hour: '2-digit', minute: '2-digit' });
const lang = 'Dit gesprek is te lang geworden. Maak een nieuw ticket.', telGoed = v => { const tel = kort(v, 30, 'je telefoonnummer'); need(/^\+?[\d\s()-]{6,30}$/.test(tel), 'Dit telefoonnummer klopt niet'); return tel; };
const mijnTicket = async (k, id) => { const t = await k.ticket(String(id ?? '')); need(t && (k.me.hoofd || t.uid === String(k.me.id)), 'Niet gevonden'); return t; };
/** Een bericht erbij, samen met wat er verandert. */
const met = (k, t, tekst, o = {}) => { need(t.berichten.length < BERICHTEN, lang); return { ...o, berichten: [...t.berichten, bericht(k, tekst)], status: k.me.hoofd ? 'antwoord' : 'open', gelezen: !k.me.hoofd }; };
const straks = t => t.bel && t.bel.ts > Date.now();
/** Ruimt op wat bij een afgerond ticket hoort: de afspraak die nog moet komen en de toegang. */
async function losmaken(k, t) { if ((k.me.hoofd ? (await k.vragen()).find(v => v.uid === t.uid) : await k.vraag(t.uid))?.ticket === t.id) await k.wegVraag(t.uid); const h = await k.hulp(t.org); if (h?.ticket === t.id) await k.wegHulp(t.org); }
const vers = l => l.sort((a, b) => b.laatst - a.laatst);

export const ticketRoutes = [
  // Het hoofdaccount ziet alles wat nog loopt, een gebruiker alleen de eigen tickets.
  ['GET', /^\/tickets$/, 'kijker', async k => vers(await k.tickets(k.me.hoofd ? { klaar: false } : { uid: String(k.me.id) }))],
  ['GET', /^\/tickets\/klaar$/, 'hoofd', async k => { const alle = await k.tickets({ klaar: true }), oud = alle.filter(t => t.laatst < Date.now() - BEWAAR); await Promise.all(oud.map(t => k.wegTicket(t.id))); return vers(alle.filter(t => !oud.includes(t))); }],
  ['POST', /^\/tickets$/, 'ticket', async (k, _, b) => {
    need(Object.hasOwn(SOORT, b.soort ?? ''), 'Kies waar het over gaat'); const tel = kort(b.tel, 30, 'je telefoonnummer', false); need(!tel || /^\+?[\d\s()-]{6,30}$/.test(tel), 'Dit telefoonnummer klopt niet');
    const o = { soort: b.soort, titel: kort(b.titel, 120, 'een onderwerp'), tel, toestel: kort(b.toestel, 200, 'je toestel', false), berichten: [bericht(k, b.tekst)] };
    need((await k.tickets({ uid: String(k.me.id) })).filter(t => t.status !== 'klaar').length < OPEN, `Je hebt al ${OPEN} open tickets. Reageer in een bestaand ticket.`);
    await k.maakTicket({ ...o, uid: String(k.me.id), org: k.me.org, orgnaam: (await k.org(k.me.org)).name, naam: k.me.name, email: k.me.email, status: 'open', gelezen: true }); return { ok: true };
  }],
  /** Reageren (tekst), oplossen of weer openen (status), of alleen laten weten dat het antwoord gelezen is. */
  ['PATCH', /^\/tickets\/(\w+)$/, 'kijker', async (k, id, b) => {
    const t = await k.ticket(id), bor = !!k.me.hoofd; need(t && (bor || t.uid === String(k.me.id)), 'Niet gevonden');
    if (b.tekst === undefined && b.status === undefined) { if (!bor && !t.gelezen) await k.zetTicket(t, { gelezen: true }); return { ok: true }; }
    need(b.status === undefined || ['open', 'klaar'].includes(b.status), 'Dit kan niet'); need(b.tekst === undefined || t.berichten.length < BERICHTEN, lang);
    if (b.status === 'klaar') await losmaken(k, t); const vrij = b.status === 'klaar' && straks(t);
    await (vrij ? k.boek : k.zetTicket)(t, { ...(b.tekst !== undefined && { berichten: [...t.berichten, bericht(k, b.tekst)] }), status: b.status ?? (bor ? 'antwoord' : 'open'), gelezen: !bor, ...(vrij && { bel: null }) }, vrij ? { oud: t.bel.ts } : true); return { ok: true };
  }],
  ['DELETE', /^\/tickets\/(\w+)$/, 'hoofd', async (k, id) => { const t = await k.ticket(id); if (t) { await losmaken(k, t); if (straks(t)) await k.boek(t, { bel: null }, { oud: t.bel.ts }); } await k.wegTicket(id); return { ok: true }; }],

  // De agenda: het hoofdaccount zet tijden open, een klant ziet alleen welke vrij zijn.
  ['GET', /^\/agenda$/, 'kijker', async k => { const nu = Date.now(), l = (await k.momenten(!k.me.hoofd)).sort((a, b) => a.ts - b.ts); if (k.me.hoofd) return l.filter(m => m.ts > nu - 14 * 864e5); return l.filter(m => !m.uid && m.ts > nu + EERST && m.ts < nu + VOORUIT).map(m => ({ ts: m.ts })); }],
  ['PUT', /^\/agenda$/, 'hoofd', async (k, _, b) => {
    const nu = Date.now(), lijst = v => { need(v === undefined || Array.isArray(v) && v.length <= 200, 'Dit zijn te veel tijden tegelijk'); return [...new Set(v ?? [])]; }, aan = lijst(b.aan), uit = lijst(b.uit); need([...aan, ...uit].every(t => Number.isInteger(t) && t % HALFUUR === 0), 'Deze tijd klopt niet'); need(aan.every(t => t > nu && t < nu + 183 * 864e5), 'Kies een tijd in de komende maanden');
    const er = new Map((await k.momenten(false)).map(m => [m.ts, m])); need(!uit.some(t => er.get(t)?.uid), 'Op deze tijd staat een afspraak. Zeg die eerst af bij het ticket.');
    await k.zetMomenten(aan.filter(t => !er.has(t)), [...uit.filter(t => er.has(t)), ...[...er.values()].filter(m => m.ts < nu - 14 * 864e5).map(m => m.ts).slice(0, 200)]); return { ok: true };
  }],
  ['POST', /^\/tickets\/(\w+)\/bel$/, 'kijker', async (k, id, b) => {
    const t = await mijnTicket(k, id), nu = Date.now(), tel = telGoed(b.tel), ts = Number(b.ts); need(t.status !== 'klaar', 'Dit ticket is al opgelost'); need(Number.isInteger(ts) && ts > nu, 'Kies een tijd'); need(t.bel?.ts !== ts, 'De afspraak staat al op deze tijd');
    need((await k.momenten(!k.me.hoofd)).some(m => m.ts === ts && !m.uid), 'Deze tijd is net bezet. Kies een andere.');
    await k.boek(t, met(k, t, `${straks(t) ? 'Belafspraak verzet naar' : 'Belafspraak op'} ${tijdstip(ts)}. We bellen ${tel}.`, { bel: { ts, tel } }), { oud: straks(t) ? t.bel.ts : null, nieuw: ts }); return { ok: true };
  }],
  ['DELETE', /^\/tickets\/(\w+)\/bel$/, 'kijker', async (k, id) => { const t = await mijnTicket(k, id); need(straks(t), 'Er staat geen afspraak'); await k.boek(t, met(k, t, `De belafspraak van ${tijdstip(t.bel.ts)} gaat niet door.`, { bel: null }), { oud: t.bel.ts }); return { ok: true }; }],

  // Meekijken: het hoofdaccount vraagt het aan, de klant accepteert of weigert. Stoppen kan altijd en meteen, door allebei.
  ['GET', /^\/hulp$/, 'hoofd', async k => ({ open: (await k.hulpen()).filter(h => geldig(h)), gevraagd: (await k.vragen()).filter(v => geldig(v)) })],
  ['POST', /^\/tickets\/(\w+)\/hulp$/, 'hoofd', async (k, id, b) => {
    const t = await mijnTicket(k, id), duur = Number(b.duur), doen = b.doen === true; need(t.status !== 'klaar', 'Dit ticket is al opgelost'); need(DUUR.includes(duur), 'Kies hoe lang'); need(t.uid !== String(k.me.id), 'Dit is je eigen ticket');
    const h = await k.hulp(t.org); need(!geldig(h), 'Je mag al meekijken bij dit bedrijf. Stop dat eerst.');
    await k.zetTicket(t, met(k, t, `Mag ik ${duur < 60 ? `${duur} minuten` : duur === 60 ? 'een uur' : `${duur / 60} uur`} ${doen ? 'meekijken en helpen' : 'meekijken'} in je account? Open de app om te accepteren of te weigeren.`), true); await k.zetVraag(t, { uid: t.uid, ticket: t.id, naam: k.me.name, doen, duur, tot: Date.now() + VRAAGT }); return { ok: true };
  }],
  /** Het hoofdaccount trekt de vraag in of stopt het meekijken. */
  ['DELETE', /^\/tickets\/(\w+)\/hulp$/, 'hoofd', async (k, id) => { await losmaken(k, await mijnTicket(k, id)); return { ok: true }; }],
  /** De klant accepteert. Minder toestaan dan gevraagd mag, meer niet. */
  ['PUT', /^\/hulp$/, 'kijker', async (k, _, b) => {
    const v = !k.me.hoofd && await k.vraag(String(k.me.id)); need(geldig(v), 'BOR-IoT heeft niet gevraagd om mee te kijken'); const t = await mijnTicket(k, v.ticket); need(t.status !== 'klaar', 'Dit ticket is al opgelost');
    const er = await k.hulp(k.me.org); need(!geldig(er) || er.uid === v.uid, 'BOR-IoT kijkt al mee bij een collega. Wacht tot dat is gestopt.');
    const h = { uid: v.uid, naam: k.me.name, ticket: t.id, doen: v.doen && b.doen === true, tot: Date.now() + v.duur * 6e4 }; await k.zetHulp(k.me.org, h); await k.zetTicket(t, met(k, t, `Akkoord. BOR-IoT mag tot ${klok(h.tot)} ${h.doen ? 'meekijken en helpen' : 'alleen meekijken'}.`), true); return { ok: true };
  }],
  ['POST', /^\/hulp\/nee$/, 'kijker', async k => { const v = await k.vraag(String(k.me.id)); if (!v) return { ok: true }; await k.wegVraag(v.uid); const t = await k.ticket(v.ticket); if (t) await k.zetTicket(t, met(k, t, 'Liever niet meekijken in mijn account.'), true); return { ok: true }; }],
  ['DELETE', /^\/hulp$/, 'kijker', async (k, _, b) => { const h = await k.hulp(k.me.org); if (!h) return { ok: true }; need(h.uid === String(k.me.id) || k.me.role === 'beheerder', 'Dit kan alleen wie de toegang gaf, of een beheerder'); await k.wegHulp(k.me.org); return { ok: true }; }],
];
