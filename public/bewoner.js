// De pagina achter de QR-sticker op een asset, voor wie hem met de gewone camera scant. Eerst akkoord, dan een anonieme melding over
// alleen deze asset. Geen naam of nummer, geen kaart, geen andere assets en geen stand.
import { PROBLEEM, problemenVan } from './shared/extra.js';
import { TYPES } from './shared/types.js';
import { html, put, $, icon, toast } from './ui.js';
import { kleed } from './beheer.js';

/** De voorkant van de site voor wie geen sticker heeft gescand: hier valt niets in te loggen of te zien. */
export function welkom() {
  document.body.dataset.scherm = 'bewoner';
  put($('#app'), html`<div class="bew klaar"><span>${icon('qr', 44)}</span><h1>Scan de QR-code</h1><p>Is er buiten iets vol, kapot of vies? Scan met de camera van je telefoon de sticker op de plek zelf. Dan kun je het anoniem melden.</p></div>`);
}

export async function bewoner(code, api) {
  const app = $('#app'), foot = html`<p class="bvoet">Werk je hier? Open de BOR-IoT app en scan de sticker daar. Dan kun je meer.</p>`;
  document.body.dataset.scherm = 'bewoner';
  let b; try { b = await api('GET', '/bord/' + code); } catch (e) { put(app, html`<div class="bew"><h1>Dat lukt niet</h1><p>${e.message}</p></div>`); return; }
  kleed(b); const t = TYPES[b.type] ?? TYPES.overig;
  const wie = b.org || 'de beheerder van deze plek', kop = html`${b.logo ? html`<img src="${b.logo}" alt="${b.org}">` : b.org && html`<p class="borg">${b.org}</p>`}<span class="bsoort">${icon(TYPES[b.type] ? b.type : 'overig', 34)}</span><h1 tabindex="-1">${b.type === 'overig' ? 'Deze plek' : t.label}</h1>`;
  const privacy = html`<details class="bprivacy"><summary>Wat gebeurt er met je melding?</summary><p>Je melding gaat naar ${wie}. Die gebruikt hem alleen om het probleem op te lossen.</p><p>We bewaren over welke plek het gaat, wat je kiest, je toelichting en het tijdstip. We vragen geen naam en geen locatie. Om de melding te versturen, verwerkt de server net als bij elke website je IP-adres; dat komt niet bij de melding te staan.</p><p>Een opgeloste melding wordt na 12 maanden verwijderd. Heb je een vraag of wil je dat je melding weg gaat? Neem dan contact op met ${b.org || 'de beheerder'}.</p></details>`;
  put(app, html`<div class="bew">${kop}<form class="bakkoord"><h2>Je maakt een anonieme melding</h2><ul>
      <li>${icon('check', 20)}<span>We vragen geen naam, telefoonnummer of locatie en slaan niet op wie je bent.</span></li>
      <li>${icon('check', 20)}<span>We versturen alleen wat er mis is met deze plek, je toelichting als je die invult, en het tijdstip.</span></li>
      <li>${icon('check', 20)}<span>Er gaat pas iets weg als je op <q>Verstuur melding</q> tikt. Je melding gaat naar ${wie}.</span></li></ul>
      <label class="bvink"><input type="checkbox" name="akkoord" required><span>Ik ga akkoord met het versturen van deze gegevens</span></label><button class="btn">Verder</button></form>${privacy}${foot}</div>`);
  $('form', app).onsubmit = e => { e.preventDefault(); melden(); scrollTo(0, 0); $('h1', app).focus(); };
  const melden = () => { put(app, html`<div class="bew">${kop}<p>Wat is er aan de hand?</p>
    <form><fieldset class="keus groot"><legend class="weg">Soort melding</legend>${problemenVan(b.type ?? 'bin').map(k => html`<label><input type="radio" name="soort" value="${k}" required><span>${PROBLEEM[k]}</span></label>`)}</fieldset>
      <label>Toelichting (mag je leeg laten)<textarea name="tekst" rows="3" maxlength="300"></textarea><small>Vul geen namen of telefoonnummers in. We bewaren niet wie je bent.</small></label><button class="btn">Verstuur melding</button></form>${privacy}</div>`);
  $('form', app).onsubmit = async e => {
    e.preventDefault(); const k = $('.btn', e.target); k.disabled = true;
    try { await api('POST', '/bord/' + code, Object.fromEntries(new FormData(e.target))); put(app, html`<div class="bew klaar"><span>${icon('check', 44)}</span><h1>Bedankt voor je melding</h1><p>${b.org || 'De beheerder'} ziet hem nu in het overzicht. Je kunt deze pagina sluiten.</p></div>`); }
    catch (err) { toast(err.message); k.disabled = false; }
  }; };
}
