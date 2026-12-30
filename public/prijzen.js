// Prijzen, alleen voor het hoofdaccount: het tarief instellen, de pakketten bekijken en voor elk aantal assets uitrekenen wat het kost.
import { $, html, icon, put, renew, toast } from './ui.js';
import { PLANS } from './shared/abonnement.js';
import { pakketPrijs, pastIn, reken, tariefVan } from './shared/prijs.js';

const nl = n => n.toLocaleString('nl-NL');
/** Centen als euro's. Hele bedragen zonder centen. */
export const geld = c => `€ ${(c / 100).toLocaleString('nl-NL', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
/** Leest 49,50 of 1.250 als centen; leeg is null. */
export function centen(s) {
  const p = String(s ?? '').trim().replace(/[€\s]/g, ''); if (!p) return null;
  const n = Number(p.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(p) ? p.replaceAll('.', '').replace(',', '.') : p); if (!(n >= 0)) throw new Error('Vul bedragen in als 49,50'); return Math.round(n * 100);
}
/** Als centen, maar met een min ervoor mag ook. */
export const centenMin = s => { s = String(s ?? '').trim(); return /^[-−]/.test(s) ? -centen(s.slice(1)) : centen(s); };
const invoer = c => c == null ? '' : (c / 100).toFixed(2).replace('.', ',');
export const regelNaam = r => r.soort === 'basis' ? 'Vast bedrag' : r.soort === 'users' ? `${nl(r.n)} extra ${r.n === 1 ? 'gebruiker' : 'gebruikers'} × ${geld(r.prijs)}` : `${nl(r.n)} ${r.n === 1 ? 'asset' : 'assets'} × ${geld(r.prijs)}`;
/** De optelling als lijst. */
export const optelling = (u, t, jaar) => u.regels && html`<dl class="som">${u.regels.map(r => html`<div><dt>${regelNaam(r)}</dt><dd>${geld(r.bedrag)}</dd></div>`)}${u.opMinimum && html`<div><dt>Aangevuld tot het minimum van ${geld(t.minimum)}</dt><dd></dd></div>`}<div class="tot"><dt>Per maand, afgerond</dt><dd>${geld(u.maand)}</dd></div>${jaar && html`<div class="tot"><dt>12 maanden${t.korting > 0 && `, min ${t.korting}% korting`}</dt><dd>${geld(u.jaar)}</dd></div>`}</dl>`;

/** Wat 3D-plaatjes kosten, in woorden. */
export const plaatNaam = p => `${nl(p.n)} ${p.n === 1 ? '3D-plaatje' : '3D-plaatjes'} met QR-code × ${geld(p.prijs)}`;
/** De keuze om er 3D-plaatjes bij te nemen. */
export const plaatKeus = (prijs, n) => html`<label class="plaatvink"><input type="checkbox" ${n > 0 && 'checked'}><span><b>3D-plaatjes erbij</b><small>Wij printen ze voor je, elk met de QR-code van één asset. ${geld(prijs)} per stuk, eenmalig.</small></span></label><label class="plaattal" ${!n && 'hidden'}>Hoeveel plaatjes?<input name="plaatjes" type="number" inputmode="numeric" min="1" max="100000" step="1" required value="${n || ''}" ${!n && 'disabled'}></label>`;
/** Laat de keuze werken. Het aantal loopt mee met de assets, tot iemand het zelf invult. */
export function plaatLuister(vak, assets, bij = () => {}) {
  const [vink, tal] = vak.querySelectorAll('input'); let zelf = Number(tal.value) > 0 && Number(tal.value) !== assets();
  const mee = () => { if (vink.checked && !zelf) tal.value = assets() || ''; };
  vink.onchange = () => { tal.disabled = tal.parentElement.hidden = !vink.checked; mee(); bij(); }; tal.oninput = () => { zelf = tal.value !== ''; bij(); };
  return { mee, aantal: () => { const n = Math.round(Number(tal.value)); return vink.checked && n >= 1 && n <= 100000 ? n : 0; } };
}

// De schuif loopt van 10 tot 20.000 assets, met kleine stappen onderaan en grote bovenaan.
export const LAAG = 10, HOOG = 20000, naarAantal = v => { const n = LAAG * (HOOG / LAAG) ** (v / 100), s = n < 100 ? 5 : n < 1000 ? 25 : n < 5000 ? 100 : 500; return Math.round(n / s) * s; }, naarSchuif = n => Math.max(0, Math.min(100, Math.log(n / LAAG) / Math.log(HOOG / LAAG) * 100));

export function prijzen(x, nieuwBedrijf) {
  let t = null, bewaard = null, eigen = false; const vraag = { assets: 500, users: 10 };
  const uitslag = () => reken(vraag, t);
  function leesForm() {
    const f = $('#tarief'), v = n => f.elements[n].value, g = n => centen(v(n)) ?? 0, h = n => v(n) === '' ? 0 : Number(v(n));
    return tariefVan({ basis: g('basis'), minimum: g('minimum'), gebruiker: g('gebruiker'), vrij: h('vrij'), korting: h('korting'), kostKlant: g('kostKlant'), kostAsset: g('kostAsset'), demo: g('demo'), plaatje: g('plaatje'), demoTerug: f.elements.demoTerug.checked,
      staffel: t.staffel.map((_, i) => ({ tot: i < t.staffel.length - 1 ? h('tot' + i) : null, prijs: g('prijs' + i) })), pakket: Object.fromEntries(Object.keys(PLANS).filter(k => k !== 'proef').map(k => [k, centen(v('p_' + k))])) });
  }
  function toon() {
    if (!$('#puit')) return; const u = uitslag(), past = pastIn(vraag), over = u.maand - u.kosten, pp = past && pakketPrijs(past, t);
    renew($('#puit'), html`<p class="prijsgroot"><b>${geld(u.maand)}</b> per maand</p><p class="note">${geld(Math.round(u.perAsset))} per asset per maand, zonder btw. Per jaar vooruit: ${geld(u.jaar)}${t.korting > 0 && `, met ${t.korting}% korting`}.</p>${optelling(u, t)}
      ${t.plaatje > 0 && html`<p class="note">Wil de klant ook 3D-plaatjes voor alle ${nl(vraag.assets)} assets? Dat is eenmalig ${geld(vraag.assets * t.plaatje)}.</p>`}
      ${u.kosten > 0 && html`<p class="${over < 0 ? 'nfout' : 'note'}">${over < 0 ? `Hier leg je ${geld(-over)} per maand op toe.` : `Na je eigen kosten van ${geld(u.kosten)} blijft er ${geld(over)} per maand over.`}</p>`}
      <p class="note">${past ? `Past in pakket ${PLANS[past].label}: ${geld(pp.maand)} per maand voor maximaal ${nl(PLANS[past].devices)} assets en ${nl(PLANS[past].users)} gebruikers.${pp.maand < u.maand ? ' Dat is voordeliger voor de klant.' : ''}` : 'Dit is groter dan alle pakketten. Maak er een abonnement op maat van.'}</p>
      <div class="acts"><button type="button" class="btn" data-act="prijsbedrijf">Maak een bedrijf met deze prijs</button></div>`);
    renew($('#ppak'), html`${Object.entries(PLANS).map(([k, p]) => { const r = pakketPrijs(k, t); return html`<article class="panel"><header><h2>${p.label}</h2></header><p class="prijsgroot klein"><b>${r.maand ? geld(r.maand) : 'Gratis'}</b>${r.maand > 0 && ' per maand'}</p><p class="note">${r.maand ? `${geld(Math.round(r.perAsset))} per asset bij een vol pakket. Per jaar ${geld(r.jaar)}.` : p.voor}</p><ul><li><b>${nl(p.devices)}</b> assets</li><li><b>${nl(p.users)}</b> gebruikers</li><li><b>${nl(p.projects)}</b> projecten</li></ul>${r.vast && k !== 'proef' && html`<p class="note">Eigen prijs</p>`}</article>`; })}`);
    const anders = JSON.stringify(t) !== JSON.stringify(bewaard); $('#pstand').textContent = anders ? 'Je ziet de nieuwe bedragen al in de berekening. Ze gelden pas na Opslaan.' : eigen ? 'Dit is je eigen tarief.' : 'Dit zijn startbedragen. Pas ze aan en sla ze op.';
  }
  const bij = () => { try { t = leesForm(); $('#pfout').textContent = ''; toon(); } catch (e) { $('#pfout').textContent = e.message; } };
  function vul(el) {
    const eur = (n, v, l, uitleg) => html`<label>${l}<input name="${n}" inputmode="decimal" value="${invoer(v)}">${uitleg && html`<small>${uitleg}</small>`}</label>`, num = (n, v, l, max, uitleg) => html`<label>${l}<input name="${n}" type="number" min="0" max="${max}" step="1" value="${v}">${uitleg && html`<small>${uitleg}</small>`}</label>`;
    put(el, html`<div class="settings prijzen">
      <section class="panel"><h2>Reken uit</h2><label>Aantal assets<input id="pa" type="number" min="1" max="100000" step="1" value="${vraag.assets}"></label><input id="ps" type="range" min="0" max="100" step="0.5" value="${naarSchuif(vraag.assets)}" aria-label="Aantal assets">
        <label>Aantal gebruikers<input id="pu" type="number" min="1" max="100000" step="1" value="${vraag.users}"></label><div id="puit" aria-live="polite"></div></section>
      <section class="panel"><h2>Jouw tarief</h2><p class="note" id="pstand"></p><form data-form="tarief" id="tarief">
        <div class="two">${eur('basis', t.basis, 'Vast bedrag per maand')}${eur('minimum', t.minimum, 'Minimum per maand')}</div>
        <fieldset class="staffel"><legend>Prijs per asset per maand</legend>${t.staffel.map((s, i) => html`<div>${s.tot === null ? html`<span>Alles daarboven</span>` : html`<label><span>Tot en met</span><input name="tot${i}" type="number" min="1" max="1000000" step="1" value="${s.tot}" aria-label="Tot en met hoeveel assets, stap ${i + 1}"></label>`}<label><span>€</span><input name="prijs${i}" inputmode="decimal" value="${invoer(s.prijs)}" aria-label="Prijs per asset, stap ${i + 1}"></label></div>`)}<small>Elke prijs geldt alleen voor de assets in die stap.</small></fieldset>
        <div class="two">${eur('gebruiker', t.gebruiker, 'Per extra gebruiker')}${num('vrij', t.vrij, 'Gebruikers inbegrepen', 100000)}</div>
        ${num('korting', t.korting, 'Korting bij een jaar vooruit, in procent', 100)}
        ${eur('demo', t.demo, 'Demo op locatie', 'Zonder reiskosten. Een online demo is altijd gratis. Vul 0 in als langskomen ook gratis is.')}
        <label class="vink"><input type="checkbox" name="demoTerug" ${t.demoTerug && 'checked'}>Demo terug als korting als iemand klant wordt</label>
        ${eur('plaatje', t.plaatje, '3D-plaatje met QR-code, per stuk', 'Eenmalig. De klant kiest dit erbij in de calculator en bij een offerte. Vul 0 in als je ze niet aanbiedt.')}
        <details class="meerabo" ${Object.keys(t.pakket).length > 0 && 'open'}><summary>Eigen prijs per pakket</summary><p class="note">Laat leeg om de formule te gebruiken.</p><div class="two">${Object.entries(PLANS).filter(([k]) => k !== 'proef').map(([k, p]) => eur('p_' + k, t.pakket[k], p.label))}</div></details>
        <details class="meerabo" ${(t.kostKlant || t.kostAsset) > 0 && 'open'}><summary>Je eigen kosten</summary><p class="note">Bijvoorbeeld hosting en hulp aan klanten. Dan zie je wat er overblijft. Klanten zien dit niet.</p><div class="two">${eur('kostKlant', t.kostKlant, 'Per klant per maand')}${eur('kostAsset', t.kostAsset, 'Per asset per maand')}</div></details>
        <p class="note">Met deze prijzen rekent ook de calculator op het inlogscherm. Je eigen kosten staan daar niet bij.</p>
        <p class="err" id="pfout" role="alert"></p><div class="acts"><button class="btn">Opslaan</button></div></form></section>
      <section class="full plannen" id="ppak"></section></div>`);
    const zet = (k, v) => { const n = Math.round(Number(v)); if (n >= 1 && n <= 100000) { vraag[k] = n; toon(); } };
    $('#pa').oninput = e => { zet('assets', e.target.value); $('#ps').value = naarSchuif(vraag.assets); }; $('#ps').oninput = e => { $('#pa').value = naarAantal(+e.target.value); zet('assets', $('#pa').value); }; $('#pu').oninput = e => zet('users', e.target.value);
    $('#tarief').oninput = bij; toon();
  }
  return {
    scherm(el) {
      if (!x.S.me.hoofd) { location.hash = 'instellingen'; return null; } put(el, html`<p class="empty">Laden…</p>`);
      x.api('GET', '/tarief').then(r => { if (!el.isConnected || location.hash !== '#prijzen') return; t = bewaard = tariefVan(r.tarief); eigen = r.eigen; vul(el); }).catch(e => toast(e.message)); return {};
    },
    act: { prijsbedrijf: () => nieuwBedrijf(vraag, uitslag(), t) },
    form: { tarief: async () => { const n = leesForm(); await x.api('PUT', '/tarief', n); t = bewaard = n; eigen = true; toast('Je tarief is opgeslagen'); toon(); } },
  };
}
