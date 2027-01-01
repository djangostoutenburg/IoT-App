// Rondes: de snelste volgorde langs alles wat aan de beurt is, over de weg en vanaf je eigen plek.
import { TYPES } from './shared/types.js';
import { maaibaar } from './shared/maaien.js';
import { gedaan as klaarwoord } from './shared/beurt.js';
import { html, put, renew, $, icon, nl, stand, taak, aanBeurt } from './ui.js';
import { makeMap, drawRoute, fit } from './map.js';
import { km, volgorde } from './shared/route.js';
import { BEHEER, soortVan, soortenVan } from './shared/kenmerk.js';
import { soortKnoppen } from './kenmerken.js';
import { REDEN, scheelt, slimKiezen } from './shared/slim.js';
import { VERVOER, bijWeg, einde, strak, tijden, zoekRoute } from './shared/weg.js';
import { dagNaam } from './rittenbord.js';
import { duur, net, vervoer } from './navi.js';

/** Zoveel stops passen er in één ronde. */
const MAX = 80, VRAAG = { maaien: 'Welk gras wil je maaien?', snoeien: 'Welke wil je snoeien?', overig: 'Welke soorten wil je doen?' };
/** x geeft toegang tot de toestand en functies van app.js. */
export function rondrit(x) {
  const gekozen = {}; // per soort asset welke soorten beheer meegaan, zoals alleen bloemrijk gras
  let plek = null, nu = null; // plek: waar de ronde begint, met soort 'ik', 'kaart' of 'project'
  /** Wie zelf geen ronde mag samenstellen, ziet alleen wat er is toegewezen. */
  function toegewezen(el) {
    put(el, html`<div class="eigenrit" id="eigenrit"></div>`); const update = () => $('#eigenrit') && renew($('#eigenrit'), x.eigen()); update(); return { update };
  }
  function scherm(el) {
    if (!x.can('vrij')) return toegewezen(el); if (location.hash !== '#rondes-nieuw') return x.bord(el);
    const { S, R } = x, eigen = S.devices.filter(d => !d.config.public), beurt = Object.keys(TYPES).filter(t => eigen.some(d => d.type === t && d.beurt?.dagen)), keuzes = [beurt.length && ['alles', 'Alles wat aan de beurt is'], eigen.some(d => d.type === 'bin') && ['bin', 'Prullenbakken legen'], S.devices.some(d => d.type === 'tree' && !d.beurt) && ['tree', 'Bomen met droge grond'], ...beurt.map(t => ['s-' + t, 'Alleen ' + TYPES[t].plural.toLowerCase()])].filter(Boolean);
    if (keuzes.length && !keuzes.some(k => k[0] === R.type)) { R.type = keuzes[0][0]; R.keuze = null; }
    const bin = R.type === 'bin', boom = R.type === 'tree', dag = !bin && !boom, bakken = eigen.filter(d => d.type === 'bin'), kanSlim = bin && bakken.filter(d => d.per_dag != null).length * 2 >= bakken.length, heel = bin && x.store.get('slim').alle === true, slim = kanSlim && !heel && x.store.get('slim').uit !== true, ookLeeg = () => bin && !slim && (heel || R.bin === 0), schuif = slim ? 'langs' : dag ? 'dagen' : R.type, n = nu = { slim, dood: false, beurt: 0, sleutel: '', fase: 'plek', stops: [], los: [], kies: false };
    if (plek && plek.project !== x.P.id) plek = null;
    const type = R.type?.startsWith('s-') && BEHEER[R.type.slice(2)] ? R.type.slice(2) : null, sleutelSoort = `${x.P.id}-${type}`, telling = () => { const m = new Map(); for (const d of eigenNu()) for (const s of soortenVan(d)) m.set(s, (m.get(s) ?? 0) + 1); return [...Object.keys(BEHEER[type]).map(b => `${type}:${b}`), `${type}:`].filter(s => m.has(s)).map(s => [s, m.get(s)]); }, eigenNu = () => x.S.devices.filter(d => d.type === type && !d.config.public && d.beurt?.dagen);
    /** De gekozen soorten die er nog zijn, of null voor alles. */
    const alleen = () => { if (!type || R.keuze || !gekozen[sleutelSoort]) return null; const er = new Set(telling().map(y => y[0])), l = gekozen[sleutelSoort].filter(s => er.has(s)); return l.length ? l : null; };
    put(el, html`<section class="stage panel"><div id="map"></div></section><aside class="side panel" id="side">${!x.tel() && html`<a class="rterug" href="#rondes">${icon('back', 18)}Naar de planning</a>`}<h2>Ronde maken</h2>${x.R.geef && html`<p class="rvoor">${icon('mensen', 18)}Voor ${x.R.geef.naam}, ${dagNaam(x.R.geef.dag).toLowerCase()}</p>`}
      ${keuzes.length > 1 && html`<label class="rwat">Wat ga je doen?<select id="rwat">${keuzes.map(([k, l]) => html`<option value="${k}" ${k === R.type && 'selected'}>${l}</option>`)}</select></label>`}<div id="rsoort"></div>
      ${bin && !R.keuze && html`<div class="seg small slkies">${kanSlim && html`<button data-act="rslim" data-v="1" aria-pressed="${slim}">Slim kiezen</button>`}<button data-act="rslim" data-v="" aria-pressed="${!slim && !heel}">${kanSlim ? 'Zelf een grens' : 'Vanaf hoe vol'}</button><button data-act="rslim" data-v="alle" aria-pressed="${heel}">Alle bakken</button></div>`}<div id="ruit"></div><label class="slider"><span id="rl"></span><input id="rs" type="range" min="${slim ? 1 : dag || bin ? 0 : 10}" max="${slim ? 21 : dag ? 60 : bin ? 95 : 50}" step="${dag || slim ? 1 : 5}" value="${R[schuif]}"></label><div id="rover"></div><div id="rb"></div></aside>`);
    const map = x.map = makeMap($('#map'), S); let laag, wekker;
    map.on('unload', () => { n.dood = true; clearTimeout(wekker); });
    const alle = (kies = alleen()) => x.S.devices.filter(d => (!kies || soortenVan(d).some(s => kies.includes(s))) && !d.config.public && (dag ? d.beurt?.dagen ? R.type === 'alles' || R.type === 's-' + d.type : R.type === 'alles' && d.type === 'bin' && d.value !== undefined : d.type === R.type && (ookLeeg() || !d.beurt && (slim || d.value !== undefined)))), gedaan = d => x.doneNow.has(d.id);
    /** Wat er moet gebeuren. Is dat meer dan in één ronde past, dan het dichtstbijzijnde. */
    const nodig = () => { const sl = slim && !R.keuze ? slimKiezen(alle(), Date.now() + R.langs * 864e5) : null; n.over = sl?.over ?? []; n.mee = new Map(sl?.mee.map(y => [y.d.id, y.reden])); const l = sl ? sl.mee.map(y => y.d) : R.keuze ? alle().filter(d => R.keuze.includes(d.id)) : alle().filter(d => dag ? aanBeurt(d, R.dagen) : bin ? ookLeeg() || d.value >= R.bin : d.value <= R.tree); n.meer = R.keuze || l.length <= MAX ? 0 : l.length; return n.meer ? (plek ? l.map(d => [km(plek, d), d]).sort((a, b) => a[0] - b[0]).map(y => y[1]) : l).slice(0, MAX) : l; };

    /** Rekent opnieuw als de stops of het begin veranderd zijn. */
    function plan() {
      if (!plek) return;
      const l = nodig().filter(d => !gedaan(d)), sleutel = [plek.lat, plek.lng, vervoer(), ...l.map(d => d.id + ':' + d.lat + ',' + d.lng).sort()].join();
      if (sleutel === n.sleutel) return; n.sleutel = sleutel; const beurt = ++n.beurt; clearTimeout(wekker);
      n.stops = []; n.los = []; n.uitslag = null; n.fase = l.length ? 'reken' : 'klaar'; toon(); teken([]);
      if (l.length) wekker = setTimeout(() => reken(l, beurt), 350); // even wachten tot de schuif stilstaat
    }
    async function reken(alles, beurt) {
      const oud = () => n.dood || beurt !== n.beurt, wat = vervoer(); let l = alles, plekken = [plek, ...l]; const benen = new Map();
      const been = async (p, b) => { const k = `${p.lat},${p.lng}-${b}`; if (!benen.has(k)) benen.set(k, strak(await zoekRoute(net, p, plekken[b], wat))); return benen.get(k); };
      const rijd = async orde => { const uit = []; let van = plek; for (const [i, k] of orde.entries()) { n.stap = `Weg zoeken naar stop ${i + 1} van ${orde.length}`; toon(); uit.push(await been(van, k)); if (oud()) return null; van = einde(uit.at(-1)); } // verder vanaf waar je gestopt bent
        return uit; };
      const zet = (orde, r) => { n.stops = orde.map(k => l[k - 1]); n.uitslag = { m: r.reduce((s, y) => s + y.meters, 0), sec: r.reduce((s, y) => s + y.sec, 0), benen: r }; };
      try {
        const wel = []; for (const d of alles) { wel.push(await bijWeg(net, d, wat)); if (oud()) return; }
        if (wel.includes(true)) { l = alles.filter((_, i) => wel[i]); n.los = alles.filter((_, i) => !wel[i]); plekken = [plek, ...l]; } // een plek zonder weg houdt de rest niet tegen
        // Eerst een ronde op afstand. Daarmee zijn de wegen in de buurt binnen, en kan de volgorde op echte reistijd.
        let orde = volgorde(plekken.map(a => plekken.map(b => km(a, b)))), r = await rijd(orde); if (!r) return;
        if (l.length > 1 && l.length <= 40) {
          n.stap = 'De snelste volgorde bepalen'; toon();
          const tijd = await tijden(net, plekken, wat); if (oud()) return;
          const beter = volgorde(tijd.map((rij, i) => rij.map((s, j) => s ?? km(plekken[i], plekken[j]) * 300)));
          if (beter.join() !== orde.join()) { const r2 = await rijd(beter); if (!r2) return; if (r2.reduce((s, y) => s + y.sec, 0) < r.reduce((s, y) => s + y.sec, 0)) { orde = beter; r = r2; } }
        }
        zet(orde, r); n.fase = 'klaar';
      } catch (e) { if (oud()) return; n.fase = 'fout'; n.fout = e instanceof TypeError ? 'De wegenkaart is niet bereikbaar. Controleer je verbinding.' : e.message; n.stops = volgorde(plekken.map(a => plekken.map(b => km(a, b)))).map(k => l[k - 1]); }
      toon(); teken(n.uitslag?.benen.flatMap(b => b.punten.map(p => [p[1], p[0]])) ?? [], true);
    }
    function teken(lijn, passend) {
      laag?.remove(); laag = drawRoute(map, plek, lijn, n.stops, plek.soort === 'ik', x.open);
      if (passend) fit(map, [plek, ...n.stops, ...lijn.map(([lat, lng]) => ({ lat, lng }))], x.tel() ? 40 : 60, 16);
    }
    function toon() {
      if (n.dood) return;
      const over = alle(), l = nodig(), klaar = l.filter(gedaan), u = n.uitslag;
      renew($('#ruit'), html`${R.keuze && html`<div class="keuzebalk"><span>${R.keuze.length} ${R.keuze.length === 1 ? 'stop' : 'stops'} uit de planning</span><button class="btn quiet small" data-act="rvrij">Zelf kiezen</button></div>`}`);
      if (type) { const t = telling(); renew($('#rsoort'), R.keuze ? '' : t.some(([s]) => !s.endsWith(':')) ? soortKnoppen(VRAAG[TYPES[type].taak] ?? VRAAG.overig, t, alleen()) : type === 'gras' && html`<p class="note">Vul bij je grasvelden in of het gazon, extensief of bloemrijk is. Dan kun je hier kiezen wat je maait.</p>`); }
      $('.slider').hidden = !!R.keuze || heel; $('#rl').textContent = dag ? R.dagen ? `Alles wat binnen ${R.dagen} ${R.dagen === 1 ? 'dag' : 'dagen'} moet gebeuren` : 'Alleen wat vandaag moet gebeuren' : slim ? `Je komt over ${R.langs} ${R.langs === 1 ? 'dag' : 'dagen'} weer langs` : ookLeeg() ? 'Alle bakken, ook de lege' : bin ? `Bakken die ongeveer ${R.bin}% vol zijn of meer` : `Bomen met bodemvocht tot ${R.tree}%`;
      const wacht = n.over, win = wacht.length ? scheelt([...wacht.map(y => y.d), ...l], l) : null;
      let tel = 0; const rij = (d, i) => { const b = u?.benen[i]; tel += b?.sec ?? 0; return html`<li class="${gedaan(d) && 'done'}"><span class="stop ${d.status}">${gedaan(d) ? icon('check', 15) : i + 1}</span><button class="link" data-act="open" data-id="${d.id}"><span><b>${d.name}</b><small>${d.beurt ? `${taak(d)}${stand(d) && ', ' + stand(d).toLowerCase()}` : stand(d)}${b ? `, na ${duur(tel)}` : n.mee.get(d.id) === 'onbekend' ? ', ' + REDEN.onbekend : !d.beurt && x.etaText(d) ? ', ' + x.etaText(d) : ''}</small></span></button>
        <button class="btn quiet small" data-act="navigeer" data-id="${d.id}">${maaibaar(d) && x.can('werk') ? 'Maaien' : 'Route'}</button>${x.can('werk') && html`<button class="btn small" data-act="visit" title="${klaarwoord(d)}" data-id="${d.id}" ${gedaan(d) && 'disabled'}>${gedaan(d) ? 'Klaar' : d.beurt ? 'Gedaan' : klaarwoord(d)}</button>`}</li>`; };
      const start = { ik: 'Vanaf je huidige locatie', kaart: 'Vanaf de plek die je hebt gekozen', project: `Je locatie is niet beschikbaar. We rekenen vanaf het midden van ${x.P.name}` }[plek?.soort];
      const hoog = $('.stops', $('#rb'))?.scrollTop;
      renew($('#rb'), !l.length ? html`<p class="empty">${over.length ? dag ? 'In deze periode is er niets aan de beurt.' : wacht.length ? 'Alle bakken kunnen wachten tot je volgende ronde.' : 'Niets te doen bij deze grens.' : x.S.devices.some(d => d.type === 'bin') ? 'De app leert nog hoe snel je bakken vullen. Leeg ze een paar keer en tik aan hoe vol ze waren.' : 'Plaats eerst je assets.'}</p>` : html`
        ${n.fase === 'plek' || n.fase === 'reken' ? html`<div class="rbezig" role="status"><p>${n.fase === 'plek' ? 'Je locatie wordt gezocht' : n.stap ?? 'De route wordt berekend'}</p><div class="nlaad"><i></i></div></div>` : ''}
        ${n.fase === 'fout' && html`<p class="nfout" role="alert">${n.fout}</p>`}
        ${n.los.length > 0 && html`<p class="nfout">Geen weg gevonden bij ${n.los.map(d => d.name).join(', ')}. Die zit niet in de ronde. Staat de plek goed op de kaart?</p>`}
        ${u && html`<dl class="figs"><div><dt>Stops</dt><dd>${n.stops.length}<small> van ${over.length}</small></dd></div><div><dt>Afstand</dt><dd>${nl(u.m / 1000, 1)}<small> km</small></dd></div><div><dt>Reistijd</dt><dd class="klein">${duur(u.sec)}</dd></div></dl>
          <button class="btn rstart" data-act="rrijd">${icon('nav', 20)}Start de ronde</button>${x.can('werk|ronde') && html`<button class="btn quiet rgeef" data-act="ritgeef">${icon(x.can('ronde') ? 'mensen' : 'route', 19)}${x.R.geef ? `Geef aan ${x.R.geef.naam}` : x.can('ronde') ? 'Zet in de planning' : 'Bewaar deze ronde'}</button>`}`}
        ${heel && !R.keuze && html`<p class="note">Een gewone ronde langs alle bakken, hoe vol ze ook zijn.</p>`}${n.meer > 0 && html`<p class="note">Er zijn ${nl(n.meer)} ${ookLeeg() && !R.keuze ? 'bakken' : 'assets aan de beurt'}. Dit is een ronde langs de ${MAX} die het dichtst bij je begin staan.</p>`}<div class="rvan">${start && html`<p class="note">${start}${u ? `, ${{ auto: 'met de auto', fiets: 'op de fiets', lopen: 'lopend' }[vervoer()] ?? VERVOER.auto}` : ''}.</p>`}
        <div class="acts"><button class="btn quiet small" data-act="rkies" aria-pressed="${n.kies}">${n.kies ? `${x.tel() ? 'Tik' : 'Klik'} nu op de kaart` : 'Kies ander begin'}</button>${plek && plek.soort !== 'ik' && html`<button class="btn quiet small" data-act="rplek">${icon('target', 17)}Mijn locatie</button>`}</div></div>
        <ol class="stops">${(n.stops.length ? n.stops.filter(d => l.includes(d) || x.S.devices.some(y => y.id === d.id)) : l.filter(d => !gedaan(d))).map(d => x.S.devices.find(y => y.id === d.id) ?? d).filter(d => !gedaan(d)).map(rij)}${klaar.map(rij)}</ol>`);
      renew($('#rover'), wacht.length > 0 && html`<section class="slover"><p><b>${nl(wacht.length)}</b><span>${wacht.length === 1 ? 'bak kan' : 'bakken kunnen'} wachten<small>${win.km === null ? 'Ze zijn niet vol voordat je terug bent' : `Scheelt ongeveer ${win.km >= 1 ? `${nl(win.km)} km en ` : ''}${duur(win.min * 60)} werk`}</small></span></p><details ${n.open && 'open'}><summary>Bekijk welke</summary><ul>${wacht.slice(0, 100).map(({ d }) => html`<li><button class="link" data-act="open" data-id="${d.id}">${d.name}</button><small>${stand(d).toLowerCase()}${x.etaText(d) ? ', ' + x.etaText(d) : ', voorlopig niet vol'}</small></li>`)}</ul></details></section>`);
      const det = $('#rover details'); if (det) det.ontoggle = () => { n.open = det.open; };
      if (hoog) $('.stops', $('#rb'))?.scrollTo(0, hoog); // blijf op dezelfde plek bij een nieuwe meting
    }
    const update = () => { toon(); plan(); };
    const begin = (p, soort) => { plek = { lat: p.lat, lng: p.lng, soort, project: x.P.id }; n.kies = false; $('#map').classList.remove('kiest'); update(); };
    function zoekPlek() {
      n.fase = 'plek'; toon();
      const niet = () => !n.dood && !plek && begin(x.S.at, 'project');
      if (!navigator.geolocation) return niet();
      navigator.geolocation.getCurrentPosition(g => !n.dood && begin({ lat: g.coords.latitude, lng: g.coords.longitude }, 'ik'), niet, { enableHighAccuracy: true, maximumAge: 30000, timeout: 12000 });
    }
    map.on('click', e => { if (n.kies) begin(e.latlng, 'kaart'); });
    $('#rs').oninput = e => { R[schuif] = +e.target.value; if (slim) x.store.set('slim', { ...x.store.get('slim'), langs: R.langs }); update(); };
    if ($('#rwat')) $('#rwat').onchange = e => { R.keuze = null; R.type = e.target.value; x.go(); };
    Object.assign(n, { alleen, soort: s => { const l = gekozen[sleutelSoort] ?? []; gekozen[sleutelSoort] = !s ? null : l.includes(s) ? l.filter(y => y !== s) : [...l, s]; update(); }, toon, zoek: () => { plek = null; n.sleutel = ''; zoekPlek(); } });
    fit(map, [x.S.at, ...alle()]);
    if (plek?.soort === 'kaart') update(); else { plek = null; zoekPlek(); }
    return { update };
  }
  const act = {
    rsoort: e => nu.soort(e.dataset.v),
    rslim: e => { x.store.set('slim', { ...x.store.get('slim'), uit: !e.dataset.v, alle: e.dataset.v === 'alle' }); x.go(); },
    rkies: () => { nu.kies = !nu.kies; $('#map').classList.toggle('kiest', nu.kies); nu.toon(); if (nu.kies) $('#map').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); },
    rvrij: () => { x.R.keuze = null; nu.sleutel = ''; x.view?.update?.(); }, rplek: () => nu.zoek(), rrijd: () => x.rijd(nu.stops.filter(d => !x.doneNow.has(d.id)).map(d => d.id), nu.alleen()),
  };
  return { scherm, act, soorten: () => nu?.alleen?.() ?? null, stops: () => (nu?.stops ?? []).filter(d => !x.doneNow.has(d.id)).map(d => d.id) };
}
