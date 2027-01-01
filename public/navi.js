// Navigeren van je eigen plek naar een sensor: route, gesproken aanwijzingen en een kaart die meebeweegt.
import { TYPES, fmt } from './shared/types.js';
import { gedaan as klaarwoord } from './shared/beurt.js';
import { km, volgorde } from './shared/route.js';
import { html, put, renew, raw, $, icon, nl, herkomst, stand, toast, aanBeurt } from './ui.js';
import { SCHUIN, diep, stand as schuin, straal } from './kantel.js';
import { fijneLijn, makeMap } from './map.js';
import { maaischerm } from './maaien.js';
import { maaibaar } from './shared/maaien.js';
import { baan, kijkhoogte, rijder } from './shared/rijden.js';
import { VERVOER, einde, looplijn, meter, opLijn, strak, wegennet, zoekRoute } from './shared/weg.js';

export const net = wegennet(), vervoer = () => VERVOER[lees(KEUS)] ? lees(KEUS) : 'auto';
const L = window.L, KEUS = 'bor-vervoer';
const VOORAF = { auto: [260, 45], fiets: [90, 22], lopen: [45, 14] }; // meters voor de bocht: aankondigen en 'nu'
const lees = k => { try { return localStorage.getItem(k); } catch { return null; } }, schrijf = (k, v) => { try { localStorage.setItem(k, v); } catch { /* dan alleen voor nu */ } };
const afstand = m => m < 20 ? 'Nu' : m < 300 ? `${Math.round(m / 10) * 10} m` : m < 1000 ? `${Math.round(m / 50) * 50} m` : `${nl(m / 1000, m < 9950 ? 1 : 0)} km`;
const zeg = m => m < 95 ? `${Math.max(10, Math.round(m / 10) * 10)} meter` : m < 1000 ? `${Math.round(m / 50) * 50 || 50} meter` : `${nl(m / 1000, 1)} kilometer`;
export const duur = s => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} u ${m % 60} min`; };
const klok = s => new Date(Date.now() + s * 1000).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });

const SVG = '<svg class="icon" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
/** Pijl in de richting van de bocht. */
function pijl(s) {
  if (s.soort === 'doel') return icon('pin', 34);
  if (s.soort === 'rotonde') return raw(`${SVG}<circle cx="12" cy="13" r="5"/><path d="M12 22v-4"/><g transform="rotate(${Math.round(s.hoek)} 12 13)"><path d="M12 8V2M9 4.500 12 1.500l3 3"/></g></svg>`);
  const h = s.soort === 'vertrek' ? 0 : Math.max(-150, Math.min(150, s.hoek)), r = h * Math.PI / 180, x = 12 + Math.sin(r) * 8, y = 12 - Math.cos(r) * 8;
  return raw(`${SVG}<path d="M12 22V12L${x.toFixed(1)} ${y.toFixed(1)}"/><g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${Math.round(h)})"><path d="M-3.500 3.500 0 0l3.500 3.500"/></g></svg>`);
}

