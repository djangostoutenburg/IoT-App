// Pushberichten, voor het hoofdaccount: welke berichten gaan eruit, naar wie en wanneer. Elke wijziging wordt meteen bewaard.
import { $, html, icon, put, renew, toast } from './ui.js';
import { GROEPEN, SOORTEN, isStil, keusVan } from './shared/pushkeus.js';

const uur = u => `${String(u).padStart(2, '0')}:00`;
export function pushberichten(x) {
  let keus = null, kan = false, bedrijven = [], open = 'bewoner', rij = Promise.resolve();
  const bewaar = () => { const stuur = structuredClone(keus); toon(); rij = rij.then(() => x.api('PUT', '/pushkeus', stuur)).then(() => { const e = $('#bpstand'); if (e) e.textContent = 'Opgeslagen'; }, async e => { toast(e.message); await haal().catch(() => {}); }); const e = $('#bpstand'); if (e) e.textContent = 'Opslaan…'; };
  const kaartje = s => html`<div class="pkaart"><img src="icon-192.png" alt="" width="38" height="38"><span><b>${s.kop}</b><small>${s.tekst}</small></span><time>nu</time></div>`;
  const schakel = (naam, aan, act, v, extra = '') => html`<input type="checkbox" role="switch" aria-label="${naam}" data-kies="${act}" data-v="${v}" ${aan && 'checked'} ${extra}>`;
  function soort(id) {
    const s = SOORTEN[id], k = keus.soorten[id], uit = open === id;
    return html`<li class="${!k.aan && 'dof'} ${uit && 'isopen'}"><div class="bprij"><button type="button" data-act="bpopen" data-v="${id}" aria-expanded="${uit}"><i>${icon(s.ic, 20)}</i><span><b>${s.naam}</b><small>${s.uitleg}</small>${k.aan && (k.wie === 'beheerder' || keus.stil.aan && k.dring) && html`<em>${[k.wie === 'beheerder' && 'Alleen beheerders', keus.stil.aan && k.dring && 'Ook in stille uren'].filter(Boolean).join(' en ').replace('en Ook', 'en ook')}</em>`}</span></button>${schakel(s.naam, k.aan, 'aan', id)}</div>
      ${uit && html`<div class="bpmeer"><div class="pvoor">${kaartje(s)}</div>${k.aan && html`${k.wie && html`<fieldset><legend>Wie krijgt dit?</legend><div class="seg">${[['allen', 'Iedereen die het mag zien'], ['beheerder', 'Alleen beheerders']].map(([w, n]) => html`<button type="button" data-act="bpwie" data-v="${id}" data-w="${w}" aria-pressed="${k.wie === w}">${n}</button>`)}</div></fieldset>`}<label class="laagrij los"><span>Ook tijdens stille uren${!keus.stil.aan && html`<small>Je hebt nu geen stille uren ingesteld</small>`}</span>${schakel('Ook tijdens stille uren', k.dring, 'dring', id)}</label>`}${kan && html`<button type="button" class="btn quiet small" data-act="bpproef" data-v="${id}">${icon('phone', 18)}Stuur dit als proef naar mij</button>`}</div>`}</li>`;
  }
  function stil() {
    const s = keus.stil, vakken = Array.from({ length: 24 }, (_, u) => s.van < s.tot ? u >= s.van && u < s.tot : s.van > s.tot && (u >= s.van || u < s.tot)), kies = (n, v) => html`<select data-kies="${n}" aria-label="${n === 'van' ? 'Stil vanaf' : 'Stil tot'}">${vakken.map((_, u) => html`<option value="${u}" ${u === v && 'selected'}>${uur(u)}</option>`)}</select>`;
    return html`<section class="ppaneel pstil"><header><h2>Stille uren</h2>${schakel('Stille uren', s.aan, 'stil', '')}</header><p>Berichten wachten tot de stilte voorbij is en komen dan samen in één bericht. Per soort kies je wat toch meteen mag.</p>
      ${s.aan && html`<div class="puren" aria-hidden="true">${vakken.map(v => html`<i class="${v && 'stil'}"></i>`)}</div><div class="pschaal" aria-hidden="true"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div><div class="ptijd"><span>Van</span>${kies('van', s.van)}<span>tot</span>${kies('tot', s.tot)}</div>${s.van === s.tot && html`<p class="note">Van en tot zijn gelijk, dus ’s nachts is het niet stil.</p>`}<label class="laagrij los"><span>Ook het hele weekend stil</span>${schakel('Ook het hele weekend stil', s.weekend, 'weekend', '')}</label>${isStil(keus, Date.now()) && html`<p class="pnu">${icon('clock', 18)}Het is nu stil</p>`}`}</section>`;
  }
  function toon() {
    const el = $('#pvak'); if (!el || !keus) return; const l = Object.keys(SOORTEN), aan = l.filter(i => keus.soorten[i].aan).length, klanten = bedrijven.filter(b => !b.eigen), s = SOORTEN[open] ?? SOORTEN.bewoner;
    renew(el, html`<section class="bpkop"><div><b>${aan}</b><span>van de ${l.length} berichten staan aan</span></div><p>Je kiest dit voor alle bedrijven tegelijk. Iemand krijgt pas berichten als diegene ze op het eigen toestel heeft aangezet.</p><p id="bpstand" role="status"></p></section>
      <div class="plinks">${Object.entries(GROEPEN).map(([g, [naam, uitleg]]) => { const ids = l.filter(i => SOORTEN[i].groep === g), alles = ids.every(i => keus.soorten[i].aan); return html`<section class="ppaneel"><header><div><h2>${naam}</h2><p>${uitleg}</p></div><button type="button" class="btn quiet small" data-act="bpgroep" data-v="${g}">${alles ? 'Alles uit' : 'Alles aan'}</button></header><ul>${ids.map(soort)}</ul></section>`; })}</div>
      <aside class="prechts"><div class="ptoestel" aria-hidden="true"><time>${new Date().toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}</time><span>${new Date().toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })}</span>${kaartje(s)}</div><p class="note pbij">Zo ziet “${s.naam}” eruit, met voorbeeldtekst.</p>${stil()}
        <section class="ppaneel"><header><h2>Bedrijven</h2></header><p>Zet je een bedrijf uit, dan krijgt daar niemand meer vanzelf een bericht.</p>${klanten.length ? html`<div class="pbedr">${klanten.map(b => html`<label class="laagrij"><span>${b.name}</span>${schakel(b.name, !keus.zonder.includes(String(b.id)), 'bedrijf', b.id)}</label>`)}</div>` : html`<p class="note">Je hebt nog geen bedrijven.</p>`}</section>
        <section class="ppaneel"><header><h2>Zelf iets sturen</h2></header><p>Een eigen bericht aan iedereen, bijvoorbeeld over onderhoud. Dat gaat altijd meteen door.</p><div class="acts"><a class="btn quiet" href="#instellingen">${icon('stuur', 18)}Naar bericht versturen</a><button type="button" class="btn quiet" data-act="bpstandaard" data-sure>${icon('undo', 18)}Terug naar standaard</button></div></section></aside>`);
  }
  const haal = async () => { const [k, b] = await Promise.all([x.api('GET', '/pushkeus'), x.api('GET', '/bedrijven')]); keus = k.keus; kan = k.kan; bedrijven = b; toon(); };
  function kies(e) {
    const t = e.target.closest('[data-kies]'); if (!t) return; const { kies: w, v } = t.dataset;
    if (w === 'aan' || w === 'dring') keus.soorten[v][w] = t.checked; else if (w === 'stil') keus.stil.aan = t.checked; else if (w === 'weekend') keus.stil.weekend = t.checked;
    else if (w === 'van' || w === 'tot') keus.stil[w] = Number(t.value); else if (w === 'bedrijf') keus.zonder = t.checked ? keus.zonder.filter(i => i !== v) : [...keus.zonder, v];
    bewaar(); $(`#pvak [data-kies="${w}"][data-v="${v ?? ''}"]`)?.focus();
  }
  return {
    scherm(el) { if (!x.S.me.hoofd) { location.hash = 'instellingen'; return null; } put(el, html`<div class="fvak" id="pvak"><p class="empty">Laden…</p></div>`); $('#pvak').addEventListener('change', kies); toon(); haal().catch(e => { if (!keus && $('#pvak')) put($('#pvak'), html`<p class="empty">${e.message}</p>`); }); return {}; },
    act: {
      bpopen: e => { open = open === e.dataset.v ? '' : e.dataset.v; toon(); }, bpwie: e => { keus.soorten[e.dataset.v].wie = e.dataset.w; bewaar(); },
      bpgroep: e => { const ids = Object.keys(SOORTEN).filter(i => SOORTEN[i].groep === e.dataset.v), naar = !ids.every(i => keus.soorten[i].aan); for (const i of ids) keus.soorten[i].aan = naar; bewaar(); },
      bpstandaard: () => { keus = keusVan({ zonder: keus.zonder }); bewaar(); toast('Alles staat weer op standaard'); },
      bpproef: async e => { const s = SOORTEN[e.dataset.v]; e.disabled = true; try { const r = await x.api('POST', '/push/test', { na: false, allen: false, kop: s.kop, tekst: s.tekst }); toast(r.goed ? 'Proefbericht verstuurd' : 'Zet eerst bij Instellingen de meldingen aan op dit toestel'); } finally { e.disabled = false; } },
    },
  };
}
