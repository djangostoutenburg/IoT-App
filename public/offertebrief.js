// De offerte zelf: als pdf en als pagina voor de klant. De klant opent hem met de link uit de mail, zonder account.
import { $, html, icon, put, toast } from './ui.js';
import { geld, regelNaam } from './prijzen.js';
import { breedte, kort, pdf } from './pdf.js';
import { metBtw, standVan, verloopt } from './shared/offerte.js';

const nl = n => n.toLocaleString('nl-NL'), KL = '#0b6b34', GRIJS = '#52655a';
export const dag = t => new Date(t).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
const precies = c => `${c < 0 ? '- ' : ''}€ ${(Math.abs(c) / 100).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const omvang = o => `${nl(o.assets)} ${o.assets === 1 ? 'asset' : 'assets'} en ${nl(o.users)} ${o.users === 1 ? 'gebruiker' : 'gebruikers'}`;
/** De regels boven het totaal: [omschrijving, bedrag of null]. */
function regels(o) {
  if (!o.som) return [[`BOR-IoT voor ${omvang(o)}`, o.bedrag]];
  const m = o.som, som = m.regels.reduce((s, r) => s + r.bedrag, 0), rond = m.maand - som;
  return [...m.regels.map(r => [regelNaam(r), r.bedrag]), ...(rond ? [[m.opMinimum ? `Aangevuld tot het minimum van ${geld(m.minimum)}` : 'Afronding', rond]] : []), ...(o.per === 'jaar' ? [['Per maand', m.maand], [`12 maanden vooruit${m.korting ? `, min ${m.korting}% korting` : ''}`, m.jaar]] : [])];
}
const wat = ['Alles in de buitenruimte op één kaart', 'Rondes, planning en navigatie van stop naar stop', 'Meldingen van bewoners via de QR-code', 'De app op telefoon, tablet en computer'];
const anders = o => o.som && o.per === 'maand' && `Liever een jaar vooruit betalen? Dan is het ${geld(o.som.jaar)} per jaar, zonder btw. Laat het weten, dan pas ik de offerte aan.`;
const totalen = (c, o) => { const t = metBtw(c, o.btw); return o.btw ? [['Zonder btw', t.ex], [`${o.btw}% btw`, t.btw], ['Met btw', t.in]] : [['Totaal', t.ex]]; };

export function offertePdf(o, link) {
  const d = pdf(`Offerte ${o.nr}, ${o.org}`), g = o.van; let y = 60;
  const ruimte = n => { if (y + n > 812) { d.nieuw().vlak(0, 0, 595, 8, KL); y = 52; } };
  const alinea = (t, maat = 10, o2 = {}, max = 511) => { for (const deel of String(t).split(/\r?\n/)) { let r = ''; for (const w of deel.split(' ')) { if (r && breedte(r + ' ' + w, maat, o2.vet) > max) { ruimte(maat * 1.5); d.tekst(42, y, r, { maat, ...o2 }); y += maat * 1.5; r = w; } else r = r ? r + ' ' + w : w; } ruimte(maat * 1.5); d.tekst(42, y, kort(r, maat, o2.vet, max), { maat, ...o2 }); y += maat * 1.5; } };
  const lijst = (l, streep) => l.forEach(([a, b], i) => { const vet = i === l.length - 1 && l.length > 1; ruimte(24); if (vet && streep) d.vlak(42, y - 14, 511, 1, KL); d.tekst(42, y, kort(a, 10, vet, 390), { maat: 10, vet }).tekst(553, y, precies(b), { maat: 10, vet, rechts: true }); y += 7; if (!vet) d.vlak(42, y, 511, .5, '#dfe6e1'); y += 15; });
  d.vlak(0, 0, 595, 8, KL).tekst(42, y, kort(g.naam, 20, true, 280), { maat: 20, vet: true, kleur: KL });
  let r = 48; for (const t of [g.adres, g.plaats, g.email, g.tel, g.kvk && `KvK ${g.kvk}`, g.btwnr && `Btw ${g.btwnr}`].filter(Boolean)) { d.tekst(553, r, kort(t, 9, false, 210), { maat: 9, kleur: GRIJS, rechts: true }); r += 13; }
  y = Math.max(112, r + 22); d.tekst(42, y, 'Offerte', { maat: 28, vet: true }); y += 30;
  const top = y; [['Voor', o.org, o.naam, o.email], ['Nummer', o.nr], ['Datum', dag(o.ts)], ['Geldig tot en met', dag(o.tot)]].forEach(([k, ...v], i) => { const x = [42, 262, 342, 440][i]; d.tekst(x, top, k, { maat: 8.5, vet: true, kleur: GRIJS }); v.forEach((t, j) => d.tekst(x, top + 16 + j * 14, kort(t, 10, j === 0 && i === 0, i ? 113 : 205), { maat: 10, vet: j === 0 && i === 0 })); });
  y = top + 70; if (o.tekst) { alinea(o.tekst); y += 10; }
  ruimte(60); d.tekst(42, y, `BOR-IoT voor ${omvang(o)}`, { maat: 14, vet: true }); y += 20; for (const t of wat) { ruimte(16); d.vlak(42, y - 6, 4, 4, KL).tekst(53, y, t, { maat: 10 }); y += 15; } y += 12;
  if (o.som) { ruimte(50); d.tekst(42, y, 'Zo is de prijs opgebouwd, per maand', { maat: 8.5, vet: true, kleur: GRIJS }); y += 7; d.vlak(42, y, 511, 1, KL); y += 16; for (const [a, b] of regels(o)) { ruimte(24); d.tekst(42, y, kort(a, 10, false, 390), { maat: 10 }).tekst(553, y, precies(b), { maat: 10, rechts: true }); y += 7; d.vlak(42, y, 511, .5, '#dfe6e1'); y += 15; } y += 10; }
  ruimte(96); d.vlak(42, y - 8, 511, 12 + totalen(1, o).length * 19, '#eaf6ec'); d.tekst(56, y + 9, `Prijs per ${o.per}`, { maat: 12, vet: true }); y += 9;
  totalen(o.bedrag, o).forEach(([a, b], i, l) => { const vet = i === l.length - 1; d.tekst(300, y, a, { maat: 11, vet }).tekst(539, y, precies(b), { maat: 11, vet, rechts: true }); y += 19; }); y += 18;
  if (o.extra) { ruimte(80); d.tekst(42, y, 'Eenmalig', { maat: 12, vet: true }); y += 20; const t = totalen(o.extra.bedrag, o); t[0][0] = o.extra.tekst + (o.btw ? ', zonder btw' : ''); lijst(t, true); y += 8; }
  if (anders(o)) { alinea(anders(o), 9, { kleur: GRIJS }); y += 8; }
  if (g.afspraken) { ruimte(50); d.tekst(42, y, 'Afspraken', { maat: 12, vet: true }); y += 18; alinea(g.afspraken, 9.5); y += 8; }
  ruimte(70); d.vlak(42, y - 4, 511, 1, KL); y += 16;
  if (o.status === 'akkoord') { d.tekst(42, y, 'Akkoord', { maat: 12, vet: true, kleur: KL }); y += 17; alinea(`${o.antwoord.naam} ging op ${new Date(o.antwoord.ts).toLocaleString('nl-NL', { dateStyle: 'long', timeStyle: 'short' })} online akkoord met deze offerte.`); if (o.antwoord.tekst) alinea(`Bericht: ${o.antwoord.tekst}`); }
  else if (link) { d.tekst(42, y, 'Akkoord geven', { maat: 12, vet: true }); y += 17; alinea('Open deze link, vul je naam in en druk op Akkoord. Printen of tekenen is niet nodig.'); alinea(link, 10, { kleur: KL, vet: true }); }
  return d.maak();
}
export function bewaarPdf(o, link) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([offertePdf(o, link)], { type: 'application/pdf' })); a.download = `offerte-${o.nr}-${o.org.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
}

