// Tickets: hulp vragen aan BOR-IoT. Een gebruiker ziet de eigen tickets, het hoofdaccount die van alle klanten.
import { $, html, icon, put, renew, toast } from './ui.js';
import { SOORT, STAND, tijdstip } from './shared/tickets.js';
import { DUUR } from './shared/hulp.js';
import { agenda, blaadje, inAgenda, kiesTijd, klok } from './agenda.js';

const wanneer = ts => new Date(ts).toLocaleString('nl-NL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
/** Op welk toestel iemand werkt, zodat een probleem sneller te vinden is. */
function toestel() {
  const u = navigator.userAgent, wat = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : 'Computer';
  const met = /Edg\//.test(u) ? 'Edge' : /Firefox|FxiOS/.test(u) ? 'Firefox' : /Chrome|CriOS/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : 'andere browser'; return `${wat}, ${met}, scherm ${innerWidth} × ${innerHeight}`;
}

export function tickets(x) {
  let l = [], klaar = null, filter = 'open', zoek = '', open = null, geladen = false, vorig = null, hulpen = [], gevraagd = [], volgt = null; // volgt: het ticket waarvoor een verzoek loopt; het scherm gaat mee als het van lijst verandert
  const dlg = $('#dialog'), mag = () => x.S && !x.S.me.hulp && (!x.PRE || x.PRE.vrij), baas = () => !!x.S.me.hoofd, vind = e => [...l, ...klaar ?? []].find(t => t.id === e.dataset.id);
  const week = agenda(x, id => [...l, ...klaar ?? []].find(t => t.id === id)), hulpBij = t => (baas() ? hulpen : [x.S.hulp]).find(h => h && h.ticket === t.id && h.tot > Date.now());
  /** De belafspraak en het meekijken, als kaartjes boven het gesprek. */
  function extra(t) {
    const h = hulpBij(t), v = (baas() ? gevraagd : [x.S.hulpvraag]).find(y => y && y.ticket === t.id && y.tot > Date.now()), bel = t.bel?.ts + 18e5 > Date.now() && t.bel, mijn = !baas() && x.S.hulp?.uid === t.uid;
    return html`${bel && html`<div class="tstrook">${blaadje(bel.ts)}<div><b>${tijdstip(bel.ts)}</b><small>${baas() ? 'Je belt' : 'We bellen'} ${bel.tel}</small></div><p>${baas() && html`<a class="btn" href="tel:${bel.tel.replace(/[^\d+]/g, '')}">${icon('bel', 18)}Bel</a>`}<button type="button" class="btn quiet" data-act="tics" data-id="${t.id}">Zet in agenda</button>${bel.ts > Date.now() && html`<button type="button" class="btn quiet" data-act="tbel" data-id="${t.id}">Verzet</button><button type="button" class="btn quiet" data-act="tbelaf" data-sure data-id="${t.id}">Zeg af</button>`}</p></div>`}
      ${h && html`<div class="tstrook kijk"><span class="oog">${icon('eye', 26)}</span><div><b>${baas() ? `${h.naam} laat je ${h.doen ? 'meehelpen' : 'meekijken'}` : `BOR-IoT mag ${h.doen ? 'meekijken en helpen' : 'alleen meekijken'}`}</b><small>Tot ${klok(h.tot)}, daarna stopt het vanzelf</small></div><p>${baas() && html`<button type="button" class="btn" data-act="tin" data-org="${h.org}">${icon('eye', 18)}Open account</button><button type="button" class="btn quiet" data-act="tstop" data-id="${t.id}">Stop</button>`}${mijn && html`<button type="button" class="btn quiet" data-act="hulpstop">Stop nu</button>`}</p></div>`}
      ${v && !h && html`<div class="tstrook"><span class="oog licht">${icon('eye', 26)}</span><div><b>${baas() ? `Wacht op akkoord van ${t.naam}` : `BOR-IoT wil ${v.doen ? 'meekijken en helpen' : 'meekijken'}`}</b><small>${v.doen ? 'Kijken en helpen' : 'Alleen kijken'}, ${duur(v.duur)}</small></div><p>${baas() ? html`<button type="button" class="btn quiet" data-act="tstop" data-id="${t.id}">Trek in</button>` : html`<button type="button" class="btn" data-act="hulpbekijk">Bekijk verzoek</button>`}</p></div>`}
      ${t.status !== 'klaar' && html`<div class="acts tdoe">${!bel && html`<button type="button" class="btn quiet" data-act="tbel" data-id="${t.id}">${icon('calendar', 18)}Plan belafspraak</button>`}${!h && !v && baas() && html`<button type="button" class="btn quiet" data-act="tvraagin" data-id="${t.id}">${icon('eye', 18)}Vraag om mee te kijken</button>`}</div>`}
      ${t.log?.length > 0 && html`<details class="tlog"><summary>Wat BOR-IoT in ${baas() ? 'dit' : 'je'} account deed (${t.log.length})</summary><ol>${[...t.log].reverse().map(r => html`<li><time>${wanneer(r.ts)}</time>${r.wat}</li>`)}</ol></details>`}`;
  }
  /** Het hoofdaccount vraagt of het mag meekijken: hoe lang, en alleen kijken of ook helpen. */
  function vraag(t) {
    put(dlg, html`<header><h2>Vraag om mee te kijken</h2><button type="button" class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header><form data-form="tvraag" data-id="${t.id}" class="vraagaan"><p>${t.naam} krijgt dit in beeld en moet het eerst accepteren.</p>
      <div class="keus2"><label><input type="radio" name="doen" value="" checked><span>${icon('eye', 24)}<b>Alleen kijken</b><small>Je kunt niets veranderen</small></span></label><label><input type="radio" name="doen" value="1"><span>${icon('klus', 24)}<b>Kijken en helpen</b><small>Je mag ook dingen aanpassen</small></span></label></div>
      <fieldset class="duur"><legend>Hoe lang?</legend><div class="persoort drie">${DUUR.map((m, i) => html`<label><input type="radio" name="duur" value="${m}" ${i === 0 && 'checked'}><span>${duur(m)}</span></label>`)}</div></fieldset><div class="acts"><button class="btn">Stuur verzoek</button></div></form>`);
    if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0;
  }
  const duur = m => m < 60 ? `${m} minuten` : m === 60 ? '1 uur' : `${m / 60} uur`;
  /** De klant krijgt de vraag in beeld, maar niet midden in ander werk. */
  let gezien = 0;
  function verzoek(altijd) {
    const v = x.S.hulpvraag, staat = $('.verzoek', dlg); if (!v || v.tot < Date.now()) { if (staat) dlg.close(); return; } if (!altijd && (v.tot === gezien || dlg.open || document.body.dataset.scherm === 'navigeer')) return; gezien = v.tot;
    put(dlg, html`<div class="verzoek"><span class="oog groot">${icon('eye', 40)}</span><h2>BOR-IoT wil ${v.doen ? 'meekijken en helpen' : 'meekijken'}</h2><p>${v.naam} van BOR-IoT vraagt ${duur(v.duur)} toegang tot jouw account${v.doen ? ' en wil ook dingen kunnen aanpassen' : ' en kan niets veranderen'}.</p>
      <ul class="veilig"><li>${icon('check', 18)}Je stopt het wanneer je wilt, met één tik</li>${v.doen && html`<li>${icon('check', 18)}Elke wijziging komt in het logboek van je ticket</li>`}<li>${icon('check', 18)}Verwijderen, wachtwoorden, gebruikers en je abonnement blijven dicht</li></ul>
      <button type="button" class="btn" data-act="hulpja" data-v="${v.doen ? 1 : ''}">Accepteren</button>${v.doen && html`<button type="button" class="btn quiet" data-act="hulpja" data-v="">Alleen laten kijken</button>`}<button type="button" class="btn quiet" data-act="hulpnee">Weigeren</button></div>`);
    if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0;
  }
  /** Zolang er een vraag openstaat, kijkt het hoofdaccount om de paar tellen of er antwoord is. */
  let wacht = null;
  function wachtOp() {
    clearTimeout(wacht); if (!baas() || !gevraagd.length || !$('#tlijst')) return;
    wacht = setTimeout(async () => { if (document.visibilityState === 'visible') { const was = gevraagd; await haal().catch(() => {}); const ja = hulpen.find(h => was.some(v => v.ticket === h.ticket)); if (ja) toast(`${ja.naam} heeft geaccepteerd. Je kunt het account openen.`); else if (was.some(v => !gevraagd.some(g => g.ticket === v.ticket))) toast('De klant heeft geweigerd'); } else wachtOp(); }, 5000);
  }
  const lijst = () => baas() ? filter === 'klaar' ? klaar ?? [] : l.filter(t => t.status === filter) : l;
  const mail = t => `mailto:${encodeURIComponent(t.email).replace('%40', '@')}?subject=${encodeURIComponent(`Je ticket: ${t.titel}`)}&body=${encodeURIComponent(`Beste ${t.naam},\n\n\n\nMet vriendelijke groet,\n${x.S.me.name}`)}`;
  function gesprek(t) {
    const af = t.status === 'klaar', ik = baas() ? 'bor' : 'klant';
    return html`<div class="avraag">${baas() && html`<dl class="contract"><dt>Naam</dt><dd>${t.naam}</dd><dt>E-mail</dt><dd><a href="${mail(t)}">${t.email}</a></dd>${t.tel && html`<dt>Telefoon</dt><dd><a href="tel:${t.tel.replace(/[^\d+]/g, '')}">${t.tel}</a></dd>`}${t.toestel && html`<dt>Toestel</dt><dd>${t.toestel}</dd>`}</dl>
      <div class="acts"><a class="btn quiet" href="${mail(t)}">${icon('mail', 18)}Mail</a>${t.tel && html`<a class="btn quiet" href="tel:${t.tel.replace(/[^\d+]/g, '')}">${icon('bel', 18)}Bel</a>`}</div>`}
      ${extra(t)}<ol class="gesprek">${t.berichten.map(b => html`<li class="${b.van === ik && 'ik'}"><small>${b.van === ik ? 'Jij' : b.van === 'bor' ? `${b.naam} van BOR-IoT` : b.naam}, ${wanneer(b.ts)}</small><p>${b.tekst}</p></li>`)}</ol>
      <form data-form="treactie" data-id="${t.id}"><label>${af ? 'Toch nog een vraag? Dan gaat het ticket weer open' : baas() ? 'Je antwoord' : 'Reageer'}<textarea name="tekst" rows="3" maxlength="2000" required></textarea></label>
        <div class="acts"><button class="btn">Verstuur</button>${baas() && !af && html`<button class="btn quiet" name="status" value="klaar">Verstuur en los op</button>`}${!af && html`<button type="button" class="btn quiet" data-act="tklaar" data-id="${t.id}">${icon('check', 18)}${baas() ? 'Opgelost' : 'Het is opgelost'}</button>`}${baas() && html`<button type="button" class="btn danger" data-act="tweg" data-sure data-id="${t.id}">Verwijder</button>`}</div></form></div>`;
  }
  function toon() {
    if (!$('#tlijst')) return; const ag = baas() && filter === 'agenda' && !zoek; $('#agenda').hidden = !ag; $('#tlijst').hidden = ag; if (ag) week.toon(); document.querySelectorAll('[data-act=tfilter]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === filter));
    const q = zoek.toLowerCase(), z = (q ? [...l, ...klaar ?? []] : lijst()).filter(t => [t.titel, t.naam, t.orgnaam, t.email, t.tel, ...t.berichten.map(b => b.tekst)].join(' ').toLowerCase().includes(q));
    const rol = t => baas() ? t.status === 'open' && 'rood' : t.gelezen ? '' : 'vol';
    renew($('#tlijst'), z.length ? z.map(t => html`<section class="panel bedrijf"><button type="button" class="bkop" data-act="topen" data-id="${t.id}" aria-expanded="${open === t.id}"><i class="avatar">${baas() ? t.orgnaam[0].toUpperCase() : icon('ticket', 22)}</i><span><b>${t.titel}</b><small>${t.bel?.ts > Date.now() && html`<span class="belt">${icon('bel', 14)}${tijdstip(t.bel.ts)}</span>`}${baas() ? `${t.orgnaam}, ${SOORT[t.soort].toLowerCase()}` : SOORT[t.soort]}, ${wanneer(t.laatst)}</small></span><em class="rol ${rol(t)}">${!baas() && !t.gelezen ? 'Nieuw antwoord' : STAND[t.status]}</em>${icon('down', 20)}</button>${open === t.id && gesprek(t)}</section>`)
      : html`<p class="empty">${!geladen || baas() && filter === 'klaar' && !klaar ? 'Laden…' : q ? 'Niets gevonden.' : !baas() ? 'Je hebt nog geen tickets. Werkt er iets niet of heb je een vraag? Maak dan een ticket.' : { open: 'Alles is beantwoord. Een nieuw ticket van een klant komt hier te staan.', antwoord: 'Er wacht geen klant meer op een oplossing.', klaar: 'Er zijn nog geen opgeloste tickets.' }[filter]}</p>`);
  }
  const druk = () => { const t = $('#tlijst textarea'); return !!t && (t === document.activeElement || t.value.trim() !== ''); }; // iemand typt: het scherm niet onder de vingers vandaan halen
  async function haal(altijd) {
    if (!mag()) return; const [n, hl] = await Promise.all([x.api('GET', '/tickets'), baas() ? x.api('GET', '/hulp').catch(() => null) : null, baas() && filter === 'agenda' && $('#agenda') && week.haal()]); hulpen = hl?.open ?? []; gevraagd = hl?.gevraagd ?? []; const mee = volgt && open === volgt && filter !== 'agenda' && n.find(t => t.id === volgt); if (mee) filter = mee.status; wachtOp(); const telt = t => baas() ? t.status === 'open' : !t.gelezen, nieuw = n.filter(t => telt(t) && vorig?.get(t.id) !== t.laatst), eerst = !vorig;
    l = n; geladen = true; vorig = new Map(l.map(t => [t.id, t.laatst])); x.tel('tickets', l.filter(telt).length);
    if (nieuw.length && !eerst) toast(nieuw.length > 1 ? `${nieuw.length} tickets met nieuws` : baas() ? `Ticket van ${nieuw[0].orgnaam}: ${nieuw[0].titel}` : `Antwoord op je ticket: ${nieuw[0].titel}`);
    if (altijd || !druk()) toon();
    const hier = !baas() && $('#tlijst') && l.find(t => t.id === open && !t.gelezen); if (hier && !druk()) { await x.api('PATCH', '/tickets/' + hier.id, {}); hier.gelezen = true; x.tel('tickets', l.filter(telt).length); toon(); } // het gesprek staat al open
  }
  const haalKlaar = async () => { klaar = await x.api('GET', '/tickets/klaar'); toon(); }, stil = () => haal().catch(() => {}), nuKan = () => document.visibilityState === 'visible' && navigator.onLine && stil();
  const bij = async () => { document.activeElement?.blur(); await haal(true); if (baas() && klaar) await haalKlaar(); };
  function nieuw() {
    put(dlg, html`<header><h2>Nieuw ticket</h2><button type="button" class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header><form data-form="ticket" class="vraagaan"><p>Werkt er iets niet of heb je een vraag over de app? BOR-IoT kijkt ernaar en antwoordt hier.</p>
      <label>Waar gaat het over?<select name="soort">${Object.entries(SOORT).map(([k, s]) => html`<option value="${k}">${s}</option>`)}</select></label><label>Onderwerp<input name="titel" maxlength="120" required placeholder="Bijvoorbeeld: route laadt niet"></label>
      <label>Wat is er aan de hand?<textarea name="tekst" rows="5" maxlength="2000" required></textarea></label><label>Telefoon, als we je mogen bellen (mag leeg)<input name="tel" type="tel" maxlength="30" autocomplete="tel"></label>
      <p class="note">Je naam, e-mailadres, organisatie en soort toestel gaan mee. Is een prullenbak vol of een bank kapot? Gebruik dan Problemen.</p><div class="acts"><button class="btn">Verstuur ticket</button></div></form>`);
    if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0;
  }
  return {
    verzoek, ververs: () => { if (vorig) stil(); },
    start() { stil(); setInterval(nuKan, 3e5); document.addEventListener('visibilitychange', nuKan); },
    scherm(el) {
      if (!mag()) { location.hash = 'kaart'; return null; } zoek = '';
      put(el, html`<div class="tools gtools">${baas() ? html`<div class="seg"><button data-act="tfilter" data-v="open">Open</button><button data-act="tfilter" data-v="antwoord">Beantwoord</button><button data-act="tfilter" data-v="klaar">Opgelost</button><button data-act="tfilter" data-v="agenda">Agenda</button></div><input id="tzoek" type="search" placeholder="Zoek klant of onderwerp" aria-label="Zoek een ticket">` : html`<button class="btn" data-act="tnieuw">${icon('plus', 18)}Nieuw ticket</button>`}</div><div class="bedrijven" id="tlijst"></div><div class="bedrijven" id="agenda" hidden></div>`);
      if ($('#tzoek')) $('#tzoek').oninput = e => { zoek = e.target.value; toon(); if (zoek && !klaar) haalKlaar().catch(() => {}); }; toon(); haal().catch(e => toast(e.message)); if (baas() && filter === 'klaar') haalKlaar().catch(e => toast(e.message)); return {};
    },
    act: {
      ...week.act, agopen: async e => { const id = e.dataset.id; if (!vind(e)) await haalKlaar(); filter = vind(e)?.status ?? 'open'; open = id; toon(); $('#tlijst [aria-expanded=true]')?.scrollIntoView({ block: 'start' }); },
      tbel: e => kiesTijd(x, vind(e), baas()), tics: e => inAgenda(vind(e)), tbelaf: async e => { await x.api('DELETE', `/tickets/${e.dataset.id}/bel`, {}); toast('De afspraak is afgezegd'); await bij(); },
      tvraagin: e => vraag(vind(e)), hulpbekijk: () => verzoek(true), tstop: async e => { const h = hulpBij(vind(e)); await x.api('DELETE', `/tickets/${e.dataset.id}/hulp`, {}); toast(h ? 'Het meekijken is gestopt' : 'Het verzoek is ingetrokken'); await bij(); },
      hulpja: async e => { await x.api('PUT', '/hulp', { doen: e.dataset.v === '1' }); dlg.close(); toast('BOR-IoT kan nu meekijken'); await x.load(); x.balk(); await bij(); }, hulpnee: async () => { await x.api('POST', '/hulp/nee', {}); dlg.close(); toast('Geweigerd. BOR-IoT kan niet meekijken.'); await x.load(); await bij(); },
      tin: e => { sessionStorage.setItem('bor-hulp', e.dataset.org); location.hash = 'kaart'; location.reload(); },
      hulpstop: async () => { await x.api('DELETE', '/hulp', {}); toast('Het meekijken is gestopt'); await x.load(); x.balk(); await bij(); },
      tnieuw: () => nieuw(), tfilter: e => { volgt = null; dlg.close(); filter = e.dataset.v; open = null; if (zoek) { zoek = ''; $('#tzoek').value = ''; } toon(); if (filter === 'agenda') return week.haal(); if (filter === 'klaar') return haalKlaar(); },
      topen: async e => { const t = vind(e); open = open === t.id ? null : t.id; toon(); if (open) await haal(); },
      tklaar: async e => { await x.api('PATCH', '/tickets/' + e.dataset.id, { status: 'klaar' }); toast('Ticket is opgelost'); await bij(); },
      tweg: async e => { await x.api('DELETE', '/tickets/' + e.dataset.id); toast('Ticket verwijderd'); open = null; await bij(); },
    },
    form: {
      belaf: async (f, el) => { await x.api('POST', `/tickets/${el.dataset.id}/bel`, { ts: Number(f.ts), tel: f.tel }); dlg.close(); toast(`Afspraak op ${tijdstip(Number(f.ts))}`); await bij(); },
      tvraag: async (f, el) => { await x.api('POST', `/tickets/${el.dataset.id}/hulp`, { doen: f.doen === '1', duur: Number(f.duur) }); dlg.close(); volgt = open = el.dataset.id; toast('Je verzoek is verstuurd'); await bij(); },
      ticket: async f => { await x.api('POST', '/tickets', { ...f, toestel: toestel() }); dlg.close(); toast('Je ticket is verstuurd'); await haal(true); },
      treactie: async (f, el) => { await x.api('PATCH', '/tickets/' + el.dataset.id, { tekst: f.tekst, ...(f.status && { status: f.status }) }); toast(f.status ? 'Verstuurd en opgelost' : 'Verstuurd'); await bij(); },
    },
  };
}
