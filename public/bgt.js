// Assets aanklikken die al in de BGT staan, de open basiskaart van alle gemeentes, of eerst een wijk, een buurt of een getekend gebied kiezen en alleen daarbinnen kijken. Je tikt aan wat je wilt en voegt het los toe, of samen als één asset.
import { TYPES, GROEPEN, LIJST } from './shared/types.js';
import { BGT, DELEN, VAK, VLAK, bgtIds, adresVan, adressen, objecten, punt } from './shared/bgt.js';
import { binnenRing, inGebied, samen, vlakkenUit, vormVan } from './shared/vorm.js';
import { gebiedenVan, inGebieden } from './shared/gebied.js';
import { vakkenBij } from './shared/veeg.js';
import { html, put, renew, $, icon, toast } from './ui.js';
import { BEHEER } from './shared/kenmerk.js';
import { LAAG, inBeeld as haalGrenzen, ringen, stuks, vlakVan, zoekNaam } from './gebieden.js';
import { kleurlaag, verfVorm, vormLaag } from './map.js';
import { schaal, wx, wy } from './shared/trossen.js';

const L = window.L, VANAF = 17, KLEUR = 14, TEGELIJK = 8, MAX = 2000, VEEL = 300, RUIM = 250, vakken = new Map(); // al opgehaalde vakken
const st = { aan: false, soort: 'bin', kies: new Map(), bezig: false, waar: 'kaart', gebied: null, inhoud: null }; // blijft staan als de kaart tussendoor opnieuw wordt getekend

async function haal(soort, x, y) {
  const uit = new Map();
  await Promise.all(adressen(soort, x, y).map(async (url, deel) => {
    for (let n = 0; url && n < 6; n++) {
      const r = await fetch(url); if (!r.ok) throw new Error('BGT ' + r.status);
      const j = await r.json(); for (const o of objecten(soort, deel, j)) uit.set(o.id, { ...o, soort });
      url = j.links?.find(l => l.rel === 'next')?.href; if (!url?.startsWith('https://api.pdok.nl/')) url = null;
    }
  }));
  return [...uit.values()];
}
const vak = (soort, x, y) => {
  const k = `${soort}/${x}/${y}`; if (!vakken.has(k)) { const p = haal(soort, x, y); vakken.set(k, p); p.catch(() => vakken.delete(k)); if (vakken.size > 500) vakken.delete(vakken.keys().next().value); }
  return vakken.get(k);
};
const gezocht = new Set();
/** Grasvelden, hagen en andere vlakken die eerder als puntje uit de BGT zijn gekozen, krijgen alsnog hun vorm. */
export async function vormenErbij(x) {
  const l = x.S.devices.filter(d => d.config.bgt && !d.config.vorm && VLAK.includes(d.type) && !gezocht.has(d.id)).slice(0, 50); if (!l.length || !navigator.onLine) return;
  l.forEach(d => gezocht.add(d.id)); let n = 0;
  for (const d of l) try {
    for (const [deel, url] of adresVan(d.type, d.config.bgt).entries()) {
      const r = await fetch(url), o = r.ok && objecten(d.type, deel, await r.json()).find(y => y.id === d.config.bgt && y.vorm); if (!o) continue;
      await x.api('PATCH', '/devices/' + d.id, { config: { vorm: o.vorm } }); n++; break;
    }
  } catch { /* de volgende keer weer */ }
  if (n) { await x.load().catch(() => {}); x.view?.update?.(); }
}
const WAAR = { kaart: 'Hele kaart', wijk: 'Wijk', buurt: 'Buurt', teken: 'Tekenen' }, HOOGTE = { wijk: [11, 13], buurt: [13, 15] }, nl = n => n.toLocaleString('nl-NL');
const vlakbij = (a, b) => Math.hypot((a.lat - b.lat) * 111e3, (a.lng - b.lng) * 68e3) < 2;

