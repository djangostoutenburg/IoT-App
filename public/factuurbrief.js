// De factuur op het scherm: als pagina achter de link in de mail, en de knop om hem als pdf te bewaren.
import { $, html, icon, put, toast } from './ui.js';
import { mooiIban, standVan, teLaat, totaal } from './shared/factuur.js';
import { eNaam, efactuur, kanE } from './shared/efactuur.js';
import { KOR, factuurPdf } from './shared/factuurpdf.js';

export const euro = c => `${c < 0 ? '- ' : ''}€ ${(Math.abs(c) / 100).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const dagTekst = d => new Date(d + 'T12:00:00Z').toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const linkVan = f => `${location.origin}/?f=${f.id}`;
export function bewaar(data, naam, soort = 'application/pdf') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: soort })); a.download = naam; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); }
export const bewaarFactuur = f => bewaar(factuurPdf(f, linkVan(f)), `${f.soort === 'credit' ? 'creditfactuur' : 'factuur'}-${f.nr}.pdf`);
export const bewaarE = f => bewaar(efactuur(f), eNaam(f), 'application/xml');
export const stempel = f => html`<em class="fstand ${f.status === 'betaald' ? 'ja' : teLaat(f) ? 'laat' : f.status === 'open' ? 'open' : ''}">${standVan(f)}</em>`;

export async function factuurPagina(code, api) {
  const app = $('#app'); document.body.dataset.scherm = 'bewoner'; document.title = 'Factuur'; let f;
  try { f = await api('GET', '/factuur/' + code); } catch (e) { put(app, html`<div class="bew"><h1>Dat lukt niet</h1><p>${e.message}</p></div>`); return; }
  const v = f.van, t = totaal(f), credit = f.soort === 'credit'; document.title = `Factuur ${f.nr}`;
  const slot = f.status === 'betaald' ? html`<section class="oklaar"><span>${icon('check', 30)}</span><div><h2>Betaald</h2><p>Bedankt. Je hoeft niets meer te doen.</p></div></section>` : f.status === 'credit' ? html`<section class="oklaar nee"><div><h2>Deze factuur is vervallen</h2><p>Je hoeft hem niet te betalen.</p></div></section>`
    : credit ? html`<section class="oklaar nee"><div><h2>Creditfactuur</h2><p>Factuur ${f.bij} vervalt hiermee.</p></div></section>`
    : html`<section class="fbetaal"><h2>${teLaat(f) ? 'Deze factuur is te laat' : `Betaal voor ${dagTekst(f.verval)}`}</h2><p>Maak het bedrag over en zet het betaalkenmerk erbij.</p><dl><dt>Bedrag</dt><dd>${euro(t.in)}</dd><dt>Op naam van</dt><dd>${v.naam}</dd></dl>${[['Rekening', mooiIban(v.iban), v.iban], ['Betaalkenmerk', f.nr, f.nr]].map(([a, b, c]) => html`<button type="button" class="fkopie" data-kopie="${c}"><span><small>${a}</small><b>${b}</b></span>${icon('copy', 20)}</button>`)}</section>`;
  put(app, html`<div class="offerte"><header class="ohero"><p class="omerk"><img src="icon.svg" width="34" height="34" alt="">${v.naam}</p><div class="oklant"><div><p>${credit ? 'Creditfactuur' : 'Factuur'} voor</p><h1 tabindex="-1">${f.aan.naam}</h1><p>${f.aan.tav}</p></div><p class="obedrag"><b>${euro(t.in)}</b><span>${f.btw ? `met ${f.btw}% btw` : 'zonder btw'}</span></p></div></header>
    <div class="oblad"><dl class="ofeit"><div><dt>Nummer</dt><dd>${f.nr}</dd></div><div><dt>Datum</dt><dd>${dagTekst(f.dag)}</dd></div>${!f.los && html`<div><dt>Van</dt><dd>${dagTekst(f.periode.van)}</dd></div><div><dt>Tot en met</dt><dd>${dagTekst(f.periode.tot)}</dd></div>`}</dl>${f.kenmerk && html`<p class="otekst">Jullie kenmerk: ${f.kenmerk}</p>`}
      <section><h2>Waarvoor</h2><dl class="som">${f.regels.map(r => html`<div><dt>${r.tekst}</dt><dd>${euro(r.bedrag)}</dd></div>`)}</dl><div class="ototaal"><p><b>Totaal</b><b>${euro(t.in)}</b></p>${f.btw ? html`<p><span>Waarvan ${f.btw}% btw</span><span>${euro(t.btw)}</span></p>` : html`<p><span>${KOR}</span></p>`}</div></section>
      <p class="ovan">${[v.naam, v.adres, v.plaats, v.kvk && `KvK ${v.kvk}`, v.btwnr && `Btw ${v.btwnr}`].filter(Boolean).join(', ')}</p></div>
    <aside class="ozij">${slot}<button type="button" class="btn quiet" id="fpdf">${icon('down', 19)}Download als pdf</button>${kanE(f) && html`<button type="button" class="btn quiet" id="fxml">${icon('down', 19)}Download e-factuur</button>`}${v.email && html`<p class="bvoet">Vraag over deze factuur? Mail <a href="mailto:${v.email}?subject=${encodeURIComponent('Factuur ' + f.nr)}">${v.email}</a>.</p>`}</aside></div>`);
  app.querySelectorAll('[data-kopie]').forEach(b => { b.onclick = () => navigator.clipboard.writeText(b.dataset.kopie).then(() => toast('Gekopieerd'), () => toast('Kopiëren lukte niet')); });
  if ($('#fxml')) $('#fxml').onclick = () => bewaarE(f);
  $('#fpdf').onclick = () => { try { bewaarFactuur(f); } catch { toast('De pdf maken lukte niet. Probeer het opnieuw.'); } };
}
