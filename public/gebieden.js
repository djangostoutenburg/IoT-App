// Het scherm Gebieden: kleur wijken, buurten of een hele gemeente in, zoek ze op naam of teken zelf een vlak, en koppel er collega's aan.
// Grenzen: CBS Wijken en Buurten via PDOK. Namen zoeken: PDOK Locatieserver.
import { KLEUREN, inGebieden } from './shared/gebied.js';
import { leesVorm, vlakkenUit } from './shared/vorm.js';
import { $, html, icon, put, renew, toast } from './ui.js';
import { fit, kleurlaag, makeMap, verfVorm } from './map.js';

const L = window.L, CBS = 'https://api.pdok.nl/cbs/wijken-en-buurten-2025/ogc/v1/collections/', ZOEK = 'https://api.pdok.nl/bzk/locatieserver/search/v3_1/';
export const LAAG = { wijk: ['wijken', 'Wijken', 11], buurt: ['buurten', 'Buurten', 13], gemeente: ['gemeenten', 'Gemeente', 8] };
/** Stadsdelen staan niet als vlak in de landelijke gegevens. In Amsterdam begint de code van elke wijk met de letter van het stadsdeel. */
export const STADSDEEL = { A: 'Centrum', B: 'Westpoort', E: 'West', F: 'Nieuw-West', K: 'Zuid', M: 'Oost', N: 'Noord', S: 'Weesp', T: 'Zuidoost' };
const netjes = n => String(n ?? '').replace(/^Wijk \d+ /, '');
export const ringen = v => leesVorm(v, 4e5)?.map(d => d.ringen) ?? [];

export const stuks = new Map(), gehaald = []; // alle grenzen die al binnen zijn, per code; en welke stukken kaart al zijn opgehaald
function lees(soort, f) {
  const p = f.properties, code = p[soort + 'code']; if (!code || p.water === 'JA') return null;
  if (!stuks.has(code)) { const vorm = vlakkenUit(f.geometry, soort === 'gemeente' ? 30000 : 14000); if (!vorm) return null; stuks.set(code, { code, soort, naam: netjes(p[soort + 'naam']), plaats: p.gemeentenaam, vorm }); } return stuks.get(code);
}
async function haal(soort, vraag) {
  let url = `${CBS}${LAAG[soort][0]}/items?` + new URLSearchParams({ f: 'json', limit: 500, ...vraag }); const uit = [];
  for (let n = 0; url && n < 5; n++) { const r = await fetch(url); if (!r.ok) throw new Error('grenzen ' + r.status); const j = await r.json(); for (const f of j.features ?? []) { const s = lees(soort, f); if (s) uit.push(s); } url = j.links?.find(l => l.rel === 'next')?.href; if (!url?.startsWith('https://api.pdok.nl/')) url = null; }
  return uit;
}
/** De grenzen in dit stuk kaart. Wat al eens is opgehaald, komt uit het geheugen. */
export async function inBeeld(soort, b) {
  if (gehaald.some(g => g.soort === soort && g.b.contains(b))) return; const ruim = b.pad(.25), n = v => v.toFixed(4);
  await haal(soort, { bbox: [n(ruim.getWest()), n(ruim.getSouth()), n(ruim.getEast()), n(ruim.getNorth())].join() }); gehaald.push({ soort, b: ruim });
}
/** De wijken of buurten waar deze plekken in liggen. */
export async function grenzenBij(soort, plekken) { if (!plekken.length) return []; const b = L.latLngBounds(plekken.map(p => [p.lat, p.lng])); await inBeeld(soort, b); return [...stuks.values()].filter(s => s.soort === soort && b.intersects(s.kader ??= L.latLngBounds(ringen(s.vorm).flatMap(r => r[0])))); }
export async function zoekNaam(q, bij) {
  const r = await fetch(ZOEK + 'suggest?' + new URLSearchParams({ q, rows: 8, fq: 'type:(gemeente OR wijk OR buurt)', fl: 'id,type,weergavenaam', lat: bij.lat.toFixed(3), lon: bij.lng.toFixed(3) })); if (!r.ok) throw new Error('zoeken ' + r.status);
  const w = q.toLowerCase().replace(/stadsdeel|amsterdam/g, '').trim(), deel = /stadsdeel|amsterdam/i.test(q) || w.length > 2 ? Object.entries(STADSDEEL).filter(([, n]) => w ? n.toLowerCase().startsWith(w) : true).map(([k, n]) => ({ stadsdeel: k, type: 'stadsdeel', naam: `${n}, Amsterdam` })) : [];
  const l = (await r.json()).response.docs.map(d => ({ id: d.id, type: d.type, naam: netjes(d.weergavenaam) })); return /stadsdeel|amsterdam/i.test(q) && w ? [...deel, ...l] : [...l, ...deel];
}
/** Van een zoekresultaat naar een of meer vlakken. */
export async function vlakVan(p) {
  if (p.stadsdeel) return (await haal('wijk', { gemeentecode: 'GM0363' })).filter(s => s.code[6] === p.stadsdeel);
  const r = await fetch(ZOEK + 'lookup?' + new URLSearchParams({ id: p.id, fl: 'type,gemeentecode,wijkcode,buurtcode' })); if (!r.ok) throw new Error('zoeken ' + r.status); const d = (await r.json()).response.docs[0], code = p.type === 'gemeente' ? 'GM' + String(d?.gemeentecode).replace('GM', '') : d?.[p.type + 'code'];
  return stuks.has(code) ? [stuks.get(code)] : haal(p.type, { [p.type + 'code']: code });
}