/** De offerte op het scherm, voor de klant en voor het hoofdaccount. */
export function blad(o) {
  const g = o.van, tot = totalen(o.bedrag, o), dl = l => html`<dl class="som">${l.map(([a, b], i) => html`<div class="${i === l.length - 1 && l.length > 1 && 'tot'}"><dt>${a}</dt><dd>${precies(b)}</dd></div>`)}</dl>`;
  return html`<header class="okop"><b>${g.naam}</b><small>${[g.adres, g.plaats].filter(Boolean).join(', ')}</small></header>
    <h1 tabindex="-1">Offerte voor ${o.org}</h1><dl class="contract"><dt>Nummer</dt><dd>${o.nr}</dd><dt>Voor</dt><dd>${o.naam}</dd><dt>Datum</dt><dd>${dag(o.ts)}</dd><dt>Geldig tot en met</dt><dd>${dag(o.tot)}</dd></dl>${o.tekst && html`<p class="otekst">${o.tekst}</p>`}
    <section class="oprijs"><p class="prijsgroot"><b>${geld(o.bedrag)}</b> per ${o.per}</p><p class="note">${o.btw ? `Zonder btw. Met ${o.btw}% btw is het ${precies(metBtw(o.bedrag, o.btw).in)}.` : 'Zonder btw.'} Voor ${omvang(o)}.</p>
      <details><summary>Bekijk de berekening</summary>${o.som && html`<dl class="som">${regels(o).map(([a, b]) => html`<div><dt>${a}</dt><dd>${precies(b)}</dd></div>`)}</dl>`}${dl(tot)}</details></section>
    ${o.extra && html`<section><h2>Eenmalig</h2>${dl(totalen(o.extra.bedrag, o).map(([a, b], i) => [i ? a : o.extra.tekst + (o.btw ? ', zonder btw' : ''), b]))}</section>`}
    <section><h2>Dit krijg je</h2><ul class="okrijg">${wat.map(t => html`<li>${icon('check', 19)}<span>${t}</span></li>`)}</ul></section>
    ${g.afspraken && html`<section><h2>Afspraken</h2><p class="otekst">${g.afspraken}</p></section>`}`;
}

