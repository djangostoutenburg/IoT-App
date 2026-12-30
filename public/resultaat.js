// Resultaat: wat het werk oplevert. De besparing sinds de start, een cijfer per wijk, en een kaart waarop je toen en nu over elkaar schuift.
import { inVlak } from './shared/gebied.js';
import { CO2_LITER, LITER, cijfer, kleurOp, oordeel, samenvat, standen, verschil } from './shared/resultaat.js';
import { leesVorm } from './shared/vorm.js';
import { $, html, icon, nl, put, renew, toast } from './ui.js';
import { fit, makeMap } from './map.js';
import { grenzenBij } from './gebieden.js';

const L = window.L, KL = ['#8b9790', '#14803a', '#c96a00', '#c9261d'], DEEL = [['schoon', 'Schoon'], ['heel', 'Heel'], ['veilig', 'Veilig']], VERS = 5 * 6e4;
const dag = (t, o = { day: 'numeric', month: 'long' }) => new Date(t).toLocaleDateString('nl-NL', o), maand = m => new Date(m + '-15T12:00').toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' }), punt = c => c === null ? '–' : nl(c, c === 10 ? 0 : 1), ringen = v => leesVorm(v, 4e5)?.map(d => d.ringen) ?? [];
export function resultaat(x) {
  const dlg = $('#dialog'); let G = null, R = null, W = [], hele = null, soort = 'wijk', open = null, t = 0, deel = .5, map = null, lagen = null, film = null, mis = '', geteld = false, laatst = 0, beurt = 0;
  const mag = () => x.can('beheerder') && !x.S.me.hulp && (!x.PRE?.demo || x.PRE.vrij), mijn = () => x.S.devices.filter(d => !d.config.public), eind = () => R.dagen.length - 1;

  /** De eerste dag waarop de app de meeste assets kende. Daarvoor is de kaart vooral grijs. */
  const begin = () => { const l = [...R.per.values()], tel = d => l.filter(a => kleurOp(a, d)).length, nodig = tel(eind()) * .7; let d = 0; while (d < eind() && tel(d) < nodig) d++; return d === eind() ? 0 : d; };

  /* ---------- gegevens ---------- */
  async function haal() {
    const p = x.P.id, nr = ++beurt, r = await x.api('GET', '/resultaat?project=' + p); if (nr !== beurt || x.P.id !== p || !$('#rsvak')) return; const eerst = !R; G = r; laatst = Date.now(); R = standen({ assets: mijn(), ...r }); t = eerst ? begin() : Math.min(t, eind()); hele = samenvat(R, mijn().map(d => d.id)); bouw(); await wijken();
  }
  async function wijken() {
    const nr = beurt, d = mijn(); mis = ''; let l = [];
    try { l = x.PRE?.demo ? x.PRE.wijken : soort === 'eigen' ? x.S.gebieden.map(g => ({ naam: g.naam, vormen: g.delen.map(y => y.vorm) })) : await grenzenBij(soort, d); } catch { mis = navigator.onLine ? 'De wijkgrenzen laden nu niet.' : 'Voor de wijkgrenzen heb je internet nodig.'; }
    if (nr !== beurt || !$('#rsvak')) return; const over = new Set(d); W = l.map(w => { const vormen = w.vormen ?? [w.vorm], er = [...over].filter(y => vormen.some(v => inVlak(v, y))); er.forEach(y => over.delete(y)); return { naam: w.naam, vormen, assets: er }; }).filter(w => w.assets.length);
    if (over.size) W.push({ naam: W.length ? 'Buiten deze gebieden' : x.P.name, vormen: [], assets: [...over] }); W.forEach((w, i) => { w.id = i; w.s = samenvat(R, w.assets.map(y => y.id)); }); W.sort((a, b) => (cijfer(a.s, eind()).totaal ?? 99) - (cijfer(b.s, eind()).totaal ?? 99) || a.naam.localeCompare(b.naam, 'nl')); open = null; lijst(); kaartlagen();
  }

  /* ---------- de teller ---------- */
  function teller() {
    const s = G.som, el = $('#rsteller'); if (!el) return; if (!G.bakken) return renew(el, '');
    if (!s) return renew(el, html`<section class="rsspaar rsleeg"><div><h2>Wat levert het op?</h2><p>${!G.inst.vast ? 'Hoe vaak werd elke bak vroeger geleegd, voordat jullie met BOR-IoT werkten? Daarna telt de app vanzelf wat je bespaart.' : 'De teller begint zodra de eerste bakken twee keer geleegd zijn.'}</p></div>${!G.inst.vast && (mag() ? html`<form data-form="rsvast"><label>Keer per week<input name="vast" type="number" min="0.5" max="28" step="0.5" required inputmode="decimal"></label><button class="btn">Begin met tellen</button></form>` : html`<p class="note">Een beheerder vult dit in.</p>`)}</section>`);
    renew(el, html`<section class="rsspaar"><div class="rsgroot"><b data-tel="${Math.abs(s.minder)}">${nl(Math.abs(s.minder))}</b><p>${s.minder < 0 ? 'legingen meer' : 'legingen minder'} dan vroeger<small>sinds ${maand(s.sinds)}</small></p></div>
      <dl>${[[s.km, 'km', s.minder < 0 ? 'meer gereden' : 'niet gereden'], [s.uur, 'uur', s.minder < 0 ? 'extra werk' : 'over voor ander werk'], [s.co2, 'kg', s.minder < 0 ? 'meer CO₂' : 'minder CO₂']].map(([n, e, w]) => html`<div><dt>${w}</dt><dd><b data-tel="${Math.abs(n)}">${nl(Math.abs(n))}</b> ${e}</dd></div>`)}</dl><button class="link" data-act="rsreken">Zo is dit berekend</button></section>`);
    if (!geteld && !matchMedia('(prefers-reduced-motion:reduce)').matches) { const l = [...el.querySelectorAll('[data-tel]')], van = performance.now(), stap = nu => { const d = Math.min(1, (nu - van) / 1100), e = 1 - (1 - d) ** 3; for (const b of l) b.textContent = nl(Math.round(b.dataset.tel * e)); if (d < 1 && el.isConnected) requestAnimationFrame(stap); }; requestAnimationFrame(stap); } geteld = true;
  }

  /* ---------- de kaart ---------- */
  function knip() {
    if (!map) return; const g = map.getSize(), a = map.containerPointToLayerPoint([0, 0]), b = map.containerPointToLayerPoint(g), m = a.x + g.x * deel; map.getPane('rstoen').style.clip = `rect(${a.y}px,${m}px,${b.y}px,${a.x}px)`; map.getPane('rsnu').style.clip = `rect(${a.y}px,${b.x}px,${b.y}px,${m}px)`;
    const s = $('#rsgreep'); s.style.left = deel * 100 + '%'; s.setAttribute('aria-valuenow', Math.round(deel * 100)); $('#rskaart').classList.toggle('rsvol', deel > .97); $('#rskaart').classList.toggle('rsniets', deel < .03);
  }
  function kaartlagen() {
    if (!map) return; lagen?.forEach(l => l.groep.remove()); const veel = mijn().length > 4000;
    lagen = ['rstoen', 'rsnu'].map(pane => {
      const groep = L.layerGroup().addTo(map), vlak = L.svg({ pane, padding: .3 }), stip = L.canvas({ pane, padding: .3 }), vlakken = W.filter(w => w.vormen.length).map(w => { const v = L.polygon(w.vormen.flatMap(ringen), { pane, renderer: vlak, interactive: false, color: '#fff', weight: 2.5, opacity: 1, fillOpacity: .42 }).addTo(groep), c = L.marker(midden(w), { pane, interactive: false, keyboard: false, zIndexOffset: 1e5, icon: L.divIcon({ className: 'pinwrap', html: '<span class="rscijf"><b></b><small></small></span>', iconSize: [0, 0] }) }).addTo(groep); c.getElement().querySelector('small').textContent = w.naam; return { w, v, c }; });
      return { groep, vlakken, stippen: veel ? [] : mijn().map(d => ({ d, s: L.circleMarker([d.lat, d.lng], { pane, renderer: stip, interactive: false, radius: 5, weight: 1.5, color: '#fff', fillOpacity: 1 }).addTo(groep) })) };
    }); verf(1); verf(0); ruim(); knip();
  }
  /** Wat over elkaar valt, gaat weg: eerst de naam, dan het cijfer. De wijk met de meeste assets gaat voor. */
  function ruim() {
    if (!lagen) return; const bezet = [], vrij = b => bezet.every(c => b[2] < c[0] || b[0] > c[2] || b[3] < c[1] || b[1] > c[3]), l = [...lagen[0].vlakken.keys()].sort((a, b) => lagen[0].vlakken[b].w.assets.length - lagen[0].vlakken[a].w.assets.length), stand = new Map();
    const op = i => map.latLngToLayerPoint(lagen[0].vlakken[i].c.getLatLng()); for (const i of l) { const p = op(i), b = [p.x - 30, p.y - 32, p.x + 30, p.y + 8], mag = vrij(b); if (mag) bezet.push(b); stand.set(i, { mag }); }
    for (const i of l) { const s = stand.get(i); if (!s.mag) continue; const p = op(i), h = Math.min(150, lagen[0].vlakken[i].w.naam.length * 7.2 + 14) / 2, b = [p.x - h, p.y + 9, p.x + h, p.y + 32]; s.naam = vrij(b); if (s.naam) bezet.push(b); }
    for (const { vlakken } of lagen) vlakken.forEach(({ c }, i) => { const e = c.getElement()?.firstElementChild, s = stand.get(i); if (!e) return; e.hidden = !s.mag; e.lastElementChild.hidden = !s.naam; });
  }
  /** Het cijfer staat op het gemiddelde van de assets, want daar kijk je naar. */
  const midden = w => [w.assets.reduce((s, d) => s + d.lat, 0) / w.assets.length, w.assets.reduce((s, d) => s + d.lng, 0) / w.assets.length];
  function verf(welke) {
    const l = lagen?.[welke]; if (!l) return; const op = welke ? eind() : t;
    for (const { w, v, c } of l.vlakken) { const g = cijfer(w.s, op).totaal, o = oordeel(g); v.setStyle({ fillColor: KL[o] }); const e = c.getElement()?.firstElementChild; if (e) { e.style.setProperty('--k', KL[o]); e.firstElementChild.textContent = punt(g); } }
    for (const { d, s } of l.stippen) { const k = KL[kleurOp(R.per.get(d.id), op)]; if (s.options.fillColor !== k) s.setStyle({ fillColor: k }); }
  }
  function tijd() { const s = $('#rstijd'); if (!s) return; s.value = t; const w = dag(R.dagen[t], { day: 'numeric', month: 'long', year: R.dagen.length > 150 ? 'numeric' : undefined }); s.setAttribute('aria-valuetext', w); $('#rsdag').textContent = $('#rslinks').textContent = t === eind() ? 'Vandaag' : w; verf(0); }
  function stopFilm(terug) { if (!film) return; clearInterval(film); film = null; const b = $('[data-act=rsfilm]'); if (b) put(b, html`${icon('play', 18)}Speel af`); if (terug) { t = begin(); deel = .5; tijd(); knip(); } }
  function speel() {
    if (film) return stopFilm(); if (t >= eind()) t = begin(); deel = 1; knip(); tijd(); const stap = Math.max(1, Math.round(eind() / 60)); put($('[data-act=rsfilm]'), html`${icon('x', 18)}Stop`);
    film = setInterval(() => { if (!$('#rstijd')) return stopFilm(); t = Math.min(eind(), t + stap); tijd(); if (t === eind()) { clearInterval(film); film = setTimeout(() => stopFilm(true), 2500); } }, 140);
  }
  function kaart() {
    map = x.map = makeMap($('#map'), x.S, { zoom: 'bottomright' }); for (const p of ['rstoen', 'rsnu']) map.createPane(p).style.cssText = 'z-index:450;pointer-events:none'; map.on('move zoomend resize', knip); map.on('zoomend', ruim); map.on('unload', () => { stopFilm(); map = lagen = null; }); fit(map, mijn(), 50, 16);
    const g = $('#rsgreep'), vak = $('#rskaart'), zet = v => { stopFilm(); deel = Math.min(1, Math.max(0, v)); knip(); };
    g.onpointerdown = e => { e.preventDefault(); g.focus({ preventScroll: true }); g.setPointerCapture(e.pointerId); g.onpointermove = m => { const r = vak.getBoundingClientRect(); zet((m.clientX - r.left) / r.width); }; }; g.onpointerup = g.onpointercancel = () => { g.onpointermove = null; };
    g.onkeydown = e => { const v = { ArrowLeft: deel - .05, ArrowRight: deel + .05, Home: 0, End: 1 }[e.key]; if (v !== undefined) { e.preventDefault(); zet(v); } }; $('#rstijd').oninput = e => { stopFilm(); t = +e.target.value; tijd(); };
  }

  /* ---------- de cijfers ---------- */
  const balk = (k, naam, c) => html`<div class="rsbalk"><span>${naam}</span><i><u style="width:${c === null ? 0 : c * 10}%;background:${KL[oordeel(c)]}"></u></i><b>${punt(c)}</b></div>`;
  const trend = v => v === null ? '' : Math.abs(v) < .1 ? html`<em>gelijk</em>` : html`<em class="${v > 0 ? 'rsop' : 'rsaf'}">${v > 0 ? '+' : '−'}${nl(Math.abs(v), 1)}</em>`;
  /** Waarom een wijk dit cijfer heeft: wat er vandaag niet goed is. */
  function waarom(w) {
    const e = eind(), n = f => w.assets.filter(d => { const a = R.per.get(d.id); return a && f(a, d); }).length, l = [[n((a, d) => d.type === 'bin' && a.st[e] === 3), 'bak is vol', 'bakken zijn vol'], [n((a, d) => d.type !== 'bin' && a.st[e] === 3), 'asset is te laat aan de beurt', 'assets zijn te laat aan de beurt'], [n(a => a.stuk[e]), 'asset is kapot of beklad', 'assets zijn kapot of beklad'], [n(a => a.vies[e]), 'plek is als vies gemeld', 'plekken zijn als vies gemeld'], [n(a => a.eng[e]), 'gevaarlijke situatie', 'gevaarlijke situaties'], [n(a => a.keur[e] === 2), 'keuring is te laat', 'keuringen zijn te laat']].filter(([a]) => a);
    return html`<div class="rswaarom">${l.length ? html`<ul>${l.map(([a, een, meer]) => html`<li><b>${nl(a)}</b> ${a === 1 ? een : meer}</li>`)}</ul>` : html`<p>Vandaag is hier niets dat aandacht nodig heeft.</p>`}</div>`;
  }
  function lijst() {
    if (!$('#rslijst')) return; const e = eind(), c = cijfer(hele, e), kiezen = !x.PRE?.demo && [['wijk', 'Wijken'], ['buurt', 'Buurten'], ...(x.S.gebieden?.length ? [['eigen', 'Eigen gebieden']] : [])];
    renew($('#rslijst'), html`<header class="rskop"><span class="rsrond" style="--k:${KL[oordeel(c.totaal)]}">${punt(c.totaal)}</span><div><h2>${x.P.name}</h2><p>Cijfer over de laatste 30 dagen ${trend(verschil(hele, e))}</p></div></header>
      <div class="rsbalken">${DEEL.map(([k, n]) => balk(k, n, c[k]))}</div>
      ${kiezen && html`<div class="seg rsseg">${kiezen.map(([k, n]) => html`<button type="button" data-act="rssoort" data-v="${k}" aria-pressed="${soort === k}">${n}</button>`)}</div>`}${mis && html`<p class="note">${mis}</p>`}
      <ul class="rsrijen">${W.map(w => { const y = cijfer(w.s, e), o = open === w.id; return html`<li><button data-act="rsopen" data-id="${w.id}" aria-expanded="${o}"><span class="rsrond klein" style="--k:${KL[oordeel(y.totaal)]}">${punt(y.totaal)}</span><span><b>${w.naam}</b><small>${nl(w.assets.length)} ${w.assets.length === 1 ? 'asset' : 'assets'}</small></span>${trend(verschil(w.s, e))}</button>${o && html`<div class="rsbalken">${DEEL.map(([k, n]) => balk(k, n, y[k]))}</div>${waarom(w)}`}</li>`; })}</ul><button class="link" data-act="rscijfer">Zo komt het cijfer tot stand</button>`);
  }
  function bouw() {
    const el = $('#rsvak'), d = mijn(); if (!d.length || !R.per.size || !G.bezoeken.length && !G.keuringen.length) return put(el, html`<section class="akleeg">${icon('chart', 48)}<h2>Nog niets te laten zien</h2><p>Zodra jullie werk afvinken in ${x.P.name}, zie je hier wat het oplevert: de besparing, een cijfer per wijk en de kaart van toen en nu.</p></section>`);
    if (!$('#rskaart')) {
      const kan = R.dagen.length > 1; put(el, html`${x.PRE?.demo && html`<p class="note aknoot">Alle cijfers en wijken in deze demo zijn een voorbeeld.</p>`}<div id="rsteller"></div><div class="rstwee"><section class="rslinksvak"><div id="rskaart"><div id="map"></div><span class="rsplaat rsa" id="rslinks"></span><span class="rsplaat rsb">Vandaag</span><div id="rsgreep" role="slider" tabindex="0" aria-label="Schuif tussen toen en nu" aria-valuemin="0" aria-valuemax="100"><i>${icon('back', 16)}${icon('next', 16)}</i></div></div>
        <div class="rsbalkje">${kan ? html`<button class="btn" data-act="rsfilm">${icon('play', 18)}Speel af</button><label><span>Links zie je <b id="rsdag"></b></span><input type="range" id="rstijd" min="0" max="${eind()}" step="1"></label>` : html`<p>Morgen kun je hier voor het eerst terugkijken.</p><input type="range" id="rstijd" min="0" max="0" hidden><b id="rsdag" hidden></b>`}</div><ul class="rsleg">${[[1, 'In orde'], [2, 'Let op'], [3, 'Nu doen'], [0, 'Nog niet bekend']].map(([k, n]) => html`<li><i style="background:${KL[k]}"></i>${n}</li>`)}</ul></section><section class="rsrechts" id="rslijst"></section></div>`); kaart();
    } else $('#rstijd').max = eind();
    teller(); lijst(); tijd(); knip();
  }
  const dicht = h => html`<header><h2>${h}</h2><button type="button" class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>`;
  const bewaar = async o => { await x.api('PUT', '/resultaatinstel', o); if (dlg.open) dlg.close(); geteld = false; await haal(); };
  const veld = (naam, tekst, eenheid, v, ph, max, stap) => html`<label>${tekst}<span class="unit"><input name="${naam}" type="number" min="0" max="${max}" step="${stap}" inputmode="decimal" value="${v ?? ''}" placeholder="${ph}">${eenheid}</span></label>`;
  return {
    scherm(el) { map = lagen = G = R = null; W = []; t = 0; deel = .5; geteld = false; if (!x.S.gebieden?.length && soort === 'eigen') soort = 'wijk'; put(el, html`<div class="rsvak" id="rsvak"><p class="empty">Rekenen…</p></div>`); haal().catch(e => { if ($('#rsvak') && !G) put($('#rsvak'), html`<p class="empty">${e.message}</p>`); }); return { update: () => { if (G && !film && Date.now() - laatst > VERS) haal().catch(() => {}); } }; },
    act: {
      rsfilm: speel, rssoort: b => { soort = b.dataset.v; lijst(); wijken(); }, rsopen: b => { const id = +b.dataset.id, w = W.find(y => y.id === id); open = open === id ? null : id; lijst(); if (open !== null && map && w) fit(map, w.assets, 70, 17); },
      rscijfer: () => { put(dlg, html`${dicht('Zo komt het cijfer tot stand')}<p>De app kijkt naar elke dag van de laatste 30 dagen. Alles in orde is een 10.</p><dl class="rsuitleg"><div><dt>Schoon</dt><dd>Zijn de bakken niet vol, en is het groen en schoonmaken op tijd? Elke 5% die te laat is kost 1 punt. Elke 2% die als vies is gemeld ook.</dd></div><div><dt>Heel</dt><dd>Zijn de controles op tijd, en is er niets kapot of beklad? Elke 5% te laat kost 1 punt, elke 2% kapot ook.</dd></div><div><dt>Veilig</dt><dd>Zijn de keuringen op tijd, en is er geen gevaarlijke situatie of afgesloten toestel? Elke 5% te laat kost 1 punt, elke 2% gevaarlijk ook.</dd></div></dl><p class="note">Alleen assets waar iemand is geweest tellen mee. Hoe vol een bak was, is een schatting. Het is een eigen cijfer van BOR-IoT, geen officiële keuring.</p>`); dlg.showModal(); },
      rsreken: () => { const s = G.som, i = G.inst, a = G.auto, km = i.km ?? a.km, min = i.min ?? a.min, uit = html`<p>Vroeger werd elke bak ${nl(i.vast, i.vast % 1 ? 1 : 0)} keer per week geleegd. In dezelfde tijd zouden dat ${nl(s.legingen + s.minder)} legingen zijn geweest. Het werden er ${nl(s.legingen)}.</p><p>Per leging rekent de app met ${nl(km, 2)} km rijden, ${nl(min, min % 1 ? 1 : 0)} minuten werk en ${nl(i.liter ?? LITER, (i.liter ?? LITER) % 1 ? 1 : 0)} liter diesel per 100 km. Eén liter is ${nl(CO2_LITER, 2)} kg CO₂, van winning tot uitlaat.</p>`; put(dlg, html`${dicht('Zo is dit berekend')}${uit}<p class="note">Het blijft een schatting. Alleen de tijd tussen twee legingen telt mee, dus niet aantikken levert geen besparing op.</p>${mag() && html`<form data-form="rsstel">${veld('vast', 'Zo vaak werd elke bak vroeger geleegd', 'keer per week', i.vast, '', 28, .5)}<div class="two">${veld('km', 'Rijden per leging', 'km', i.km, nl(a.km, 2), 50, .01)}${veld('min', 'Werk per leging', 'min', i.min, nl(a.min), 240, .5)}</div>${veld('liter', 'Verbruik van de wagen (elektrisch is 0)', 'liter per 100 km', i.liter, String(LITER), 100, .1)}<p class="note">Laat je iets leeg, dan gebruikt de app het grijze getal.</p><button class="btn">Opslaan</button></form>`}`); dlg.showModal(); },
    },
    form: { rsvast: f => bewaar({ ...G.inst, vast: Number(f.vast) }), rsstel: async f => { const g = v => v === '' || v === undefined ? null : Number(v); await bewaar({ vast: g(f.vast), km: g(f.km), min: g(f.min), liter: g(f.liter) }); toast('Opgeslagen'); } },
  };
}