/** Het kader om deze gebieden, of null. */
export const kaderVan = l => { const p = l.flatMap(g => g.delen.flatMap(d => ringen(d.vorm).flatMap(r => r[0]))); return p.length ? L.latLngBounds(p) : null; };
/** Alle gebieden als rustige vlakken op een kaart. Geeft een functie die ze opnieuw tekent. buitenDof: maak alles erbuiten lichter, voor wie zelf een gebied heeft. */
export function gebiedLaag(map, { buitenDof = false, klik } = {}) {
  if (!map.getPane('gebieden')) map.createPane('gebieden').style.cssText = `z-index:345;${klik ? '' : 'pointer-events:none'}`; const g = L.layerGroup().addTo(map), doek = L.svg({ pane: 'gebieden', padding: .4 });
  return (lijst, sterk = .16) => {
    g.clearLayers();
    if (buitenDof && lijst.length) kleurlaag('gebieden', (c, plek) => { // eerst alles grijs, dan de gebieden eruit: zo klopt het ook als ze elkaar overlappen
      c.fillStyle = '#33423a38'; c.fillRect(0, 0, 256, 256); c.globalCompositeOperation = 'destination-out'; for (const y of lijst) for (const d of y.delen) verfVorm(c, d.vorm, plek, '#000', 1);
    }, { minZoom: 7 }).addTo(g);
    for (const y of lijst) { const v = L.polygon(y.delen.flatMap(d => ringen(d.vorm)), { renderer: doek, pane: 'gebieden', interactive: !!klik, color: y.kleur, weight: 2.5, opacity: .85, fillColor: y.kleur, fillOpacity: buitenDof ? 0 : sterk }).addTo(g); if (klik) v.on('click', e => { L.DomEvent.stop(e); klik(y.id); }); }
  };
}

