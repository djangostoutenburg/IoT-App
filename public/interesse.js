// Offerte of demo aanvragen op het inlogscherm, en de lijst met aanvragen voor het hoofdaccount.
import { $, html, icon, put, renew, toast } from './ui.js';
import { PLEK, STAND, WENS } from './shared/interesse.js';
import { TARIEF, reken, uitOpenbaar } from './shared/prijs.js';
import { geld, plaatKeus, plaatLuister } from './prijzen.js';
import { offertes } from './offertes.js';

const kop = t => html`<header><h2>${t}</h2><button type="button" class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>`, nl = n => n.toLocaleString('nl-NL');

/** Het formulier. v: { soort, assets, users }, ingevuld vanuit de calculator of de rondleiding. */
export function vraagAan(api, v = {}) {
  const dlg = $('#dialog');
  put(dlg, html`${kop('Offerte of demo aanvragen')}<form class="vraagaan"><p>Laat je gegevens achter, dan nemen we contact met je op. Aanvragen is gratis en je zit nergens aan vast.</p>
    <div class="persoort drie" role="radiogroup" aria-label="Wat wil je aanvragen?">${Object.entries(WENS).map(([k, l]) => html`<label><input type="radio" name="soort" value="${k}" ${k === (v.soort ?? 'offerte') && 'checked'}>${l}</label>`)}</div>
    <div class="plekken" id="vplek" role="radiogroup" aria-label="Waar wil je de demo?"><label><input type="radio" name="plek" value="online" checked><span><b>Online</b><small>We laten de app zien via een videogesprek</small></span><em>Gratis</em></label>
      <label><input type="radio" name="plek" value="locatie"><span><b>Op locatie</b><small id="vdemo">Je hoort de kosten vooraf</small></span><em id="vdemop"></em></label></div>
    <div class="two"><label>Naam<input name="naam" maxlength="120" required autocomplete="name"></label><label>Bedrijf of gemeente<input name="org" maxlength="120" required autocomplete="organization"></label></div>
    <div class="two"><label>E-mailadres<input name="email" type="email" maxlength="200" required autocomplete="email"></label><label>Telefoon (mag leeg)<input name="tel" type="tel" maxlength="30" autocomplete="tel"></label></div>
    <div class="two" id="vaantal"><label>Hoeveel assets? (mag leeg)<input name="assets" type="number" inputmode="numeric" min="1" max="100000" value="${v.assets ?? ''}"></label><label>Hoeveel gebruikers? (mag leeg)<input name="users" type="number" inputmode="numeric" min="1" max="100000" value="${v.users ?? ''}"></label></div>
    <div class="plaatkeus" id="vplaat" hidden></div>
    <label>Bericht (mag leeg)<textarea name="tekst" rows="3" maxlength="1000"></textarea></label>
    <label class="weg" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>
    <p class="note">We gebruiken je gegevens alleen om contact met je op te nemen en bewaren ze hooguit een jaar.</p><p class="err" role="alert"></p><div class="acts"><button class="btn">Verstuur aanvraag</button></div></form>`);
  if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0;
  const f = $('form', dlg), toon = () => { $('#vaantal').hidden = f.elements.soort.value === 'vraag'; $('#vplek').hidden = f.elements.soort.value !== 'demo'; $('#vplaat').hidden = f.elements.soort.value !== 'offerte' || !$('#vplaat').firstElementChild; }; f.onchange = toon; toon();
  api('GET', '/prijzen').then(o => { const t = uitOpenbaar(o); if (!f.isConnected) return; if (t.plaatje) { put($('#vplaat'), plaatKeus(t.plaatje, v.plaatjes)); const p = plaatLuister($('#vplaat'), () => Number(f.elements.assets.value)); f.elements.assets.addEventListener('input', p.mee); toon(); } $('#vdemop').textContent = t.demo ? geld(t.demo) : 'Gratis'; $('#vdemo').textContent = t.demo ? `Zonder btw en reiskosten.${t.demoTerug ? ' Word je klant, dan krijg je dit bedrag terug als korting.' : ''}` : 'We komen bij je langs'; }).catch(() => {}); // dan blijft staan dat je de kosten vooraf hoort
  f.onsubmit = async e => {
    e.preventDefault(); const b = $('.acts .btn', f); b.disabled = true; $('.err', f).textContent = '';
    try {
      const { website, ...w } = Object.fromEntries(new FormData(f)); if (w.soort === 'vraag') w.assets = w.users = ''; if (w.soort !== 'offerte') w.plaatjes = '';
      if (!website) await api('POST', '/interesse', w); // alleen een robot vult dat verborgen vak in
      put(dlg, html`${kop('Bedankt voor je aanvraag')}<div class="vraagklaar"><span>${icon('check', 40)}</span><p>We hebben hem ontvangen en nemen contact op via <b>${w.email}</b>${w.tel && html` of <b>${w.tel}</b>`}.</p></div><div class="acts"><button type="button" class="btn" data-act="wclose">Klaar</button></div>`);
    } catch (err) { $('.err', f).textContent = err.message; b.disabled = false; }
  };
}