/** x geeft toegang tot de toestand en functies van app.js. */
export function navigatie(x) {
  let stem = lees('bor-stem') !== 'uit', meedraaien = lees('bor-draai') !== 'uit', nu = null, rit = [], alleen = null; const af = new Map(), benen = new Map(); // rit: alle stops, af: wat al klaar ('leeg') of overgeslagen ('over') is
  const spreek = t => { if (!stem || !window.speechSynthesis) return; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'nl-NL'; u.voice = speechSynthesis.getVoices().find(v => v.lang.startsWith('nl')) ?? null; speechSynthesis.speak(u); };

  const maai = maaischerm(x, spreek, net);
  function scherm(el, id) {
    if (!rit.includes(id)) { rit = []; alleen = null; af.clear(); }
    // Een grasveld maai je: dan geen route, maar bijhouden wat gemaaid is. Zit het in een ronde met andere assets, dan gewoon de route.
    if (maaibaar(x.byId(id)) && x.can('werk') && !/-route$/.test(location.hash) && rit.every(i => maaibaar(x.byId(i)))) return maai.scherm(el, id, alleen);
    let doel = x.byId(id), direct = false;
    const n = nu = { fase: 'plek', wat: vervoer(), plek: null, route: null, langs: 0, los: 0, gezegd: new Set(), volg: true, dood: false, beurt: 0, lijst: false };
    put(el, html`<div id="map"></div><section class="nboven" id="nboven" aria-live="polite"></section><button class="btn nmidden" id="nmidden" data-act="nmidden" hidden>${icon('target', 20)}Volg mij</button><button class="nkompas" id="nkompas" data-act="ndraai" hidden></button><button class="nsluit" id="nsluit" data-act="nstop" aria-label="Navigatie sluiten" hidden>${icon('x', 28)}</button><button class="nstil" id="nstil" data-act="nstem" hidden></button><div class="nsnel" id="nsnel" hidden><b>0</b>km/u</div><section class="nonder" id="nonder"></section>`);
    const map = x.map = makeMap($('#map'), x.S, { zoom: 'topright' });
    map.setView([doel.lat, doel.lng], 15, { animate: false });
    // De knoppen horen niet mee te draaien met de kaart.
    const knoppen = document.createElement('div'); knoppen.className = 'leaflet-container leaflet-touch nknoppen'; knoppen.append($('.leaflet-control-container', $('#map'))); $('#map').after(knoppen);
    const pinnen = L.layerGroup().addTo(map), later = L.layerGroup().addTo(map), lagen = L.layerGroup().addTo(map), [wit, witKop, weg, wegKop] = ['m-kant', 'm-kant', 'm-weg', 'm-weg'].map((c, i) => fijneLijn([], { className: c, interactive: false, smoothFactor: i % 2 ? 0 : .3 }).addTo(lagen)), voet = L.polyline([], { className: 'm-voet', interactive: false }).addTo(lagen);
    const rij = rijder(); let ik = null, waker = null, wacht = null, laatst = 0, lijn = null, beeld = 0, kop = null, meting = null; // lijn: de route om over te rijden

    const meetlat = new ResizeObserver(() => el.style.setProperty('--laag', $('#nonder')?.offsetHeight ? $('#nonder').offsetHeight + 'px' : 'var(--onder, 0px)') ?? (n.draait && maat())); meetlat.observe($('#nonder'));

    /* ---------- van bak naar bak ---------- */
    const komt = () => rit.filter(i => i !== id && !af.has(i) && x.byId(i)), mag = d => klaarwoord(d) && !d.config.public && x.can('werk');
    const klaarMet = d => af.get(d.id) === 'leeg' || x.doneNow.has(d.id), soort = k => rit.some(i => x.byId(i)?.type !== doel.type) ? k === 1 ? 'stop' : 'stops' : k === 1 ? { bin: 'bak' }[doel.type] ?? TYPES[doel.type].label.toLowerCase() : TYPES[doel.type].plural.toLowerCase();
    const vol = d => d.type === doel.type && (d.beurt || d.value !== undefined) && !d.config.public && !af.has(d.id) && !klaarMet(d) && (d.beurt ? aanBeurt(d, x.R.dagen) : d.type === 'bin' ? d.value >= x.R.bin : d.type === 'tree' && d.value <= x.R.tree);
    const ookVol = () => !x.can('vrij') ? [] : x.S.devices.filter(d => d.id !== id && vol(d)).sort((a, b) => km(doel, a) - km(doel, b));
    /** Alle assets van deze soort op de kaart. De stops hebben een nummer, en elke pin kun je aantikken. */
    function pins() {
      const nabij = x.S.devices.filter(d => d.type === doel.type && !d.config.public && d.id !== id && !rit.includes(d.id)).map(d => [km(doel, d), d]).sort((a, b) => a[0] - b[0]).slice(0, 150).map(y => y[1]); // meer pinnen maken de kaart traag
      const l = [...x.S.devices.filter(d => d.id === id || rit.includes(d.id)), ...nabij], sleutel = id + l.map(d => [d.id, d.lat, d.lng, d.status, Math.round(d.value), klaarMet(d), af.get(d.id), rit.indexOf(d.id)]).join(';');
      if (sleutel === n.pins) return; n.pins = sleutel; pinnen.clearLayers();
      for (const d of l) {
        const k = rit.indexOf(d.id), klaar = klaarMet(d), h = d.id === id ? html`<span class="ndoel">${icon(d.type, 22)}</span>` : html`<span class="nbak ${klaar ? 'klaar' : k >= 0 && !af.has(d.id) ? 'stop' : 'los'} ${d.status ?? ''}">${klaar ? icon('check', 17) : k >= 0 && !af.has(d.id) ? k + 1 : icon(d.type, 16)}</span>`;
        L.marker([d.lat, d.lng], { zIndexOffset: d.id === id ? 500 : k >= 0 ? 300 : 0, title: d.name, alt: d.name, icon: L.divIcon({ className: 'pinwrap', html: String(h), iconSize: [0, 0] }) }).on('click', () => { n.bak = d.id; toon(); }).addTo(pinnen);
      }
    }
    /** De straten langs de stops die nog komen, en hoe lang de hele ronde nog duurt. */
    async function vooruit() {
      const beurt = n.vooruit = (n.vooruit ?? 0) + 1, l = [doel, ...komt().map(x.byId)], wat = n.wat; n.rest = null; later.clearLayers(); let sec = 0, heelBekend = true, begin = n.route ? einde(n.route) : doel; // elk stuk begint waar het vorige stopt
      for (let i = 1; i < l.length; i++) {
        const [a, b] = [begin, l[i]], k = [a.lat, a.lng, b.lat, b.lng, wat].join();
        try { if (!benen.has(k)) benen.set(k, strak(await zoekRoute(net, a, b, wat))); } catch { heelBekend = false; continue; } finally { if (n.dood || beurt !== n.vooruit) return; }
        const w = benen.get(k); sec += w.sec; const p = [[a.lat, a.lng], ...w.punten.map(q => [q[1], q[0]])]; begin = einde(w); fijneLijn(p, { className: 'm-straks', pane: 'straks', interactive: false }).addTo(later); fijneLijn(p, { className: 'm-strakskant', pane: 'straks', interactive: false }).addTo(later).bringToBack();
      }
      if (l.length > 1 && heelBekend) n.rest = sec; toon();
    }
    function naar(nieuw, meteen) {
      id = nieuw; doel = x.byId(id); direct = meteen; Object.assign(n, { bak: null, lijst: false, dichtbij: false, volg: true }); history.replaceState(history.state, '', '#navigeer-' + id);
      if (n.draait) draaiUit(); pins(); n.plek ? reken() : zoekPlek();
    }
    function verder() {
      const k = komt()[0]; n.bak = null; if (k !== undefined) return naar(k, true);
      if (n.draait) draaiUit(); n.beurt++; n.fase = 'af'; rijd(); [wit, witKop, weg, wegKop, voet].forEach(y => y.setLatLngs([])); lijn = null; later.clearLayers(); n.vooruit = (n.vooruit ?? 0) + 1; n.tip = ookVol()[0]; klaar(); window.speechSynthesis?.cancel(); if (!rit.length && !n.tip) return sluit(); if (rit.length) spreek('De ronde is klaar'); pins(); toon();
    }
    async function leeg(i) {
      const d = x.byId(i), r = d.type === 'bin' ? await x.vraag(i) : {}, vol = r?.vol; if (!r || n.dood || klaarMet(d)) return; af.set(i, 'leeg');
      x.visit({ dataset: { id: i }, vol }).then(pins, err => { af.delete(i); if (!n.dood) { pins(); toon(); } toast(`${d.name} is niet opgeslagen. Tik hem aan en probeer het nog eens. ${err.message}`); });
      n.bak = null; pins(); if (i === id && n.fase !== 'af') verder(); else { vooruit(); toon(); }
    }
    function sla(i) { af.set(i, 'over'); n.bak = null; pins(); if (i === id) verder(); else { vooruit(); toon(); } }
    const bakkaart = d => { const inRit = rit.includes(d.id) && !af.has(d.id), klaar = klaarMet(d), p = TYPES[d.type].primary; return html`<header><div><small class="nstop">${d.id === id && n.fase !== 'af' ? 'Hier ga je nu heen' : inRit ? `Stop ${rit.indexOf(d.id) + 1} van ${rit.length}` : n.plek ? `${afstand(km(n.plek, d) * 1000).replace('Nu', 'Vlakbij')} hiervandaan` : ''}</small><h2>${d.name}</h2><p>${klaar ? html`<b>${klaarwoord(d)}</b>` : !d.beurt && d.type !== 'bin' && d.value !== undefined ? html`Bodemvocht ${fmt(p, d.value)}` : html`${stand(d)}${stand(d) && '. '}${herkomst(d)}`}</p></div><button class="iconbtn" data-act="nbdicht" aria-label="Sluiten">${icon('x', 24)}</button></header>
      <div class="nacts vol">${mag(d) && !klaar && html`<button class="btn" data-act="nleeg" data-id="${d.id}">${icon('check')}${klaarwoord(d)}</button>`}${(d.id !== id || n.fase === 'af') && !klaar && html`<button class="btn quiet" data-act="neerst" data-id="${d.id}">${icon('nav', 19)}${rit.length ? 'Hier eerst heen' : 'Hierheen'}</button>`}${inRit && html`<button class="btn quiet" data-act="nsla" data-id="${d.id}">Overslaan</button>`}${x.can('meld') && html`<button class="btn quiet" data-act="pnieuw" data-id="${d.id}">Probleem melden</button>`}</div>`; };

    /* ---------- tekenen ---------- */
    const rest = () => n.route.meters - n.langs, tijd = () => n.route.sec * Math.max(0, rest()) / Math.max(1, n.route.meters);
    const volgende = () => n.route.stappen.find(s => s.op > n.langs + 4) ?? n.route.stappen.at(-1);
    const keuze = () => html`<div class="seg">${Object.entries(VERVOER).map(([k, l]) => html`<button type="button" data-act="nwat" data-v="${k}" aria-pressed="${k === n.wat}">${l}</button>`)}</div>`;
    const buiten = () => html`<a class="btn quiet" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${doel.lat},${doel.lng}">Open in Google Maps</a>`;
    const regel = s => html`<li>${pijl(s)}<span>${s.tekst}</span><small>${s.op ? afstand(Math.max(20, s.op - n.langs)) : ''}</small></li>`;
    function toon() {
      if (n.dood) return;
      el.dataset.fase = n.fase; map.rijdt = n.fase === 'rijden'; $('#nsnel').hidden = !map.rijdt || n.wat === 'lopen'; const q = $('#nstil'); q.hidden = !['kijk', 'rijden'].includes(n.fase); q.title = stem ? 'Stem uitzetten' : 'Stem aanzetten'; q.setAttribute('aria-label', q.title); q.classList.toggle('stemuit', !stem); renew(q, icon(stem ? 'volume' : 'stil', 24));
      const r = n.route, s = r && volgende(), kaal = n.fase === 'rijden' && x.tel();
      renew($('#nboven'), n.fase === 'rijden' ? html`<div class="nbord" ${x.tel() ? raw('data-act="ninfo" role="button" tabindex="0" title="Reistijd, stem en stappen"') : ''}>${pijl(s)}<div><strong>${afstand(s.op - n.langs)}</strong><p>${s.tekst}</p></div></div>${(() => { const na = r.stappen[r.stappen.indexOf(s) + 1]; return na && na.op - s.op < 120 && na.soort !== 'doel' && html`<div class="ndan">Daarna ${pijl(na)}${na.tekst}</div>`; })()}` : '');
      const kop = html`<header><div>${rit.length > 1 && html`<small class="nstop">Stop ${rit.indexOf(id) + 1} van ${rit.length}${r && n.rest ? `, hele ronde nog ${duur(tijd() + n.rest)} rijden` : ''}</small>`}<h2>${doel.name}</h2><p>${n.fase === 'plek' ? 'Je locatie wordt gezocht' : n.fase === 'reken' ? 'De route wordt berekend' : r ? html`<b>${duur(tijd())}</b>, ${afstand(rest())}, aankomst ${klok(tijd())}` : ''}</p></div>${kaal ? html`<button class="btn quiet small" data-act="ninfo">Verberg</button>` : ''}<button class="iconbtn" data-act="nstop" aria-label="Navigatie sluiten">${icon('x', 24)}</button></header>`;
      // Op de telefoon is onderweg de hele kaart vrij. Een tik op het groene bord haalt het paneel terug.
      $('#nonder').hidden = kaal && !n.info && !n.bak; $('#nsluit').hidden = !$('#nonder').hidden;
      const open = n.bak && x.byId(n.bak), straks = x.byId(komt()[0]), erbij = !rit.length && r && n.fase === 'kijk' ? ookVol().length : 0;
      renew($('#nonder'), open ? bakkaart(open)
        : n.fase === 'af' ? html`<header><div><h2>${rit.length ? 'De ronde is klaar' : `${doel.name} is klaar`}</h2><p>${rit.length ? (() => { const a = [...af.values()], g = a.filter(v => v === 'leeg').length, o = a.length - g; return `${g} ${soort(g)} gedaan${o ? `, ${o} overgeslagen` : ''}`; })() : ''}${n.tip ? html`${rit.length ? '. ' : ''}Vlakbij: ${n.tip.name}, ${stand(n.tip)}` : ''}</p></div><button class="iconbtn" data-act="nstop" aria-label="Navigatie sluiten">${icon('x', 24)}</button></header><div class="nacts">${n.tip && html`<button class="btn" data-act="neerst" data-id="${n.tip.id}">${icon('nav', 19)}Rijd erheen</button>`}<button class="btn ${n.tip && 'quiet'}" data-act="nstop">Klaar</button></div>`
        : n.fase === 'er' ? html`<header><div><h2>Je bent er</h2><p>${r?.voet > 25 && !n.dichtbij ? `Loop de laatste ${afstand(r.voet)} naar ${doel.name}` : doel.name}</p></div><button class="iconbtn" data-act="nstop" aria-label="Navigatie sluiten">${icon('x', 24)}</button></header>
          <div class="nacts">${!rit.length && maaibaar(doel) && x.can('werk') && html`<button class="btn" data-act="mstart" data-id="${id}">Maaien</button>`}${mag(doel) && html`<button class="btn ${!rit.length && maaibaar(doel) && 'quiet'}" data-act="nleeg" data-id="${id}">${icon('check')}${klaarwoord(doel)}${straks ? ' en door' : ''}</button>`}${straks ? html`<button class="btn quiet" data-act="nsla" data-id="${id}">Overslaan</button>` : html`<button class="btn quiet" data-act="nstop">Klaar</button>`}</div>${straks && html`<p class="note">Hierna: ${straks.name}</p>`}`
        : n.fase === 'rijden' ? html`${kop}<div class="nacts"><button class="btn quiet" data-act="nstem" aria-pressed="${stem}">${icon(stem ? 'volume' : 'stil', 21)}${stem ? 'Stem aan' : 'Stem uit'}</button><button class="btn quiet" data-act="nlijst">${n.lijst ? 'Verberg stappen' : 'Alle stappen'}</button></div>${n.lijst && html`<ol class="nstappen">${r.stappen.filter(y => y.op > n.langs + 4).map(regel)}</ol>`}`
        : n.fase === 'fout' ? html`${kop}<p class="nfout" role="alert">${n.fout}</p>${n.tik ? html`<p>Je kunt ook op de kaart aanwijzen waar je bent.</p>` : ''}<div class="nacts"><button class="btn" data-act="nopnieuw">Probeer opnieuw</button>${buiten()}</div>`
        : html`${kop}${keuze()}${r ? html`<div class="nacts">${n.vast ? '' : html`<button class="btn" data-act="nstart">${icon('nav', 20)}${rit.length > 1 ? 'Start de ronde' : 'Start navigatie'}</button>`}${erbij > 0 && html`<button class="btn quiet" data-act="nallemaal">${icon('route', 19)}Neem ${erbij === 1 ? 'nog 1' : erbij > 24 ? 'de 24 dichtste' : `nog ${erbij}`} ${doel.type === 'bin' ? `${erbij === 1 ? 'bak' : 'bakken'} vanaf ${x.R.bin}%` : doel.beurt ? soort(erbij) : (erbij === 1 ? 'droge boom' : 'droge bomen')} mee</button>`}</div>${n.vast && html`<p class="note">Je hebt je plek zelf aangewezen. Zet je locatie aan om mee te rijden met de route.</p>`}<ol class="nstappen">${r.stappen.map(regel)}</ol><p class="note">Bron: Nationaal Wegenbestand. Kijk altijd naar de borden: afsluitingen en afslagverboden staan er niet in.</p>` : html`<div class="nlaad"><i></i></div>`}`);
      $('#nmidden').hidden = n.fase !== 'rijden' || n.volg;
      const k = $('#nkompas'); k.hidden = n.fase !== 'rijden'; k.setAttribute('aria-pressed', meedraaien); k.title = meedraaien ? 'Noorden boven zetten' : 'Kaart laten meedraaien'; k.setAttribute('aria-label', k.title); if (!k.firstChild) put(k, icon('kompas', 26));
    }
    function teken() {
      const r = n.route, p = r.punten.map(q => [q[1], q[0]]); lijn = baan(r.punten); rij.route(lijn); kop = null; wit.setLatLngs(p); weg.setLatLngs(p); witKop.setLatLngs([]); wegKop.setLatLngs([]);
      voet.setLatLngs([]); looplijn(net, r, doel).then(l => { if (!n.dood && n.route === r) voet.setLatLngs(l.map(om)); });
    }
    const bodem = () => $('#nonder').hidden ? el.getBoundingClientRect().bottom : $('#nonder').getBoundingClientRect().top; // onderrand van de zichtbare kaart op de telefoon
    const ruimte = () => { const o = $('#nonder').getBoundingClientRect(), k = $('#map').getBoundingClientRect(); return x.tel() ? { paddingTopLeft: [40, 90], paddingBottomRight: [40, Math.min(k.height * .6, k.bottom - bodem()) + 30] } : { paddingTopLeft: [o.right - k.left + 50, 110], paddingBottomRight: [90, 60] }; };
    const heel = () => map.fitBounds(L.latLngBounds([...n.route.punten.map(q => [q[1], q[0]]), [doel.lat, doel.lng], ...komt().map(x.byId).map(d => [d.lat, d.lng])]), { ...ruimte(), maxZoom: 17, animate: false });
    const om = q => [q[1], q[0]];
    /** Haalt de gereden weg achter je weg. Alleen het eerste stuk wordt steeds opnieuw getekend, de rest van een lange route blijft staan. */
    function snij(s) {
      if (kop && Math.abs(s - kop.s) * n.perMeter < 3) return;
      if (!kop || s < kop.s || lijn.op[kop.tot] - s < 40 && kop.tot < lijn.punten.length - 1) {
        let tot = lijn.bij(s) + 1; while (tot < lijn.punten.length - 1 && lijn.op[tot] < s + 200) tot++;
        kop = { tot }; const rest = lijn.punten.slice(tot).map(om); wit.setLatLngs(rest); weg.setLatLngs(rest);
      }
      kop.s = s; const p = [lijn.plek(s), ...lijn.punten.slice(lijn.bij(s) + 1, kop.tot + 1)].map(om); witKop.setLatLngs(p); wegKop.setLatLngs(p);
    }
    function zetIk(koers) {
      const p = [n.plek.lat, n.plek.lng], h = String(html`<span class="nik ${koers === null ? '' : 'wijst'}" style="--k:${Math.round(koers ?? 0)}deg"></span>`), ic = () => L.divIcon({ className: 'pinwrap', html: h, iconSize: [0, 0] });
      if (!ik) ik = L.marker(p, { icon: ic(), zIndexOffset: 9000, interactive: false }).addTo(map); else { ik.setLatLng(p); const e = $('.nik', ik.getElement()); e.classList.toggle('wijst', koers !== null); if (koers !== null) e.style.setProperty('--k', Math.round(koers) + 'deg'); }
    }
    /* ---------- meedraaien ---------- */
    // De kaart wordt een vierkant rond jouw plek op het scherm, zo groot dat er bij elke draai geen lege hoek ontstaat.
    const vlak = $('#map'), GREEP = ['dragging', 'touchZoom', 'scrollWheelZoom', 'doubleClickZoom'];
    function maat() {
      const W = el.clientWidth, H = el.clientHeight, o = $('#nonder').getBoundingClientRect(), e = el.getBoundingClientRect(), laag = x.tel() ? bodem() - e.top : H;
      const cx = x.tel() ? W / 2 : (o.right - e.left + W) / 2, cy = 150 + Math.max(60, laag - 150) * .7, r = straal(cx, cy, W, H); n.diep = diep(H);
      if (n.maat === `${cx},${cy},${r}`) return; n.maat = `${cx},${cy},${r}`;
      Object.assign(vlak.style, { inset: 'auto', left: cx - r + 'px', top: cy - r + 'px', width: 2 * r + 'px', height: 2 * r + 'px' }); map.invalidateSize({ pan: false, animate: false });
      map.setView(hier(), map.getZoom(), { animate: false }); n.bij = null;
    }
    function draaiAan() {
      if (n.draait) return; n.draait = true; n.kantel = 0; n.hoek ??= 0; map.draai = 0; n.getekend = 0; n.scheef = null; n.Z = null; n.eigenZ = null; n.basis = n.wat === 'lopen' ? 18 : 17; n.namenG = 1;
      map.stop(); map.setView(hier(), n.basis, { animate: false }); GREEP.forEach(g => map[g]?.disable()); maat(); vlak.classList.add('draait');
    }
    function draaiUit() {
      if (!n.draait) return; n.draait = false; n.maat = null; n.hoek = 0; delete map.draai; delete map.schaal; n.bij = null; vlak.classList.remove('draait'); vlak.removeAttribute('style'); el.style.setProperty('--draai', '0deg'); el.style.setProperty('--klein', 1);
      map.stop(); map.invalidateSize({ pan: false, animate: false }); GREEP.forEach(g => map[g]?.enable()); volgMij(); map.fire('draai');
    }
    /** Waar je op het scherm staat: de vloeiende plek onderweg, anders de laatste meting. */
    const hier = () => n.nu ? om(n.nu.plek) : [n.plek.lat, n.plek.lng];
    /** Schuift de kaart zo dat plek p precies op dit punt van het scherm valt, ook tussen twee pixels in. */
    function schuif(p, x0, y0, t) {
      if (map._animatingZoom || map.touchZoom?._zooming) return;
      const q = map.project(p, map.getZoom()).subtract(map.getPixelOrigin()), c = L.point(x0, y0); L.DomUtil.setPosition(map._mapPane, c.subtract(q));
      if (!(t - n.gemeld < 120)) { n.gemeld = t; map.fire('move'); } // laadt de volgende vakken alvast
      if (!n.bij) n.bij = q; else if (q.distanceTo(n.bij) > 70) { n.bij = q; map.fire('moveend'); } // namen en route opnieuw rond je plek
    }
    /** Eén beeld van de rit. */
    function lus(t) {
      beeld = 0; if (n.dood || n.fase !== 'rijden') return; beeld = requestAnimationFrame(lus);
      const r = rij.stap(t); if (!r) return; const dt = Math.min(.1, (t - (n.t ?? t)) / 1000); n.t = t; n.nu = r;
      const p = om(r.plek); n.perMeter = 2 ** map.getZoom() / 156543 / Math.cos(p[0] * Math.PI / 180) * (map.schaal ?? 1);
      if (r.s !== null) snij(r.s);
      if (n.volg && meedraaien) { draaiAan(); camera(r, p, dt, t); }
      else if (n.volg) { const m = map.getSize(), [dx, dy] = naast(); schuif(p, m.x / 2 + dx, m.y / 2 - dy, t); }
      // De pijl staat op een halve pixel precies; Leaflet zelf rondt af en dat trilt.
      ik.setLatLng(p); if (ik._icon) { L.DomUtil.setPosition(ik._icon, map.project(p, map.getZoom()).subtract(map.getPixelOrigin())); const e = ik._icon.firstChild; e.classList.toggle('wijst', r.koers !== null); if (r.koers !== null) e.style.setProperty('--k', r.koers.toFixed(1) + 'deg'); }
      if (!(t - n.snelT < 400)) { n.snelT = t; $('#nsnel b').textContent = Math.round(r.v * 3.6); }
    }
    const rol = () => { if (!beeld) { n.t = null; beeld = requestAnimationFrame(lus); } };
    /** Draait en zoomt de kaart mee. Zoomen gaat traploos: de kaart zelf kent alleen hele niveaus, daartussen vergroten we. */
    function camera(r, p, dt, t) {
      const k = r.koers ?? -n.hoek; n.scheef ??= ((n.hoek + k + 540) % 360 + 360) % 360 - 180; n.scheef *= Math.exp(-dt / .35);
      const d = ((n.scheef - k - n.hoek + 540) % 360 + 360) % 360 - 180; n.hoek += d;
      const s = r.s === null ? null : n.route.stappen.find(y => y.op > r.s), Z = n.eigenZ ?? kijkhoogte(n.wat, r.v, s && s.soort !== 'doel' ? s.op - r.s : undefined, n.basis);
      n.Z = n.Z === null ? Math.max(n.basis, Z) : n.Z + (Z - n.Z) * (1 - Math.exp(-dt / .6)); if (Math.abs(Z - n.Z) < .015) n.Z = Z;
      const basis = n.Z < n.basis - .05 ? Math.floor(n.Z) : n.Z >= n.basis + .97 ? Math.floor(n.Z + .03) : n.basis;
      if (basis !== n.basis && !map._animatingZoom) { n.basis = basis; n.zelf = true; map.setView(p, basis, { animate: false }); n.zelf = false; n.bij = null; }
      const groot = map.schaal = Math.max(1, 2 ** (n.Z - n.basis)), m = map.getSize();
      n.kantel += (SCHUIN - n.kantel) * (1 - Math.exp(-dt / .35)); vlak.style.transform = schuin(n.kantel, n.diep, n.hoek, groot); map.draai = n.hoek * Math.PI / 180;
      if (!(Math.abs(n.hoek - n.gezet) < .4 && Math.abs(groot - n.gezetG) < .01)) { n.gezet = n.hoek; n.gezetG = groot; el.style.setProperty('--draai', n.hoek.toFixed(1) + 'deg'); el.style.setProperty('--klein', (1 / groot).toFixed(3)); } // houdt pinnen rechtop en even groot
      schuif(p, m.x / 2, m.y / 2, t);
      const scheef = Math.abs(n.hoek - n.getekend); if (scheef > 14 && !(t - n.namenT < 350) || (scheef > 4 || Math.abs(groot - n.namenG) > .04) && !(t - n.namenT < 800)) { n.getekend = n.hoek; n.namenG = groot; n.namenT = t; map.fire('draai'); }
    }
    map.on('zoomend', () => { if (n.draait && !n.zelf && map.getZoom() !== n.basis) { const d = map.getZoom() - n.basis; n.basis += d; n.eigenZ = n.Z += d; n.bij = null; } }); // zelf + of - gedrukt: dan blijft het zo
    // Slepen zet de kaart weer recht, zodat je vrij kunt rondkijken.
    let greep = null;
    vlak.addEventListener('pointerdown', e => { greep = n.draait ? [e.clientX, e.clientY] : null; });
    vlak.addEventListener('pointermove', e => { if (greep && n.draait && Math.hypot(e.clientX - greep[0], e.clientY - greep[1]) > 10) { greep = null; n.volg = false; draaiUit(); toon(); } });
    const naast = () => { const r = ruimte(); return [x.tel() ? 0 : (r.paddingTopLeft[0] - r.paddingBottomRight[0]) / 2, x.tel() ? (r.paddingBottomRight[1] - 150) / 2 : 0]; };
    /** Zet je plek recht en op de juiste hoogte in beeld. Onderweg neemt lus het daarna over. */
    function volgMij() {
      const z = n.wat === 'lopen' ? 18 : 17, [dx, dy] = naast(); if (map.getSize().x) map.setView(map.unproject(map.project(hier(), z).add([-dx, dy]), z), z, { animate: false }); n.bij = null;
    }

    /* ---------- rekenen ---------- */
    async function reken(stil) {
      const beurt = ++n.beurt; laatst = Date.now();
      if (!stil) { n.fase = 'reken'; n.route = null; rijd(); toon(); }
      try {
        const van = !stil && n.stop && km(n.stop, n.plek) < .04 ? n.stop : n.plek, r = strak(await zoekRoute(net, van, doel, n.wat)); // na een stop rijd je verder vanaf de weg waar je staat
        if (n.dood || beurt !== n.beurt) return;
        n.route = r; n.langs = 0; n.los = 0; n.gezegd.clear(); teken();
        if (stil) { spreek('Nieuwe route. ' + r.stappen[0].tekst); meet(); voed(); rijd(); } else { n.fase = 'kijk'; vooruit(); if (direct && !n.vast) n.start(); else { toon(); heel(); } direct = false; }
      } catch (e) { if (n.dood || beurt !== n.beurt) return; if (stil) return toast('Nieuwe route lukt nu niet, we proberen het zo weer'); fout(e instanceof TypeError ? 'De wegenkaart is niet bereikbaar. Controleer je verbinding.' : e.message); }
      toon();
    }
    const rijd = () => x.auto?.rijd(n.fase === 'rijden' && !n.dood ? n.route.punten : null, n.wat); // alleen in de demo: daar rijdt een nagedane auto de route
    const fout = (t, tik = false) => { n.fase = 'fout'; n.fout = t; n.tik = tik; toon(); };
    function start(p) { n.plek = p; n.nu = null; zetIk(null); reken(); }

    /* ---------- onderweg ---------- */
    /** Geeft de laatste meting door aan de vloeiende beweging. */
    const voed = () => { if (n.fase === 'rijden') rij.fix({ s: n.los ? null : n.langs, plek: [n.plek.lng, n.plek.lat], ...meting }); };
    function meet() {
      const r = n.route, p = [n.plek.lng, n.plek.lat];
      // Zoek eerst dicht bij waar we waren, zodat een weg die zichzelf kruist geen sprong geeft.
      let i = 0, m = 0; while (i < r.punten.length - 2 && m + meter(r.punten[i], r.punten[i + 1]) < n.langs - 40) m += meter(r.punten[i], r.punten[++i]);
      let j = i, k = 0; while (j < r.punten.length - 1 && k < 500) k += meter(r.punten[j], r.punten[++j]);
      let o = opLijn(r.punten, p, i, j); if (o.ver > 45) { const alles = opLijn(r.punten, p); if (alles.ver < 25) o = alles; }
      n.koers = o.i === undefined ? null : Math.atan2((r.punten[o.i + 1][0] - r.punten[o.i][0]) * Math.cos(p[1] * Math.PI / 180), r.punten[o.i + 1][1] - r.punten[o.i][1]) * 180 / Math.PI;
      // Kijk een stukje vooruit langs de route, dat geeft een rustige draai.
      if (o.ver <= 45) { let a = o.i + 1, over = 25, v = o.plek; while (a < r.punten.length) { const s = meter(v, r.punten[a]); if (s >= over) { v = [v[0] + (r.punten[a][0] - v[0]) * over / s, v[1] + (r.punten[a][1] - v[1]) * over / s]; break; } over -= s; v = r.punten[a++]; } if (meter(o.plek, v) > 4) n.koers = Math.atan2((v[0] - o.plek[0]) * Math.cos(p[1] * Math.PI / 180), v[1] - o.plek[1]) * 180 / Math.PI; }
      const recht = meter(p, [doel.lng, doel.lat]), marge = Math.max(40, Math.min(90, (n.plek.nauw ?? 0) * 1.5));
      n.dichtbij = recht < 25;
      const tegen = meting?.v > 3 && meting.koers !== null && n.koers !== null && o.ver > 12 && Math.abs(((meting.koers - n.koers + 540) % 360 + 360) % 360 - 180) > 60; // je bent een andere straat ingereden
      if (o.ver <= marge && !tegen) { n.langs = o.langs; n.los = 0; } else n.los++;
      // De auto in de demo rijdt door tot het eind.
      if (n.dichtbij && !x.auto || o.ver <= marge && rest() < (x.auto ? 3 : n.wat === 'auto' ? 25 : 12)) { n.fase = 'er'; n.stop = einde(r); rijd(); [wit, witKop, weg, wegKop].forEach(y => y.setLatLngs([])); draaiUit(); spreek(r.voet > 25 && !n.dichtbij ? `Loop de laatste ${zeg(r.voet)} naar ${doel.name}` : 'Je bent er'); klaar(); return; }
      if (n.los >= 3 && Date.now() - laatst > 6000) { reken(true); return; }
      if (n.los) return;
      const s = volgende(), ver = s.op - n.langs, [ruim, dicht] = VOORAF[n.wat], nr = r.stappen.indexOf(s);
      if (s.soort === 'doel') return;
      if (ver <= dicht) { if (!n.gezegd.has(nr + 'n')) { n.gezegd.add(nr + 'n').add(nr + 'v'); spreek(s.tekst); } }
      else if (ver <= ruim && !n.gezegd.has(nr + 'v')) { n.gezegd.add(nr + 'v'); spreek(`Over ${zeg(ver)}. ${s.tekst}`); }
    }
    function gps(g) {
      if (n.dood) return;
      const c = g.coords, p = { lat: c.latitude, lng: c.longitude, nauw: c.accuracy }, eerst = !n.plek || n.vast;
      if (eerst && c.accuracy > 2500 && !n.grof) { n.grof = setTimeout(() => !n.plek && start(p), 6000); return; } // wacht even op een betere plek
      if (n.fase === 'er' || n.fase === 'af') { n.plek = p; n.vast = false; zetIk(null); return; }
      n.plek = p; n.vast = false; if (eerst) { clearTimeout(n.grof); return start(p); }
      meting = { v: Number.isFinite(c.speed) ? c.speed : null, koers: c.speed > 1 && Number.isFinite(c.heading) ? c.heading : null, t: performance.now() - Math.max(0, Math.min(1500, Date.now() - g.timestamp)) };
      if (n.fase === 'rijden') { meet(); voed(); }
      if (n.fase !== 'rijden') { n.nu = null; zetIk(n.fase === 'er' ? null : meting.koers); } if (n.fase === 'rijden' || n.fase === 'er') toon();
    }
    function zoekPlek() {
      if (!navigator.geolocation) return fout('Dit apparaat kan je locatie niet bepalen.', true);
      n.fase = 'plek'; toon(); if (wacht !== null) navigator.geolocation.clearWatch(wacht);
      wacht = navigator.geolocation.watchPosition(gps, e => { if (!n.plek && !n.dood) fout(e.code === 1 ? 'MijnBOR mag je locatie niet gebruiken. Sta locatie toe in je browser en probeer het opnieuw.' : 'Je locatie is niet gevonden.', true); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    }
    map.on('click', e => { if (n.fase === 'fout' && n.tik || n.vast) { n.vast = true; start({ lat: e.latlng.lat, lng: e.latlng.lng }); } });
    map.on('dragstart', () => { if (n.fase === 'rijden') { n.volg = false; toon(); } });
    const wakker = async () => { if (n.fase === 'rijden' && document.visibilityState === 'visible') waker = await navigator.wakeLock?.request('screen').catch(() => null); };
    document.addEventListener('visibilitychange', wakker);
    function klaar() { waker?.release?.(); waker = null; }
    map.on('unload', () => { n.dood = true; rijd(); cancelAnimationFrame(beeld); meetlat.disconnect(); clearTimeout(n.grof); if (wacht !== null) navigator.geolocation.clearWatch(wacht); klaar(); document.removeEventListener('visibilitychange', wakker); window.speechSynthesis?.cancel(); });

    Object.assign(n, {
      leeg, sla, eerst(i) { af.delete(i); if (rit.length && !rit.includes(i)) rit.splice(Math.max(0, rit.indexOf(id)) + (af.has(id) ? 1 : 0), 0, i); naar(i, true); }, dicht() { n.bak = null; toon(); },
      allemaal() { const l = [doel, ...ookVol().slice(0, 24)]; af.clear(); rit = [id, ...volgorde(l.map(a => l.map(b => km(a, b)))).map(k => l[k].id)]; pins(); toon(); vooruit(); heel(); },
      start() { n.fase = 'rijden'; n.volg = true; n.lijst = n.info = false; const [een, twee] = n.route.stappen, snel = twee.soort !== 'doel' && twee.op < VOORAF[n.wat][0];
        if (snel) n.gezegd.add('1v').add('1n'); spreek((rit.length > 1 ? `${af.size ? 'Volgende stop' : 'Eerste stop'}: ${doel.name}. ` : '') + een.tekst + (snel ? `. Over ${zeg(twee.op)}: ${twee.tekst}` : '')); meet(); if (n.fase === 'rijden') { wakker(); toon(); n.nu = null; n.eigenZ = null; rij.begin(n.koers); rij.route(lijn); kop = null; meting = { v: null, koers: null, t: performance.now() }; voed(); zetIk(n.koers); volgMij(); rol(); rijd(); } else toon(); },
      draai() { meedraaien = !meedraaien; schrijf('bor-draai', meedraaien ? 'aan' : 'uit'); n.volg = true; if (!meedraaien) draaiUit(); toon(); },
      kies(v) { n.wat = v; schrijf(KEUS, v); n.plek ? reken() : toon(); },
      opnieuw() { n.plek && !n.vast ? reken() : zoekPlek(); }, midden() { n.volg = true; n.eigenZ = null; if (!meedraaien) volgMij(); toon(); }, toon,
    });
    pins(); zoekPlek();
    return { update() { pins(); if (n.bak || n.fase === 'er') toon(); }, resize() { if (n.fase === 'kijk') heel(); else if (n.draait) maat(); } };
  }
  const sluit = () => history.length > 1 ? history.back() : location.hash = 'kaart';
  const act = {
    ...maai.act, nsla: e => nu.sla(+e.dataset.id), neerst: e => nu.eerst(+e.dataset.id), nbdicht: () => nu.dicht(), nallemaal: () => nu.allemaal(),
    navigeer: e => { rit = []; af.clear(); location.hash = 'navigeer-' + e.dataset.id; }, nstop: sluit, nstart: () => nu.start(), nwat: e => nu.kies(e.dataset.v), nopnieuw: () => nu.opnieuw(), nmidden: () => nu.midden(), ndraai: () => nu.draai(),
    ninfo: () => { nu.info = !nu.info; nu.toon(); }, nlijst: () => { nu.lijst = !nu.lijst; nu.toon(); }, nstem: () => { stem = !stem; schrijf('bor-stem', stem ? 'aan' : 'uit'); stem ? spreek('Stem aan') : window.speechSynthesis?.cancel(); nu.toon(); },
    nleeg: e => nu.leeg(+e.dataset.id),
  };
  return { scherm, act, ronde: (ids, soorten) => { rit = [...ids]; alleen = soorten?.length ? soorten : null; af.clear(); location.hash = 'navigeer-' + ids[0]; } };
}
