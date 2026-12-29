// Offertes maken, voor het hoofdaccount. Eén klik bij een aanvraag is genoeg; alles is daarna nog aan te passen.
import { $, html, icon, put, toast } from './ui.js';
import { geld, centen } from './prijzen.js';
import { bewaarPdf, dag, eenmalig, omvang } from './offertebrief.js';
import { GEGEVENS, standVan, verloopt } from './shared/offerte.js';

const kop = t => html`<header><h2>${t}</h2><button type="button" class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>`;
const euro = c => c == null ? '' : (c / 100).toFixed(2).replace('.', ',');
const min = s => { s = String(s ?? '').trim(); return /^[-−]/.test(s) ? -centen(s.slice(1)) : centen(s); };
export const linkVan = o => `${location.origin}/?o=${o.id}`;

/** x.klaar(l): de lijst is ververst. x.bedrijf(o): zet het bedrijf klaar. */
export function offertes(x) {
  const dlg = $('#dialog'), open = h => { put(dlg, h); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; };
  let l = [], gegevens = GEGEVENS, eigen = false, vorig = null; const vind = id => l.find(o => o.id === id), van = e => vind(e.dataset.id);
  const brief = o => `mailto:${encodeURIComponent(o.email).replace('%40', '@')}?subject=${encodeURIComponent(`Offerte ${o.nr} van ${o.van.naam}`)}&body=${encodeURIComponent(`Beste ${o.naam},\n\nBedankt voor je interesse. Hier staat de offerte voor ${o.org}:\n${linkVan(o)}\n\nHet gaat om ${geld(o.bedrag)} per ${o.per}, zonder btw, voor ${omvang(o)}.${o.plaatjes ? ` Daar komen ${o.plaatjes.n.toLocaleString('nl-NL')} 3D-plaatjes bij, eenmalig ${geld(o.plaatjes.bedrag)}.` : ''} Je kunt online akkoord geven tot en met ${dag(o.tot)}. De offerte is daar ook als pdf te downloaden.\n\nHeb je nog een vraag? Dan hoor ik het graag.\n\nMet vriendelijke groet,\n${x.S.me.name}`)}`;
  const tip = o => !eigen && html`<section class="rekenvak"><p><b class="klein">Zet je bedrijfsgegevens erop</b><small>Je adres, KvK-nummer en btw-nummer staan nog niet op de offerte. Je vult ze één keer in.</small></p><button type="button" class="btn small" data-act="ogegevens" data-id="${o.id}">Invullen</button></section>`;
  const status = o => o.status === 'akkoord' ? html`<p class="ostand ja">${icon('check', 20)}<span><b>${o.antwoord.naam} is akkoord</b>, ${dag(o.antwoord.ts)}${o.antwoord.tekst && html`<br>${o.antwoord.tekst}`}</span></p>` : o.status === 'nee' ? html`<p class="ostand nee">${icon('x', 20)}<span><b>Afgewezen door ${o.antwoord.naam}</b>, ${dag(o.antwoord.ts)}${o.antwoord.tekst && html`<br>${o.antwoord.tekst}`}</span></p>`
    : o.status === 'weg' ? html`<p class="ostand nee">${icon('x', 20)}<span>Ingetrokken. De link werkt niet meer.</span></p>` : verloopt(o) ? html`<p class="ostand nee">${icon('pauze', 20)}<span>Verlopen op ${dag(o.tot)}. Pas hem aan om hem opnieuw te laten gelden.</span></p>` : html`<p class="note">Geldig tot en met ${dag(o.tot)}. Je krijgt bericht als de klant antwoord geeft.</p>`;
  /** Alles wat je met een offerte kunt doen. */
  function toon(o, nieuw) {
    const wacht = o.status === 'open' && !verloopt(o);
    open(html`${kop(nieuw ? `Offerte ${o.nr} staat klaar` : `Offerte ${o.nr}`)}<div class="okaart"><p><b>${o.org}</b><small>${o.naam}, ${o.email}</small></p><p class="prijsgroot"><b>${geld(o.bedrag)}</b> per ${o.per}</p><p class="note">Zonder btw, voor ${omvang(o)}.${eenmalig(o)?.regels.map(([t, b]) => ` Eenmalig ${b < 0 ? `${geld(-b)} korting` : geld(b)}: ${t}.`).join('') ?? ''}</p>${status(o)}</div>
      ${wacht && tip(o)}
      <div class="acts oknop">${o.status === 'akkoord' ? o.klant ? html`<p class="note">Het bedrijf staat al klaar in de app.</p>` : html`<button type="button" class="btn" data-act="obedrijf" data-id="${o.id}">${icon('bedrijf', 18)}Zet bedrijf klaar</button>` : wacht && html`<a class="btn" href="${brief(o)}">${icon('mail', 18)}Mail naar klant</a>`}
        ${wacht && html`<button type="button" class="btn quiet" data-act="copy" data-v="${linkVan(o)}">${icon('copy', 18)}Kopieer link</button>`}<button type="button" class="btn quiet" data-act="opdf" data-id="${o.id}">${icon('down', 18)}Download pdf</button>${o.status !== 'weg' && html`<a class="btn quiet" href="${linkVan(o)}" target="_blank" rel="noopener">${icon('eye', 18)}Bekijk als klant</a>`}
        ${o.status !== 'akkoord' && html`<button type="button" class="btn quiet" data-act="oaanpas" data-id="${o.id}">${icon('gear', 18)}Aanpassen</button>`}${wacht && html`<button type="button" class="btn danger" data-act="oweg" data-sure data-id="${o.id}">Trek in</button>`}${!wacht && o.status !== 'akkoord' && html`<button type="button" class="btn danger" data-act="owis" data-sure data-id="${o.id}">Verwijder</button>`}</div>`);
  }
  function formulier(o = {}, uitleg) {
    open(html`${kop(o.nr ? `Offerte ${o.nr} aanpassen` : 'Nieuwe offerte')}${uitleg && html`<p>${uitleg}</p>`}<form data-form="offerte" data-id="${o.id ?? ''}" data-aanvraag="${o.aanvraag ?? ''}"><div class="two"><label>Bedrijf of gemeente<input name="org" maxlength="120" required value="${o.org ?? ''}"></label><label>Contactpersoon<input name="naam" maxlength="120" required value="${o.naam ?? ''}" autocomplete="off"></label></div>
      <label>E-mailadres<input name="email" type="email" maxlength="200" required value="${o.email ?? ''}" autocomplete="off"></label>
      <div class="two"><label>Aantal assets<input name="assets" type="number" inputmode="numeric" min="1" max="100000" required value="${o.assets || ''}"></label><label>Aantal gebruikers<input name="users" type="number" inputmode="numeric" min="1" max="100000" required value="${o.users || 1}"></label></div>
      <div class="two"><label>Betalen per<select name="per"><option value="maand">maand</option><option value="jaar" ${o.per === 'jaar' && 'selected'}>jaar vooruit</option></select></label><label>Eigen prijs, zonder btw<input name="eigen" inputmode="decimal" value="${euro(o.eigen)}" placeholder="Volgens je tarief"><small>Leeg: de app rekent het uit</small></label></div>
      <label>3D-plaatjes met QR-code<input name="plaatjes" type="number" inputmode="numeric" min="0" max="100000" value="${o.plaatjes?.n ?? (o.plaatjes || '')}" placeholder="Geen"><small>Eenmalig, voor de prijs per stuk uit je tarief</small></label>
      <details class="meerabo" ${(o.extra || o.tekst) && 'open'}><summary>Bericht en eenmalig bedrag</summary><label>Bericht boven de prijs<textarea name="tekst" rows="3" maxlength="1000">${o.tekst ?? ''}</textarea></label><div class="two"><label>Eenmalig bedrag voor<input name="etekst" maxlength="120" value="${o.extra?.tekst ?? ''}" placeholder="Bijvoorbeeld uitleg op locatie"></label><label>Bedrag, zonder btw<input name="ebedrag" inputmode="decimal" value="${euro(o.extra?.bedrag)}"><small>Voor korting zet je er een min voor</small></label></div></details>
      <label>Hoeveel dagen geldig?<input name="dagen" type="number" inputmode="numeric" min="1" max="365" required value="${o.dagen ?? gegevens.dagen}"></label>${o.nr && html`<p class="note">De link blijft hetzelfde. Een antwoord van de klant op de vorige versie vervalt.</p>`}<div class="acts"><button class="btn">${o.nr ? 'Opslaan' : 'Maak offerte'}</button></div></form>`);
  }
  const jouw = id => { const g = { ...gegevens, email: gegevens.email || (eigen ? '' : x.S.me.email) }, v = (n, label, extra = {}) => html`<label>${label}<input name="${n}" value="${g[n]}" maxlength="${extra.max ?? 120}" ${extra.moet && 'required'} type="${extra.type ?? 'text'}" placeholder="${extra.ph ?? ''}"></label>`;
    open(html`${kop('Jouw gegevens op de offerte')}<form data-form="ogegevens" data-id="${id ?? ''}">${v('naam', 'Naam van je bedrijf', { moet: true })}<div class="two">${v('adres', 'Straat en huisnummer')}${v('plaats', 'Postcode en plaats')}</div><div class="two">${v('kvk', 'KvK-nummer', { max: 30 })}${v('btwnr', 'Btw-nummer', { max: 30 })}</div><div class="two">${v('email', 'E-mailadres', { type: 'email', max: 200 })}${v('tel', 'Telefoon', { type: 'tel', max: 30 })}</div>
      <div class="two"><label>Btw<select name="btw"><option value="21">21%</option><option value="0" ${g.btw === 0 && 'selected'}>Geen btw</option></select></label><label>Offerte blijft geldig<span class="unit"><input name="dagen" type="number" min="1" max="365" required value="${g.dagen}">dagen</span></label></div>
      <label>Afspraken (mag leeg)<textarea name="afspraken" rows="5" maxlength="2000" placeholder="Bijvoorbeeld wanneer je de factuur stuurt en hoe iemand kan opzeggen">${g.afspraken}</textarea></label><p class="note">Dit staat op nieuwe offertes. Een offerte die je al hebt verstuurd, blijft zoals hij was.</p><div class="acts"><button class="btn">Opslaan</button></div></form>`); };
  async function haal() {
    if (!x.S?.me.hoofd || x.PRE) return; const r = await x.api('GET', '/offertes'); ({ gegevens, eigen } = r); l = r.lijst; const beantwoord = o => ['akkoord', 'nee'].includes(o.status) && vorig && vorig.get(o.id) !== o.status;
    for (const o of l.filter(beantwoord)) toast(o.status === 'akkoord' ? `${o.org} is akkoord met offerte ${o.nr}` : `${o.org} wijst offerte ${o.nr} af`); vorig = new Map(l.map(o => [o.id, o.status])); x.klaar();
  }
  async function maak(v) { const o = await x.api('POST', '/offertes', v); l.unshift(o); vorig?.set(o.id, o.status); toon(o, true); await x.gemaakt?.(v); await haal(); return o; }
  let bezig = false;
  return {
    haal, van: id => l.find(o => o.aanvraag === id && o.status !== 'weg'), lijst: () => l, teDoen: () => l.filter(o => o.status === 'akkoord' && !o.klant).length, stand: standVan,
    /** Vanuit een aanvraag. Is het aantal assets bekend, dan staat de offerte er meteen. */
    async een(a) {
      const v = { org: a.org, naam: a.naam, email: a.email, assets: a.assets, users: a.users || 1, plaatjes: a.plaatjes || 0, aanvraag: a.id }; if (!a.assets) return formulier(v, 'De klant heeft niet ingevuld om hoeveel assets het gaat. Vul dat in, dan is de offerte klaar.');
      if (bezig) return; bezig = true; try { await maak(v); } finally { bezig = false; }
    },
    act: {
      onieuw: () => formulier(), ogegevens: e => jouw(e.dataset.id), otoon: e => toon(van(e)), oaanpas: e => formulier(van(e)), opdf: async e => { const o = van(e); await bewaarPdf(o, linkVan(o)); },
      oweg: async e => { await x.api('PATCH', '/offertes/' + e.dataset.id, { status: 'weg' }); dlg.close(); toast('Offerte ingetrokken'); await haal(); }, owis: async e => { await x.api('DELETE', '/offertes/' + e.dataset.id); dlg.close(); toast('Offerte verwijderd'); await haal(); },
      obedrijf: async e => { const o = van(e); e.disabled = true; try { await x.bedrijf(o); } catch (err) { e.disabled = false; throw err; } await x.api('PATCH', '/offertes/' + o.id, { klant: true }); await haal(); },
    },
    form: {
      offerte: async (f, el) => {
        const id = el.dataset.id, bedrag = min(f.ebedrag), v = { org: f.org, naam: f.naam, email: f.email, assets: Number(f.assets), users: Number(f.users), plaatjes: Number(f.plaatjes || 0), per: f.per, eigen: centen(f.eigen), tekst: f.tekst, dagen: Number(f.dagen), extra: bedrag ? { tekst: f.etekst, bedrag } : null, aanvraag: el.dataset.aanvraag };
        if (!id) return void await maak(v); const o = await x.api('PUT', '/offertes/' + id, v); await haal(); toon(vind(id) ?? o); toast('Opgeslagen');
      },
      ogegevens: async (f, el) => {
        await x.api('PUT', '/offertes/gegevens', { ...f, btw: Number(f.btw), dagen: Number(f.dagen) }); toast('Je gegevens zijn opgeslagen'); const o = vind(el.dataset.id); // vanuit een nieuwe offerte: zet ze er meteen op
        if (o) await x.api('PUT', '/offertes/' + o.id, { ...o, dagen: Number(f.dagen) }); await haal(); if (o) toon(vind(o.id)); else dlg.close();
      },
    },
  };
}
