// De besparingscalculator in de demo: wat kost het nu, wat kost het straks, en wat scheelt dat per jaar? Rekent met shared/besparing.js, alleen met wat is ingevuld.
import { $, html, icon, put, renew } from './ui.js';
import { EENHEID, SAMEN, VOORBEELD, WERK, alleenWagen, omgerekend, perDagVan, samen, scheelt } from './shared/besparing.js';

const nl = (n, d = 0) => n.toLocaleString('nl-NL', { maximumFractionDigits: d }), euro = n => '€\u00a0' + nl(Math.round(n)), dagen = n => `${n} ${n === 1 ? 'dag' : 'dagen'}`;
// Blijft staan zolang de demo open is, ook als je een stap teruggaat.
const werk = Object.fromEntries(Object.entries(WERK).map(([k, w]) => [k, { ...w }])), deel = { ...SAMEN }; let voorbeeld = false, alles = false; // alles: ook personeel en brandstof meetellen
const VELD = [['wagens', 'Aantal wagens'], ['mensen', 'Mensen per wagen'], ['liter', 'Liter diesel per dag'], ['weken', 'Weken per jaar']];

/** Zet de calculator in el. */
export function besparing(el) {
  const vak = (k, v, veld, l, geld) => html`<label>${l}<span class="${geld && 'bsgeld'}">${geld && html`<i>€</i>`}<input type="number" inputmode="decimal" min="0" step="any" placeholder="0" data-bw="${k}" data-veld="${veld}" value="${v[veld] || ''}"></span></label>`;
  const rij = (k, w, soort) => html`<div class="bsrij" role="group" aria-label="${w.label}, ${soort === 'nu' ? 'nu' : 'straks'}"><b>${soort === 'nu' ? 'Nu' : 'Straks'}</b><div>${[1, 2, 3, 4, 5, 6, 7].map(n => html`<button type="button" data-bd="${k}" data-soort="${soort}" data-n="${n}" aria-label="${dagen(n)} per week">${n}</button>`)}</div></div>`;
  put(el, html`<div class="bspaar"><div class="bsuit" aria-live="polite"></div>
    <div class="bskies"><p class="bsdag">Waarmee wil je rekenen?</p><div class="seg" role="group" aria-label="Waarmee wil je rekenen?"><button type="button" data-bk="">Alleen de wagen</button><button type="button" data-bk="1">Alle kosten</button></div></div>
    <section class="bswerk bsdeel"><div class="bskop"><i>${icon('mensen', 22)}</i><span><b></b><small>Geldt voor al het werk hieronder</small></span></div><div class="bsveld drie">${vak('', deel, 'loon', 'Loon per uur', true)}${vak('', deel, 'uren', 'Uren per dag')}${vak('', deel, 'diesel', 'Diesel per liter', true)}</div></section>
    ${Object.entries(werk).map(([k, w]) => html`<section class="bswerk" data-werk="${k}"><label class="bskop"><i>${icon(w.icon, 22)}</i><span><b>${w.label}</b><small></small></span><input type="checkbox" data-ba="${k}" ${w.aan && 'checked'}></label><div class="bsvak"><p class="bsdag">Hoeveel dagen per week?</p>${rij(k, w, 'nu')}${rij(k, w, 'straks')}<div class="bskost"><label for="bk-${k}">Wat kost de ${w.wagen.toLowerCase()}?</label><div><span><i>€</i><input id="bk-${k}" type="number" inputmode="decimal" min="0" step="any" placeholder="0" data-bw="${k}" data-veld="kost" value="${w.kost || ''}"></span><div class="seg" role="group" aria-label="${w.wagen} per">${Object.entries(EENHEID).map(([e, l]) => html`<button type="button" data-be="${k}" data-e="${e}">${l}</button>`)}</div></div><small></small></div><div class="bsveld">${VELD.map(([v, l]) => vak(k, w, v, l))}</div><p class="note">${w.hoe}</p></div></section>`)}
    <section class="bssom"></section>
    <button type="button" class="btn quiet" data-bv="1">${voorbeeld ? 'Maak alle bedragen leeg' : 'Vul voorbeeldbedragen in'}</button>
    <p class="note">De tool rekent alleen met wat je hier invult. Je houdt het geld echt over als je de vrije dagen en wagens ergens anders voor gebruikt of niet meer inhuurt.</p></div>`);
  function toon() {
    const som = alles ? deel : alleenWagen(deel), { nu, straks, minder: s } = samen(Object.values(werk), som), perUur = Object.values(werk).some(w => w.aan && w.eenheid === 'uur');
    el.firstElementChild.classList.toggle('bswagen', !alles); $('.bsdeel', el).hidden = !alles && !perUur; $('.bsdeel b', el).textContent = alles ? 'Personeel en brandstof' : 'Hoeveel uur rijdt de wagen?'; for (const b of el.querySelectorAll('[data-bk]')) b.setAttribute('aria-pressed', !!b.dataset.bk === alles);
    renew($('.bsuit', el), html`<p>${s.euro ? alles ? 'Dit scheelt je per jaar' : 'Dit scheelt je per jaar aan de wagen' : s.dagen ? alles ? 'Vul je kosten in, dan zie je wat het scheelt' : 'Vul in wat de wagen kost, dan zie je wat het scheelt' : 'Kies bij Straks minder dagen dan nu'}</p><strong>${euro(s.euro)}</strong>${s.dagen > 0 && html`<ul><li><b>${nl(s.dagen, 1)}</b>${s.dagen === 1 ? 'wagendag' : 'wagendagen'}</li>${alles && s.uren > 0 && html`<li><b>${nl(s.uren)}</b>uur werk</li>`}${alles && s.co2 > 0 && html`<li><b>${nl(s.co2)}</b>kg CO₂</li>`}</ul>`}${voorbeeld && html`<em>Met voorbeeldbedragen. Pas ze aan naar je eigen kosten.</em>`}`);
    const post = (l, k) => html`<tr><th scope="row">${l}</th><td>${euro(nu[k])}</td><td>${euro(straks[k])}</td><td>${euro(s[k])}</td></tr>`;
    renew($('.bssom', el), html`<h3>Zo is het berekend</h3><table><thead><tr><td></td><th scope="col">Nu</th><th scope="col">Straks</th><th scope="col">Scheelt</th></tr></thead><tbody>${post('Wagens', 'wagen')}${alles && html`${post('Personeel', 'personeel')}${post('Brandstof', 'brandstof')}`}</tbody><tfoot>${post('Per jaar', 'euro')}</tfoot></table>`);
    for (const [k, w] of Object.entries(werk)) {
      const q = $(`[data-werk=${k}]`, el), r = scheelt(w, som).minder; q.classList.toggle('bsaf', !w.aan); $('.bskop small', q).textContent = !w.aan ? 'Telt niet mee' : w.nu > w.straks ? `${dagen(w.nu - w.straks)} minder per week, ${euro(r.euro)} per jaar` : 'Evenveel dagen als nu';
      for (const b of q.querySelectorAll('[data-be]')) b.setAttribute('aria-pressed', b.dataset.e === w.eenheid);
      const d = perDagVan(w, deel); $('.bskost small', q).textContent = `${w.eenheid === 'dag' || !d ? 'Zonder' : `Dat is ${euro(d)} per dag, zonder`} brandstof en personeel${w.eenheid === 'week' || w.eenheid === 'maand' ? '. Gerekend met 5 werkdagen per week' : w.eenheid === 'uur' ? `. Gerekend met ${nl(+deel.uren || 0, 1)} uur per dag` : ''}.`;
      for (const b of q.querySelectorAll('[data-bd]')) { const n = +b.dataset.n, heden = b.dataset.soort === 'nu'; b.className = n <= w[b.dataset.soort] ? 'vol' : !heden && n <= w.nu ? 'vrij' : ''; b.disabled = !heden && n > w.nu; b.setAttribute('aria-pressed', n === w[b.dataset.soort]); }
    }
  }
  el.onclick = e => {
    if (e.target.closest('[data-bv]')) { voorbeeld = !voorbeeld; Object.assign(deel, voorbeeld ? VOORBEELD.samen : { loon: 0, diesel: 0 }); for (const [k, w] of Object.entries(werk)) Object.assign(w, voorbeeld ? VOORBEELD[k] : { kost: 0, liter: 0 }, { eenheid: 'dag', zelf: false }); besparing(el); return $('.bsuit', el).scrollIntoView({ block: 'nearest' }); }
    const t = e.target.closest('[data-bk]'); if (t) { alles = !!t.dataset.bk; return toon(); }
    const u = e.target.closest('[data-be]'); if (u) { const w = werk[u.dataset.be]; if (!w.zelf) $('#bk-' + u.dataset.be, el).value = (w.kost = omgerekend(w, u.dataset.e, deel)) || ''; w.eenheid = u.dataset.e; return toon(); } // een zelf getypt bedrag blijft staan
    const b = e.target.closest('[data-bd]'); if (!b) return; const w = werk[b.dataset.bd], n = +b.dataset.n; w[b.dataset.soort] = n; if (w.straks > w.nu) w.straks = w.nu; toon();
  };
  el.oninput = e => { const d = e.target.dataset; if (d.ba) werk[d.ba].aan = e.target.checked; else if (d.veld) (d.bw ? werk[d.bw] : deel)[d.veld] = e.target.value; else return; if (d.veld === 'kost') werk[d.bw].zelf = true; toon(); };
  toon();
}
