// Tickets: een gebruiker meldt een probleem met de app of stelt een vraag, het hoofdaccount antwoordt en lost het op.
const need = (goed, msg) => { if (!goed) throw new Error(msg); };
export const SOORT = { storing: 'Iets werkt niet', vraag: 'Vraag', idee: 'Idee', abonnement: 'Abonnement of rekening' };
export const STAND = { open: 'Wacht op antwoord', antwoord: 'Beantwoord', klaar: 'Opgelost' };
/** Een opgelost ticket gaat na een jaar weg. */
export const BEWAAR = 365 * 864e5;
const BERICHTEN = 100, OPEN = 20;
const kort = (v, max, wat, moet = true) => { v = String(v ?? '').trim(); need(v || !moet, `Vul ${wat} in`); need(v.length <= max, `${wat[0].toUpperCase() + wat.slice(1)} is te lang`); return v; };
const bericht = (k, v) => ({ van: k.me.hoofd ? 'bor' : 'klant', naam: k.me.name, tekst: kort(v, 2000, 'je bericht'), ts: Date.now() });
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
    need(b.status === undefined || ['open', 'klaar'].includes(b.status), 'Dit kan niet'); need(b.tekst === undefined || t.berichten.length < BERICHTEN, 'Dit gesprek is te lang geworden. Maak een nieuw ticket.');
    await k.zetTicket(t, { ...(b.tekst !== undefined && { berichten: [...t.berichten, bericht(k, b.tekst)] }), status: b.status ?? (bor ? 'antwoord' : 'open'), gelezen: !bor }, true); return { ok: true };
  }],
  ['DELETE', /^\/tickets\/(\w+)$/, 'hoofd', async (k, id) => { await k.wegTicket(id); return { ok: true }; }],
];
