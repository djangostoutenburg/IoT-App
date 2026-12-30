// De offerte zelf: als pdf en als pagina voor de klant. De klant opent hem met de link uit de mail, zonder account.
import { $, html, icon, put, toast } from './ui.js';
import { geld, plaatNaam, regelNaam } from './prijzen.js';
import { breedte, kort, pdf } from './shared/pdf.js';
import { metBtw, verloopt } from './shared/offerte.js';

const nl = n => n.toLocaleString('nl-NL'), KL = '#14803a', DIEP = '#0b3d1e', ZACHT = '#eaf6ec', GRIJS = '#52655a';
export const dag = t => new Date(t).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
const precies = c => `${c < 0 ? '- ' : ''}€ ${(Math.abs(c) / 100).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const omvang = o => `${nl(o.assets)} ${o.assets === 1 ? 'asset' : 'assets'} en ${nl(o.users)} ${o.users === 1 ? 'gebruiker' : 'gebruikers'}`;
/** De regels boven het totaal: [omschrijving, bedrag of null]. */
function regels(o) {
  if (!o.som) return [[`BOR-IoT voor ${omvang(o)}`, o.bedrag]];
  const m = o.som, som = m.regels.reduce((s, r) => s + r.bedrag, 0), rond = m.maand - som;
  return [...m.regels.map(r => [regelNaam(r), r.bedrag]), ...(rond ? [[m.opMinimum ? `Aangevuld tot het minimum van ${geld(m.minimum)}` : 'Afronding', rond]] : []), ...(o.per === 'jaar' ? [['Per maand', m.maand], [`12 maanden vooruit${m.korting ? `, min ${m.korting}% korting` : ''}`, m.jaar]] : [])];
}
const wat = [['map', 'Alles op één kaart', 'Bomen, bakken, banken en speelplekken'], ['nav', 'Rondes en navigatie', 'Van stop naar stop, met planning'], ['qr', 'Meldingen van bewoners', 'Scannen en melden, zonder account'], ['phone', 'Op elk apparaat', 'Telefoon, tablet en computer']];
const anders = o => o.som && o.per === 'maand' && `Liever een jaar vooruit betalen? Dan is het ${geld(o.som.jaar)} per jaar, zonder btw. Laat het weten, dan pas ik de offerte aan.`;
const totalen = (c, o) => { const t = metBtw(c, o.btw); return o.btw ? [['Zonder btw', t.ex], [`${o.btw}% btw`, t.btw], ['Met btw', t.in]] : [['Totaal', t.ex]]; };

/** Alles wat de klant één keer betaalt: 3D-plaatjes en een vrij bedrag, of null. */
export function eenmalig(o) { const l = [...(o.plaatjes ? [[plaatNaam(o.plaatjes), o.plaatjes.bedrag]] : []), ...(o.extra ? [[o.extra.tekst, o.extra.bedrag]] : [])]; return l.length ? { regels: l, som: l.reduce((s, r) => s + r[1], 0) } : null; }
const eenRijen = o => { const e = eenmalig(o), t = totalen(e.som, o); return e.regels.length > 1 ? [...e.regels, ...t] : [[e.regels[0][0] + (o.btw ? ', zonder btw' : ''), e.som], ...t.slice(1)]; };

/** De kop van de pdf: de tekening van het inlogscherm met het logo erop. */
export async function kopbeeld(b, h, plaat) {
  const laad = async src => { const i = new Image(); i.src = src; await i.decode(); return i; }, [stad, merk] = await Promise.all([laad('poster.webp'), laad('icon.svg')]), s = 2.6, c = Object.assign(document.createElement('canvas'), { width: Math.round(b * s), height: Math.round(h * s) }), g = c.getContext('2d');
  const sh = stad.naturalWidth * h / b; g.drawImage(stad, 0, stad.naturalHeight * .1, stad.naturalWidth, sh, 0, 0, c.width, c.height); g.fillStyle = '#fff'; g.beginPath(); g.roundRect(32 * s, 26 * s, plaat * s, 48 * s, 12 * s); g.fill(); g.drawImage(merk, 40 * s, 34 * s, 32 * s, 32 * s);
  return [c.toDataURL('image/jpeg', .86), c.width, c.height];
}
export async function offertePdf(o, link) {
  const d = pdf(`Offerte ${o.nr}, ${o.org}`), g = o.van, L = 32, R = 563, B = R - L, LICHT = '#bfe3c8'; let y;
  const naam = kort(g.naam, 17, true, 300), plaat = breedte(naam, 17, true) + 66, [beeld, qr] = await Promise.all([kopbeeld(595, 190, plaat).catch(() => null), import('./vendor/qr.js').catch(() => null)]);
  const ruimte = n => { if (y + n > 792) { d.nieuw().vlak(0, 0, 595, 10, DIEP); y = 48; } };
  const breek = (t, maat, vet, max) => String(t).split(/\r?\n/).flatMap(deel => { const uit = []; let r = ''; for (const w of deel.split(' ')) { if (r && breedte(r + ' ' + w, maat, vet) > max) { uit.push(r); r = w; } else r = r ? r + ' ' + w : w; } return [...uit, kort(r, maat, vet, max)]; });
  const alinea = (t, maat = 10, stijl = {}) => { for (const r of breek(t, maat, stijl.vet, B)) { ruimte(maat * 1.5); d.tekst(L, y, r, { maat, ...stijl }); y += maat * 1.55; } };
  const titel = t => { ruimte(60); d.tekst(L, y, t, { maat: 13, vet: true, kleur: DIEP }); y += 20; };
  const rij = (a, b, streep = true) => { ruimte(20); d.tekst(L, y, kort(a, 10, false, 400), { maat: 10 }).tekst(R, y, precies(b), { maat: 10, rechts: true }); if (streep) d.vlak(L, y + 7, B, .6, '#dfe6e1'); y += 21; };
  const vink = (x, yy, r, k = KL) => d.rond(x - r, yy - r, r * 2, r * 2, r, k).lijn([[x - r * .42, yy + r * .02], [x - r * .1, yy + r * .36], [x + r * .46, yy - r * .32]], r * .2, '#ffffff');

  // kop: tekening, afzender en het donkere vlak met klant en prijs
  if (beeld) d.afbeelding(...beeld).plaats(0, 0, 595, 190); else d.vlak(0, 0, 595, 190, '#8fcf74').rond(L, 26, plaat, 48, 12, '#ffffff');
  d.tekst(82, 56, naam, { maat: 17, vet: true, kleur: DIEP });
  const om = breek(o.org, 22, true, 310).length > 2 ? 17 : 22, or = om + 3, alle = breek(o.org, om, true, 310), org = alle.length > 3 ? [...alle.slice(0, 2), kort(alle.slice(2).join(' ') + '…', om, true, 310)] : alle, vlakH = (om < 22 ? 82 : 78) + org.length * or; d.rond(L, 146, B, vlakH, 18, DIEP).tekst(L + 22, 175, 'Offerte voor', { maat: 11, kleur: LICHT });
  org.forEach((t, i) => d.tekst(L + 22, 198 + i * or, t, { maat: om, vet: true, kleur: '#ffffff' })); const na = 198 + org.length * or - (om < 22 ? 0 : 4); d.tekst(L + 22, na, kort(o.naam, 10.5, false, 300), { maat: 10.5, kleur: LICHT }).tekst(L + 22, na + 15, kort(o.email, 10.5, false, 300), { maat: 10.5, kleur: LICHT });
  const t = metBtw(o.bedrag, o.btw), mid = 146 + vlakH / 2; d.tekst(R - 22, mid + 2, geld(o.bedrag), { maat: 36, vet: true, kleur: '#ffffff', rechts: true }).tekst(R - 22, mid + 21, `per ${o.per}, zonder btw`, { maat: 11, kleur: LICHT, rechts: true });
  y = 146 + vlakH + 26; [['Offertenummer', o.nr], ['Datum', dag(o.ts)], ['Geldig tot en met', dag(o.tot)], ['Omvang', omvang(o)]].forEach(([k, v], i) => { const x = [L, 144, 262, 384][i]; d.tekst(x, y, k, { maat: 8.5, kleur: GRIJS }).tekst(x, y + 15, kort(v, 10, true, i === 3 ? 179 : 112), { maat: 10, vet: true }); });
  y += 28; d.vlak(L, y, B, .6, '#cfdad2'); y += 25; if (o.tekst) { alinea(o.tekst, 10.5); y += 10; }

  titel('Dit krijg je'); y += 2; wat.forEach(([, a, b], i) => { const x = L + (i % 2) * 272, yy = y + Math.floor(i / 2) * 34; vink(x + 9, yy + 1, 9); d.tekst(x + 27, yy - 1, a, { maat: 10.5, vet: true }).tekst(x + 27, yy + 12, b, { maat: 9, kleur: GRIJS }); }); y += 78;
  titel(o.som ? 'Zo is de prijs opgebouwd' : 'De prijs'); if (o.som) for (const [a, b] of regels(o)) rij(a, b);
  const som = totalen(o.bedrag, o), sh = 22 + (som.length > 1 ? 18 : 0); ruimte(sh + 14); d.rond(L, y - 10, B, sh + 8, 10, ZACHT).tekst(L + 14, y + 9, `Prijs per ${o.per}`, { maat: 12, vet: true, kleur: DIEP }).tekst(R - 14, y + 9, precies(t.ex), { maat: 12, vet: true, kleur: DIEP, rechts: true });
  if (o.btw) d.tekst(L + 14, y + 26, `Met ${o.btw}% btw (${precies(t.btw)})`, { maat: 9.5, kleur: GRIJS }).tekst(R - 14, y + 26, precies(t.in), { maat: 9.5, kleur: GRIJS, rechts: true }); y += sh + 20;
  if (eenmalig(o)) { y += 6; const l = eenRijen(o); ruimte(26 + l.length * 21); titel('Eenmalig'); for (const [a, b] of l) rij(a, b); y += 4; }
  if (o.status !== 'akkoord' && anders(o)) { alinea(anders(o), 9, { kleur: GRIJS }); y += 8; }
  if (g.afspraken) { y += 6; titel('Afspraken'); alinea(g.afspraken, 9.5); y += 6; }

  // akkoord: een knop om op te klikken en een code om te scannen, of het bewijs
  if (o.status === 'akkoord') {
    const l = [...breek(`${o.antwoord.naam} ging op ${new Date(o.antwoord.ts).toLocaleString('nl-NL', { dateStyle: 'long', timeStyle: 'short' })} online akkoord met deze offerte.`, 10, false, 420), ...(o.antwoord.tekst ? breek(`Bericht: ${o.antwoord.tekst}`, 10, false, 420) : [])], h = Math.max(74, 50 + l.length * 15);
    ruimte(h + 6); d.rond(L, y, B, h, 16, ZACHT); vink(L + 38, y + h / 2, 18); d.tekst(L + 72, y + 28, 'Akkoord', { maat: 15, vet: true, kleur: DIEP }); l.forEach((r, i) => d.tekst(L + 72, y + 46 + i * 15, r, { maat: 10 }));
  } else if (o.status === 'open' && link) {
    ruimte(118); d.rond(L, y, B, 112, 16, DIEP).tekst(L + 22, y + 31, 'Akkoord? Dat regel je online', { maat: 15, vet: true, kleur: '#ffffff' }).tekst(L + 22, y + 48, 'Vul je naam in en druk op Akkoord. Tekenen of printen is niet nodig.', { maat: 9.5, kleur: LICHT });
    d.rond(L + 22, y + 62, 172, 32, 10, '#ffffff').tekst(L + 22 + (172 - breedte('Bekijk en geef akkoord', 11, true)) / 2, y + 82, 'Bekijk en geef akkoord', { maat: 11, vet: true, kleur: DIEP }).link(L + 22, y + 62, 172, 32, link);
    if (qr) { const q = qr.qrcode(0, 'M'); q.addData(link); q.make(); const n = q.getModuleCount(), z = 74 / n, qx = R - 101, qy = y + 13; d.rond(qx - 6, qy - 0, 86, 86, 8, '#ffffff'); for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) { let e = k; while (e < n && q.isDark(r, e)) e++; if (e > k) { d.vlak(qx + k * z, qy + 6 + r * z, (e - k) * z, z + .05, '#000000'); k = e; } } }
  }
  const voet = [g.naam, g.adres, g.plaats, g.email, g.tel, g.kvk && `KvK ${g.kvk}`, g.btwnr && `Btw ${g.btwnr}`].filter(Boolean).join('  |  ');
  return d.elk((i, n) => d.vlak(L, 806, B, .6, '#cfdad2').tekst(L, 822, kort(voet, 8, false, B - 60), { maat: 8, kleur: GRIJS }).tekst(R, 822, `${i} van ${n}`, { maat: 8, kleur: GRIJS, rechts: true })).maak();
}
export async function bewaarPdf(o, link) {
  const data = await offertePdf(o, link), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'application/pdf' })); a.download = `offerte-${o.nr}-${o.org.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
}

