// Voor de beheerder: wie werkt er mee, welke rol heeft iedereen en wat mag een rol. Voor het hoofdaccount: de bedrijven.
import { $, html, icon, put, renew, toast } from './ui.js';
import { DELEN, PLANS, SOORTEN, dagenOver, limiet, verlopen } from './shared/abonnement.js';
import { aboPrijs, pastIn, reken } from './shared/prijs.js';
import { centen, centenMin, geld, optelling, prijzen } from './prijzen.js';
import { bewaarFactuur, dagTekst, euro, linkVan, stempel } from './factuurbrief.js';
import { eenmalig } from './offertebrief.js';
import { totaal } from './shared/factuur.js';
import { dagVan } from './shared/plan.js';
import { HOORTBIJ, RECHTEN, ROLLEN_MAX, alleRollen, kijkt } from './shared/rechten.js';

const kop = t => html`<header><h2>${t}</h2><button type="button" class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>`;
const groepen = [...new Set(Object.values(RECHTEN).map(r => r[0]))].map(g => [g, Object.entries(RECHTEN).filter(([, r]) => r[0] === g)]);
const aantal = (n, een, meer) => `${n} ${n === 1 ? een : meer}`;

export function gebruikers(x) {
  const dlg = $('#dialog'), open = h => { put(dlg, h); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; };
  let tab = 'mensen', l = [], tarief = null, bedrijven = [], zoek = '', uitgeklapt = null; // het bedrijf dat openstaat
  const rollen = () => alleRollen(x.S.org.rollen), wie = id => [...l, ...bedrijven.flatMap(b => b.users)].find(u => String(u.id) === String(id)), van = id => bedrijven.find(b => b.users.some(u => String(u.id) === String(id)));
  const rolNaam = (u, b) => (b?.rollen ?? rollen()).find(r => r.id === u.role)?.naam ?? 'Onbekende rol';
  const perken = u => (x.S.gebieden ?? []).filter(g => g.leden.includes(String(u.id)));
  /** In welke gebieden iemand werkt. Niets gekozen is overal. */
  const perkVak = u => !x.PRE && x.S.gebieden?.length > 0 && html`<fieldset class="rechten gperk"><legend>Gebieden</legend><p class="note">Kies je er een, dan ziet en beheert diegene alleen de assets daarbinnen. Kies je niets, dan is het overal. Voor een beheerder geldt dit niet.</p>${x.S.gebieden.map(g => html`<label><i class="gkleur" style="background:${g.kleur}"></i><span><b>${g.naam}</b></span><input type="checkbox" role="switch" class="schuif" name="g_${g.id}" ${u && g.leden.includes(String(u.id)) && 'checked'}></label>`)}</fieldset>`;
  const zetPerk = async (f, id) => { const l = (x.S.gebieden ?? []).filter(g => f['g_' + g.id]).map(g => g.id); if (f.role !== 'beheerder' && id && l.map(String).sort().join() !== perken({ id }).map(g => String(g.id)).sort().join()) await x.api('PUT', `/users/${id}/gebieden`, { gebieden: l }); };
  const rij = (u, b) => html`<li class="${u.uit && 'uitgezet'}"><button type="button" data-act="guser" data-id="${u.id}" ${(x.PRE?.rondleiding || u.hoofd && String(u.id) !== String(x.S.me.id)) && 'disabled'}><i class="avatar">${u.name[0].toUpperCase()}</i><span><b>${u.name}${String(u.id) === String(x.S.me.id) ? ' (jij)' : ''}</b><small>${u.email}</small>${!b && perken(u).length > 0 && html`<small class="gwaar">${perken(u).map(g => html`<i class="gkleur" style="background:${g.kleur}"></i>${g.naam} `)}</small>`}</span><em class="rol ${u.role === 'beheerder' && 'vol'}">${u.uit ? 'Staat uit' : u.hoofd ? 'Hoofdaccount' : rolNaam(u, b)}</em>${!x.PRE?.rondleiding && icon('next', 18)}</button></li>`;
  const wachtwoord = (r, email) => r.proef ? html`<p class="note">In deze proefversie kan niemand echt inloggen. Je ziet alleen hoe het werkt.</p>`
    : html`<p>Tijdelijk wachtwoord voor <b>${email}</b>. Geef het zelf door, je ziet het maar één keer.</p><div class="secret"><code>${r.password}</code><button type="button" class="btn small" data-act="copy" data-v="${r.password}">Kopieer</button></div><p class="note">Inloggen gaat op ${location.origin}${window.borCloud?.meld ? '' : '/inloggen'}. Daar kiest diegene eerst een eigen wachtwoord.</p>`;
  const klaar = (titel, r, email) => open(html`${kop(titel)}${wachtwoord(r, email)}<div class="acts"><button type="button" class="btn" data-act="wclose">Klaar</button></div>`);
  const keuze = (lijst, nu) => html`<label>Rol<select name="role">${lijst.map(r => html`<option value="${r.id}" ${r.id === nu && 'selected'}>${r.naam}</option>`)}</select></label>`;

  /* ---------- gebruikers en rollen ---------- */
  const zien = Object.keys(RECHTEN).filter(kijkt), doen = Object.keys(RECHTEN).filter(k => !kijkt(k)), magRol = () => !x.PRE?.rondleiding && !x.S.org.zonder?.includes('rollen');
  const deel = (r, titel, ks) => { const ja = ks.filter(k => r.rechten.includes(k)); return html`<div class="roldeel"><h3>${titel}<span>${ja.length} van ${ks.length}</span></h3><div class="meter"><i style="width:${ja.length / ks.length * 100}%"></i></div><p>${ja.length === ks.length ? 'Alles' : ja.length ? ja.map(k => RECHTEN[k][1]).join(', ') : 'Niets extra. De kaart is er altijd'}</p></div>`; };
  const kaart = r => { const n = l.filter(u => u.role === r.id).length; return html`<section class="panel rolkaart"><header><h2>${r.naam}</h2><small>${n ? aantal(n, 'gebruiker', 'gebruikers') : 'Niemand'}</small></header>${deel(r, 'Zien', zien)}${deel(r, 'Doen', doen)}
    ${r.id === 'beheerder' ? html`<p class="note">Mag altijd alles, ook gebruikers, rollen en het abonnement beheren. Deze rol staat vast.</p>` : html`<div class="acts">${magRol() && html`<button class="btn" data-act="grol" data-id="${r.id}">${icon('gear', 18)}Instellen</button>`}${!x.PRE?.rondleiding && html`<button class="btn quiet" data-act="grolals" data-id="${r.id}">${icon('eye', 18)}Bekijk als</button>`}</div>`}</section>`; };
  function toon() {
    if (!$('#gvak')) return; const f = u => `${u.name} ${u.email} ${rolNaam(u)}`.toLowerCase().includes(zoek.toLowerCase()), z = l.filter(f);
    document.querySelectorAll('[data-act=gtab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === tab)); $('#gzoek').hidden = tab !== 'mensen' || l.length < 8;
    renew($('#gnieuw'), tab === 'mensen' ? html`${icon('plus', 18)}Gebruiker toevoegen` : html`${icon('plus', 18)}Nieuwe rol`); $('#gnieuw').hidden = !!x.PRE?.rondleiding || tab === 'rollen' && (rollen().length >= ROLLEN_MAX || x.S.org.zonder?.includes('rollen'));
    renew($('#gvak'), tab === 'mensen' ? html`<ul class="panel mensen">${z.length ? z.map(u => rij(u)) : html`<li class="empty">${l.length ? 'Niemand gevonden.' : 'Laden…'}</li>`}</ul>` : html`<div class="rolvak">${rollen().map(kaart)}</div>`);
  }
  const haal = async () => { l = await x.api('GET', '/users'); toon(); };
  function scherm(el) {
    if (!x.can('beheerder')) { location.hash = 'instellingen'; return null; }
    put(el, html`<div class="tools gtools"><div class="seg"><button data-act="gtab" data-v="mensen">Gebruikers</button><button data-act="gtab" data-v="rollen">Rollen en rechten</button></div><input id="gzoek" type="search" placeholder="Zoek een gebruiker" aria-label="Zoek een gebruiker" value="${zoek}" hidden><button class="btn" id="gnieuw" data-act="gnieuw"></button></div><div id="gvak"></div>`);
    $('#gzoek').oninput = e => { zoek = e.target.value; toon(); }; toon(); haal().catch(e => toast(e.message)); return {};
  }
  const nieuweUser = b => open(html`${kop(b ? `Gebruiker bij ${b.name}` : 'Gebruiker toevoegen')}<form data-form="guser" data-org="${b?.id ?? ''}"><label>Naam<input name="name" maxlength="120" required autocomplete="off"></label><label>E-mailadres<input name="email" type="email" required autocomplete="off"></label>${keuze(b?.rollen ?? rollen(), 'medewerker')}${(!b || b.eigen) && perkVak()}<div class="acts"><button class="btn">Toevoegen</button></div></form>`);
  function user(id) {
    const u = wie(id), b = van(id), zelf = String(u.id) === String(x.S.me.id), ander = b && !b.eigen;
    open(html`${kop(u.name)}<p class="note">${u.email}${ander ? `, ${b.name}` : ''}</p><form data-form="guser" data-id="${u.id}"><label>Naam<input name="name" maxlength="120" required value="${u.name}"></label>
      ${zelf ? html`<p class="note">Je eigen rol kan alleen een andere beheerder aanpassen. Je wachtwoord wijzig je bij Instellingen.</p>` : html`${keuze(ander ? b.rollen : rollen(), u.role)}<label class="check"><input type="checkbox" name="aan" ${!u.uit && 'checked'}><span>Mag inloggen</span></label>${!ander && perkVak(u)}`}
      <div class="acts"><button class="btn">Opslaan</button>${!zelf && html`<button type="button" class="btn quiet" data-act="greset" data-sure data-id="${u.id}">Nieuw wachtwoord</button><button type="button" class="btn danger" data-act="gweg" data-sure data-id="${u.id}">Verwijder</button>`}</div></form>
      ${!zelf && html`<p class="note">Werkt iemand even niet? Zet dan <b>Mag inloggen</b> uit. Een verwijderd e-mailadres kun je niet altijd opnieuw toevoegen.</p>`}`);
  }
  function rol(id) {
    const r = id ? rollen().find(y => y.id === id) : { ...rollen().find(y => y.id === 'medewerker'), naam: '', eigen: true };
    const vak = ([g, rs]) => html`<fieldset class="rechten"><legend>${g}<button type="button" class="link" data-act="grolvak"></button></legend>${rs.map(([k, [, naam, uitleg]]) => html`<label><span><b>${naam}</b><small>${uitleg}</small></span><input type="checkbox" role="switch" class="schuif" name="r_${k}" ${r.rechten.includes(k) && 'checked'}></label>`)}</fieldset>`;
    open(html`${kop(id ? `Rol ${r.naam}` : 'Nieuwe rol')}<form data-form="grol" data-id="${id ?? ''}" class="rolform">${r.eigen && html`<label>Naam<input name="naam" maxlength="40" required value="${r.naam}" placeholder="Bijvoorbeeld Hovenier"></label>`}
      ${!id && html`<label>Begin met<select id="rolvan">${rollen().filter(y => y.id !== 'beheerder').map(y => html`<option value="${y.id}" ${y.id === 'medewerker' && 'selected'}>De rechten van ${y.naam}</option>`)}<option value="">Alles uit</option></select></label>`}
      <h3 class="rolkop">${icon('eye', 20)}Wat ziet deze rol?</h3><p class="note">De kaart met assets ziet iedereen. De rest zet je hier aan of uit.</p>${groepen.filter(([, rs]) => kijkt(rs[0][0])).map(vak)}
      <h3 class="rolkop">${icon('check', 20)}Wat mag deze rol doen?</h3>${groepen.filter(([, rs]) => !kijkt(rs[0][0])).map(vak)}
      <div class="acts rolvoet"><button class="btn">Opslaan</button>${id && r.eigen && html`<button type="button" class="btn danger" data-act="grolweg" data-sure data-id="${id}">Verwijder rol</button>`}</div></form>`);
    const f = $('form', dlg), vk = k => f.elements['r_' + k];
    const bijwerken = () => f.querySelectorAll('fieldset').forEach(v => { $('legend .link', v).textContent = [...v.querySelectorAll('input')].every(i => i.checked) ? 'Alles uit' : 'Alles aan'; });
    /** Wie iets mag doen, moet het ook kunnen zien. Andersom gaat het doen uit als het zien uitgaat. */
    const volg = i => { const k = i.name.slice(2); if (i.checked) for (const y of HOORTBIJ[k] ?? []) vk(y).checked = true; else for (const [d, l] of Object.entries(HOORTBIJ)) if (l.includes(k)) vk(d).checked = false; };
    f.onchange = e => { if (e.target.id === 'rolvan') { const nu = rollen().find(y => y.id === e.target.value)?.rechten ?? []; for (const k of Object.keys(RECHTEN)) vk(k).checked = nu.includes(k); } else if (e.target.name?.startsWith('r_')) volg(e.target); bijwerken(); };
    dlg.rolvak = b => { const l = [...b.closest('fieldset').querySelectorAll('input')], aan = !l.every(i => i.checked); for (const i of l) i.checked = aan; l.forEach(volg); bijwerken(); };
    bijwerken();
  }

  /* ---------- abonnement, voor de beheerder ---------- */
  let abo = null, rekeningen = []; const datum = t => new Date(t).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' }), nl = n => n.toLocaleString('nl-NL'), invoer = t => t ? new Date(t - new Date(t).getTimezoneOffset() * 6e4).toISOString().slice(0, 10) : '';
  const prijs = c => `€ ${(c.prijs / 100).toLocaleString('nl-NL', { minimumFractionDigits: 2 })} per ${c.per}`, looptijd = a => !a.tot ? 'Loopt door' : verlopen(a.tot) ? `Afgelopen op ${datum(a.tot)}` : `Loopt tot en met ${datum(a.tot)}`;
  const meter = (soort, n, max) => html`<div class="gebruik ${n >= max && 'op'}"><p><b>${nl(n)}</b> van ${nl(max)} ${SOORTEN[soort]}</p><div class="meter"><i style="width:${Math.min(100, n / max * 100)}%"></i></div></div>`;
  function toonAbo() {
    if (!$('#avak')) return; const a = abo, gebruikt = { devices: x.S.all.filter(d => !d.config.public).length, projects: x.S.projects.length, users: a.users }, dagen = dagenOver(a.tot), kan = !x.S.me.hoofd && !x.PRE;
    renew($('#avak'), html`${a.tot > 0 && dagen <= 30 && html`<section class="panel full let"><h2>${dagen <= 0 ? 'Je abonnement is afgelopen' : `Nog ${dagen === 1 ? '1 dag' : `${dagen} dagen`}`}</h2><p>${dagen <= 0 ? 'Je kunt alles nog bekijken, maar niets meer wijzigen. Vraag hieronder een abonnement aan om verder te gaan.' : 'Daarna kun je alles nog bekijken, maar niets meer wijzigen.'}</p></section>`}
      ${rekeningen.length > 0 && html`<section class="panel full"><h2>Facturen</h2><ul class="klantfact">${rekeningen.slice(0, 24).map(f => html`<li><span><b>${f.nr}</b><small>${dagTekst(f.dag)}${f.status === 'open' ? `, betalen voor ${dagTekst(f.verval)}` : ''}</small></span><span class="fgeld">${euro(totaal(f).in)}</span>${stempel(f)}<button class="iconbtn" data-act="kfpdf" data-id="${f.id}" aria-label="Download factuur ${f.nr}">${icon('down', 20)}</button>${f.status === 'open' && html`<a class="btn small" href="${linkVan(f)}" target="_blank" rel="noopener">Betalen</a>`}</li>`)}</ul></section>`}
      <section class="panel"><h2>${PLANS[a.plan].label}</h2><p>${looptijd(a)}</p>${Object.keys(SOORTEN).map(k => meter(k, gebruikt[k], a.limiet[k]))}</section>
      <section class="panel"><h2>Wat erin zit</h2><ul class="inhoud">${Object.entries(DELEN).map(([k, [n, u]]) => { const ja = !a.zonder.includes(k); return html`<li class="${ja ? 'ja' : 'nee'}">${icon(ja ? 'check' : 'x', 18)}<span><b>${n}</b><small>${ja ? u : 'Zit niet in jullie abonnement'}</small></span></li>`; })}</ul>
        ${a.contract && html`<dl class="contract">${a.contract.prijs !== null && html`<dt>Prijs, zonder btw</dt><dd>${prijs(a.contract)}</dd>`}${a.vanaf > 0 && html`<dt>Begonnen op</dt><dd>${datum(a.vanaf)}</dd>`}${a.contract.kenmerk && html`<dt>Kenmerk</dt><dd>${a.contract.kenmerk}</dd>`}</dl>`}</section>
      ${a.wens && html`<section class="panel full let"><h2>Aanvraag verstuurd</h2><p>${a.wens.by} vroeg op ${datum(a.wens.ts)} het abonnement ${PLANS[a.wens.plan]?.label ?? a.wens.plan} aan.</p><div class="acts"><button class="btn quiet" data-act="wensweg">Trek aanvraag in</button></div></section>`}
      <section class="full plannen">${Object.entries(PLANS).map(([k, p]) => { const nu = k === a.plan, past = Object.keys(SOORTEN).every(s => gebruikt[s] <= p[s]); return html`<article class="panel ${nu && 'nu'}"><header><h2>${p.label}</h2>${nu && html`<em class="rol vol">Jullie abonnement</em>`}</header><p class="note">${p.voor}</p><ul>${Object.entries(SOORTEN).map(([s, l]) => html`<li><b>${nl(p[s])}</b> ${l}</li>`)}</ul>${kan && k !== 'proef' && (past ? html`<button class="btn ${nu && 'quiet'}" data-act="wens" data-v="${k}">${nu ? 'Verlengen of vraag' : 'Aanvragen'}</button>` : html`<p class="note">Te klein voor wat je nu gebruikt.</p>`)}</article>`; })}</section>`);
  }
  const haalAbo = async () => { [abo, rekeningen] = await Promise.all([x.api('GET', '/abonnement'), x.api('GET', '/abonnement/facturen').catch(() => [])]); toonAbo(); };
  function abonnement(el) { if (!x.can('beheerder')) { location.hash = 'instellingen'; return null; } put(el, html`<div class="settings" id="avak"><p class="empty">Laden…</p></div>`); haalAbo().catch(e => toast(e.message)); return { update: () => abo && toonAbo() }; }

  /* ---------- bedrijven, alleen het hoofdaccount ---------- */
  const status = b => b.dicht ? 'Geblokkeerd' : verlopen(b.tot) ? 'Afgelopen' : b.wens ? 'Aanvraag' : b.eigen ? 'Jouw organisatie' : b.tot && dagenOver(b.tot) <= 30 ? `Nog ${dagenOver(b.tot)} ${dagenOver(b.tot) === 1 ? 'dag' : 'dagen'}` : '';
  const kort = b => { const m = limiet(b); return html`<dl class="contract"><dt>Abonnement</dt><dd>${PLANS[b.plan].label}, ${Object.entries(SOORTEN).map(([k, l]) => `${nl(m[k])} ${l}`).join(', ')}</dd><dt>Looptijd</dt><dd>${b.vanaf ? `Vanaf ${datum(b.vanaf)}. ` : ''}${looptijd(b)}</dd>${b.contract?.prijs != null && html`<dt>Prijs, zonder btw</dt><dd>${prijs(b.contract)}</dd>`}${b.contract?.kenmerk && html`<dt>Kenmerk</dt><dd>${b.contract.kenmerk}</dd>`}${b.contract?.prijs > 0 && html`<dt>Factuur</dt><dd>${b.contract.factuur?.aan ? `Vanzelf, de volgende op ${dagTekst(b.contract.factuur.volgende)}` : 'Staat uit'}</dd>`}${b.zonder.length > 0 && html`<dt>Staat uit</dt><dd>${b.zonder.map(d => DELEN[d][0]).join(', ')}</dd>`}</dl>`; };
  const wensVak = b => b.wens && html`<div class="wens"><b>Wil abonnement ${PLANS[b.wens.plan]?.label ?? b.wens.plan}</b><small>${b.wens.by}, ${datum(b.wens.ts)}</small>${b.wens.tekst && html`<p>${b.wens.tekst}</p>`}<div class="acts"><button class="btn small" data-act="wensja" data-id="${b.id}">Instellen</button><button class="btn quiet small" data-act="wensnee" data-sure data-id="${b.id}">Aanvraag weg</button></div></div>`;
  /** De automatische factuur van een bedrijf. Staat uit tot je hem aanzet. */
  const factuurVak = b => {
    const f = b.contract?.factuur ?? {}, ex = [0, 1].map(i => f.extra?.[i]), geld2 = c => c == null ? '' : (c / 100).toFixed(2).replace('.', ',');
    return html`<details class="meerabo" ${(f.aan || f.extra?.length > 0) && 'open'}><summary>Automatische factuur${f.aan && ' staat aan'}</summary><label class="laagrij"><span><b>Vanzelf een factuur sturen</b></span><input type="checkbox" role="switch" class="schuif" name="fa_aan" ${f.aan && 'checked'}></label>
      <p class="note">Betaalt het bedrijf per maand, dan komt er elke maand een factuur. Per jaar is dat één keer per jaar.</p><label>${f.aan ? 'Volgende factuur op' : 'Eerste factuur op'}<input type="date" name="fa_volgende" value="${f.volgende || dagVan(Math.max(Date.now(), b.vanaf || 0))}"></label>
      <div class="two"><label>Naam op de factuur<input name="fa_naam" maxlength="120" placeholder="Zelfde als het bedrijf" value="${f.naam ?? b.name ?? ''}"></label><label>Ter attentie van (mag leeg)<input name="fa_tav" maxlength="120" value="${f.tav ?? ''}"></label></div><div class="two"><label>Straat en huisnummer<input name="fa_adres" maxlength="120" value="${f.adres ?? ''}"></label><label>Postcode en plaats<input name="fa_plaats" maxlength="120" value="${f.plaats ?? ''}"></label></div>
      <label>E-mailadres voor facturen<input name="fa_email" type="email" maxlength="200" value="${f.email ?? b.users?.find(u => u.role === 'beheerder')?.email ?? ''}" autocomplete="off"></label>
      <p class="note"><b>Eén keer extra op de volgende factuur</b></p>${ex.map((e, i) => html`<div class="two"><label>Waarvoor<input name="fa_t${i}" maxlength="120" value="${e?.tekst ?? ''}" placeholder="${i ? '' : 'Bijvoorbeeld 3D-plaatjes'}"></label><label>Bedrag, zonder btw<input name="fa_b${i}" inputmode="decimal" value="${geld2(e?.bedrag)}"></label></div>`)}</details>`;
  };
  const velden = (b = { plan: 'proef', extra: {}, zonder: [], vanaf: Date.now(), tot: Date.now() + 30 * 864e5 }) => html`<label>Abonnement<select name="plan">${Object.entries(PLANS).map(([k, p]) => html`<option value="${k}" ${k === b.plan && 'selected'}>${p.label}: ${nl(p.devices)} assets, ${p.projects} projecten, ${p.users} gebruikers</option>`)}</select></label>
    ${!b.eigen && html`<div class="two"><label>Begint op<input type="date" name="vanaf" value="${invoer(b.vanaf)}"></label><label>Tot en met<input type="date" name="tot" value="${invoer(b.tot)}"><small>Leeg: loopt door</small></label></div>`}
    <details class="meerabo" ${(Object.keys(b.extra).length || b.zonder.length) > 0 && 'open'}><summary>Eigen limieten en onderdelen</summary><p class="note">Laat een limiet leeg om die van het abonnement te gebruiken.</p><div class="drie3">${Object.entries(SOORTEN).map(([k, l]) => html`<label>${l[0].toUpperCase() + l.slice(1)}<input type="number" name="x_${k}" min="1" max="100000" step="1" value="${b.extra[k] ?? ''}" placeholder="${PLANS[b.plan][k]}"></label>`)}</div>
      <fieldset class="rechten">${Object.entries(DELEN).map(([k, [n, u]]) => html`<label><input type="checkbox" name="d_${k}" ${!b.zonder.includes(k) && 'checked'}><span><b>${n}</b><small>${u}</small></span></label>`)}</fieldset></details>
    ${!b.eigen && html`<div id="prijsvak"></div><div class="two"><label>Prijs in euro, zonder btw<input name="prijs" inputmode="decimal" placeholder="Bijvoorbeeld 49,50" value="${b.contract?.prijs != null ? (b.contract.prijs / 100).toFixed(2).replace('.', ',') : ''}"></label><label>Per<select name="per"><option value="maand">maand</option><option value="jaar" ${b.contract?.per === 'jaar' && 'selected'}>jaar</option></select></label></div><label>Kenmerk voor de factuur<input name="kenmerk" maxlength="80" value="${b.contract?.kenmerk ?? ''}"></label><p class="note">De beheerder van dit bedrijf ziet de prijs en het kenmerk ook.</p>${factuurVak(b)}`}`;
  const ingevuld = (f, eigen) => {
    return { plan: f.plan, extra: Object.fromEntries(Object.keys(SOORTEN).filter(k => f['x_' + k]).map(k => [k, Number(f['x_' + k])])), zonder: Object.keys(DELEN).filter(k => !f['d_' + k]), ...(!eigen && { vanaf: f.vanaf ? +new Date(f.vanaf + 'T00:00') : null, tot: f.tot ? +new Date(f.tot + 'T23:59:59') : null, contract: { prijs: centen(f.prijs), per: f.per, kenmerk: f.kenmerk, factuur: { aan: !!f.fa_aan, volgende: f.fa_volgende, naam: f.fa_naam || f.name, tav: f.fa_tav, adres: f.fa_adres, plaats: f.fa_plaats, email: f.fa_email || f.email || '', extra: [0, 1].map(i => ({ tekst: f['fa_t' + i], bedrag: centenMin(f['fa_b' + i]) })).filter(e => e.tekst || e.bedrag) } } }) };
  };
  /** Rekent mee in het formulier van een bedrijf: wat kost dit pakket, of deze eigen aantallen, volgens het tarief. */
  function rekenMee() {
    const f = $('[data-form=bedrijf]', dlg), vak = $('#prijsvak'); if (!vak || !tarief) return; const v = n => f.elements[n], a = { plan: v('plan').value, extra: Object.fromEntries(['devices', 'users'].filter(k => +v('x_' + k).value > 0).map(k => [k, Math.min(100000, Math.round(+v('x_' + k).value))])) };
    for (const k of Object.keys(SOORTEN)) v('x_' + k).placeholder = PLANS[a.plan][k];
    const u = aboPrijs(a, tarief), jaar = v('per').value === 'jaar', c = jaar ? u.jaar : u.maand, m = limiet(a); let nu; try { nu = centen(v('prijs').value); } catch { nu = null; }
    renew(vak, html`<section class="rekenvak"><p><small>Volgens je tarief, voor ${nl(m.devices)} assets en ${nl(m.users)} gebruikers</small><b>${c ? `${geld(c)} per ${jaar ? 'jaar' : 'maand'}` : 'Gratis'}</b>${u.maand > 0 && html`<small>${geld(Math.round(u.perAsset))} per asset per maand</small>`}</p>${nu !== c && html`<button type="button" class="btn small" data-act="prijsover" data-v="${c}">Neem over</button>`}${u.regels && html`<details><summary>Bekijk de berekening</summary>${optelling(u, tarief, jaar)}</details>`}</section>`);
  }
  dlg.addEventListener('input', rekenMee); dlg.addEventListener('change', rekenMee);
  const nieuwForm = b => { open(html`${kop('Nieuw bedrijf')}<form data-form="bedrijf"><label>Naam van het bedrijf of de gemeente<input name="name" maxlength="120" required></label>${velden(b)}<fieldset class="rechten"><legend>Eerste beheerder</legend><p class="note">Deze persoon regelt daarna zelf de eigen gebruikers en rollen.</p></fieldset><label>Naam<input name="persoon" maxlength="120" required autocomplete="off"></label><label>E-mailadres<input name="email" type="email" required autocomplete="off"></label><div class="acts"><button class="btn">Bedrijf aanmaken</button></div></form>`); rekenMee(); };
  const geldzaken = prijzen(x, ({ assets, users }, u, t) => { tarief = t; nieuwForm({ plan: pastIn({ assets, users }) ?? 'stad', extra: { devices: assets, users }, zonder: [], vanaf: Date.now(), tot: 0, contract: { prijs: u.maand, per: 'maand', kenmerk: '' } }); });
  /** Vanuit een aanvraag: het bedrijf, de beheerder en de prijs staan al ingevuld. */
  const klant = (a, t) => { tarief = t; const n = { assets: a.assets, users: a.users || 1 }, u = a.assets ? reken(n, t) : null; nieuwForm(u ? { plan: pastIn(n) ?? 'stad', extra: { devices: n.assets, users: n.users }, zonder: [], vanaf: Date.now(), tot: 0, contract: { prijs: u.maand, per: 'maand', kenmerk: '' } } : undefined); for (const k of ['name', 'persoon', 'email']) $(`[data-form=bedrijf] [name=${k}]`, dlg).value = a[k]; };
  /** Na akkoord op een offerte: het bedrijf, het pakket, de limieten en de prijs in één keer. */
  const zetKlaar = async o => { const n = { assets: o.assets, users: o.users }, r = await x.api('POST', '/bedrijven', { name: o.org, persoon: o.naam, email: o.email, plan: pastIn(n) ?? 'stad', extra: { devices: n.assets, users: n.users }, zonder: [], vanaf: Date.now(), tot: null, contract: { prijs: o.bedrag, per: o.per, kenmerk: `Offerte ${o.nr}`, factuur: { aan: false, naam: o.org, tav: o.naam, email: o.email, extra: (eenmalig(o)?.regels ?? []).map(([tekst, bedrag]) => ({ tekst: tekst.slice(0, 120), bedrag })) } } }); uitgeklapt = r.id; klaar(`${o.org} staat klaar`, r, o.email); };
  const pasAan = (id, wens) => { const o = bedrijven.find(y => String(y.id) === id), b = wens ? { ...o, plan: o.wens.plan } : o; open(html`${kop(b.name)}<form data-form="bedrijf" data-id="${b.id}" data-wens="${wens ? 1 : ''}"><label>Naam<input name="name" maxlength="120" required value="${b.name}"></label>${velden(b)}${!b.eigen && html`<label class="check"><input type="checkbox" name="open" ${!b.dicht && 'checked'}><span>Gebruikers van dit bedrijf mogen inloggen</span></label><p class="note">Zet je dit uit, dan kan niemand van dit bedrijf meer in de app. De gegevens blijven bewaard.</p>`}<div class="acts"><button class="btn">Opslaan</button></div></form>`); rekenMee(); };
  function toonBedrijven() {
    if (!$('#blijst')) return; $('#btel').textContent = `${aantal(bedrijven.length, 'bedrijf', 'bedrijven')}, ${aantal(bedrijven.reduce((s, b) => s + b.users.length, 0), 'gebruiker', 'gebruikers')}`;
    const z = bedrijven.filter(b => [b.name, ...b.users.flatMap(u => [u.name, u.email])].join(' ').toLowerCase().includes(zoek.toLowerCase())); $('#bzoek').hidden = bedrijven.length < 6;
    renew($('#blijst'), z.length ? z.map(b => html`<section class="panel bedrijf ${(b.dicht || verlopen(b.tot)) && 'uitgezet'}"><button type="button" class="bkop" data-act="bopen" data-id="${b.id}" aria-expanded="${uitgeklapt === b.id}"><i class="avatar">${b.name[0].toUpperCase()}</i><span><b>${b.name}</b><small>${PLANS[b.plan]?.label ?? b.plan}, ${aantal(b.users.length, 'gebruiker', 'gebruikers')}</small></span>${status(b) && html`<em class="rol ${b.wens && !b.dicht && 'vol'}">${status(b)}</em>`}${icon('down', 20)}</button>
      ${uitgeklapt === b.id && html`${wensVak(b)}${kort(b)}<ul class="mensen">${b.users.map(u => rij(u, b))}</ul><div class="acts"><button class="btn" data-act="bgebruiker" data-id="${b.id}">${icon('plus', 18)}Gebruiker toevoegen</button><button class="btn quiet" data-act="baanpas" data-id="${b.id}">${icon('gear', 18)}Abonnement en bedrijf</button></div>`}</section>`) : html`<p class="empty">Geen bedrijf gevonden.</p>`);
  }
  const haalBedrijven = async () => { [bedrijven, tarief] = await Promise.all([x.api('GET', '/bedrijven'), x.api('GET', '/tarief').then(r => r.tarief, () => null)]); toonBedrijven(); };
  function bedrijvenScherm(el) {
    if (!x.S.me.hoofd) { location.hash = 'instellingen'; return null; } zoek = '';
    put(el, html`<div class="tools gtools"><p class="note" id="btel"></p><input id="bzoek" type="search" placeholder="Zoek een bedrijf of gebruiker" aria-label="Zoek een bedrijf of gebruiker" hidden><button class="btn" data-act="bnieuw">${icon('plus', 18)}Nieuw bedrijf</button></div><div class="bedrijven" id="blijst"><p class="empty">Laden…</p></div>`);
    $('#bzoek').oninput = e => { zoek = e.target.value; toonBedrijven(); }; haalBedrijven().catch(e => toast(e.message)); return {};
  }
  const bij = async () => { await x.load(); if ($('#blijst')) await haalBedrijven(); else if ($('#gvak')) await haal(); };
  return {
    klant, zetKlaar, scherm, abonnement, bedrijven: bedrijvenScherm, prijzen: geldzaken.scherm,
    act: {
      ...geldzaken.act, prijsover: e => { const f = $('[data-form=bedrijf]', dlg); f.elements.prijs.value = (e.dataset.v / 100).toFixed(2).replace('.', ','); rekenMee(); },
      wens: e => { const v = e.dataset.v, nu = v === abo.plan; open(html`${kop(nu ? 'Verlengen of vraag' : `Abonnement ${PLANS[v].label} aanvragen`)}<form data-form="wens" data-v="${v}"><p>Je aanvraag gaat naar BOR-IoT. Je betaalt nog niets en er verandert nog niets.</p><label>Bericht<textarea name="tekst" maxlength="300" rows="3" placeholder="Mag leeg blijven"></textarea></label><div class="acts"><button class="btn">Verstuur aanvraag</button></div></form>`); },
      kfpdf: e => bewaarFactuur(rekeningen.find(f => f.id === e.dataset.id)), wensweg: async () => { await x.api('DELETE', '/abonnement/wens'); toast('Aanvraag ingetrokken'); await haalAbo(); }, wensja: e => pasAan(e.dataset.id, true), wensnee: async e => { await x.api('DELETE', `/bedrijven/${e.dataset.id}/wens`); toast('Aanvraag weggehaald'); await haalBedrijven(); },
      gtab: e => { tab = e.dataset.v; toon(); }, gnieuw: () => tab === 'mensen' ? nieuweUser() : rol(), guser: e => user(e.dataset.id), grol: e => rol(e.dataset.id), grolvak: e => dlg.rolvak(e), grolals: e => x.kijkAls(rollen().find(r => r.id === e.dataset.id)),
      greset: async e => { const u = wie(e.dataset.id), r = await x.api('POST', `/users/${u.id}/reset`); if (r.mail) { dlg.close(); toast(`Er is een mail gestuurd naar ${u.email}`); } else klaar('Nieuw wachtwoord', r, u.email); },
      gweg: async e => { await x.api('DELETE', '/users/' + e.dataset.id); dlg.close(); toast('Gebruiker verwijderd'); await bij(); },
      grolweg: async e => { await x.api('DELETE', '/rollen/' + e.dataset.id); dlg.close(); toast('Rol verwijderd'); await bij(); },
      bopen: e => { uitgeklapt = uitgeklapt === e.dataset.id || String(uitgeklapt) === e.dataset.id ? null : bedrijven.find(b => String(b.id) === e.dataset.id).id; toonBedrijven(); },
      bgebruiker: e => nieuweUser(bedrijven.find(b => String(b.id) === e.dataset.id)),
      bnieuw: () => nieuwForm(),
      baanpas: e => pasAan(e.dataset.id),
    },
    form: {
      ...geldzaken.form,
      wens: async (f, el) => { await x.api('POST', '/abonnement/wens', { plan: el.dataset.v, tekst: f.tekst }); dlg.close(); toast('Je aanvraag is verstuurd'); await haalAbo(); },
      guser: async (f, el) => {
        const id = el.dataset.id, zelf = String(id) === String(x.S.me.id);
        if (id) { await x.api('PATCH', '/users/' + id, { name: f.name, ...(!zelf && { role: f.role, uit: !f.aan }) }); if (!zelf && $('.gperk', el)) await zetPerk(f, id); dlg.close(); toast('Opgeslagen'); return bij(); }
        const r = await x.api('POST', '/users', { name: f.name, email: f.email, role: f.role, ...(el.dataset.org && { org: el.dataset.org }) }); klaar(`${f.name} is toegevoegd`, r, f.email); await bij(); if (Object.keys(f).some(k => k.startsWith('g_') && f[k])) { const u = (await x.api('GET', '/users')).find(y => y.email.toLowerCase() === f.email.trim().toLowerCase()); await zetPerk(f, u?.id); await bij(); }
      },
      grol: async (f, el) => { const id = el.dataset.id, b = { naam: f.naam, rechten: Object.keys(RECHTEN).filter(k => f['r_' + k]) }; await x.api(id ? 'PUT' : 'POST', id ? '/rollen/' + id : '/rollen', b); dlg.close(); toast('Rol opgeslagen'); await bij(); },
      bedrijf: async (f, el) => {
        const id = el.dataset.id; if (id) { const b = bedrijven.find(y => String(y.id) === id); await x.api('PATCH', '/bedrijven/' + id, { name: f.name, ...ingevuld(f, b.eigen), ...(!b.eigen && { dicht: !f.open }) }); if (el.dataset.wens) await x.api('DELETE', `/bedrijven/${id}/wens`); dlg.close(); toast('Opgeslagen'); return bij(); }
        const r = await x.api('POST', '/bedrijven', { name: f.name, persoon: f.persoon, email: f.email, ...ingevuld(f) }); uitgeklapt = r.id; klaar(`${f.name} is aangemaakt`, r, f.email); await bij();
      },
    },
  };
}
