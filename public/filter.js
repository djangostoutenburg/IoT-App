// Bepaalt welke assets je op de kaart ziet: per soort aan of uit, en eventueel alleen wat aandacht nodig heeft. De keuze blijft per project bewaard op dit apparaat.
import { TYPES } from './shared/types.js';
import { BEHEER, beheerKleur } from './shared/kenmerk.js';
import { html, put, renew, $, icon } from './ui.js';

const LET_OP = ['crit', 'warn', 'offline'];

/** x: toegang tot de app. Geeft de keuze van het huidige project. */
export function kaartfilter(x) {
  const sleutel = () => 'laag-' + x.P.id, lees = () => { const k = x.store.get(sleutel()); return { uit: Array.isArray(k.uit) ? k.uit : [], letop: k.letop === true, perk: k.perk === true, vlak: k.vlak === true }; }, zet = k => x.store.set(sleutel(), k);
  const sub = d => `${d.type}:${d.config?.beheer ?? ''}`;
  return {
    lees, zet, sub,
    zien: l => { const k = lees(); return l.filter(d => !k.uit.includes(d.type) && !k.uit.includes(sub(d)) && (!k.letop || LET_OP.includes(d.status))); },
    /** Zorgt dat deze asset te zien is, bijvoorbeeld omdat je hem net hebt geplaatst of opent. */
    laatZien: d => { const k = lees(), uit = k.uit.filter(t => t !== d.type && t !== sub(d)), letop = k.letop && LET_OP.includes(d.status); if (uit.length !== k.uit.length || letop !== k.letop) zet({ ...k, uit, letop }); },
  };
}

/** Het venster met de lagen op deze kaart. anders() wordt aangeroepen als de keuze verandert. */
export function filtervak(el, x, f, anders) {
  const paneel = document.createElement('section'); paneel.className = 'bgt lagen'; paneel.setAttribute('aria-label', 'Lagen op de kaart'); paneel.hidden = true; el.append(paneel);
  put(paneel, html`<header><h2>Wat wil je zien?</h2><button type="button" class="iconbtn" data-f="dicht" aria-label="Sluiten">${icon('x', 20)}</button></header><div class="lijst"></div><p role="status"></p><div class="acts"><button type="button" class="btn quiet" data-f="alles">Alles aan</button><button type="button" class="btn quiet" data-f="niets">Alles uit</button></div>`);
  const soorten = () => Object.keys(TYPES).filter(t => x.S.devices.some(d => d.type === t));
  /** Per soort beheer apart aan of uit te zetten, zodra er bij een asset iets is ingevuld. */
  const onder = (t, l) => { const hier = l.filter(d => d.type === t); return BEHEER[t] && hier.some(d => d.config?.beheer) ? [...Object.entries(BEHEER[t]).map(([b, [n]]) => [b, n]), ['', 'Niet ingevuld']].map(([b, n]) => [b, n, hier.filter(d => (d.config?.beheer ?? '') === b).length]).filter(y => y[2]) : []; };
  function update() {
    const k = f.lees(), l = x.S.devices, n = f.zien(l).length, knop = $('[data-knop=filter]', el); if (knop) { knop.classList.toggle('aan', n < l.length); knop.title = n < l.length ? `Lagen kiezen, ${l.length - n} verborgen` : 'Lagen kiezen'; knop.setAttribute('aria-label', knop.title); knop.setAttribute('aria-expanded', !paneel.hidden); }
    if (paneel.hidden) return;
    renew($('.lijst', paneel), html`<label class="laagrij los"><i>${icon('bell', 20)}</i><span>Alleen wat aandacht nodig heeft</span><input type="checkbox" role="switch" data-soort="" ${k.letop && 'checked'}></label>${x.S.gebieden?.length > 0 && !x.eigenGebied() && html`<label class="laagrij los"><i>${icon('gebied', 20)}</i><span>Gebieden inkleuren</span><input type="checkbox" role="switch" data-soort="*" ${k.perk && 'checked'}></label>`}${l.some(d => d.config?.vorm) && html`<label class="laagrij los"><i>${icon('layers', 20)}</i><span>Vlakken altijd tonen</span><input type="checkbox" role="switch" data-soort="#" ${k.vlak && 'checked'}></label>`}${soorten().map(t => html`${html`<label class="laagrij"><i>${icon(t, 20)}</i><span>${TYPES[t].plural}<small>${l.filter(d => d.type === t).length}</small></span><input type="checkbox" role="switch" data-soort="${t}" ${!k.uit.includes(t) && 'checked'}></label>`}${!k.uit.includes(t) && onder(t, l).map(([b, naam, n]) => html`<label class="laagrij onder"><i>${b && html`<b class="kleurstip" style="--k:${beheerKleur(t, b)}"></b>`}</i><span>${naam}<small>${n}</small></span><input type="checkbox" role="switch" data-soort="${t}:${b}" ${!k.uit.includes(`${t}:${b}`) && 'checked'}></label>`)}`)}`);
    $('p', paneel).textContent = n === l.length ? `Alle ${l.length} assets staan op de kaart.` : `${n} van ${l.length} assets op de kaart.`;
  }
  paneel.onchange = e => { const t = e.target.dataset.soort, k = f.lees(); if (t === undefined) return; f.zet(t === '#' ? { ...k, vlak: e.target.checked } : t === '*' ? { ...k, perk: e.target.checked } : t ? { ...k, uit: e.target.checked ? k.uit.filter(y => y !== t) : [...k.uit, t] } : { ...k, letop: e.target.checked }); anders(); $(`[data-soort="${t}"]`, paneel)?.focus(); };
  let weg = 0; // op de telefoon schuift de kaart omhoog, zodat je boven het venster ziet wat er verandert
  const open = (aan = paneel.hidden) => { if (aan !== paneel.hidden) return; paneel.hidden = !aan; el.classList.toggle('lagenaan', aan); update(); if (!x.tel()) return; if (aan) weg = Math.round(paneel.offsetHeight / 2 - 30); x.map.panBy([0, aan ? weg : -weg], { duration: .25 }); };
  paneel.onclick = e => { const w = e.target.closest('[data-f]')?.dataset.f; if (w === 'dicht') open(false); if (w === 'alles') { f.zet({ ...f.lees(), uit: [], letop: false }); anders(); } if (w === 'niets') { f.zet({ ...f.lees(), uit: soorten(), letop: false }); anders(); } };
  return { open, update };
}