export async function offertePagina(code, api) {
  const app = $('#app'); document.body.dataset.scherm = 'bewoner'; document.title = 'Offerte'; let o;
  try { o = await api('GET', '/offerte/' + code); } catch (e) { put(app, html`<div class="bew"><h1>Dat lukt niet</h1><p>${e.message}</p></div>`); return; }
  const g = o.van, vraag = (g.email || g.tel) && html`<p class="bvoet">Vraag over deze offerte? ${g.email && html`Mail <a href="mailto:${g.email}?subject=${encodeURIComponent('Offerte ' + o.nr)}">${g.email}</a>`}${g.email && g.tel && ' of bel '}${!g.email && 'Bel '}${g.tel && html`<a href="tel:${g.tel.replace(/[^\d+]/g, '')}">${g.tel}</a>`}.</p>`;
  document.title = `Offerte ${o.nr}`;
  if (o.status === 'weg') return void put(app, html`<div class="bew"><h1>Deze offerte geldt niet meer</h1><p>Hij is ingetrokken. Neem contact op voor een nieuwe.</p>${vraag}</div>`);
  const pdfknop = html`<button type="button" class="btn quiet" id="opdf">${icon('down', 19)}Download als pdf</button>`;
  const slot = o.status === 'akkoord' ? html`<section class="oklaar"><span>${icon('check', 30)}</span><div><h2>Je bent akkoord</h2><p>${o.antwoord.naam}, ${dag(o.antwoord.ts)}. ${g.naam} neemt contact op om te beginnen. Bewaar de pdf voor je administratie.</p></div></section>${pdfknop}`
    : o.status === 'nee' ? html`<section class="oklaar nee"><div><h2>Je hebt deze offerte afgewezen</h2><p>Van gedachten veranderd? Neem dan contact op.</p></div></section>${pdfknop}`
    : verloopt(o) ? html`<section class="oklaar nee"><div><h2>Deze offerte is verlopen</h2><p>Neem contact op voor een nieuwe.</p></div></section>${pdfknop}`
    : html`${anders(o) && html`<p class="note">${anders(o)}</p>`}${pdfknop}<form class="oakkoord"><h2>Akkoord geven</h2><label>Je naam<input name="naam" maxlength="120" required autocomplete="name"></label><label>Bericht (mag leeg)<textarea name="tekst" rows="2" maxlength="500"></textarea></label>
      <label class="bvink"><input type="checkbox" name="ja" required><span>Ik ga namens ${o.org} akkoord met deze offerte van ${geld(o.bedrag)} per ${o.per}, zonder btw${o.extra ? ', en het eenmalige bedrag' : ''}</span></label><p class="err" role="alert"></p><button class="btn" value="akkoord">Akkoord</button><button class="ustop" value="nee" formnovalidate>Nee, ik wil dit niet</button></form>`;
  put(app, html`<div class="bew offerte">${blad(o)}${slot}${vraag}</div>`);
  $('#opdf').onclick = () => bewaarPdf(o, location.href); const f = $('form', app); if (!f) return;
  f.onsubmit = async e => {
    e.preventDefault(); const k = e.submitter ?? $('.btn', f), status = k.value === 'nee' ? 'nee' : 'akkoord', fout = $('.err', f), naam = f.elements.naam.value; fout.textContent = '';
    if (status === 'nee') { if (!naam.trim()) { fout.textContent = 'Vul eerst je naam in.'; f.elements.naam.focus(); return; } if (!k.dataset.zeker) { k.dataset.zeker = 1; k.textContent = 'Druk nog een keer om af te wijzen'; return; } }
    f.querySelectorAll('button').forEach(b => { b.disabled = true; });
    try { await api('POST', '/offerte/' + code, { status, naam, tekst: f.elements.tekst.value, versie: o.versie }); toast(status === 'akkoord' ? 'Bedankt, je akkoord is verstuurd' : 'Je antwoord is verstuurd'); await offertePagina(code, api); scrollTo(0, status === 'akkoord' ? document.body.scrollHeight : 0); $('.oklaar')?.scrollIntoView({ block: 'center' }); }
    catch (err) { fout.textContent = err.message; f.querySelectorAll('button').forEach(b => { b.disabled = false; }); }
  };
}