/** De offerte op het scherm. */
const dl = l => html`<dl class="som">${l.map(([a, b]) => html`<div><dt>${a}</dt><dd>${precies(b)}</dd></div>`)}</dl>`;
const kopvlak = o => html`<header class="ohero"><p class="omerk"><img src="icon.svg" width="34" height="34" alt="">${o.van.naam}</p><div class="oklant"><div><p>Offerte voor</p><h1 tabindex="-1">${o.org}</h1><p>${o.naam}</p></div><p class="obedrag"><b>${geld(o.bedrag)}</b><span>per ${o.per}, zonder btw</span></p></div></header>`;
const blad = o => html`<dl class="ofeit"><div><dt>Nummer</dt><dd>${o.nr}</dd></div><div><dt>Datum</dt><dd>${dag(o.ts)}</dd></div><div><dt>Geldig tot en met</dt><dd>${dag(o.tot)}</dd></div><div><dt>Omvang</dt><dd>${omvang(o)}</dd></div></dl>${o.tekst && html`<p class="otekst">${o.tekst}</p>`}
    <section><h2>Dit krijg je</h2><ul class="okrijg">${wat.map(([i, a, b]) => html`<li><i>${icon(i, 22)}</i><span><b>${a}</b><small>${b}</small></span></li>`)}</ul></section>
    <section><h2>${o.som ? 'Zo is de prijs opgebouwd' : 'De prijs'}</h2>${o.som && dl(regels(o))}<div class="ototaal"><p><b>Prijs per ${o.per}</b><b>${precies(o.bedrag)}</b></p>${o.btw > 0 && html`<p><span>Met ${o.btw}% btw</span><span>${precies(metBtw(o.bedrag, o.btw).in)}</span></p>`}</div></section>
    ${eenmalig(o) && html`<section><h2>Eenmalig</h2>${dl(eenRijen(o))}</section>`}
    ${o.van.afspraken && html`<section><h2>Afspraken</h2><p class="otekst">${o.van.afspraken}</p></section>`}
    <p class="ovan">${[o.van.naam, o.van.adres, o.van.plaats, o.van.kvk && `KvK ${o.van.kvk}`, o.van.btwnr && `Btw ${o.van.btwnr}`].filter(Boolean).join(', ')}</p>`;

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
    : html`<form class="oakkoord"><h2>Akkoord geven</h2><label>Je naam<input name="naam" maxlength="120" required autocomplete="name"></label><label>Bericht (mag leeg)<textarea name="tekst" rows="2" maxlength="500"></textarea></label>
      <label class="bvink"><input type="checkbox" name="ja" required><span>Ik ga namens ${o.org} akkoord met deze offerte van ${geld(o.bedrag)} per ${o.per}, zonder btw${eenmalig(o) ? `, en eenmalig ${precies(eenmalig(o).som)}` : ''}</span></label><p class="err" role="alert"></p><button class="btn" value="akkoord">Akkoord</button><button class="ustop" value="nee" formnovalidate>Nee, ik wil dit niet</button></form>${pdfknop}${anders(o) && html`<p class="note">${anders(o)}</p>`}`;
  put(app, html`<div class="offerte">${kopvlak(o)}<div class="oblad">${blad(o)}</div><aside class="ozij">${slot}${vraag}</aside></div>`);
  $('#opdf').onclick = () => bewaarPdf(o, location.href).catch(() => toast('De pdf maken lukte niet. Probeer het opnieuw.')); const f = $('form', app); if (!f) return;
  f.onsubmit = async e => {
    e.preventDefault(); const k = e.submitter ?? $('.btn', f), status = k.value === 'nee' ? 'nee' : 'akkoord', fout = $('.err', f), naam = f.elements.naam.value; fout.textContent = '';
    if (status === 'nee') { if (!naam.trim()) { fout.textContent = 'Vul eerst je naam in.'; f.elements.naam.focus(); return; } if (!k.dataset.zeker) { k.dataset.zeker = 1; k.textContent = 'Druk nog een keer om af te wijzen'; return; } }
    f.querySelectorAll('button').forEach(b => { b.disabled = true; });
    try { await api('POST', '/offerte/' + code, { status, naam, tekst: f.elements.tekst.value, versie: o.versie }); toast(status === 'akkoord' ? 'Bedankt, je akkoord is verstuurd' : 'Je antwoord is verstuurd'); await offertePagina(code, api); scrollTo(0, status === 'akkoord' ? document.body.scrollHeight : 0); $('.oklaar')?.scrollIntoView({ block: 'center' }); }
    catch (err) { fout.textContent = err.message; f.querySelectorAll('button').forEach(b => { b.disabled = false; }); }
  };
}