export function gebieden(x) {
  let map = null, el = null, vak = null, leden = [], st = null, laag = 'wijk', tekent = null, beurt = 0, laadt = false, fout = false, uit = [], open = true, wekker, bezig = false;
  const lijst = () => [...(x.S.gebieden ?? [])].sort((a, b) => a.naam.localeCompare(b.naam, 'nl', { numeric: true })), wie = id => leden.find(u => String(u.id) === String(id)), tik = () => x.tel() ? 'Tik' : 'Klik';
  const aantal = delen => { const g = [{ delen }], n = x.S.all.filter(d => inGebieden(g, d)).length; return `${n.toLocaleString('nl-NL')} ${n === 1 ? 'asset' : 'assets'}`; };
  const hoofden = l => { const m = l.map(wie).filter(Boolean); return m.length ? html`<span class="koppen">${m.slice(0, 4).map(u => html`<i class="avatar" title="${u.name}">${u.name[0].toUpperCase()}</i>`)}${m.length > 4 && html`<i class="avatar">+${m.length - 4}</i>`}</span>` : html`<em>Nog niemand</em>`; };
  let tekenAlle, omtrek, gekozen, randen, hoeken;

  /* ---------- kaart ---------- */
  function bouwKaart() {
    map = x.map = makeMap($('#map', el), x.S, { zoom: 'topright' }); map.createPane('keuze').style.zIndex = 346; map.createPane('teken').style.cssText = 'z-index:460;pointer-events:none';
    tekenAlle = gebiedLaag(map, { klik: id => { if (!st) bewerk(id); } }); omtrek = L.layerGroup().addTo(map); gekozen = L.layerGroup().addTo(map); hoeken = L.layerGroup().addTo(map); randen = L.polygon([], { pane: 'teken', interactive: false, color: '#0b3d1e', weight: 3, dashArray: '7 7', fillOpacity: .08 }).addTo(map);
    map.setView([x.S.at.lat, x.S.at.lng], x.P.none ? 8 : 12, { animate: false }); map.on('moveend', grenzen); map.on('unload', () => { beurt++; map = null; });
    // Tijdens het tekenen zet elke tik een hoek, ook boven een wijk. Slepen verschuift de kaart.
    map.getContainer().addEventListener('click', e => {
      if (!tekent || e.target.closest('.leaflet-control')) return; e.stopPropagation(); e.preventDefault(); const h = e.target.closest('.leaflet-marker-icon')?.querySelector('.hoek'); if (h) { if (h.classList.contains('eerste') && tekent.length > 2) vlakKlaar(); return; }
      if (map.dragging.moved()) return; const p = map.mouseEventToLatLng(e); tekent.push([p.lat, p.lng]); toonHoeken(); toon();
    }, true);
  }
  const passend = delen => { const l = delen.flatMap(d => ringen(d.vorm).flatMap(r => r[0])); if (l.length) map.fitBounds(L.latLngBounds(l), { ...(x.tel() ? { paddingTopLeft: [24, 24], paddingBottomRight: [24, Math.min(innerHeight * .5, vak.offsetHeight + 24)] } : { paddingTopLeft: [430, 40], paddingBottomRight: [90, 40] }), maxZoom: 16, animate: false }); };
  function toonHoeken() {
    randen.setLatLngs(tekent ?? []); hoeken.clearLayers();
    tekent?.forEach((p, i) => L.marker(p, { draggable: true, keyboard: false, zIndexOffset: 2000, icon: L.divIcon({ className: 'pinwrap', html: `<span class="hoek ${i ? '' : 'eerste'}"></span>`, iconSize: [0, 0] }) }).on('drag', e => { const q = e.target.getLatLng(); tekent[i] = [q.lat, q.lng]; randen.setLatLngs(tekent); }).addTo(hoeken));
  }
  /** De keuze van nu, en de grenzen die je kunt aantikken. */
  function kleur() {
    if (!map) return; const l = lijst().filter(g => String(g.id) !== String(st?.id)); tekenAlle(l, st ? .08 : .22); gekozen.clearLayers(); omtrek.clearLayers(); if (!st) return;
    for (const d of st.delen) L.polygon(ringen(d.vorm), { pane: 'keuze', color: st.kleur, weight: 2.5, fillColor: st.kleur, fillOpacity: .42, bubblingMouseEvents: false, interactive: !tekent }).on('click', () => { st.delen = st.delen.filter(y => y !== d); na(); }).addTo(gekozen);
    if (laag === 'eigen' || map.getZoom() < LAAG[laag][2]) return; const b = map.getBounds().pad(.2), heb = new Set(st.delen.map(d => d.code));
    for (const s of stuks.values()) { if (s.soort !== laag || heb.has(s.code)) continue; s.kader ??= L.latLngBounds(ringen(s.vorm).flatMap(r => r[0])); if (!b.intersects(s.kader)) continue;
      const v = L.polygon(ringen(s.vorm), { pane: 'keuze', color: '#31433a', weight: 1.4, opacity: .75, dashArray: '4 4', fillColor: '#fff', fillOpacity: .01, bubblingMouseEvents: false }).on('click', () => erbij([s])).addTo(omtrek); if (!x.tel()) v.bindTooltip(s.naam, { sticky: true, className: 'gnaam' }).on('mouseover', () => v.setStyle({ fillColor: st.kleur, fillOpacity: .2 })).on('mouseout', () => v.setStyle({ fillColor: '#fff', fillOpacity: .01 })); }
  }
  async function grenzen() {
    if (!map || !st || laag === 'eigen') return; const nr = ++beurt, dicht = map.getZoom() >= LAAG[laag][2]; fout = false; kleur(); laadt = dicht; toon(); if (!dicht) return;
    try { await inBeeld(laag, map.getBounds()); } catch { if (nr === beurt) fout = true; } if (nr !== beurt || !map) return; laadt = false; kleur(); toon();
  }
  const na = () => { kleur(); toon(); };
  /** Zet vlakken bij het gebied. Een buurt die al in een gekozen wijk of gemeente ligt, valt weg tegen die wijk. */
  function erbij(l) {
    const heb = new Set(st.delen.map(d => d.code).filter(Boolean)), nieuw = l.filter(s => !heb.has(s.code)); if (!nieuw.length) return toast('Dit zit al in het gebied');
    st.delen = [...st.delen.filter(d => !nieuw.some(s => s.soort === 'wijk' && d.code.startsWith('BU' + s.code.slice(2)) || s.soort === 'gemeente' && /^(WK|BU)/.test(d.code) && d.code.slice(2, 6) === s.code.slice(2))), ...nieuw.map(({ naam, code, vorm }) => ({ naam, code, vorm }))];
    if (!st.zelfNaam) st.naam = st.naam || nieuw[0].naam; na(); return nieuw;
  }
  function tekenen(aan) { tekent = aan ? [] : null; map.doubleClickZoom[aan ? 'disable' : 'enable'](); el.classList.toggle('tekent', aan); toonHoeken(); na(); }
  function vlakKlaar() {
    const r = tekent.map(([a, b]) => [b, a]), vorm = vlakkenUit({ type: 'Polygon', coordinates: [[...r, r[0]]] }), nr = 1 + st.delen.filter(d => !d.code).length; if (!vorm) return toast('Dit vlak is te klein');
    st.delen = [...st.delen, { naam: `Eigen vlak ${nr}`, code: '', vorm }]; tekenen(false);
  }

  /* ---------- paneel ---------- */
  const rij = g => html`<li><button type="button" data-g="open" data-id="${g.id}"><i class="gkleur" style="background:${g.kleur}"></i><span><b>${g.naam}</b><small>${aantal(g.delen)}</small></span>${hoofden(g.leden)}${icon('next', 18)}</button></li>`;
  const lijstVak = () => { const l = lijst(); return html`<header><h2>${l.length ? `${l.length} ${l.length === 1 ? 'gebied' : 'gebieden'}` : 'Nog geen gebieden'}</h2></header>
    ${l.length ? html`<ul class="glijst">${l.map(rij)}</ul>` : html`<p>Verdeel de kaart in gebieden en koppel er collega’s aan. Zij zien en beheren dan alleen de assets in hun eigen gebied.</p>`}
    <div class="acts"><button type="button" class="btn" data-g="nieuw">${icon('plus', 18)}Nieuw gebied</button></div>${l.length > 0 && html`<p class="note">Wie in geen gebied staat, werkt overal. Een beheerder ook.</p>`}`; };
  const stand = () => { if (laag === 'eigen') return null; const naam = LAAG[laag][1].toLowerCase(); return fout ? navigator.onLine ? 'De grenzen laden nu niet. Zoeken op naam of zelf tekenen kan wel.' : 'Hiervoor heb je internet nodig.' : map && map.getZoom() < LAAG[laag][2] ? `Zoom in om ${laag === 'gemeente' ? 'gemeentes' : naam} aan te klikken.` : laadt ? 'Grenzen laden…' : `${tik()} op de kaart om ${laag === 'gemeente' ? 'een gemeente' : `een ${laag}`} in te kleuren.`; };
  const mensen = () => { const l = leden.filter(u => u.role !== 'beheerder' && !u.uit); return html`<fieldset class="gmensen"><legend>Wie werkt hier?</legend>${l.length ? l.map(u => html`<label class="laagrij"><i class="avatar">${u.name[0].toUpperCase()}</i><span>${u.name}<small>${(ander => ander.length ? `ook in ${ander.join(', ')}` : '')(lijst().filter(g => String(g.id) !== String(st.id) && g.leden.includes(String(u.id))).map(g => g.naam))}</small></span><input type="checkbox" role="switch" data-lid="${u.id}" ${st.leden.includes(String(u.id)) && 'checked'}></label>`) : html`<p>Er zijn nog geen collega’s om te koppelen. Voeg ze toe bij <a href="#gebruikers">Gebruikers en rollen</a>. Een beheerder werkt altijd overal.</p>`}</fieldset>`; };
  const tekenVak = () => html`<header><h2>Vlak tekenen</h2></header><p role="status">${tekent.length < 3 ? `${tik()} op de kaart om de hoeken te zetten. ${tekent.length ? `Nog ${3 - tekent.length}.` : 'Minstens 3.'}` : `${tekent.length} hoeken. Zet er meer bij, of versleep een hoek.`}</p><div class="acts"><button type="button" class="btn" data-g="vlakklaar" ${tekent.length < 3 && 'disabled'}>${icon('check', 18)}Klaar</button>${tekent.length > 0 && html`<button type="button" class="btn quiet" data-g="hoekterug">Hoek terug</button>`}<button type="button" class="btn quiet" data-g="tekenstop">Stop</button></div>`;
  const chips = () => st.delen.length ? html`<ul class="gdelen">${st.delen.slice(0, st.meer ? 999 : 8).map((d, i) => html`<li style="--k:${st.kleur}">${d.naam}<button type="button" data-g="deelweg" data-i="${i}" aria-label="${d.naam} weghalen">${icon('x', 14)}</button></li>`)}${st.delen.length > 8 && !st.meer && html`<li><button type="button" class="link" data-g="meer">en ${st.delen.length - 8} meer</button></li>`}</ul><p class="gtel">${aantal(st.delen)} in dit gebied</p>` : '';
  /** Het formulier blijft staan; alleen de stukken die veranderen worden opnieuw getekend, zodat je niet uit een invulveld valt. */
  function toon() {
    if (!vak?.isConnected) return; const s = tekent ? 'teken' : st ? 'form' : 'lijst'; vak.dataset.stand = s; el.classList.toggle('klapin', !open && s === 'form');
    if (s !== 'form') { vak.dataset.voor = ''; return renew(vak, s === 'teken' ? tekenVak() : lijstVak()); }
    const voor = String(st.id ?? 'nieuw'); if (vak.dataset.voor !== voor) {
      vak.dataset.voor = voor; vak.shown = null; put(vak, html`<header><button type="button" class="iconbtn" data-g="terug" aria-label="Terug naar alle gebieden">${icon('back', 22)}</button><h2>${st.id ? 'Gebied aanpassen' : 'Nieuw gebied'}</h2><button type="button" class="iconbtn gklap" data-g="klap" aria-label="Paneel in- of uitklappen">${icon('down', 22)}</button></header>
        <div class="grol"><div class="seg" id="glaag">${Object.entries(LAAG).map(([k, [, n]]) => html`<button type="button" data-g="laag" data-v="${k}">${n}</button>`)}<button type="button" data-g="teken">${icon('gebied', 18)}Teken</button></div><p id="gstand" role="status"></p>
        <div class="gzoek"><label>${icon('search', 19)}<input id="gnaam" type="search" placeholder="Of typ een wijk of stadsdeel" aria-label="Zoek een wijk, buurt, stadsdeel of gemeente" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search"></label><div id="guit"></div></div>
        <div id="gchips"></div><label class="gveld">Naam van het gebied<input id="gtitel" maxlength="80" placeholder="Bijvoorbeeld Team Noord" autocomplete="off"></label><div class="gkleuren" role="group" aria-label="Kleur">${KLEUREN.map((k, i) => html`<button type="button" data-g="kleur" data-v="${k}" style="background:${k}" aria-label="Kleur ${i + 1}">${icon('check', 18)}</button>`)}</div><div id="gwie"></div></div>
        <div class="acts gvoet"><button type="button" class="btn" data-g="bewaar">Opslaan</button>${st.id && html`<button type="button" class="btn danger" data-g="weg">Verwijder</button>`}</div>`);
    }
    const t = $('#gtitel', vak); if (document.activeElement !== t) t.value = st.naam; vak.querySelectorAll('#glaag [data-v]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === laag)); vak.querySelectorAll('.gkleuren button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === st.kleur));
    $('#gstand', vak).textContent = stand() ?? ''; renew($('#gchips', vak), chips()); renew($('#gwie', vak), mensen()); $('.gvoet .btn', vak).disabled = bezig;
  }
  function bewerk(id) {
    const g = id && lijst().find(y => String(y.id) === String(id)), vrij = KLEUREN.find(k => !lijst().some(y => y.kleur === k)) ?? KLEUREN[lijst().length % KLEUREN.length];
    st = g ? structuredClone({ ...g, zelfNaam: true }) : { id: null, naam: '', kleur: vrij, delen: [], leden: [] }; uit = []; open = true; if (laag === 'eigen') laag = 'wijk'; toon(); if (g) passend(g.delen); grenzen();
  }
  function sluit() { st = null; beurt++; uit = []; if (tekent) tekenen(false); na(); const l = lijst(); if (l.length) passend(l.flatMap(g => g.delen)); }
  async function zoek() {
    clearTimeout(wekker); const q = $('#gnaam', vak).value.trim(), nr = ++zoek.nr; if (q.length < 2) { uit = []; return put($('#guit', vak), ''); }
    try { const l = await zoekNaam(q, map.getCenter()); if (nr !== zoek.nr) return; uit = l; const v = $('#guit', vak); if (v) put(v, l.length ? html`<ul>${l.slice(0, 7).map((p, i) => html`<li><button type="button" data-g="kies" data-i="${i}"><b>${p.naam}</b><small>${p.type[0].toUpperCase() + p.type.slice(1)}</small></button></li>`)}</ul>` : html`<p>Niets gevonden. Typ de plaats erbij, of teken het gebied zelf.</p>`); }
    catch { if (nr === zoek.nr && $('#guit', vak)) put($('#guit', vak), html`<p>${navigator.onLine ? 'Zoeken lukt nu niet. Probeer het zo opnieuw.' : 'Zoeken kan alleen met internet.'}</p>`); }
  }
  zoek.nr = 0;
  async function kies(p) {
    const s = st, veld = $('#gnaam', vak); veld.value = ''; veld.blur(); uit = []; zoek.nr++; put($('#guit', vak), html`<p>${p.naam} ophalen…</p>`);
    try { const l = await vlakVan(p); if (!map || st !== s) return; if (!l.length) return toast('De grens van dit gebied is niet gevonden. Teken het zelf'); if (!s.naam && p.stadsdeel) s.naam = STADSDEEL[p.stadsdeel]; if (erbij(l)) passend(st.delen); }
    catch { toast('De grens laadt nu niet. Probeer het zo opnieuw'); } finally { const v = $('#guit', vak); if (v && !uit.length) put(v, ''); }
  }
  async function bewaar() {
    if (bezig) return; const { id, naam, kleur, delen, leden: l } = st; bezig = true; toon();
    try { await x.api(id ? 'PUT' : 'POST', id ? '/gebieden/' + id : '/gebieden', { naam: naam.trim(), kleur, delen, leden: l }); await x.load(); bezig = false; toast(`${naam.trim()} is opgeslagen`); if (map) sluit(); } catch (e) { bezig = false; toast(e.message); toon(); }
  }
  async function weg(b) {
    if (!b.dataset.zeker) { b.dataset.zeker = 1; b.textContent = 'Zeker weten?'; return setTimeout(() => { if (b.isConnected) { delete b.dataset.zeker; b.textContent = 'Verwijder'; } }, 4000); }
    try { await x.api('DELETE', '/gebieden/' + st.id); await x.load(); toast('Gebied verwijderd'); if (map) sluit(); } catch (e) { toast(e.message); }
  }
  const doe = {
    open: b => bewerk(b.dataset.id), nieuw: () => bewerk(), terug: () => sluit(), klap: () => { open = !open; toon(); }, laag: b => { laag = b.dataset.v; const z = LAAG[laag][2]; if (map.getZoom() < z) map.setZoom(z, { animate: false }); else grenzen(); }, teken: () => tekenen(true), vlakklaar: () => vlakKlaar(), hoekterug: () => { tekent.pop(); toonHoeken(); toon(); }, tekenstop: () => tekenen(false),
    kies: b => kies(uit[b.dataset.i]), deelweg: b => { st.delen = st.delen.filter((_, i) => i !== +b.dataset.i); na(); }, meer: () => { st.meer = true; toon(); }, kleur: b => { st.kleur = b.dataset.v; na(); }, bewaar, weg,
  };
  function scherm(v) {
    if (!x.can('beheerder')) { location.hash = 'kaart'; return null; } el = v; st = tekent = null; bezig = false;
    put(el, html`<div id="map"></div><section class="gpaneel" id="gpaneel" aria-label="Gebieden"></section>`); vak = $('#gpaneel', el); bouwKaart(); na(); const l = lijst(); if (l.length) passend(l.flatMap(g => g.delen)); else if (x.S.devices.length) fit(map, x.S.devices, x.tel() ? { paddingTopLeft: [30, 40], paddingBottomRight: [30, innerHeight * .4] } : { paddingTopLeft: [430, 60], paddingBottomRight: [90, 60] }, 13);
    vak.onclick = e => { const b = e.target.closest('[data-g]'); if (b) doe[b.dataset.g](b); }; vak.onchange = e => { const id = e.target.dataset.lid; if (id) st.leden = e.target.checked ? [...st.leden, id] : st.leden.filter(y => y !== id); };
    vak.oninput = e => { if (e.target.id === 'gtitel') { st.naam = e.target.value; st.zelfNaam = true; } if (e.target.id === 'gnaam') { clearTimeout(wekker); wekker = setTimeout(zoek, 220); } }; vak.addEventListener('focusin', e => { if (e.target.id === 'gnaam') vak.classList.add('zoekt'); }); vak.addEventListener('focusout', e => { if (e.target.id === 'gnaam') setTimeout(() => { if (document.activeElement?.id !== 'gnaam') vak.classList.remove('zoekt'); }, 250); });
    vak.onkeydown = async e => { if (e.key !== 'Enter' || e.target.id !== 'gnaam') return; e.preventDefault(); if (!uit.length) await zoek(); if (uit.length) kies(uit[0]); };
    x.api('GET', '/users').then(r => { leden = r; if (vak?.isConnected) toon(); }).catch(e => toast(e.message));
    return { update: () => { if (!st) na(); } };
  }
  return { scherm };
}
