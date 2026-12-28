// De pagina achter de QR-sticker op een asset: een bewoner meldt zonder account wat er aan de hand is.
import { PROBLEEM, problemenVan } from './shared/extra.js';
import { TYPES } from './shared/types.js';
import { html, put, $, icon, toast } from './ui.js';
import { kleed } from './beheer.js';

export async function bewoner(code, api, inloggen) {
  const app = $('#app'), foot = html`<p class="bvoet"><button class="link" data-bin>Werk je hier? Open BOR-IoT</button></p>`;
  document.body.dataset.scherm = 'bewoner';
  let b; try { b = await api('GET', '/bord/' + code); } catch (e) { put(app, html`<div class="bew"><h1>Dat lukt niet</h1><p>${e.message}</p>${foot}</div>`); $('[data-bin]').onclick = inloggen; return; }
  kleed(b); const t = TYPES[b.type] ?? TYPES.overig;
  put(app, html`<div class="bew">${b.logo ? html`<img src="${b.logo}" alt="${b.org}">` : b.org && html`<p class="borg">${b.org}</p>`}<span class="bsoort">${icon(TYPES[b.type] ? b.type : 'overig', 34)}</span><h1>${b.naam}</h1><p>${b.type === 'overig' ? '' : t.label + '. '}Wat is er aan de hand?</p>
    <form><fieldset class="keus groot"><legend class="weg">Soort melding</legend>${problemenVan(b.type ?? 'bin').map(k => html`<label><input type="radio" name="soort" value="${k}" required><span>${PROBLEEM[k]}</span></label>`)}</fieldset>
      <label>Toelichting (mag je leeg laten)<textarea name="tekst" rows="3" maxlength="300"></textarea><small>Vul geen namen of telefoonnummers in. We bewaren niet wie je bent.</small></label><button class="btn">Verstuur melding</button></form>
    <details class="bprivacy"><summary>Wat gebeurt er met je melding?</summary><p>Je melding gaat naar ${b.org || 'de beheerder van deze plek'}. Die gebruikt hem alleen om het probleem op te lossen.</p><p>We bewaren over welke plek het gaat, wat je kiest, je toelichting en het tijdstip. We vragen geen naam en geen locatie. Om de melding te versturen, verwerkt de server net als bij elke website je IP-adres; dat komt niet bij de melding te staan.</p><p>Een opgeloste melding wordt na 12 maanden verwijderd. Heb je een vraag of wil je dat je melding weg gaat? Neem dan contact op met ${b.org || 'de beheerder'}.</p></details>${foot}</div>`);
  $('[data-bin]').onclick = inloggen;
  $('form', app).onsubmit = async e => {
    e.preventDefault(); const k = $('.btn', e.target); k.disabled = true;
    try { await api('POST', '/bord/' + code, Object.fromEntries(new FormData(e.target))); put(app, html`<div class="bew klaar"><span>${icon('check', 44)}</span><h1>Bedankt voor je melding</h1><p>${b.org || 'De beheerder'} ziet hem nu in het overzicht.</p></div>`); }
    catch (err) { toast(err.message); k.disabled = false; }
  };
}
