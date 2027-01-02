// De besparingscalculator in de demo: hoeveel dagen rijd je nu, hoeveel straks, en wat scheelt dat per jaar? Rekent met shared/besparing.js.
import { $, html, icon, put, renew } from './ui.js';
import { SAMEN, WERK, samen, scheelt } from './shared/besparing.js';

const nl = (n, d = 0) => n.toLocaleString('nl-NL', { maximumFractionDigits: d }), euro = n => '€\u00a0' + nl(Math.round(n)), dagen = n => `${n} ${n === 1 ? 'dag' : 'dagen'}`;
// Blijft staan zolang de demo open is, ook als je een stap teruggaat.
const werk = Object.fromEntries(Object.entries(WERK).map(([k, w]) => [k, { ...w }])), deel = { ...SAMEN };
const VELD = [['wagens', 'Aantal wagens', 1], ['mensen', 'Mensen per wagen', 1], ['dag', 'Kosten wagen per dag (€)', 1], ['liter', 'Liter diesel per dag', 1], ['weken', 'Weken per jaar', 1]], DEEL = [['loon', 'Personeel per uur (€)', 1], ['uren', 'Uren per dag', .5], ['diesel', 'Diesel per liter (€)', .01]];

/** Zet de calculator in el. */
export function besparing(el) {
  const invoer = (k, v, [veld, l, stap]) => html`<label>${l}<input type="number" inputmode="decimal" min="0" step="${stap}" data-bw="${k}" data-veld="${veld}" value="${v[veld]}"></label>`;
  const rij = (k, w, soort) => html`<div class="bsrij" role="group" aria-label="${w.label}, ${soort === 'nu' ? 'nu' : 'straks'}"><b>${soort === 'nu' ? 'Nu' : 'Straks'}</b><div>${[1, 2, 3, 4, 5, 6, 7].map(n => html`<button type="button" data-bd="${k}" data-soort="${soort}" data-n="${n}" aria-label="${dagen(n)} per week">${n}</button>`)}</div></div>`;
  put(el, html`<div class="bspaar"><div class="bsuit" aria-live="polite"></div>
    ${Object.entries(werk).map(([k, w]) => html`<section class="bswerk" data-werk="${k}"><label class="bskop"><i>${icon(w.icon, 22)}</i><span><b>${w.label}</b><small></small></span><input type="checkbox" data-ba="${k}" ${w.aan && 'checked'}></label><div class="bsvak">${rij(k, w, 'nu')}${rij(k, w, 'straks')}<p class="note">${w.hoe}</p></div></section>`)}
    <details><summary>Vul je eigen bedragen in</summary><div class="bsveld">${DEEL.map(v => invoer('', deel, v))}</div>${Object.entries(werk).map(([k, w]) => html`<h4>${w.label}</h4><div class="bsveld">${VELD.map(v => invoer(k, w, v))}</div>`)}</details>
    <p class="note">Een rekenvoorbeeld, geen belofte. De bedragen zijn aannames tot je ze zelf invult. Je houdt het geld echt over als je de vrije dagen en wagens ergens anders voor gebruikt of niet meer inhuurt.</p></div>`);
  function toon() {
    const s = samen(Object.values(werk), deel);
    renew($('.bsuit', el), s.dagen ? html`<p>Dit scheelt je per jaar ongeveer</p><strong>${euro(s.euro)}</strong><ul><li><b>${nl(s.dagen, 1)}</b>${s.dagen === 1 ? 'wagendag' : 'wagendagen'}</li><li><b>${nl(s.uren)}</b>uur werk</li><li><b>${nl(s.co2)}</b>kg CO₂</li></ul>` : html`<p>Zet werk aan en kies bij Straks minder dagen dan nu.</p><strong>€ 0</strong>`);
    for (const [k, w] of Object.entries(werk)) {
      const vak = $(`[data-werk=${k}]`, el), r = scheelt(w, deel); vak.classList.toggle('bsaf', !w.aan); $('.bskop small', vak).textContent = !w.aan ? 'Telt niet mee' : r.dagen ? `${dagen(r.per)} minder per week, ${euro(r.euro)} per jaar` : 'Evenveel dagen als nu';
      for (const b of vak.querySelectorAll('[data-bd]')) { const n = +b.dataset.n, nu = b.dataset.soort === 'nu'; b.className = n <= w[b.dataset.soort] ? 'vol' : !nu && n <= w.nu ? 'vrij' : ''; b.disabled = !nu && n > w.nu; b.setAttribute('aria-pressed', n === w[b.dataset.soort]); }
    }
  }
  el.onclick = e => { const b = e.target.closest('[data-bd]'); if (!b) return; const w = werk[b.dataset.bd], n = +b.dataset.n; w[b.dataset.soort] = n; if (w.straks > w.nu) w.straks = w.nu; toon(); };
  el.oninput = e => { const d = e.target.dataset; if (d.ba) werk[d.ba].aan = e.target.checked; else if (d.veld) (d.bw ? werk[d.bw] : deel)[d.veld] = e.target.value; else return; toon(); };
  toon();
}