/** De lijst voor het hoofdaccount. klant(v) opent het formulier voor een nieuw bedrijf. */
export function aanvragen(x) {
  let l = [], tarief = TARIEF, filter = 'open', zoek = '', open = null, geladen = false, vorig = null;
  const brieven = offertes({ get S() { return x.S; }, PRE: x.PRE, api: x.api, klaar: () => { tel(); toon(); }, bedrijf: async o => { await x.zetKlaar(o); const a = l.find(y => y.id === o.aanvraag); if (a) await stand(a, 'klant'); },
    gemaakt: async v => { const a = l.find(y => y.id === v.aanvraag); if (a?.status === 'nieuw') await stand(a, 'bezig'); } });
  const stand = async (a, status) => { await x.api('PATCH', '/interesse/' + a.id, { status, notitie: a.notitie ?? '' }); a.status = status; }, tel = () => x.tel('aanvragen', nieuw() + brieven.teDoen());
  const nieuw = () => l.filter(a => a.status === 'nieuw').length, vind = e => l.find(a => a.id === e.dataset.id), past = a => filter === 'alles' || (filter === 'open' ? ['nieuw', 'bezig'].includes(a.status) : ['klant', 'nee'].includes(a.status));
  const wanneer = ts => new Date(ts).toLocaleString('nl-NL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const mail = (a, onderwerp, tekst) => `mailto:${encodeURIComponent(a.email).replace('%40', '@')}?subject=${encodeURIComponent(onderwerp)}&body=${encodeURIComponent(tekst)}`;
  const som = a => a.assets ? reken({ assets: a.assets, users: a.users || 1 }, tarief) : null;
  const wat = a => a.soort === 'demo' && a.plek ? `Demo ${PLEK[a.plek].toLowerCase()}` : WENS[a.soort], kost = () => tarief.demo ? `${geld(tarief.demo)}, zonder btw en reiskosten` : 'Gratis';
  const gewoon = a => mail(a, a.soort === 'demo' ? 'Demo van MijnBOR' : 'Je vraag over MijnBOR', `Beste ${a.naam},\n\nBedankt voor je ${a.soort === 'demo' ? `aanvraag voor een demo van MijnBOR${a.plek === 'locatie' ? ' op locatie' : ''}. Wanneer komt het jou uit?${a.plek === 'locatie' && tarief.demo ? `\n\nDe demo op locatie kost ${geld(tarief.demo)}, zonder btw en reiskosten.${tarief.demoTerug ? ' Word je klant, dan krijg je dit bedrag terug als korting.' : ''} De afspraak staat vast als je per mail akkoord geeft.` : ''}` : a.soort === 'vraag' ? 'vraag.' : 'aanvraag.'}\n\nMet vriendelijke groet,\n${x.S.me.name}`);
  const inhoud = a => { const u = som(a); return html`<div class="avraag"><dl class="contract"><dt>E-mail</dt><dd><a href="${gewoon(a)}">${a.email}</a></dd>${a.tel && html`<dt>Telefoon</dt><dd><a href="tel:${a.tel.replace(/[^\d+]/g, '')}">${a.tel}</a></dd>`}${a.plek && html`<dt>Demo</dt><dd>${PLEK[a.plek]}${a.plek === 'locatie' ? `: ${kost()}` : ', gratis'}</dd>`}${a.assets > 0 && html`<dt>Omvang</dt><dd>${nl(a.assets)} assets${a.users > 0 && `, ${nl(a.users)} ${a.users === 1 ? 'gebruiker' : 'gebruikers'}`}</dd>`}${a.plaatjes > 0 && html`<dt>3D-plaatjes</dt><dd>${nl(a.plaatjes)} stuks${tarief.plaatje > 0 && `, eenmalig ${geld(a.plaatjes * tarief.plaatje)}`}</dd>`}${u && html`<dt>Volgens je tarief</dt><dd>${geld(u.maand)} per maand of ${geld(u.jaar)} per jaar, zonder btw</dd>`}</dl>
      ${a.tekst && html`<blockquote>${a.tekst}</blockquote>`}
      <div class="acts">${brieven.van(a.id) ? html`<button class="btn" data-act="otoon" data-id="${brieven.van(a.id).id}">${icon('kaartje', 18)}Offerte ${brieven.van(a.id).nr}: ${brieven.stand(brieven.van(a.id)).toLowerCase()}</button>` : html`<button class="btn ${a.soort !== 'offerte' && 'quiet'}" data-act="omaak" data-id="${a.id}">${icon('kaartje', 18)}Maak offerte</button>`}<a class="btn quiet" href="${gewoon(a)}">${icon('mail', 18)}Mail</a>${a.tel && html`<a class="btn quiet" href="tel:${a.tel.replace(/[^\d+]/g, '')}">${icon('bel', 18)}Bel</a>`}<button class="btn quiet" data-act="aklant" data-id="${a.id}">${icon('bedrijf', 18)}Maak bedrijf aan</button></div>
      <form data-form="aopvolg" data-id="${a.id}"><label>Hoe staat het ervoor?<select name="status">${Object.entries(STAND).map(([k, s]) => html`<option value="${k}" ${k === a.status && 'selected'}>${s}</option>`)}</select></label><label>Notitie voor jezelf<textarea name="notitie" rows="2" maxlength="1000">${a.notitie ?? ''}</textarea></label><div class="acts"><button class="btn quiet">Opslaan</button><button type="button" class="btn danger" data-act="aweg" data-sure data-id="${a.id}">Verwijder</button></div></form></div>`; };
  function toonOffertes() {
    document.querySelectorAll('[data-act=afilter]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === filter));
    const z = brieven.lijst().filter(o => [o.nr, o.org, o.naam, o.email].join(' ').toLowerCase().includes(zoek.toLowerCase()));
    renew($('#alijst'), z.length ? z.map(o => html`<section class="panel bedrijf"><button type="button" class="bkop" data-act="otoon" data-id="${o.id}"><i class="avatar">${o.org[0].toUpperCase()}</i><span><b>${o.org}</b><small>${o.nr}, ${geld(o.bedrag)} per ${o.per}, ${wanneer(o.ts)}</small></span><em class="rol ${o.status === 'akkoord' && 'vol'}">${o.klant ? 'Klant' : brieven.stand(o)}</em>${icon('next', 20)}</button></section>`)
      : html`<p class="empty">${zoek ? 'Niets gevonden.' : 'Nog geen offertes. Open een aanvraag en druk op Maak offerte, of maak er hier zelf een.'}</p>`);
  }
  function toon() {
    if (!$('#alijst')) return; $('#obalk').hidden = filter !== 'offertes'; if (filter === 'offertes') return void toonOffertes(); document.querySelectorAll('[data-act=afilter]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === filter));
    const z = l.filter(a => (zoek || past(a)) && [a.naam, a.org, a.email, a.tel, a.tekst, a.notitie].join(' ').toLowerCase().includes(zoek.toLowerCase()));
    renew($('#alijst'), z.length ? z.map(a => html`<section class="panel bedrijf"><button type="button" class="bkop" data-act="aopen" data-id="${a.id}" aria-expanded="${open === a.id}"><i class="avatar">${a.org[0].toUpperCase()}</i><span><b>${a.org}</b><small>${wat(a)}, ${a.naam}, ${wanneer(a.ts)}</small></span><em class="rol ${a.status === 'nieuw' && 'vol'}">${STAND[a.status]}</em>${icon('down', 20)}</button>${open === a.id && inhoud(a)}</section>`)
      : html`<p class="empty">${!geladen ? 'Laden…' : zoek ? 'Niets gevonden.' : filter === 'open' ? 'Geen open aanvragen. Vraagt iemand op het inlogscherm een offerte of demo aan, dan staat die hier.' : 'Hier staat nog niets.'}</p>`);
  }
  /** Haalt de lijst op. Is er sinds de vorige keer iets nieuws, dan zie je dat meteen. */
  async function haal() {
    if (!x.S?.me.hoofd || x.PRE) return; l = await x.api('GET', '/interesse'); const vers = l.filter(a => a.status === 'nieuw' && !vorig?.has(a.id));
    if (vers.length) toast(vers.length === 1 ? `Nieuwe aanvraag van ${vers[0].org}: ${wat(vers[0]).toLowerCase()}` : `${vers.length} nieuwe aanvragen`);
    vorig = new Set(l.map(a => a.id)); geladen = true; tel(); if (!$('#alijst')?.contains(document.activeElement) || !/^(TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) toon();
  }
  const stil = () => { haal().catch(() => {}); brieven.haal().catch(() => {}); };
  return {
    start() { stil(); setInterval(() => document.visibilityState === 'visible' && navigator.onLine && stil(), 3e5); document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && navigator.onLine && stil()); },
    scherm(el) {
      if (!x.S.me.hoofd) { location.hash = 'instellingen'; return null; } zoek = '';
      put(el, html`<div class="tools gtools"><div class="seg"><button data-act="afilter" data-v="open">Open</button><button data-act="afilter" data-v="klaar">Afgerond</button><button data-act="afilter" data-v="alles">Alles</button><button data-act="afilter" data-v="offertes">Offertes</button></div><input id="azoek" type="search" placeholder="Zoek naam, bedrijf of e-mail" aria-label="Zoek een contact"></div><div class="acts" id="obalk" hidden><button class="btn" data-act="onieuw">${icon('plus', 18)}Nieuwe offerte</button><button class="btn quiet" data-act="ogegevens">${icon('gear', 18)}Jouw gegevens</button><button class="btn quiet" data-act="verkoopblad">${icon('down', 18)}Verkoopblad</button></div><div class="bedrijven" id="alijst"></div>`);
      $('#azoek').oninput = e => { zoek = e.target.value; toon(); }; toon(); haal().catch(e => toast(e.message)); brieven.haal().catch(e => toast(e.message)); x.api('GET', '/tarief').then(r => { tarief = { ...TARIEF, ...r.tarief }; toon(); }).catch(() => {}); return {};
    },
    act: {
      ...brieven.act, verkoopblad: async b => { b.disabled = true; try { const o = await (await import('./verkoopblad.js')).bewaarBlad(x.api); toast(o.gegevens.email || o.gegevens.tel ? 'Je verkoopblad staat klaar' : 'Klaar. Vul bij Jouw gegevens je e-mailadres en telefoon in, dan staan die er ook op.'); } finally { b.disabled = false; } }, omaak: e => brieven.een(vind(e)),
      afilter: e => { filter = e.dataset.v; toon(); }, aopen: e => { open = open === e.dataset.id ? null : e.dataset.id; toon(); },
      aklant: e => { const a = vind(e); x.klant({ name: a.org, persoon: a.naam, email: a.email, assets: a.assets, users: a.users }, tarief); },
      aweg: async e => { await x.api('DELETE', '/interesse/' + e.dataset.id); toast('Aanvraag verwijderd'); open = null; await haal(); },
    },
    form: { ...brieven.form, aopvolg: async (f, el) => { await x.api('PATCH', '/interesse/' + el.dataset.id, { status: f.status, notitie: f.notitie }); toast('Opgeslagen'); document.activeElement?.blur(); await haal(); } },
  };
}
