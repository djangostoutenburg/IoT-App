// De prijscalculator op het inlogscherm: iedereen kan uitrekenen wat BOR-IoT kost. Rekent met de openbare prijzen (shared/prijs.js).
import { $, html, icon, put, renew } from './ui.js';
import { PLANS } from './shared/abonnement.js';
import { pakketPrijs, pastIn, reken, uitOpenbaar } from './shared/prijs.js';
import { alsTekst, geld, naarAantal, naarSchuif, optelling } from './prijzen.js';

const nl = n => n.toLocaleString('nl-NL');
export async function kosten(api) {
  const dlg = $('#dialog'), kop = html`<header><h2>Wat kost BOR-IoT?</h2><button type="button" class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>`;
  put(dlg, html`${kop}<p class="note">Even kijken…</p>`); if (!dlg.open) dlg.showModal();
  let t; try { t = uitOpenbaar(await api('GET', '/prijzen')); } catch { put(dlg, html`${kop}<p class="nfout">De prijzen zijn nu niet op te halen. Controleer je verbinding en probeer het opnieuw.</p><div class="acts"><button type="button" class="btn" data-act="kosten">Opnieuw</button></div>`); return; }
  const v = { assets: 250, users: 5 }; let jaar = false;
  put(dlg, html`${kop}<div class="kosten"><p>Een asset is alles wat je bijhoudt: een prullenbak, boom, bank of speeltoestel.</p>
    <label>Hoeveel assets heb je?<input id="ka" type="number" inputmode="numeric" min="1" max="100000" step="1" value="${v.assets}"></label><input id="ks" type="range" min="0" max="100" step="0.5" value="${naarSchuif(v.assets)}" aria-label="Hoeveel assets heb je?">
    <label>Hoeveel mensen gebruiken de app?<input id="ku" type="number" inputmode="numeric" min="1" max="100000" step="1" value="${v.users}"></label>
    <div class="persoort" role="radiogroup" aria-label="Hoe wil je betalen?"><label><input type="radio" name="kper" value="maand" checked>Per maand</label><label><input type="radio" name="kper" value="jaar">Per jaar${t.korting > 0 && `, ${t.korting}% korting`}</label></div>
    <div class="kuit" id="kuit" aria-live="polite"></div><h3>Of kies een pakket</h3><div class="kpak" id="kpak"></div></div>`);
  const prijs = u => jaar ? html`${geld(u.jaar)}<small> per jaar</small>` : html`${geld(u.maand)}<small> per maand</small>`;
  function toon() {
    const u = reken(v, t), past = pastIn(v), regel = `${nl(v.assets)} assets en ${nl(v.users)} ${v.users === 1 ? 'gebruiker' : 'gebruikers'}`;
    renew($('#kuit'), html`<p class="prijsgroot"><b>${geld(jaar ? u.jaar : u.maand)}</b> per ${jaar ? 'jaar' : 'maand'}</p><p class="note">Voor ${regel}, zonder btw. Dat is ${geld(Math.round(jaar ? u.jaar / 12 / v.assets : u.perAsset))} per asset per maand.</p><details><summary>Bekijk de berekening</summary>${optelling(u, t, jaar)}</details>
      <div class="acts">${t.contact && html`<a class="btn" href="${`mailto:${t.contact}?subject=${encodeURIComponent('Aanvraag BOR-IoT')}&body=${encodeURIComponent(alsTekst(v, u) + '\n\nNaam en organisatie:\n')}`}">Vraag aan</a>`}<button type="button" class="btn quiet" data-act="copy" data-v="${alsTekst(v, u)}">Kopieer berekening</button></div>`);
    renew($('#kpak'), html`${Object.entries(PLANS).filter(([k]) => k !== 'proef').map(([k, p]) => html`<button type="button" class="${k === past && 'past'}" data-pak="${k}"><span><b>${p.label}</b><small>Tot ${nl(p.devices)} assets en ${nl(p.users)} gebruikers</small></span><em>${prijs(pakketPrijs(k, t))}</em></button>`)}`);
  }
  const zet = (k, s) => { const n = Math.round(Number(s)); if (n >= 1 && n <= 100000) { v[k] = n; toon(); } };
  $('#ka').oninput = e => { zet('assets', e.target.value); $('#ks').value = naarSchuif(v.assets); }; $('#ks').oninput = e => { $('#ka').value = naarAantal(+e.target.value); zet('assets', $('#ka').value); }; $('#ku').oninput = e => zet('users', e.target.value);
  $('.persoort', dlg).onchange = e => { jaar = e.target.value === 'jaar'; toon(); };
  $('#kpak').onclick = e => { const k = e.target.closest('[data-pak]')?.dataset.pak; if (!k) return; v.assets = $('#ka').value = PLANS[k].devices; v.users = $('#ku').value = PLANS[k].users; $('#ks').value = naarSchuif(v.assets); toon(); };
  toon();
}
