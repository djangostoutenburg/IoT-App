// De velden uit een bestek: soort beheer, waar je op moet letten, kwaliteitsniveau, uitvoerder en bestek. Voor een asset en voor één deel ervan.
import { BEHEER, NIVEAU, beheerKleur, beheerNaam, soortNaam, vinkNamen, vinkjes } from './shared/kenmerk.js';
import { html, icon } from './ui.js';

const NAAM = { gras: 'Wat voor gras is het?', haag: 'Wat voor haag is het?', plantvak: 'Wat staat erin?', tree: 'Wat voor boom is het?', bloembak: 'Wat staat erin?', veld: 'Wat voor veld is het?' };
const keus = (naam, waarde, aan, tekst, uitleg, soort = 'checkbox', kleur) => html`<label class="vink"><input type="${soort}" name="${naam}" value="${waarde}" ${aan && 'checked'}><span>${icon('check', 16)}${kleur && html`<i class="kleurstip" style="--k:${kleur}"></i>`}<b>${tekst}</b>${uitleg && html`<small>${uitleg}</small>`}</span></label>`;
/** heel: de naam van de asset als dit een deel ervan is; leeg betekent dan hetzelfde als de asset. */
export const beheerVelden = (type, c, heel) => html`${BEHEER[type] && html`<fieldset class="vinken"><legend>${NAAM[type]}</legend><div>${keus('beheer', '', !c.beheer, heel ? `Zoals ${heel}` : 'Niet ingevuld', '', 'radio')}${Object.entries(BEHEER[type]).map(([k, [n, u]]) => keus('beheer', k, c.beheer === k, n, u, 'radio', beheerKleur(type, k)))}</div></fieldset>`}
  <details class="meergeg" ${c.kenmerk?.length > 0 && 'open'}><summary>Waar moet je op letten?${c.kenmerk?.length > 0 && ` (${c.kenmerk.length})`}</summary><div class="vinken"><div>${Object.entries(vinkjes(type)).map(([k, n]) => keus('ken_' + k, '1', c.kenmerk?.includes(k), n))}</div></div></details>`;
export const niveauVeld = (c, heel) => html`<label>Kwaliteitsniveau<select name="niveau"><option value="">${heel ? `Zoals ${heel}` : 'Niet ingevuld'}</option>${Object.entries(NIVEAU).map(([k, l]) => html`<option value="${k}" ${k === c.niveau && 'selected'}>${l}</option>`)}</select></label>`;
/** Wat er in het formulier staat. f: de velden als { naam: waarde }. */
export const leesBeheer = f => ({ beheer: f.beheer || null, niveau: f.niveau || null, kenmerk: Object.keys(f).filter(k => k.startsWith('ken_')).map(k => k.slice(4)) });
/** Kort voor op het kaartje. */
export const beheerRegel = (type, c) => { const n = beheerNaam(type, c), l = [c?.niveau && `niveau ${c.niveau}`, c?.uitvoerder].filter(Boolean), v = vinkNamen(type, c); return n || l.length || v.length ? html`<div class="tbeheer">${n && html`<span class="vast"><i class="kleurstip" style="--k:${beheerKleur(type, c.beheer)}"></i>${n}</span>`}${l.map(s => html`<span class="vast">${s}</span>`)}${v.map(s => html`<span>${s}</span>`)}</div>` : ''; };
const stip = s => { const k = beheerKleur(...s.split(':')); return k && html`<i class="kleurstip" style="--k:${k}"></i>`; };
/** Voor welke soorten een ronde is, als labels. Leeg als hij voor alles is. */
export const soortRij = l => l?.length > 0 && html`<div class="tbeheer">${l.map(s => html`<span class="vast">${stip(s)}${soortNaam(s)}</span>`)}</div>`;
/** Knoppen om een of meer soorten te kiezen. l: [[sleutel, aantal]], aan: de gekozen sleutels of null voor alles. */
export const soortKnoppen = (vraag, l, aan) => html`<fieldset class="vinken rsoorten"><legend>${vraag}</legend><div><button type="button" data-act="rsoort" data-v="" aria-pressed="${!aan}">Alles</button>${l.map(([s, n]) => html`<button type="button" data-act="rsoort" data-v="${s}" aria-pressed="${!!aan?.includes(s)}">${stip(s)}${soortNaam(s)}<small>${n}</small></button>`)}</div></fieldset>`;
/** Eén soort kiezen voor veel assets tegelijk. nu: undefined is niet wijzigen, null is leegmaken. */
export const soortKeus = (type, nu) => BEHEER[type] && html`<fieldset class="vinken"><legend>${NAAM[type]}</legend><div>${keus('b_' + type, '-', nu === undefined, 'Niet wijzigen', '', 'radio')}${Object.entries(BEHEER[type]).map(([k, [n]]) => keus('b_' + type, k, nu === k, n, '', 'radio', beheerKleur(type, k)))}${keus('b_' + type, '', nu === null, 'Leegmaken', '', 'radio')}</div></fieldset>`;
export const niveauKeus = nu => html`<label class="wniveau">Kwaliteitsniveau<select name="niveau"><option value="-">Niet wijzigen</option>${Object.entries(NIVEAU).map(([k, l]) => html`<option value="${k}" ${k === nu && 'selected'}>${l}</option>`)}<option value="" ${nu === null && 'selected'}>Leegmaken</option></select></label>`;