/** Zet het BGT-vak op deze kaart. Geeft { open, update }. */
export function bgt(map, el, x, laatZien = () => {}) {
  const paneel = document.createElement('section'); paneel.className = 'bgt'; paneel.setAttribute('aria-label', 'Assets uit de BGT'); paneel.hidden = true; el.append(paneel);
  const laag = map.createPane('bgt'); laag.style.zIndex = 450; laag.style.display = 'none'; const tekenaar = L.canvas({ pane: 'bgt', tolerance: x.tel() ? 11 : 4, padding: .2 }), stippen = new Map(); let beurt = 0, lijst = [], fout = false, laadt = false, weg = false;
  put(paneel, html`<header><div><h2>Kies uit de BGT</h2><p>De open kaart van alle gemeentes</p></div><button type="button" class="iconbtn" id="bdicht" aria-label="Sluiten">${icon('x', 20)}</button></header>
    <label id="bwat"><span>Wat wil je aanklikken?</span><select id="bsoort">${Object.entries(GROEPEN).map(([g, naam]) => { const l = Object.keys(BGT).filter(k => TYPES[k].groep === g); return l.length > 0 && html`<optgroup label="${naam}">${l.map(k => html`<option value="${k}">${TYPES[k].plural}</option>`)}</optgroup>`; })}</select></label>
    <label id="bbeheer" hidden><span>Soort beheer</span><select></select></label>
    <div id="bwaar"><span>Waar wil je kijken?</span><div class="seg small" role="group" aria-label="Waar wil je kijken?">${Object.entries(WAAR).map(([k, naam]) => html`<button type="button" data-waar="${k}">${naam}</button>`)}</div></div>
    <div class="gzoek" id="bzoek" hidden><label>${icon('search', 19)}<input id="bnaam" type="search" aria-label="Zoek een wijk of buurt op naam" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search"></label><div id="buit"></div></div>
    <p id="bstand" role="status"></p><div class="acts" id="bknop"></div>`);
  /* ---------- gebied tekenen ---------- */
  map.createPane('gebied').style.cssText = 'z-index:460;pointer-events:none'; const rand = L.polygon([], { pane: 'gebied', interactive: false, color: '#0b3d1e', weight: 3, dashArray: '7 7', fillColor: '#0b3d1e', fillOpacity: .07 }).addTo(map), hoeken = L.layerGroup().addTo(map); let tekent = null; // de hoeken [lat, lng] tijdens het tekenen
  function toonGebied() {
    rand.setLatLngs(tekent ?? st.gebied?.vlakken ?? []); hoeken.clearLayers();
    tekent?.forEach((p, i) => L.marker(p, { draggable: true, keyboard: false, zIndexOffset: 2000, icon: L.divIcon({ className: 'pinwrap', html: `<span class="hoek ${i ? '' : 'eerste'}"></span>`, iconSize: [0, 0] }) }).on('drag', e => { const q = e.target.getLatLng(); tekent[i] = [q.lat, q.lng]; rand.setLatLngs(tekent); }).addTo(hoeken));
  }
  function tekenen(aan) { tekent = aan ? [] : null; if (aan) { st.waar = 'teken'; zetGebied(null); } map.doubleClickZoom[aan ? 'disable' : 'enable'](); el.classList.toggle('tekent', aan); for (const k of ['#bwat', '#bbeheer', '#bwaar']) $(k, paneel).hidden = aan; toonGebied(); toonGrenzen(); knoppen(); }
  // Een tik zet een hoek, ook als er op die plek een asset ligt. Slepen verschuift gewoon de kaart.
  map.getContainer().addEventListener('click', e => {
    if (!tekent && !kiest() || e.target.closest('.leaflet-control')) return; e.stopPropagation(); e.preventDefault(); if (kiest()) { const s = !map.dragging.moved() && onder(map.mouseEventToLatLng(e)); if (s) neem([s], s.naam); return; } const h = e.target.closest('.leaflet-marker-icon')?.querySelector('.hoek');
    if (h) { if (h.classList.contains('eerste') && tekent.length > 2) klaar(); return; }
    if (map.dragging.moved()) return; const p = map.mouseEventToLatLng(e); tekent.push([p.lat, p.lng]); toonGebied(); knoppen();
  }, true);
  function klaar() {
    if (tekent.length < 3) return; const ring = tekent, r = ring.map(([a, b]) => [b, a]), vorm = vlakkenUit({ type: 'Polygon', coordinates: [[...r, r[0]]] }); if (!vorm) return toast('Dit gebied is te klein');
    if (!vakkenBij([{ vorm }], RUIM)) return toast('Dit gebied is te groot. Teken het wat kleiner'); tekenen(false); zetGebied({ naam: 'je gebied', delen: [{ vorm }], vlakken: [[ring]], ring });
  }
  /* ---------- een wijk of buurt kiezen ---------- */
  const grenzen = L.layerGroup().addTo(map), kiest = () => st.aan && !tekent && !st.gebied && !!HOOGTE[st.waar]; let gr = 0, grFout = false, grLaadt = false, uitslag = [], wekker = 0;
  const kaderBij = s => s.kader ??= L.latLngBounds(ringen(s.vorm).flatMap(r => r[0])), inRingen = (v, p) => binnenRing(v[0], p) && !v.slice(1).some(g => binnenRing(g, p));
  const hier = () => { const b = map.getBounds(); return [...stuks.values()].filter(s => s.soort === st.waar && b.intersects(kaderBij(s))); };
  const onder = p => map.getZoom() < LAAG[st.waar][2] ? null : hier().find(s => kaderBij(s).contains(p) && ringen(s.vorm).some(v => inRingen(v, [p.lat, p.lng])));
  function toonGrenzen() {
    grenzen.clearLayers(); if (!kiest() && boven) { boven = null; zweef.remove(); naambord.remove(); } if (!kiest() || map.getZoom() < LAAG[st.waar][2]) return; const l = hier(), b = map.getBounds();
    for (const s of l) { L.polygon(ringen(s.vorm), { pane: 'gebied', interactive: false, color: '#0b3d1e', weight: 2, fillColor: '#14803a', fillOpacity: .06 }).addTo(grenzen); const m = kaderBij(s).getCenter(); if (x.tel() && l.length <= 30 && b.contains(m)) L.tooltip({ permanent: true, direction: 'center', className: 'gnaam', interactive: false }).setLatLng(m).setContent(s.naam.replace(/[<>&]/g, '')).addTo(grenzen); }
  }
  // Met de muis: laat zien welke wijk je gaat kiezen.
  const zweef = L.polygon([], { pane: 'gebied', interactive: false, color: '#14803a', weight: 3.5, fillColor: '#14803a', fillOpacity: .22 }), naambord = L.tooltip({ direction: 'top', className: 'gnaam', offset: [0, -8] }); let boven = null;
  map.on('mousemove', e => { if (x.tel()) return; const s = kiest() ? onder(e.latlng) : null; if (s !== boven) { boven = s; if (s) { zweef.setLatLngs(ringen(s.vorm)).addTo(map); naambord.setContent(s.naam.replace(/[<>&]/g, '')); } else { zweef.remove(); naambord.remove(); } } if (s) naambord.setLatLng(e.latlng).addTo(map); });
  async function laadGrenzen() {
    toonGrenzen(); if (!kiest()) return; const nr = ++gr, dicht = map.getZoom() >= LAAG[st.waar][2]; grFout = false; grLaadt = dicht; knoppen(); if (!dicht) return;
    try { await haalGrenzen(st.waar, map.getBounds()); } catch { if (nr === gr) grFout = true; } if (nr !== gr || weg) return; grLaadt = false; toonGrenzen(); knoppen();
  }
  /** Van een of meer grenzen naar het gebied waarin we kijken. */
  function neem(l, naam) {
    const delen = l.map(s => ({ vorm: s.vorm })); if (!vakkenBij(delen, RUIM)) return toast(`${naam} is te groot om in één keer te bekijken. Kies een buurt, of teken een stuk`);
    zetGebied({ naam, delen, vlakken: l.flatMap(s => ringen(s.vorm)) }); passend();
  }
  const passend = () => map.fitBounds(st.gebied.kader, { ...(x.tel() ? { paddingTopLeft: [20, 76], paddingBottomRight: [70, Math.max(paneel.offsetHeight, 375) + 20] } : { paddingTopLeft: [420, 90], paddingBottomRight: [80, 40] }), animate: false });
  function zetGebied(g) {
    if (!g && !st.gebied) return; if (g) g.kader = L.latLngBounds(g.vlakken.flatMap(v => v[0])); st.gebied = g; st.inhoud = null; st.zoekt = null; toonGebied(); toonGrenzen(); herkleur(); teken(ruw); if (g) telGebied();
  }
  async function zoek() {
    clearTimeout(wekker); const q = $('#bnaam', paneel).value.trim(), nr = ++zoek.nr, v = $('#buit', paneel); if (q.length < 2) { uitslag = []; return put(v, ''); }
    try { const l = (await zoekNaam(q, map.getCenter())).filter(p => p.type !== 'gemeente'); if (nr !== zoek.nr || weg) return; uitslag = l.slice(0, x.tel() ? 5 : 7); put(v, l.length ? html`<ul>${uitslag.map((p, i) => html`<li><button type="button" data-zoek="${i}"><b>${p.naam}</b><small>${p.type[0].toUpperCase() + p.type.slice(1)}</small></button></li>`)}</ul>` : html`<p>Niets gevonden. Typ de plaats erbij, of teken het gebied zelf.</p>`); }
    catch { if (nr === zoek.nr && !weg) put(v, html`<p>${navigator.onLine ? 'Zoeken lukt nu niet. Probeer het zo opnieuw.' : 'Zoeken kan alleen met internet.'}</p>`); }
  }
  zoek.nr = 0; const zoekLeeg = () => { clearTimeout(wekker); zoek.nr++; uitslag = []; $('#bnaam', paneel).value = ''; put($('#buit', paneel), ''); paneel.classList.remove('zoekt'); };
  async function neemNaam(p) {
    zoekLeeg(); const nr = zoek.nr, v = $('#buit', paneel); put(v, html`<p>${p.naam} ophalen…</p>`);
    try { const l = await vlakVan(p); if (weg || nr !== zoek.nr || !kiest()) return; if (!l.length) return toast('De grens van dit gebied is niet gevonden. Teken het zelf'); if (HOOGTE[p.type]) st.waar = p.type; neem(l, p.naam.split(',')[0]); }
    catch { if (!weg) toast('De grens laadt nu niet. Probeer het zo opnieuw'); } finally { if (!weg && nr === zoek.nr) put(v, ''); }
  }
  /* ---------- wat er in het gebied ligt ---------- */
  const klopt = () => st.inhoud?.g === st.gebied && st.inhoud.soort === st.soort;
  const mijnPerk = () => x.eigenGebied?.() ? gebiedenVan(x.S.me.id, x.S.gebieden) : null;
  /** Ligt dit binnen het gekozen gebied, en binnen het gebied waar je zelf mag werken? */
  function erin(o, perk) {
    const g = st.gebied; if (g) { if (o.bij?.[0] !== g) o.bij = [g, g.kader.pad(.3).contains([o.lat, o.lng]) && g.vlakken.some(v => inGebied(v[0], o) && !v.slice(1).some(r => binnenRing(r, [o.lat, o.lng])))]; if (!o.bij[1]) return false; }
    return !perk || inGebieden(perk, o);
  }
  const binnen = l => { const p = mijnPerk(); return st.gebied || p ? l.filter(o => erin(o, p)) : l; };
  /** Zoekt het hele gebied door, ook wat nu buiten beeld ligt. */
  async function telGebied() {
    const g = st.gebied, soort = st.soort; if (!g || klopt()) return; const wil = vakkenBij(g.delen, RUIM) ?? [], uit = new Map(), z = st.zoekt = { n: 0, van: wil.length }; let i = 0, mis = false; st.telFout = false; knoppen(); const goed = () => !weg && st.zoekt === z;
    await Promise.all(Array.from({ length: TEGELIJK }, async () => { while (i < wil.length && !mis && goed()) { const [a, b] = wil[i++]; try { for (const o of await vak(soort, a, b)) uit.set(o.id, o); } catch { mis = true; } z.n++; if (goed() && z.n % 4 === 0) knoppen(); } }));
    if (!goed()) return; st.zoekt = null; if (mis) st.telFout = true; else st.inhoud = { g, soort, l: binnen([...uit.values()]) }; knoppen();
  }
  /** Alles in het gebied als één asset: wat nieuw is, en wat er al los in de app staat. Wat al bij een samengevoegde asset hoort of een sensor heeft, blijft zoals het is. */
  function alsEen() {
    if (!klopt()) return null; const al = st.inhoud.l, los = new Map(x.can('weg') ? x.S.devices.filter(d => d.type === st.soort && !d.gekoppeld && !d.config.public && bgtIds(d).length === 1).map(d => [d.config.bgt, d]) : []), vrij = new Set(nieuw(al).map(o => o.id)), l = al.filter(o => vrij.has(o.id) || los.has(o.id));
    return { l, losse: l.map(o => los.get(o.id)).filter(Boolean), naam: st.gebied.ring ? null : `${TYPES[st.soort].plural} ${st.gebied.naam}`.slice(0, 120) };
  }
  function kiesGebied() { if (!klopt()) return; for (const o of nieuw(st.inhoud.l)) { if (st.kies.size >= MAX) { toast(`Voeg eerst deze ${nl(MAX)} toe, daarna de rest`); break; } st.kies.set(o.id, o); } teken(ruw); }
  /** Staat er niets in de BGT, dan kan het getekende gebied zelf de asset worden. */
  function zelf() {
    const type = st.soort, ring = st.gebied.ring.map(([a, b]) => [b, a]), g = { type: 'Polygon', coordinates: [[...ring, ring[0]]] }, vorm = vormVan(g), [lng, lat] = punt(g), name = `${TYPES[type].label} ${nummer(type)}`, project = x.P.id; if (!vorm) return toast('Dit gebied is te klein');
    return bewaar(async () => { await x.api('POST', '/devices', { type, project, name, lat, lng, config: metBeheer(type, { vorm, sinds: Date.now() }) }); st.waar = 'kaart'; if (weg) st.gebied = null; else zetGebied(null); laatZien({ type }); return `${name} toegevoegd`; });
  }

  const stijl = o => { const aan = st.kies.has(o.id), z = map.getZoom(), r = z > 18 ? 11 : z > 17 ? 9 : z > 16 ? 6.5 : z > 15 ? 3 : z > 14 ? 1.5 : .5; return { radius: aan ? r + 3 : r, weight: z < VANAF ? 1.5 : aan ? 4 : 2, color: aan ? '#0c3d20' : '#fff', fillColor: aan ? '#ffc21a' : '#6d3fd1', fillOpacity: 1 }; };
  const vormStijl = o => s => { const aan = st.kies.has(o.id), lijn = s === 'L'; return { weight: lijn ? aan ? 9 : 6 : aan ? 5 : 2, color: aan ? '#eb9c00' : lijn ? '#6d3fd1' : '#5b2fc0', fillColor: aan ? '#ffc21a' : '#6d3fd1', fillOpacity: aan ? .65 : .3 }; };
  const maak = o => { const s = o.vorm && vormLaag(o.vorm, vormStijl(o), { renderer: tekenaar }); if (s) { s.wissel = () => s.setStyle(vormStijl(o)(o.vorm[0])); o.kader ??= s.getBounds(); return s; } const m = L.circleMarker([o.lat, o.lng], { renderer: tekenaar, bubblingMouseEvents: false, ...stijl(o) }); m.wissel = () => m.setStyle(stijl(o)).setRadius(stijl(o).radius); return m; };
  /** Wat je echt ziet, dus niet wat achter dit vak ligt. */
  const inBeeld = () => { const b = map.getBounds(), k = map.getContainer().getBoundingClientRect(), v = paneel.getBoundingClientRect(); return lijst.filter(o => { const q = o.kader ?? L.latLngBounds([[o.lat, o.lng]]); if (!b.intersects(q)) return false; const p = map.latLngToContainerPoint(q.getNorthWest()), r = map.latLngToContainerPoint(q.getSouthEast()); return !(p.x + k.left > v.left && r.x + k.left < v.right && p.y + k.top > v.top && r.y + k.top < v.bottom); }); };

  /** Tekst en knoppen zolang er een wijk of buurt gekozen moet worden. */
  function kiesVak() {
    const een = `een ${st.waar}`, ver = map.getZoom() < LAAG[st.waar][2]; $('#bstand', paneel).textContent = grFout ? navigator.onLine ? 'De grenzen laden nu niet. Zoeken op naam of zelf tekenen kan wel.' : 'Hiervoor heb je internet nodig.' : ver ? `Zoom in om ${een} aan te ${x.tel() ? 'tikken' : 'klikken'}, of zoek op naam.` : grLaadt ? 'Grenzen laden…' : `${x.tel() ? 'Tik' : 'Klik'} op de kaart op ${een}, of zoek op naam.`;
    renew($('#bknop', paneel), html`${grFout && html`<button type="button" class="btn quiet" data-b="grens">Opnieuw</button>`}${st.kies.size > 0 && html`<button type="button" class="btn quiet" data-b="niets">Wis keuze (${nl(st.kies.size)})</button>`}`);
  }
  /** Tekst en knoppen bij een gekozen gebied. */
  function gebiedVak() {
    const g = st.gebied, t = TYPES[st.soort], n = st.kies.size, al = klopt() ? st.inhoud.l : [], nog = klopt() ? nieuw(al) : [], over = nog.filter(o => !st.kies.has(o.id)).length, naam = a => (a === 1 ? t.label : t.plural).toLowerCase(), uit = st.bezig && 'disabled', zeker = st.zeker > Date.now(), een = n ? null : alsEen();
    $('#bstand', paneel).textContent = st.bezig ? `Bezig met toevoegen…${st.klaar ? ` ${nl(st.klaar)} klaar` : ''}` : st.telFout ? navigator.onLine ? 'De BGT is nu niet bereikbaar. Probeer het zo opnieuw.' : 'De BGT werkt alleen met internet.' : !klopt() ? `Zoeken in ${g.naam}… ${st.zoekt?.van ? Math.round(st.zoekt.n / st.zoekt.van * 100) : 0}%`
      : n ? `${nl(n)} gekozen${over ? `, nog ${nl(over)} ${naam(over)} over in ${g.naam}` : ''}. ${x.tel() ? 'Tik' : 'Klik'} er een aan om hem weg te laten.` : nog.length ? `${nl(nog.length)} ${naam(nog.length)} in ${g.naam}${al.length > nog.length ? `. ${nl(al.length - nog.length)} ${al.length - nog.length === 1 ? 'zit' : 'zitten'} al in de app` : ''}. Kies alles, of ${x.tel() ? 'tik' : 'klik'} ze los aan.` : al.length ? `Alle ${nl(al.length)} ${naam(al.length)} in ${g.naam} zitten al in de app.${een?.losse.length > 1 ? ' Ze staan er los in.' : ''}` : `Geen ${t.plural.toLowerCase()} gevonden in ${g.naam}. Niet elke gemeente zet deze soort in de BGT.`;
    renew($('#bknop', paneel), html`${n > 0 && html`<button type="button" class="btn" data-b="toe" ${uit}>${icon('plus', 18)}${zeker ? `Zeker? Voeg ${nl(n)} toe` : `Voeg ${nl(n)} ${n > 1 ? 'los ' : ''}toe`}</button>${(n > 1 ? n <= DELEN : bestaand().length > 0) && html`<button type="button" class="btn" data-b="samen" ${uit}>${icon('koppel', 18)}${n > 1 ? 'Samen als 1' : 'Bij bestaande'}</button>`}`}${st.telFout && html`<button type="button" class="btn quiet" data-b="tel">Opnieuw</button>`}${over > 0 && n < MAX && html`<button type="button" class="btn ${n > 0 && 'quiet'}" data-b="ingebied" ${uit}>${n ? 'Kies de rest ook' : over > MAX ? `Kies de eerste ${nl(MAX)}` : over === 1 ? 'Kies deze' : `Kies alle ${nl(over)}`}</button>`}${een?.l.length > 1 && (een.l.length <= DELEN ? html`<button type="button" class="btn" data-b="een" ${uit}>${icon('koppel', 18)}${over ? 'Alles als 1 asset' : `Maak er 1 asset van`}</button>` : html`<p>Als 1 asset kan tot ${nl(DELEN)}. Kies daarvoor een buurt.</p>`)}${n > 0 && html`<button type="button" class="btn quiet" data-b="niets" ${uit}>Wis keuze</button>`}${!n && g.ring && klopt() && VLAK.includes(st.soort) && html`<button type="button" class="btn quiet" data-b="zelf" ${uit}>Maak zelf 1 ${t.label.toLowerCase()} van dit gebied</button>`}`);
  }
  /** Het soort beheer dat de gekozen assets meteen krijgen. */
  const metBeheer = (soort, config) => st.beheer && soort === st.soort && BEHEER[soort]?.[st.beheer] ? { ...config, beheer: st.beheer, ...(BEHEER[soort][st.beheer][2] && { dagen: BEHEER[soort][st.beheer][2] }) } : config;
  function beheerKeuze() { const l = BEHEER[st.soort], e = $('#bbeheer', paneel); e.hidden = !l || !!tekent || kiest(); if (l) renew($('select', e), html`<option value="">Soort beheer: later</option>${Object.entries(l).map(([k, [n]]) => html`<option value="${k}" ${k === st.beheer && 'selected'}>${n}</option>`)}`); }
  function knoppen() {
    if (weg) return; beheerKeuze(); paneel.querySelectorAll('[data-waar]').forEach(b => { b.setAttribute('aria-pressed', b.dataset.waar === st.waar); b.disabled = st.bezig; }); $('#bzoek', paneel).hidden = !kiest(); $('#bnaam', paneel).placeholder = `Typ de naam van een ${st.waar === 'buurt' ? 'buurt' : 'wijk'}`;
    if (tekent) {
      const k = tekent.length; $('#bstand', paneel).textContent = k < 3 ? `${x.tel() ? 'Tik' : 'Klik'} op de kaart om de hoeken van je gebied te zetten. ${k ? `Nog ${3 - k}.` : 'Minstens 3.'}` : `${k} hoeken. Zet er meer bij, of versleep een hoek.`;
      return renew($('#bknop', paneel), html`<button type="button" class="btn" data-b="klaar" ${k < 3 && 'disabled'}>${icon('check', 18)}Kijk in dit gebied</button>${k > 0 && html`<button type="button" class="btn quiet" data-b="terug">Hoek terug</button>`}<button type="button" class="btn quiet" data-b="stop">Stop</button>`);
    }
    if (kiest()) return kiesVak(); if (st.gebied) return gebiedVak();
    const zeker = st.zeker > Date.now(), t = TYPES[st.soort], n = st.kies.size, dichtbij = map.getZoom() >= VANAF, hier = dichtbij ? inBeeld() : [], over = hier.filter(o => !st.kies.has(o.id)).length;
    $('#bstand', paneel).textContent = st.bezig ? `Bezig met toevoegen…${st.klaar ? ` ${st.klaar} klaar` : ''}` : n && !dichtbij ? `${n} gekozen. ${x.tel() ? 'Tik' : 'Klik'} er een aan om hem weg te laten.` : !dichtbij && !ver() ? `Zoom in om de ${t.plural.toLowerCase()} te zien.` : fout ? navigator.onLine ? 'De BGT is nu niet bereikbaar. Probeer het zo opnieuw.' : 'De BGT werkt alleen met internet.'
      : !dichtbij ? bezig || rij.length ? 'De kaart wordt ingekleurd…' : `Paars: hier liggen ${t.plural.toLowerCase()} volgens de BGT. ${x.tel() ? 'Tik' : 'Klik'} op een plek om erheen te gaan en te kiezen.`
      : laadt ? 'Laden…' : hier.length ? `${hier.length} in beeld. ${x.tel() ? 'Tik' : 'Klik'} op een ${VLAK.includes(st.soort) ? 'vlak of lijn' : 'puntje'}.` : lijst.toegevoegd ? 'Alles wat hier in de BGT staat, zit al in de app.' : `Geen ${t.plural.toLowerCase()} gevonden in dit gebied. Niet elke gemeente zet deze soort in de BGT.`;
    renew($('#bknop', paneel), !dichtbij && !n ? html`<button type="button" class="btn" data-b="zoom">${icon('search', 18)}Zoom in</button>${fout && html`<button type="button" class="btn quiet" data-b="weer">Opnieuw</button>`}`
      : fout && !n ? html`<button type="button" class="btn quiet" data-b="weer">Opnieuw</button>`
      : html`${n > 0 && html`<button type="button" class="btn" data-b="toe" ${st.bezig && 'disabled'}>${icon('plus', 18)}${zeker ? `Zeker? Voeg ${nl(n)} toe` : `Voeg ${nl(n)} ${n > 1 ? 'los ' : ''}toe`}</button>${(n > 1 ? n <= DELEN : bestaand().length > 0) && html`<button type="button" class="btn" data-b="samen" ${st.bezig && 'disabled'}>${icon('koppel', 18)}${n > 1 ? 'Samen als 1' : 'Bij bestaande'}</button>`}<button type="button" class="btn quiet" data-b="niets" ${st.bezig && 'disabled'}>Wis keuze</button>`}${over > 0 && n < MAX && html`<button type="button" class="btn quiet" data-b="alles" ${st.bezig && 'disabled'}>Kies alles in beeld</button>`}`);
  }
  /** Alleen wat nog niet in de app zit. */
  let al = null; const nieuw = l => { const mijn = x.S.all ?? x.S.devices; if (al?.mijn !== mijn || al.soort !== st.soort) al = { mijn, soort: st.soort, ids: new Set(mijn.flatMap(bgtIds)), zelfde: mijn.filter(d => d.type === st.soort && !d.config.bgt) }; const { ids, zelfde } = al; return l.filter(o => !ids.has(o.id) && !zelfde.some(d => vlakbij(d, o))); };
  function teken(l) {
    const ids = new Set((x.S.all ?? x.S.devices).flatMap(bgtIds)); const mag = binnen(l); lijst = nieuw(mag); lijst.toegevoegd = mag.length > lijst.length;
    for (const id of [...st.kies.keys()]) if (ids.has(id)) st.kies.delete(id);
    const alles = [...new Map([...lijst, ...st.kies.values()].map(o => [o.id, o])).values()], nu = new Set(alles.map(o => o.id)); // wat je van een andere soort koos, blijft ook staan
    for (const [id, m] of stippen) if (!nu.has(id)) { m.remove(); stippen.delete(id); }
    for (const o of alles) { const m = stippen.get(o.id); if (m) m.wissel(); else stippen.set(o.id, maak(o).addTo(map).on('click', () => tik(o))); }
    knoppen();
  }
  /* ---------- uitgezoomd: alleen inkleuren, een paar vakken tegelijk ---------- */
  let rij = [], bezig = 0; const vanaf = () => st.gebied ? 11 : KLEUR, ver = () => map.getZoom() >= vanaf() && map.getZoom() < VANAF;
  function verder_() {
    rij = rij.filter(r => !r.tegel.dood && r.soort === st.soort); if (fout || weg) rij = [];
    while (bezig < TEGELIJK && rij.length) { const r = rij.shift(); bezig++; vak(r.soort, r.x, r.y).then(l => { if (!weg && !r.tegel.dood && r.soort === st.soort) r.verf(l); }, () => { fout = true; }).finally(() => { bezig--; verder_(); if (ver() && !bezig) knoppen(); }); }
  }
  const kleur = kleurlaag('bgt', (c, plek, tegel) => {
    const n = 2 ** (VAK - plek.z), g = st.gebied, alleen = g && (g.tegels ??= new Set((vakkenBij(g.delen, RUIM) ?? []).map(t => t.join()))), soort = st.soort, had = new Set(), p = schaal(plek.z), r = plek.z > 15 ? 3 : plek.z > 14 ? 1.8 : 1.1;
    const verf = l => { for (const o of binnen(nieuw(l))) { if (had.has(o.id)) continue; had.add(o.id); if (o.vorm) { verfVorm(c, o.vorm, plek, '#6d3fd1', .5); continue; } c.fillStyle = '#6d3fd1'; c.beginPath(); c.arc(wx(o.lng) * p - plek.x * 256, wy(o.lat) * p - plek.y * 256, r, 0, 7); c.fill(); } };
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (!alleen || alleen.has(`${plek.x * n + i},${plek.y * n + j}`)) rij.push({ soort, x: plek.x * n + i, y: plek.y * n + j, tegel, verf }); verder_();
  }, { minZoom: KLEUR, maxZoom: VAK }); kleur.on('tileunload', e => { e.tile.dood = true; });
  const herkleur = () => { rij = []; kleur.options.minZoom = vanaf(); if (map.hasLayer(kleur)) kleur.redraw(); };
  map.on('click', e => { if (st.aan && !tekent && !kiest() && ver()) map.setView(e.latlng, x.tel() ? 18 : VANAF); });
  let ruw = [];
  async function laad() {
    if (!st.aan || weg) return; const nr = ++beurt, weer = fout; fout = false;
    if (map.getZoom() < VANAF) { laadt = false; ruw = []; if (weer) herkleur(); return teken([]); }
    const b = map.getBounds(), a = map.project(b.getNorthWest(), VAK).divideBy(256).floor(), c = map.project(b.getSouthEast(), VAK).divideBy(256).floor(), wil = [];
    for (let i = a.x; i <= c.x; i++) for (let j = a.y; j <= c.y; j++) wil.push(vak(st.soort, i, j));
    laadt = true; knoppen();
    try { const l = (await Promise.all(wil)).flat(); if (nr !== beurt || weg) return; laadt = false; ruw = [...new Map(l.map(o => [o.id, o])).values()]; teken(ruw); }
    catch { if (nr !== beurt || weg) return; laadt = false; fout = true; knoppen(); }
  }
  function tik(o) {
    if (st.bezig) return; if (st.kies.has(o.id)) st.kies.delete(o.id); else if (st.kies.size >= MAX) return toast(`Voeg eerst deze ${MAX} toe`); else st.kies.set(o.id, o);
    teken(ruw);
  }
  const nummer = soort => { const label = TYPES[soort].label; return 1 + Math.max(0, ...x.S.devices.filter(d => d.type === soort && d.name.startsWith(label + ' ')).map(d => Number(d.name.slice(label.length + 1))).filter(Number.isInteger)); };
  /** Doet het werk en ververst daarna de kaart, ook als het halverwege misgaat. */
  async function bewaar(f) {
    st.bezig = true; st.klaar = 0; st.zeker = 0; knoppen(); let t; try { t = await f(); } catch (e) { t = e.message; }
    await x.load().catch(() => {}); x.view?.update?.(); st.bezig = false; x.view?.bgt?.update(); toast(t);
  }
  function voegToe() {
    if (st.bezig || !st.kies.size) return; if (st.kies.size > VEEL && !(st.zeker > Date.now())) { st.zeker = Date.now() + 5000; knoppen(); return setTimeout(knoppen, 5100); } // zoveel tegelijk vraagt een tweede klik
    const project = x.P.id, l = [...st.kies.values()], nr = {}, soorten = new Set(l.map(o => o.soort)), t = TYPES[l[0].soort], delen = [[]]; let n = 0, b = 0, fout = '';
    for (const o of l) { nr[o.soort] ??= nummer(o.soort); const a = { type: o.soort, name: `${TYPES[o.soort].label} ${nr[o.soort]++}`, lat: o.lat, lng: o.lng, config: metBeheer(o.soort, { bgt: o.id, sinds: Date.now(), ...(o.vorm && { vorm: o.vorm }) }) }, k = JSON.stringify(a).length * 1.2; if (delen.at(-1).length && (delen.at(-1).length >= LIJST || b + k > 45000)) { delen.push([]); b = 0; } delen.at(-1).push(a); b += k; }
    return bewaar(async () => {
      await Promise.all(Array.from({ length: 4 }, async () => { while (delen.length && !fout) { const deel = delen.shift(); try { const r = await x.api('POST', '/devices/lijst', { project, lijst: deel }); st.klaar = n += r.ids.length; if (r.mis) fout = r.mis; else deel.forEach(a => st.kies.delete(a.config.bgt)); knoppen(); } catch (e) { fout = e.message; } } }));
      if (n) soorten.forEach(type => laatZien({ type })); if (fout) return `${nl(n)} van ${nl(l.length)} toegevoegd. ${fout}`;
      return `${nl(n)} ${soorten.size > 1 ? 'assets' : (n === 1 ? t.label : t.plural).toLowerCase()} toegevoegd`;
    });
  }
  /** Assets waar je dit bij kunt zetten, de dichtstbijzijnde eerst. */
  const bestaand = () => { const o = st.kies.values().next().value; return o ? x.S.devices.filter(d => !d.config.public).map(d => [Math.hypot(d.lat - o.lat, (d.lng - o.lng) * .62), d]).sort((a, b) => a[0] - b[0]).slice(0, 50).map(y => y[1]) : []; };
  /** Alles wat gekozen is wordt één asset, of komt bij een asset die er al is. */
  function koppel(alles) {
    if (st.bezig || !alles && !st.kies.size) return; const l = alles?.l ?? [...st.kies.values()], losse = alles?.losse ?? [], tel = {}; for (const o of l) tel[o.soort] = (tel[o.soort] ?? 0) + 1;
    const soorten = Object.keys(tel).sort((a, b) => tel[b] - tel[a]), er = alles ? [] : bestaand(), los = l.length < 2, dlg = $('#dialog');
    put(dlg, html`<header><h2>${los ? 'Bij een bestaande asset' : 'Samen als 1 asset'}</h2><button class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>
      <form><p>${soorten.map(s => `${nl(tel[s])} ${(tel[s] === 1 ? TYPES[s].label : TYPES[s].plural).toLowerCase()}`).join(' en ')} ${los ? 'komt erbij' : 'worden samen één asset'}, met één naam${soorten.some(s => s !== 'gras') ? ' en één QR-code' : ''}.</p>${losse.length > 0 && html`<p class="note">${losse.length === 1 ? 'Eén daarvan staat' : `${nl(losse.length)} daarvan staan`} nu los in de app. Die verdwijnen, met hun geschiedenis en QR-code. Dit kan niet terug.</p>`}
        ${er.length > 0 && html`<label>Waar hoort het bij?<select name="bij">${!los && html`<option value="">Nieuwe asset</option>`}${er.map(d => html`<option value="${d.id}">${d.name}</option>`)}</select></label>`}
        ${!los && html`<div id="bnieuw">${soorten.length > 1 && html`<label>Wat is het samen?<select name="soort">${soorten.map(s => html`<option value="${s}">${TYPES[s].label}</option>`)}</select></label>`}<label>Naam<input name="naam" maxlength="120" required value="${alles?.naam ?? `${TYPES[soorten[0]].label} ${nummer(soorten[0])}`}"></label></div>`}
        <div class="acts"><button class="btn">${icon('koppel', 18)}Koppelen</button></div></form>`);
    if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; const f = $('form', dlg), bij = f.elements.bij, soort = f.elements.soort, naam = f.elements.naam; let eigen = false;
    if (naam) naam.oninput = () => { eigen = true; }; if (soort) soort.onchange = () => { if (!eigen) naam.value = `${TYPES[soort.value].label} ${nummer(soort.value)}`; };
    if (bij && naam) bij.onchange = () => { $('#bnieuw', dlg).hidden = !!bij.value; naam.disabled = !!bij.value; };
    f.onsubmit = e => {
      e.preventDefault(); const oud = bij?.value && x.byId(Number(bij.value)), type = soort?.value ?? soorten[0], name = naam?.value.trim(), project = x.P.id; if (!oud && !name) return toast('Vul een naam in');
      const ids = [...new Set([...(oud ? bgtIds(oud) : []), ...l.map(o => o.id)])]; if (ids.length > DELEN) return toast(`Eén asset kan uit ${nl(DELEN)} delen bestaan`);
      const vorm = samen(oud ? [{ lat: oud.lat, lng: oud.lng, vorm: oud.config.vorm }, ...l] : l), config = { bgt: ids.join(' '), vorm }; if (!vorm) return toast('Deze vormen zijn te groot om samen te voegen');
      const m = ['lat', 'lng'].map(k => l.reduce((s, o) => s + o[k], 0) / l.length), midden = l.reduce((a, b) => Math.hypot(a.lat - m[0], (a.lng - m[1]) * .62) <= Math.hypot(b.lat - m[0], (b.lng - m[1]) * .62) ? a : b);
      dlg.close(); bewaar(async () => {
        if (oud) await x.api('PATCH', '/devices/' + oud.id, { config }); else await x.api('POST', '/devices', { type, project, name, lat: midden.lat, lng: midden.lng, config: metBeheer(type, { ...config, sinds: Date.now() }) });
        for (let i = 0; i < losse.length; i += LIJST) { await x.api('POST', '/devices/terug', { ids: losse.slice(i, i + LIJST).map(d => d.id) }).catch(e => { throw new Error(`${name} staat erin, maar ${nl(losse.length - i)} losse assets zijn niet weggehaald. ${e.message}`); }); st.klaar = Math.min(losse.length, i + LIJST); knoppen(); }
        l.forEach(o => st.kies.delete(o.id)); laatZien({ type: oud ? oud.type : type }); return oud ? `Toegevoegd aan ${oud.name}` : `${name} is nu 1 asset met ${nl(l.length)} delen`;
      });
    };
  }
  function open(aan = !st.aan) {
    st.aan = aan; paneel.hidden = !aan; laag.style.display = aan ? '' : 'none'; // anders vangt dit doek de tikken op de assets eronder
    el.classList.toggle('bgtaan', aan); if (!aan) { beurt++; rij = []; kleur.remove(); st.kies.clear(); if (tekent) tekenen(false); st.waar = 'kaart'; st.gebied = st.inhoud = st.zoekt = null; zoekLeeg(); toonGebied(); toonGrenzen(); ruw = []; teken([]); return; } toonGebied(); if (st.waar === 'teken' && !st.gebied) st.waar = 'kaart';
    $('#bsoort', paneel).value = st.soort; kleur.addTo(map); laad(); laadGrenzen(); telGebied();
  }
  $('#bsoort', paneel).onchange = e => { st.soort = e.target.value; st.beheer = ''; ruw = []; st.zoekt = null; teken([]); herkleur(); laad(); telGebied(); };
  $('#bbeheer select', paneel).onchange = e => { st.beheer = e.target.value; };
  $('#bwaar', paneel).onclick = e => {
    const w = e.target.closest('[data-waar]')?.dataset.waar; if (!w || st.bezig) return; zoekLeeg(); if (w === 'teken') return tekenen(true); st.waar = w; zetGebied(null); if (!HOOGTE[w]) { toonGrenzen(); return knoppen(); }
    const z = map.getZoom(), goed = Math.min(HOOGTE[w][1], Math.max(HOOGTE[w][0], z)); if (goed !== z) map.setZoom(goed, { animate: false }); else laadGrenzen();
  };
  $('#bnaam', paneel).oninput = () => { clearTimeout(wekker); wekker = setTimeout(zoek, 250); }; $('#bnaam', paneel).onfocus = () => paneel.classList.add('zoekt'); $('#bnaam', paneel).onblur = () => setTimeout(() => { if (!$('#bnaam', paneel)?.value) paneel.classList.remove('zoekt'); }, 150);
  $('#bnaam', paneel).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (uitslag[0]) neemNaam(uitslag[0]); else zoek(); } if (e.key === 'Escape') zoekLeeg(); };
  $('#buit', paneel).onclick = e => { const i = e.target.closest('[data-zoek]')?.dataset.zoek; if (i) neemNaam(uitslag[i]); };
  $('#bdicht', paneel).onclick = () => open(false);
  $('#bknop', paneel).onclick = e => {
    const b = e.target.closest('[data-b]')?.dataset.b; if (b === 'zoom') map.setZoom(x.tel() ? 18 : VANAF); if (b === 'weer') laad(); if (b === 'stop') { st.waar = 'kaart'; tekenen(false); } if (b === 'grens') laadGrenzen(); if (b === 'tel') telGebied(); if (b === 'klaar') klaar(); if (b === 'terug') { tekent.pop(); toonGebied(); knoppen(); } if (b === 'ingebied') kiesGebied(); if (b === 'zelf') zelf(); if (b === 'toe') voegToe(); if (b === 'samen') koppel(); if (b === 'een') koppel(alsEen()); if (b === 'niets') { st.kies.clear(); teken(ruw); }
    if (b === 'alles') { for (const o of inBeeld()) if (st.kies.size < MAX) st.kies.set(o.id, o); teken(ruw); if (st.kies.size === MAX) toast(`Je kunt er ${nl(MAX)} tegelijk toevoegen`); }
  };
  map.on('moveend', () => { laad(); if (kiest()) laadGrenzen(); }); map.on('unload', () => { weg = true; beurt++; if (!st.bezig) { st.aan = false; st.waar = 'kaart'; st.gebied = st.inhoud = st.zoekt = null; st.kies.clear(); } else st.plek = [map.getCenter(), map.getZoom()]; });
  /** Na het tekenen van de kaart: verder waar je was als er net assets zijn toegevoegd. */
  const verder = () => { if (!st.aan) return; if (st.plek) { map.setView(...st.plek, { animate: false }); st.plek = null; } open(true); };
  return { open, verder, update: () => { if (!st.aan || weg) return; const was = al?.ids.size; nieuw([]); if (was !== al.ids.size) herkleur(); teken(ruw); }, aan: () => st.aan };
}
