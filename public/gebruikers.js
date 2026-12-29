// Voor de beheerder: wie werkt er mee, welke rol heeft iedereen en wat mag een rol. Voor het hoofdaccount: de bedrijven.
import { $, html, icon, put, renew, toast } from './ui.js';
import { PLANS } from './shared/types.js';
import { RECHTEN, ROLLEN_MAX, alleRollen } from './shared/rechten.js';

const kop = t => html`<header><h2>${t}</h2><button type="button" class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>`;
const groepen = [...new Set(Object.values(RECHTEN).map(r => r[0]))].map(g => [g, Object.entries(RECHTEN).filter(([, r]) => r[0] === g)]);
const aantal = (n, een, meer) => `${n} ${n === 1 ? een : meer}`;

export function gebruikers(x) {
  const dlg = $('#dialog'), open = h => { put(dlg, h); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; };
  let tab = 'mensen', l = [], bedrijven = [], zoek = '', uitgeklapt = null; // het bedrijf dat openstaat
  const rollen = () => alleRollen(x.S.org.rollen), wie = id => [...l, ...bedrijven.flatMap(b => b.users)].find(u => String(u.id) === String(id)), van = id => bedrijven.find(b => b.users.some(u => String(u.id) === String(id)));
  const rolNaam = (u, b) => (b?.rollen ?? rollen()).find(r => r.id === u.role)?.naam ?? 'Onbekende rol';
  const rij = (u, b) => html`<li class="${u.uit && 'uitgezet'}"><button type="button" data-act="guser" data-id="${u.id}" ${u.hoofd && String(u.id) !== String(x.S.me.id) && 'disabled'}><i class="avatar">${u.name[0].toUpperCase()}</i><span><b>${u.name}${String(u.id) === String(x.S.me.id) ? ' (jij)' : ''}</b><small>${u.email}</small></span><em class="rol ${u.role === 'beheerder' && 'vol'}">${u.uit ? 'Staat uit' : u.hoofd ? 'Hoofdaccount' : rolNaam(u, b)}</em>${icon('next', 18)}</button></li>`;
  const wachtwoord = (r, email) => r.proef ? html`<p class="note">In deze proefversie kan niemand echt inloggen. Je ziet alleen hoe het werkt.</p>`
    : html`<p>Tijdelijk wachtwoord voor <b>${email}</b>. Geef het zelf door, je ziet het maar één keer.</p><div class="secret"><code>${r.password}</code><button type="button" class="btn small" data-act="copy" data-v="${r.password}">Kopieer</button></div><p class="note">Inloggen gaat op ${location.origin}/inloggen. Laat diegene daarna bij Instellingen een eigen wachtwoord kiezen.</p>`;
  const klaar = (titel, r, email) => open(html`${kop(titel)}${wachtwoord(r, email)}<div class="acts"><button type="button" class="btn" data-act="wclose">Klaar</button></div>`);
  const keuze = (lijst, nu) => html`<label>Rol<select name="role">${lijst.map(r => html`<option value="${r.id}" ${r.id === nu && 'selected'}>${r.naam}</option>`)}</select></label>`;

  /* ---------- gebruikers en rollen ---------- */
  const kaart = r => { const n = l.filter(u => u.role === r.id).length; return html`<section class="panel rolkaart"><header><h2>${r.naam}</h2><small>${n ? aantal(n, 'gebruiker', 'gebruikers') : 'Niemand'}</small></header>
    <ul>${Object.entries(RECHTEN).map(([k, [, naam]]) => { const mag = r.rechten.includes(k); return html`<li class="${mag ? 'ja' : 'nee'}">${icon(mag ? 'check' : 'x', 17)}<span>${naam}<span class="sr">${mag ? ': mag wel' : ': mag niet'}</span></span></li>`; })}</ul>
    ${r.id === 'beheerder' ? html`<p class="note">Mag altijd alles, ook gebruikers en rollen beheren. Deze rol staat vast.</p>` : html`<div class="acts"><button class="btn quiet" data-act="grol" data-id="${r.id}">${icon('gear', 18)}Aanpassen</button></div>`}</section>`; };
  function toon() {
    if (!$('#gvak')) return; const f = u => `${u.name} ${u.email} ${rolNaam(u)}`.toLowerCase().includes(zoek.toLowerCase()), z = l.filter(f);
    document.querySelectorAll('[data-act=gtab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === tab)); $('#gzoek').hidden = tab !== 'mensen' || l.length < 8;
    renew($('#gnieuw'), tab === 'mensen' ? html`${icon('plus', 18)}Gebruiker toevoegen` : html`${icon('plus', 18)}Nieuwe rol`); $('#gnieuw').hidden = tab === 'rollen' && rollen().length >= ROLLEN_MAX;
    renew($('#gvak'), tab === 'mensen' ? html`<ul class="panel mensen">${z.length ? z.map(u => rij(u)) : html`<li class="empty">${l.length ? 'Niemand gevonden.' : 'Laden…'}</li>`}</ul>` : html`<div class="rolvak">${rollen().map(kaart)}</div>`);
  }
  const haal = async () => { l = await x.api('GET', '/users'); toon(); };
  function scherm(el) {
    if (!x.can('beheerder')) { location.hash = 'instellingen'; return null; }
    put(el, html`<div class="tools gtools"><div class="seg"><button data-act="gtab" data-v="mensen">Gebruikers</button><button data-act="gtab" data-v="rollen">Rollen en rechten</button></div><input id="gzoek" type="search" placeholder="Zoek een gebruiker" aria-label="Zoek een gebruiker" value="${zoek}" hidden><button class="btn" id="gnieuw" data-act="gnieuw"></button></div><div id="gvak"></div>`);
    $('#gzoek').oninput = e => { zoek = e.target.value; toon(); }; toon(); haal().catch(e => toast(e.message)); return {};
  }
  const nieuweUser = b => open(html`${kop(b ? `Gebruiker bij ${b.name}` : 'Gebruiker toevoegen')}<form data-form="guser" data-org="${b?.id ?? ''}"><label>Naam<input name="name" maxlength="120" required autocomplete="off"></label><label>E-mailadres<input name="email" type="email" required autocomplete="off"></label>${keuze(b?.rollen ?? rollen(), 'medewerker')}<div class="acts"><button class="btn">Toevoegen</button></div></form>`);
  function user(id) {
    const u = wie(id), b = van(id), zelf = String(u.id) === String(x.S.me.id), ander = b && !b.eigen;
    open(html`${kop(u.name)}<p class="note">${u.email}${ander ? `, ${b.name}` : ''}</p><form data-form="guser" data-id="${u.id}"><label>Naam<input name="name" maxlength="120" required value="${u.name}"></label>
      ${zelf ? html`<p class="note">Je eigen rol kan alleen een andere beheerder aanpassen. Je wachtwoord wijzig je bij Instellingen.</p>` : html`${keuze(ander ? b.rollen : rollen(), u.role)}<label class="check"><input type="checkbox" name="aan" ${!u.uit && 'checked'}><span>Mag inloggen</span></label>`}
      <div class="acts"><button class="btn">Opslaan</button>${!zelf && html`<button type="button" class="btn quiet" data-act="greset" data-sure data-id="${u.id}">Nieuw wachtwoord</button><button type="button" class="btn danger" data-act="gweg" data-sure data-id="${u.id}">Verwijder</button>`}</div></form>
      ${!zelf && html`<p class="note">Werkt iemand even niet? Zet dan <b>Mag inloggen</b> uit. Een verwijderd e-mailadres kun je niet altijd opnieuw toevoegen.</p>`}`);
  }
  function rol(id) {
    const r = id ? rollen().find(y => y.id === id) : { naam: '', rechten: ['werk', 'meld'], eigen: true };
    open(html`${kop(id ? `Rol ${r.naam}` : 'Nieuwe rol')}<form data-form="grol" data-id="${id ?? ''}">${r.eigen && html`<label>Naam<input name="naam" maxlength="40" required value="${r.naam}" placeholder="Bijvoorbeeld Hovenier"></label>`}
      <p class="note">Bekijken mag iedereen die kan inloggen. Kies wat deze rol verder mag.</p>${groepen.map(([g, rs]) => html`<fieldset class="rechten"><legend>${g}</legend>${rs.map(([k, [, naam, uitleg]]) => html`<label><input type="checkbox" name="r_${k}" ${r.rechten.includes(k) && 'checked'}><span><b>${naam}</b><small>${uitleg}</small></span></label>`)}</fieldset>`)}
      <div class="acts"><button class="btn">Opslaan</button>${id && r.eigen && html`<button type="button" class="btn danger" data-act="grolweg" data-sure data-id="${id}">Verwijder rol</button>`}</div></form>`);
  }

  /* ---------- bedrijven, alleen het hoofdaccount ---------- */
  const plannen = nu => html`<label>Abonnement<select name="plan">${Object.entries(PLANS).map(([k, p]) => html`<option value="${k}" ${k === nu && 'selected'}>${p.label}: ${p.devices} assets, ${p.projects} projecten</option>`)}</select></label>`;
  function toonBedrijven() {
    if (!$('#blijst')) return; $('#btel').textContent = `${aantal(bedrijven.length, 'bedrijf', 'bedrijven')}, ${aantal(bedrijven.reduce((s, b) => s + b.users.length, 0), 'gebruiker', 'gebruikers')}`;
    const z = bedrijven.filter(b => [b.name, ...b.users.flatMap(u => [u.name, u.email])].join(' ').toLowerCase().includes(zoek.toLowerCase())); $('#bzoek').hidden = bedrijven.length < 6;
    renew($('#blijst'), z.length ? z.map(b => html`<section class="panel bedrijf ${b.dicht && 'uitgezet'}"><button type="button" class="bkop" data-act="bopen" data-id="${b.id}" aria-expanded="${uitgeklapt === b.id}"><i class="avatar">${b.name[0].toUpperCase()}</i><span><b>${b.name}</b><small>${PLANS[b.plan]?.label ?? b.plan}, ${aantal(b.users.length, 'gebruiker', 'gebruikers')}</small></span>${(b.dicht || b.eigen) && html`<em class="rol">${b.dicht ? 'Geblokkeerd' : 'Jouw organisatie'}</em>`}${icon('down', 20)}</button>
      ${uitgeklapt === b.id && html`<ul class="mensen">${b.users.map(u => rij(u, b))}</ul><div class="acts"><button class="btn" data-act="bgebruiker" data-id="${b.id}">${icon('plus', 18)}Gebruiker toevoegen</button><button class="btn quiet" data-act="baanpas" data-id="${b.id}">${icon('gear', 18)}Bedrijf aanpassen</button></div>`}</section>`) : html`<p class="empty">Geen bedrijf gevonden.</p>`);
  }
  const haalBedrijven = async () => { bedrijven = await x.api('GET', '/bedrijven'); toonBedrijven(); };
  function bedrijvenScherm(el) {
    if (!x.S.me.hoofd) { location.hash = 'instellingen'; return null; } zoek = '';
    put(el, html`<div class="tools gtools"><p class="note" id="btel"></p><input id="bzoek" type="search" placeholder="Zoek een bedrijf of gebruiker" aria-label="Zoek een bedrijf of gebruiker" hidden><button class="btn" data-act="bnieuw">${icon('plus', 18)}Nieuw bedrijf</button></div><div class="bedrijven" id="blijst"><p class="empty">Laden…</p></div>`);
    $('#bzoek').oninput = e => { zoek = e.target.value; toonBedrijven(); }; haalBedrijven().catch(e => toast(e.message)); return {};
  }
  const bij = async () => { await x.load(); if ($('#blijst')) await haalBedrijven(); else if ($('#gvak')) await haal(); };
  return {
    scherm, bedrijven: bedrijvenScherm,
    act: {
      gtab: e => { tab = e.dataset.v; toon(); }, gnieuw: () => tab === 'mensen' ? nieuweUser() : rol(), guser: e => user(e.dataset.id), grol: e => rol(e.dataset.id),
      greset: async e => { const u = wie(e.dataset.id), r = await x.api('POST', `/users/${u.id}/reset`); if (r.mail) { dlg.close(); toast(`Er is een mail gestuurd naar ${u.email}`); } else klaar('Nieuw wachtwoord', r, u.email); },
      gweg: async e => { await x.api('DELETE', '/users/' + e.dataset.id); dlg.close(); toast('Gebruiker verwijderd'); await bij(); },
      grolweg: async e => { await x.api('DELETE', '/rollen/' + e.dataset.id); dlg.close(); toast('Rol verwijderd'); await bij(); },
      bopen: e => { uitgeklapt = uitgeklapt === e.dataset.id || String(uitgeklapt) === e.dataset.id ? null : bedrijven.find(b => String(b.id) === e.dataset.id).id; toonBedrijven(); },
      bgebruiker: e => nieuweUser(bedrijven.find(b => String(b.id) === e.dataset.id)),
      bnieuw: () => open(html`${kop('Nieuw bedrijf')}<form data-form="bedrijf"><label>Naam van het bedrijf of de gemeente<input name="name" maxlength="120" required></label>${plannen('proef')}<fieldset class="rechten"><legend>Eerste beheerder</legend><p class="note">Deze persoon regelt daarna zelf de eigen gebruikers en rollen.</p></fieldset><label>Naam<input name="persoon" maxlength="120" required autocomplete="off"></label><label>E-mailadres<input name="email" type="email" required autocomplete="off"></label><div class="acts"><button class="btn">Bedrijf aanmaken</button></div></form>`),
      baanpas: e => { const b = bedrijven.find(y => String(y.id) === e.dataset.id); open(html`${kop(b.name)}<form data-form="bedrijf" data-id="${b.id}"><label>Naam<input name="name" maxlength="120" required value="${b.name}"></label>${plannen(b.plan)}${!b.eigen && html`<label class="check"><input type="checkbox" name="open" ${!b.dicht && 'checked'}><span>Gebruikers van dit bedrijf mogen inloggen</span></label><p class="note">Zet je dit uit, dan kan niemand van dit bedrijf meer in de app. De gegevens blijven bewaard.</p>`}<div class="acts"><button class="btn">Opslaan</button></div></form>`); },
    },
    form: {
      guser: async (f, el) => {
        const id = el.dataset.id, zelf = String(id) === String(x.S.me.id);
        if (id) { await x.api('PATCH', '/users/' + id, { name: f.name, ...(!zelf && { role: f.role, uit: !f.aan }) }); dlg.close(); toast('Opgeslagen'); return bij(); }
        const r = await x.api('POST', '/users', { name: f.name, email: f.email, role: f.role, ...(el.dataset.org && { org: el.dataset.org }) }); klaar(`${f.name} is toegevoegd`, r, f.email); await bij();
      },
      grol: async (f, el) => { const id = el.dataset.id, b = { naam: f.naam, rechten: Object.keys(RECHTEN).filter(k => f['r_' + k]) }; await x.api(id ? 'PUT' : 'POST', id ? '/rollen/' + id : '/rollen', b); dlg.close(); toast('Rol opgeslagen'); await bij(); },
      bedrijf: async (f, el) => {
        const id = el.dataset.id; if (id) { const b = bedrijven.find(y => String(y.id) === id); await x.api('PATCH', '/bedrijven/' + id, { name: f.name, plan: f.plan, ...(!b.eigen && { dicht: !f.open }) }); dlg.close(); toast('Opgeslagen'); return bij(); }
        const r = await x.api('POST', '/bedrijven', f); uitgeklapt = r.id; klaar(`${f.name} is aangemaakt`, r, f.email); await bij();
      },
    },
  };
}
