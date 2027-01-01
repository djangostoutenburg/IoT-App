// Het scherm Veegroutes: kies wijken of teken een gebied, zie alle wegen die er liggen (BGT), klik aan wat je wilt vegen, en geef de route aan een collega.
// Onderweg houdt de gps bij welke stukken schoon zijn. De planner kijkt live mee. Regels en rekenwerk staan in shared/veeg.js.
import { KLEUREN, inGebieden } from './shared/gebied.js';
import { dagVan } from './shared/plan.js';
import { rijder } from './shared/rijden.js';
import { HERHAAL, MACHINES, MAX_STUKKEN, MAX_TEKST, RUW, WEGEN, leesKlaar, leesStukken, magVegen, omtrek as grensVan, opVolgorde, pakKlaar, pakStukken, rekenen, standVan, vakkenBij, verVan, wegAdressen, wegdelen } from './shared/veeg.js';
import { hartlijnen, strakNet } from './shared/hartlijn.js';
import { knip, leesSpoor, pakSpoor, spoorLijnen, volger } from './shared/spoor.js';
import { straten } from './shared/straten.js';
import { binnenRing, leesVorm, vlakkenUit } from './shared/vorm.js';
import { meter, strak, wegennet, zoekRoute } from './shared/weg.js';
import { LAAG, STADSDEEL, inBeeld, ringen, stuks, vlakVan, zoekNaam } from './gebieden.js';
import { achterna } from './kantel.js';
import { fijneLijn, fit, makeMap } from './map.js';
import { dagNaam, rijders, wieLijst } from './rittenbord.js';
import { $, html, icon, nl, opDag, put, renew, sluitNaar, terugNaar, toast, vervang } from './ui.js';

const L = window.L, SCHOON = '#4f9a12', km = m => m < 950 ? `${nl(Math.round(m / 10) * 10)} m` : `${nl(m / 1000, m < 99500 ? 1 : 0)} km`, tijd = min => min < 60 ? `${Math.max(5, Math.round(min / 5) * 5)} min` : `${nl(Math.round(min / 30) / 2, Math.round(min / 30) % 2)} uur`, veelStuks = n => `${nl(n)} ${n === 1 ? 'stuk' : 'stukken'}`;
const lees = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, schrijf = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* dan alleen voor nu */ } };
const kaarten = new Map(), gehaald = new Map(); // kaarten van routes die al open zijn geweest, en wegen per soort en kaartvak
let net = null;
const donker = k => '#' + [1, 3, 5].map(i => Math.round(parseInt(k.slice(i, i + 2), 16) * .55).toString(16).padStart(2, '0')).join('');

let kan = null; // kan dit toestel 3D laten zien?
const richting = (a, b) => Math.atan2((b[0] - a[0]) * Math.cos(a[1] * Math.PI / 180), b[1] - a[1]) * 180 / Math.PI;
/** Een lijn die een paar beeldpunten naast de weg ligt: de rechterkant (plus) of de linkerkant (min), gezien in de richting van de lijn. */
const Naast = L.Polyline.extend({
  _update() {
    if (!this._map) return; this._clipPoints(); this._simplifyPoints(); const d = this.options.naast; if (d) this._parts = this._parts.map(l => l.map((p, i) => { const a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)], n = Math.hypot(b.x - a.x, b.y - a.y) || 1; return L.point(p.x - (b.y - a.y) / n * d, p.y + (b.x - a.x) / n * d); })); this._updatePath();
  },
});
export function veegroutes(x) {
  let map = null, el = null, vak = null, beurt = 0, doek = null, onderdoek = null, spoordoek = null, st = null, dicht = false;
  const lijst = () => (x.S.veegroutes ?? []).filter(r => r.project === x.P.id || mijn(r)).sort((a, b) => (standVan(a).s === 'klaar') - (standVan(b).s === 'klaar') || a.dag.localeCompare(b.dag) || a.naam.localeCompare(b.naam, 'nl', { numeric: true })), vind = id => (x.S.veegroutes ?? []).find(r => String(r.id) === String(id)), tik = () => x.tel() ? 'Tik' : 'Klik';
  const mijn = r => !!r.voor && String(r.voor) === String(x.S.me.id), mag = () => x.can('ronde') && !x.PRE?.rondleiding, wanneer = r => { const { s, over } = standVan(r); return s === 'bezig' ? `Bezig, ${verVan(r)}% klaar` : s === 'klaar' ? `Klaar, ${opDag(r.laatst)}` : s === 'telaat' ? over === -1 ? 'Had gisteren gemoeten' : `${-over} dagen te laat` : dagNaam(r.dag); };
  async function kaartVan(r) { const k = r.id + '/' + r.versie; if (kaarten.has(k)) return kaarten.get(k); const d = await x.api('GET', `/veegroutes/${r.id}/kaart`), v = { stukken: leesStukken(d.stukken), gebied: d.gebied }; if (kaarten.size > 12) kaarten.clear(); kaarten.set(k, v); return v; }

  /* ---------- kaart ---------- */
  function bouwKaart() {
    map = x.map = makeMap($('#map', el), x.S, { zoom: 'topright' }); map.createPane('keuze').style.zIndex = 346; map.createPane('wegrand').style.zIndex = 347; map.createPane('wegen').style.zIndex = 348; map.createPane('kanten').style.cssText = 'z-index:349;pointer-events:none'; map.createPane('teken').style.cssText = 'z-index:460;pointer-events:none'; doek = L.canvas({ pane: 'wegen', tolerance: x.tel() ? 9 : 4, padding: .3 }); onderdoek = L.canvas({ pane: 'wegrand', padding: .3 }); onderdoek.options.interactive = false; spoordoek = L.canvas({ pane: 'kanten', padding: .3 }); spoordoek.options.interactive = false;
    map.setView([x.S.at.lat, x.S.at.lng], x.P.none ? 8 : 13, { animate: false }); const m = map; map.on('unload', () => { if (map === m) { map = null; beurt++; } }); return map;
  }
  const rand = (onder = 24) => x.tel() ? { paddingTopLeft: [24, 24], paddingBottomRight: [24, Math.min(innerHeight * .55, (vak?.offsetHeight ?? 0) + onder)] } : { paddingTopLeft: [440, 40], paddingBottomRight: [90, 40] };
  const passend = (p, maxZoom = 17) => { if (p.length && map) map.fitBounds(L.latLngBounds(p), { ...rand(), maxZoom, animate: false }); }, hoekenVan = l => l.flatMap(q => [q.ringen[0][0], q.ringen[0][Math.floor(q.ringen[0].length / 2)]]);
  const WAGEN = `<svg viewBox="0 0 40 56" width="40" height="56" aria-hidden="true"><g class="borstels">${[31].map(x => `<g transform="translate(${x} 9)"><g class="borstel"><circle r="7.500" fill="#3a3f2c"/><path d="M0-7.500V7.500M-7.500 0H7.500M-5.300-5.300 5.300 5.300M5.300-5.300-5.300 5.300" stroke="#c9b458" stroke-width="1.500"/><circle r="2.600" fill="#f08a1d"/></g></g>`).join('')}</g><rect x="8" y="8" width="24" height="43" rx="6" fill="#fff" stroke="#0b2d18" stroke-width="2"/><path d="M12 13h16l-1.500 8h-13z" fill="#2b4a5c"/><rect x="11.500" y="25" width="17" height="21" rx="3" fill="#f08a1d"/><path d="M15 30h10M15 35.500h10M15 41h10" stroke="#fff" stroke-width="1.800" stroke-linecap="round"/></svg>`;
  const kan3d = () => { try { const c = document.createElement('canvas').getContext('webgl2'); c?.getExtension('WEBGL_lose_context')?.loseContext(); return !!c; } catch { return false; } };
  const TEMPO = [[2, 4, 8], [1, 2, 4]]; // het voorbeeld: op de kaart en in het 3D-beeld, keer zo snel als echt
  const NOG = '#8b9690'; // tijdens het rijden: wat nog moet is grijs, schoon is groen, en blauw is de weg erheen
  /**
   * Alle stukken weg op de kaart, als de lijnen van de navigatie: één straat is één lijn. stijl(q) geeft { k: kleur, uit, schoon }; zet(q) tekent opnieuw wat bij dit stuk hoort.
   * klik krijgt alle stukken van de straat. Kent het wegenbestand een weg niet, dan trekken we zelf een lijn door het midden.
   */
  function wegenLaag(stijl, klik, tekst) {
    const m = map, groep = L.layerGroup().addTo(m), v = new Set(), van = new Map(); let klok = null, lijnen = [], nr = 0, volgt = null, klaarMet = null; const weg = () => map !== m;
    const dik = () => [2.5, 3, 4, 5.5, 7.5, 7.5, 8.5][Math.max(0, Math.min(6, Math.floor(m.getZoom()) - 13))] * (m.draai === undefined ? 1 : 1.9), smal = { v: .6, z: .8, t: .6, i: .6, p: .6, f: .75 };
    const maten = o => {
      const l = o.q.map(q => [q, stijl(q)]), som = f => l.reduce((s, [q, t]) => s + (f(t) ? q.l : 0), 0), alle = som(() => true), uit = som(t => t.uit) > alle / 2, schoon = som(t => t.schoon) >= alle * .8, [q, t] = l.reduce((a, b) => b[0].l > a[0].l ? b : a), kleur = schoon ? SCHOON : t.k, w = dik() * (smal[q.s] ?? 1);
      return [{ color: uit ? '#fff' : donker(kleur), opacity: uit ? .8 : 1, weight: w + (uit ? 1 : Math.max(1, Math.min(3, w * .4))) }, { color: uit ? '#8b978f' : kleur, opacity: 1, weight: uit ? Math.max(1.5, w * .45) : w }];
    }, verf = o => maten(o).forEach((s, i) => o.p[i].setStyle(s)), straks = () => { clearTimeout(klok); klok = setTimeout(bouw, 250); };
    async function bouw() {
      const n = ++nr, oud = () => weg() || n !== nr, l = [...v]; if (!l.length) { groep.clearLayers(); lijnen = []; van.clear(); return; }
      net ??= wegennet(); const [fx, fy] = net.FIJN, vakken = new Map(); let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const q of l) for (const [y, z] of [[q.lat, q.lng], q.ringen[0][0], q.ringen[0][q.ringen[0].length >> 1]]) { vakken.set(Math.floor(z / fx) + '/' + Math.floor(y / fy), [z, y]); a = Math.min(a, z); c = Math.max(c, z); b = Math.min(b, y); d = Math.max(d, y); }
      await Promise.all([...vakken.values()].map(p => net.rond(p, net.FIJN)?.catch(() => {}))); if (oud()) return; // zonder wegenbestand trekken we alle lijnen zelf
      const u = straten(l, [...net.wegen.values()].filter(e => e.pts.some(([z, y]) => z > a - .004 && z < c + .004 && y > b - .003 && y < d + .003))); let t = performance.now();
      for (const q of u.rest) { q.hart ??= hartlijnen(q.ringen, q.b); if (performance.now() - t > 12) { await new Promise(k => setTimeout(k)); if (oud()) return; t = performance.now(); } }
      if (u.rest.length) { const eigen = strakNet([...u.rest, ...u.lijnen.map(o => ({ s: o.q[0].s, b: 6, l: 1e3, hart: [o.lijn] }))]); for (const q of u.rest) for (const lijn of eigen.get(q)) u.lijnen.push({ lijn, q: [q], straat: [q], naam: '' }); }
      groep.clearLayers(); van.clear(); lijnen = u.lijnen;
      for (const o of lijnen) { delete o.g; const [s, w] = maten(o), k = L.polyline(o.lijn, { renderer: onderdoek, pane: 'wegrand', interactive: false, smoothFactor: .3, ...s }).addTo(groep), p = L.polyline(o.lijn, { renderer: doek, pane: 'wegen', bubblingMouseEvents: false, interactive: !!klik, smoothFactor: .3, ...w }).addTo(groep); o.p = [k, p]; for (const q of o.q) van.has(q) ? van.get(q).push(o) : van.set(q, [o]); if (klik) p.on('click', () => klik(o.straat)); if (tekst && !x.tel()) p.bindTooltip(() => tekst(o), { sticky: true, className: 'gnaam' }); }
      klaarMet?.(lijnen);
    }
    /** De kanten die schoon zijn, in het groen over de straat heen. De kant die nog moet, houdt de kleur van de weg. */
    const kant = o => {
      if (!volgt || !o.p) return; const k = volgt.kanten(o), w = o.p[1].options.weight, deel = (naam, l, naast, dik) => { const p = k.vol ? [] : l.map(([a, b]) => knip(o.lijn, a, b)).filter(r => r.length > 1); o.g ??= {}; if (!o.g[naam]) { if (!p.length) return; o.g[naam] = new Naast([], { renderer: spoordoek, pane: 'kanten', interactive: false, smoothFactor: .3, color: SCHOON, opacity: 1, lineCap: 'butt' }).addTo(groep); } const g = o.g[naam]; g.options.naast = naast; g.setStyle({ weight: dik }); g.setLatLngs(p); };
      if (k.twee) { deel('R', k.R, w / 4, w / 2); deel('L', k.L, -w / 4, w / 2); } else deel('B', k.beide, 0, w);
    };
    m.on('zoomend kantel', () => { lijnen.forEach(verf); lijnen.forEach(kant); });
    return { kanten(s, l = lijnen) { volgt = s; l.forEach(kant); }, lijnen: () => lijnen, set klaarMet(f) { klaarMet = f; }, bij(q) { if (!v.has(q)) { v.add(q); straks(); } }, weg(q) { if (v.delete(q)) straks(); }, zet(q) { van.get(q)?.forEach(o => { verf(o); kant(o); }); }, alles() { lijnen.forEach(verf); }, lijst: () => [...v], leeg() { v.clear(); nr++; clearTimeout(klok); groep.clearLayers(); lijnen = []; van.clear(); } };
  }
  const maat = o => `${o.naam ? o.naam + ': ' : ''}${WEGEN[o.q[0].s].naam.toLowerCase()}`;
  const kopje = (titel, terug, meer) => html`<header>${terug && html`<button type="button" class="iconbtn" data-v="terug" aria-label="Terug">${icon('back', 22)}</button>`}<h2>${titel}</h2>${meer}<button type="button" class="iconbtn gklap" data-v="klap" aria-label="Paneel in- of uitklappen">${icon('down', 22)}</button></header>`;

  /* ---------- overzicht ---------- */
  const rij = r => { const { s } = standVan(r); return html`<li><button type="button" data-v="open" data-id="${r.id}"><i class="gkleur" style="background:${r.kleur}"></i><span><b>${r.naam}</b><small class="vst ${s}">${wanneer(r)}</small><small>${km(r.meters)}, ${tijd(r.min)}</small>${r.beurt && html`<em class="vbalk"><i style="width:${verVan(r)}%"></i></em>`}</span>${r.voor ? html`<i class="avatar" title="${r.voor_naam}">${r.voor_naam[0].toUpperCase()}</i>` : html`<small class="vniemand">Niemand</small>`}${icon('next', 18)}</button></li>`; };
  /** De grens van de gekozen wijk. Een oudere route heeft alleen een ruwe lijn: dan halen we de wijk één keer uit zijn kaart en onthouden die op dit toestel. Tot die er is tekenen we niets ('wacht'). */
  const grenzenVan = new Map(); try { for (const [k, v] of JSON.parse(localStorage.getItem('bor-veeggrens') ?? '[]')) grenzenVan.set(k, v); } catch { /* dan halen we ze opnieuw op */ }
  function grens(r, klaar) {
    const k = r.omtrek; if (k.length > RUW) return k; if (grenzenVan.has(k)) return grenzenVan.get(k) ?? 'wacht'; grenzenVan.set(k, null);
    x.api('GET', `/veegroutes/${r.id}/kaart`).then(d => { grenzenVan.set(k, grensVan([], d.gebied) || k); try { localStorage.setItem('bor-veeggrens', JSON.stringify([...grenzenVan].filter(([, v]) => v).slice(-40))); } catch { /* vol of uit: volgende keer weer ophalen */ } klaar(); }, () => { grenzenVan.set(k, k); klaar(); }); return 'wacht'; // lukt het niet, dan de ruwe lijn
  }
  function overzicht() {
    const g = L.layerGroup().addTo(map), svg = L.svg({ pane: 'keuze', padding: .4 }); let was = '';
    const teken = () => {
      const l = lijst(), vorm = l.map(r => grens(r, () => { if (map?.hasLayer(g)) teken(); })), k = l.map((r, i) => r.id + r.kleur + r.versie + r.naam + vorm[i]).join(); if (k !== was) { was = k; g.clearLayers(); for (const [i, r] of l.entries()) { const v = vorm[i] !== 'wacht' && leesVorm(vorm[i]); if (v) L.polygon(v.map(d => d.ringen), { renderer: svg, pane: 'keuze', color: '#0b3d1e', weight: 2.5, lineJoin: 'round', fillColor: r.kleur, fillOpacity: .32, bubblingMouseEvents: false }).bindTooltip(r.naam, l.length < 13 ? { permanent: true, direction: 'center', className: 'gnaam' } : { sticky: true, className: 'gnaam' }).on('click', () => { location.hash = 'veegroutes-' + r.id; }).addTo(g); } }
      const nu = l.filter(r => ['bezig', 'telaat', 'vandaag'].includes(standVan(r).s)), rest = l.filter(r => !nu.includes(r)), kan = mag();
      renew(vak, html`${kopje(l.length ? 'Veegroutes' : 'Nog geen veegroutes')}${l.length ? html`<div class="vlijst">${nu.length > 0 && html`<h3>Nu aan de beurt</h3><ul class="glijst">${nu.map(rij)}</ul>`}${rest.length > 0 && html`<h3>${nu.length ? 'Daarna' : 'Straks'}</h3><ul class="glijst">${rest.map(rij)}</ul>`}</div>` : html`<p>${x.P.none ? 'Maak eerst een project of gemeente aan.' : kan ? 'Kies een wijk of teken een gebied. De app zoekt alle wegen, fietspaden en stoepen erin. Jij klikt aan wat er geveegd moet worden en geeft de route aan een collega.' : 'Krijg je een veegroute toegewezen, dan zie je hem hier.'}</p>`}
        ${kan && !x.P.none && html`<div class="acts"><a class="btn" href="#veegroutes-nieuw">${icon('plus', 18)}Nieuwe veegroute</a></div>`}`);
    };
    teken(); const p = lijst().flatMap(r => ringen(r.omtrek).flatMap(q => q[0])); if (p.length) passend(p, 16); else if (x.S.devices.length) fit(map, x.S.devices, rand(), 14); return { update: teken };
  }

  /* ---------- één route bekijken ---------- */
  function bekijk(id) {
    let kaart = null, log = null, fout = '', klaar = new Set(), nr = ++beurt, versie = null, zeker = false, spoor = null, toen = null, wagen = null, was = ''; const sporen = L.layerGroup().addTo(map), laag = wegenLaag(q => { return { k: WEGEN[q.s].kleur, schoon: q.klaar }; }, () => {}, maat);
    /** Haalt op waar er is gereden: van de beurt van nu, of van de gekozen dag uit het logboek. */
    async function haalSpoor(r) {
      const wil = toen ? 'log' + toen.id : r.beurt ? `nu${r.beurt.begin}/${r.beurt.op ?? r.beurt.n}` : ''; if (wil === was || !kaart || !laag.lijnen().length) return; was = wil; let s = null;
      if (toen ? toen.spoor : r.beurt) s = await x.api('GET', `/veegroutes/${r.id}/spoor${toen ? '/' + toen.id : ''}`).catch(() => null); if (nr !== beurt || !map || was !== wil) return; spoor = s?.spoor ? { ...s, punten: leesSpoor(s.spoor) } : null; toonSpoor(r); teken();
    }
    function toonSpoor(r) {
      sporen.clearLayers(); wagen = null; kaart.stukken.forEach((q, i) => { q.i = i; }); const heb = toen ? new Set() : new Set(klaar), v = volger(laag.lijnen(), r.machine, heb); if (spoor) v.speel(spoor.punten); if (toen) { kaart.stukken.forEach((q, i) => { q.klaar = toen.n >= toen.van && !spoor || heb.has(i); }); laag.alles(); } laag.kanten(v); if (!spoor) return;
      for (const l of spoorLijnen(spoor.punten, r.machine)) L.polyline(l.punten, { renderer: l.hard ? spoordoek : onderdoek, pane: l.hard ? 'kanten' : 'wegrand', interactive: false, color: l.hard ? '#5b6b62' : SCHOON, weight: 2.5, dashArray: l.hard ? '2 7' : null, opacity: .9 }).addTo(sporen);
      if (!toen) { const [a, b] = spoor.punten.at(-1); wagen = L.marker([a, b], { icon: L.divIcon({ className: 'pinwrap', html: `<span class="vwagen">${icon('veeg', 22)}</span>`, iconSize: [0, 0] }), zIndexOffset: 900, interactive: false }).addTo(sporen); }
    }
    laag.klaarMet = () => { was = ''; const r = vind(id); if (r) { laag.kanten(volger([], r.machine), []); haalSpoor(r); } };
    const teken = () => {
      const r = vind(id); if (!r) { vervang('#veegroutes'); return; } const rijdt = magVegen(x.S.me, r), kan = mag();
      if (kaart && !toen) { klaar = leesKlaar(r.beurt?.klaar, r.n); kaart.stukken.forEach((q, i) => { const k = klaar.has(i); if (q.klaar !== k) { q.klaar = k; laag.zet(q); } }); }
      const per = kaart && rekenen(kaart.stukken, r.machine).per, mach = Object.values(MACHINES).find(([, b, s]) => b === r.machine.breed && s === r.machine.kmu)?.[0] ?? 'Eigen machine';
      renew(vak, html`${kopje(r.naam, true)}<div class="grol"><p class="vst ${standVan(r).s}">${wanneer(r)}${r.elke > 0 && html`<small>, ${HERHAAL.find(([n]) => n === r.elke)?.[1].toLowerCase()}</small>`}</p>
        ${r.beurt && html`<div class="vmeter"><div class="vbalk"><i style="width:${verVan(r)}%"></i></div><small>${verVan(r)}% schoon, door ${r.beurt.by}</small>${spoor && !toen && html`<small>Laatste plek: ${opDag(spoor.ts)}</small><button type="button" class="btn quiet small" data-v="wagen">${icon('target', 18)}Waar is de veegwagen?</button>`}</div>`}
        ${toen && html`<div class="vtoen"><b>Geveegd: ${opDag(toen.eind)}</b><button type="button" class="btn quiet small" data-v="terugnu">Terug naar nu</button></div>`}
        ${spoor && html`<ul class="vleg"><li><i class="half"></i>Eén kant schoon</li><li><i class="heel"></i>Allebei schoon</li><li><i class="reed"></i>Alleen gereden, te snel om te vegen</li></ul>`}
        <dl class="vfeit"><div><dt>Vegen</dt><dd>${km(r.meters)}</dd></div><div><dt>Duurt ongeveer</dt><dd>${tijd(r.min)}</dd></div><div><dt>Oppervlak</dt><dd>${nl(Math.round(r.m2 / 10) * 10)} m²</dd></div><div><dt>Voor</dt><dd>${r.voor_naam || 'Nog niemand'}</dd></div></dl>
        ${r.notitie && html`<p class="vnote">${icon('info', 18)}${r.notitie}</p>`}
        ${fout ? html`<p role="alert">${fout}</p>` : !kaart ? html`<p>Wegen laden…</p>` : html`<ul class="vsoort">${Object.entries(per).sort((a, b) => b[1].m - a[1].m).map(([s, p]) => html`<li><i style="background:${WEGEN[s].kleur}"></i><b>${WEGEN[s].naam}</b><small>${veelStuks(p.n)}, ${km(p.m)}</small></li>`)}</ul>`}
        <p class="note">${mach}, ${nl(r.machine.breed, r.machine.breed % 1 ? 1 : 0)} m breed, ${r.machine.hoe === 'goot' ? 'rijbanen alleen langs de goten' : 'over de hele breedte'}. De tijd is een schatting.</p>
        ${log?.length > 0 && html`<h3>Eerder geveegd</h3><ul class="vlog">${log.slice(0, 12).map(y => html`<li><b>${opDag(y.eind)}</b><small>${y.n >= y.van ? 'Alles' : `${y.deel ?? Math.floor(y.n / y.van * 100)}%`}, ${tijd((y.eind - y.begin) / 6e4)}, ${y.by}</small>${y.notitie && html`<small>${y.notitie}</small>`}${y.spoor && html`<button type="button" class="link" data-v="toen" data-id="${y.id}" aria-pressed="${toen?.id === y.id}">Bekijk op de kaart</button>`}</li>`)}</ul>`}${kan && html`<button type="button" class="btn danger" data-v="weg">${zeker ? 'Zeker weten?' : 'Verwijder deze route'}</button>`}</div>
        <div class="acts gvoet">${rijdt && kaart && html`<a class="btn" href="#veegroutes-${r.id}-rijden">${icon('veeg', 20)}${r.beurt ? 'Verder vegen' : 'Start met vegen'}</a>`}${kan && html`<a class="btn quiet" href="#veegroutes-${r.id}-aanpassen">Aanpassen</a>`}</div>`);
      if (r.versie !== versie) { versie = r.versie; laad(r); } else haalSpoor(r);
    };
    doe.wagen = () => { if (wagen) passend([wagen.getLatLng()], 18); }; doe.toen = b => { toen = log.find(y => String(y.id) === b.dataset.id); spoor = null; haalSpoor(vind(id)); teken(); };
    doe.terugnu = () => { toen = null; spoor = null; for (const q of kaart.stukken) q.klaar = null; teken(); laag.alles(); was = ''; toonSpoor(vind(id)); haalSpoor(vind(id)); };
    async function laad(r) { try { const k = await kaartVan(r); if (nr !== beurt || !map) return; laag.leeg(); kaart = k; for (const q of k.stukken) { q.klaar = false; laag.bij(q); } passend(hoekenVan(k.stukken)); teken(); } catch (e) { fout = navigator.onLine ? e.message : 'Hiervoor heb je internet nodig'; if (nr === beurt) teken(); } x.api('GET', `/veegroutes/${id}/log`).then(l => { log = l; if (nr === beurt && map) teken(); }).catch(() => {}); }
    doe.weg = async () => { if (!zeker) { zeker = true; teken(); setTimeout(() => { zeker = false; if (nr === beurt && map) teken(); }, 4000); return; } await x.api('DELETE', '/veegroutes/' + id); await x.load(); toast('Veegroute verwijderd'); terugNaar('#veegroutes'); };
    teken(); return { update: teken };
  }

  /* ---------- maken en aanpassen ---------- */
  const STAPPEN = [['gebied', 'Gebied'], ['wegen', 'Wegen'], ['route', 'Wie en wanneer']];
  function maak(id) {
    const r = id && vind(id); if (!mag() || id && !r || x.P.none) { vervang('#veegroutes'); return null; }
    const vrij = KLEUREN.find(k => !lijst().some(y => y.kleur === k)) ?? KLEUREN[lijst().length % KLEUREN.length], bewaard = lees('bor-veegmachine') ?? { hoe: 'goot', breed: 2, kmu: 8 };
    st = { id: r?.id ?? null, stap: r ? 'route' : 'gebied', delen: [], soorten: new Set(r ? r.soorten : Object.keys(WEGEN).filter(k => WEGEN[k].aan)), uit: new Set(), oud: null, anders: !r, naam: r?.naam ?? '', zelfNaam: !!r, kleur: r?.kleur ?? vrij, machine: { ...(r?.machine ?? bewaard) }, dag: r?.dag ?? dagVan(Date.now()), elke: r?.elke ?? 7, voor: r?.voor ?? '', notitie: r?.notitie ?? '' };
    let laagSoort = 'wijk', tekent = null, lasso = null, uit = [], wekker, laadt = false, fout = '', grensFout = false, grensLaadt = false, bezig = false, team = [x.S.me], vakken = null, klaarVak = 0, wilVak = 0, som = null, somWacht = null, nr = ++beurt, open = true, meer = false, gewaarschuwd = false;
    const s0 = st, nog = () => map && st === s0 && nr === beurt, laag = wegenLaag(q => { return { k: WEGEN[q.s].kleur, uit: st.uit.has(q.k) }; }, l => { if (tekent || st.stap === 'gebied') return; const aan = l.every(q => st.uit.has(q.k)); for (const q of l) { aan ? st.uit.delete(q.k) : st.uit.add(q.k); laag.zet(q); } st.anders = true; tel(); }, o => `${maat(o)}${o.straat.every(q => st.uit.has(q.k)) ? ' (niet mee)' : ''}`);
    const omtrek = L.layerGroup().addTo(map), gekozen = L.layerGroup().addTo(map), hoeken = L.layerGroup().addTo(map), randen = L.polygon([], { pane: 'teken', interactive: false, color: '#0b3d1e', weight: 3, dashArray: '7 7', fillOpacity: .08 }).addTo(map);
    const mee = () => laag.lijst().filter(q => !st.uit.has(q.k));

    /* gebied */
    const grenzen = async () => {
      if (!nog() || st.stap !== 'gebied') return; const dichtbij = map.getZoom() >= LAAG[laagSoort][2]; grensFout = false; kleur(); grensLaadt = dichtbij; toon(); if (!dichtbij) return; const b = ++grenzen.nr;
      try { await inBeeld(laagSoort, map.getBounds()); } catch { if (b === grenzen.nr) grensFout = true; } if (b !== grenzen.nr || !nog()) return; grensLaadt = false; kleur(); toon();
    }; grenzen.nr = 0;
    function kleur() {
      gekozen.clearLayers(); omtrek.clearLayers(); if (!map) return; const hier = st.stap === 'gebied';
      for (const d of st.delen) L.polygon(ringen(d.vorm), { pane: 'keuze', color: '#0b3d1e', weight: hier ? 2.5 : 2, dashArray: hier ? null : '6 6', fillColor: st.kleur, fillOpacity: hier ? .32 : 0, bubblingMouseEvents: false, interactive: hier && !tekent }).on('click', () => { st.delen = st.delen.filter(y => y !== d); gewijzigd(); }).addTo(gekozen);
      if (!hier || map.getZoom() < LAAG[laagSoort][2]) return; const b = map.getBounds().pad(.2), heb = new Set(st.delen.map(d => d.code));
      for (const s of stuks.values()) { if (s.soort !== laagSoort || heb.has(s.code)) continue; s.kader ??= L.latLngBounds(ringen(s.vorm).flatMap(q => q[0])); if (!b.intersects(s.kader)) continue;
        const v = L.polygon(ringen(s.vorm), { pane: 'keuze', color: '#31433a', weight: 1.4, opacity: .75, dashArray: '4 4', fillColor: '#fff', fillOpacity: .01, bubblingMouseEvents: false }).on('click', () => erbij([s])).addTo(omtrek); if (!x.tel()) v.bindTooltip(s.naam, { sticky: true, className: 'gnaam' }).on('mouseover', () => v.setStyle({ fillColor: st.kleur, fillOpacity: .2 })).on('mouseout', () => v.setStyle({ fillColor: '#fff', fillOpacity: .01 })); }
    }
    function erbij(l) {
      const heb = new Set(st.delen.map(d => d.code).filter(Boolean)), nieuw = l.filter(s => !s.code || !heb.has(s.code)); if (!nieuw.length) return toast('Dit zit er al in');
      st.delen = [...st.delen.filter(d => !nieuw.some(s => s.soort === 'wijk' && d.code.startsWith('BU' + s.code.slice(2)) || s.soort === 'gemeente' && /^(WK|BU)/.test(d.code) && d.code.slice(2, 6) === s.code.slice(2))), ...nieuw.map(({ naam, code, vorm }) => ({ naam, code: code ?? '', vorm }))]; if (!st.zelfNaam) st.naam = `Vegen ${st.delen[0].naam}`.slice(0, 80); gewijzigd(); return true;
    }
    /** Het gebied is anders: de wegen die er nu buiten vallen gaan eraf, de rest wordt opgehaald als je naar de volgende stap gaat. */
    function gewijzigd() { st.anders = true; vakken = null; if (st.oud) st.oud.gebied = null; kleur(); toon(); }

    /* wegen */
    const aantal = () => { const per = {}; for (const q of laag.lijst()) { const p = per[q.s] ??= { n: 0, m: 0, alle: 0 }; p.alle++; if (!st.uit.has(q.k)) { p.n++; p.m += q.l; } } return per; };
    const tel = () => { clearTimeout(somWacht); somWacht = setTimeout(() => { if (!nog()) return; const l = opVolgorde(mee()); som = l.length ? { ...rekenen(l, st.machine), n: l.length } : null; toon(); }, 120); };
    async function laadWegen() {
      const b = ++laadWegen.nr, weg = () => !nog() || b !== laadWegen.nr; fout = ''; vakken ??= vakkenBij(st.delen); for (const q of laag.lijst()) if (!st.soorten.has(q.s) || st.delen.length && !inGebieden([st], q)) laag.weg(q);
      if (!vakken || !st.delen.length) { fout = st.delen.length ? 'Dit gebied is te groot voor één veegroute. Kies een paar wijken of buurten, en maak voor de rest een eigen route.' : 'Kies eerst een gebied.'; laadt = false; tel(); return toon(); }
      const werk = [...st.soorten].flatMap(s => vakken.map(([vx, vy]) => [s, vx, vy])), heb = new Set(laag.lijst().map(q => q.k)); klaarVak = 0; wilVak = werk.length; laadt = true; toon(); let mis = 0, laatst = 0;
      const erop = l => { for (const q of l) { if (heb.has(q.k) || !inGebieden([st], q)) continue; if (heb.size >= MAX_STUKKEN * 1.5) { fout = 'Er liggen hier te veel stukken weg voor één route. Kies een kleiner gebied of minder soorten.'; return; } heb.add(q.k); if (st.oud?.soorten.has(q.s) && !st.oud.codes.has(q.k) && !st.oud.gezien.has(q.k)) st.uit.add(q.k); st.oud?.gezien.add(q.k); laag.bij(q); } };
      const een = async ([s, vx, vy]) => {
        const k = `${s}/${vx}/${vy}`; if (!gehaald.has(k)) { const p = haal(s, vx, vy); gehaald.set(k, p); p.catch(() => gehaald.delete(k)); if (gehaald.size > 3000) gehaald.delete(gehaald.keys().next().value); }
        try { const l = await gehaald.get(k); if (weg()) return; erop(l); } catch { mis++; } if (weg()) return; klaarVak++; if (performance.now() - laatst > 250) { laatst = performance.now(); toon(); }
      };
      await Promise.all(Array.from({ length: 8 }, async () => { while (werk.length && !weg() && !fout) await een(werk.shift()); })); if (weg()) return;
      laadt = false; if (mis && !fout) fout = navigator.onLine ? 'Een deel van de wegen laadt nu niet.' : 'Hiervoor heb je internet nodig.'; tel(); toon();
    } laadWegen.nr = 0;
    async function haal(s, vx, vy) { const uitslag = []; for (const adres of wegAdressen(s, vx, vy)) { let url = adres; for (let n = 0; url && n < 6; n++) { let a = await fetch(url).catch(() => null); if (!a?.ok) { await new Promise(k => setTimeout(k, 800)); a = await fetch(url); } if (!a.ok) throw new Error('wegen ' + a.status); const j = await a.json(); uitslag.push(...wegdelen(s, j)); url = j.links?.find(q => q.rel === 'next')?.href; if (!url?.startsWith('https://api.pdok.nl/')) url = null; } } return uitslag; }

    /* tekenen: een gebied, of een vlak waarmee je veel stukken tegelijk aan- of uitzet */
    function toonHoeken() {
      randen.setLatLngs(tekent ?? []); hoeken.clearLayers();
      tekent?.forEach((p, i) => L.marker(p, { draggable: true, keyboard: false, zIndexOffset: 2000, icon: L.divIcon({ className: 'pinwrap', html: `<span class="hoek ${i ? '' : 'eerste'}"></span>`, iconSize: [0, 0] }) }).on('drag', e => { const q = e.target.getLatLng(); tekent[i] = [q.lat, q.lng]; randen.setLatLngs(tekent); }).addTo(hoeken));
    }
    function tekenen(aan, soort = null) { tekent = aan ? [] : null; lasso = aan ? soort : null; map.doubleClickZoom[aan ? 'disable' : 'enable'](); el.classList.toggle('tekent', aan); toonHoeken(); kleur(); toon(); }
    function vlakKlaar() {
      if (lasso) { const ring = tekent, l = laag.lijst().filter(q => binnenRing(ring, [q.lat, q.lng])), aan = lasso === 'aan'; for (const q of l) { aan ? st.uit.delete(q.k) : st.uit.add(q.k); laag.zet(q); } st.anders ||= l.length > 0; tekenen(false); tel(); return toast(l.length ? `${veelStuks(l.length)} ${aan ? 'aangezet' : 'uitgezet'}` : 'Hier liggen geen wegen'); }
      const q = tekent.map(([a, b]) => [b, a]), vorm = vlakkenUit({ type: 'Polygon', coordinates: [[...q, q[0]]] }); if (!vorm) return toast('Dit vlak is te klein'); const n = 1 + st.delen.filter(d => !d.code).length; tekenen(false); erbij([{ naam: `Eigen vlak ${n}`, code: '', vorm }]);
    }
    const klikker = e => {
      if (!tekent || e.target.closest('.leaflet-control')) return; e.stopPropagation(); e.preventDefault(); const h = e.target.closest('.leaflet-marker-icon')?.querySelector('.hoek'); if (h) { if (h.classList.contains('eerste') && tekent.length > 2) vlakKlaar(); return; }
      if (map.dragging.moved()) return; const p = map.mouseEventToLatLng(e); tekent.push([p.lat, p.lng]); toonHoeken(); toon();
    }; map.getContainer().addEventListener('click', klikker, true); map.on('moveend', grenzen);

    /* paneel */
    const stand = () => grensFout ? navigator.onLine ? 'De grenzen laden nu niet. Zoeken op naam of zelf tekenen kan wel.' : 'Hiervoor heb je internet nodig.' : map.getZoom() < LAAG[laagSoort][2] ? `Zoom in om ${laagSoort === 'gemeente' ? 'gemeentes' : LAAG[laagSoort][1].toLowerCase()} aan te klikken.` : grensLaadt ? 'Grenzen laden…' : `${tik()} op de kaart om ${laagSoort === 'gemeente' ? 'een gemeente' : `een ${laagSoort}`} te kiezen.`;
    const tekenVak = () => html`<header><h2>${lasso ? `Veel stukken ${lasso === 'aan' ? 'aanzetten' : 'uitzetten'}` : 'Gebied tekenen'}</h2></header><p role="status">${tekent.length < 3 ? `${tik()} op de kaart om de hoeken te zetten. ${tekent.length ? `Nog ${3 - tekent.length}.` : 'Minstens 3.'}` : `${tekent.length} hoeken. Zet er meer bij, of versleep een hoek.`}</p><div class="acts"><button type="button" class="btn" data-v="vlakklaar" ${tekent.length < 3 && 'disabled'}>${icon('check', 18)}Klaar</button>${tekent.length > 0 && html`<button type="button" class="btn quiet" data-v="hoekterug">Hoek terug</button>`}<button type="button" class="btn quiet" data-v="tekenstop">Stop</button></div>`;
    const totaal = () => laadt ? html`<p class="vsom" role="status"><b>Wegen zoeken…</b><small>${Math.round(klaarVak / Math.max(1, wilVak) * 100)}%, ${veelStuks(laag.lijst().length)} gevonden</small><em class="vbalk"><i style="width:${klaarVak / Math.max(1, wilVak) * 100}%"></i></em></p>` : som ? html`<p class="vsom" role="status"><b>${km(som.veeg)} vegen<i>, </i><span>ongeveer ${tijd(som.min)}</span></b><small>${veelStuks(som.n)}, ${nl(Math.round(som.m2 / 10) * 10)} m²${som.n > MAX_STUKKEN ? '. Dat is te veel voor één route' : ''}</small></p>` : html`<p class="vsom" role="status"><b>Nog geen wegen gekozen</b></p>`;
    const deelGebied = () => { const eigen = (x.S.gebieden ?? []).filter(g => !g.delen.every(d => st.delen.some(y => y.vorm === d.vorm))); return html`${st.delen.length > 0 && html`<ul class="gdelen">${st.delen.slice(0, meer ? 999 : 8).map((d, i) => html`<li style="--k:${st.kleur}">${d.naam}<button type="button" data-v="deelweg" data-i="${i}" aria-label="${d.naam} weghalen">${icon('x', 14)}</button></li>`)}${st.delen.length > 8 && !meer && html`<li><button type="button" class="link" data-v="meer">en ${st.delen.length - 8} meer</button></li>`}</ul>`}${eigen.length > 0 && html`<div class="veigen"><small>Of neem een van jullie gebieden</small><div>${eigen.slice(0, 8).map(g => html`<button type="button" data-v="eigen" data-id="${g.id}"><i class="gkleur" style="background:${g.kleur}"></i>${g.naam}</button>`)}</div></div>`}`; };
    const deelWegen = () => { const per = aantal(), n = laag.lijst(), uitN = n.filter(q => st.uit.has(q.k)).length; return html`<p>${x.tel() ? 'Tik op de kaart om een straat uit te zetten.' : 'Kies welke wegen je wilt vegen. Klik op de kaart om een straat uit of aan te zetten.'}</p><div class="vwegen">${Object.entries(WEGEN).map(([k, w]) => html`<label class="laagrij"><i class="vkl" style="background:${w.kleur}"></i><span>${w.naam}<small>${st.soorten.has(k) ? per[k] ? `${per[k].n === per[k].alle ? '' : `${nl(per[k].n)} van `}${veelStuks(per[k].alle)}, ${km(per[k].m)}` : laadt ? 'Zoeken…' : 'Niet in dit gebied' : w.uitleg}</small></span><input type="checkbox" role="switch" data-soort="${k}" ${st.soorten.has(k) && 'checked'}></label>`)}</div>
      ${n.length > 0 && html`<div class="vtools"><button type="button" class="btn quiet small" data-v="lasso" data-w="uit">${icon('gebied', 18)}Vlak uitzetten</button><button type="button" class="btn quiet small" data-v="lasso" data-w="aan">${icon('gebied', 18)}Vlak aanzetten</button>${uitN > 0 && html`<button type="button" class="btn quiet small" data-v="allesaan">Alles aan (${nl(uitN)} uit)</button>`}</div>`}${fout && html`<p role="alert" class="vfout">${fout} ${/laadt|internet/.test(fout) && html`<button type="button" class="link" data-v="opnieuw">Probeer opnieuw</button>`}</p>`}`; };
    const mens = () => html`<option value="">Nog niemand</option>${wieLijst(x, team, st.voor)}${st.voor && !team.some(u => String(u.id) === String(st.voor)) && html`<option value="${st.voor}" selected>${r?.voor_naam ?? 'Collega'}</option>`}`;
    const machineNaam = () => Object.entries(MACHINES).find(([, [, b, s]]) => b === st.machine.breed && s === st.machine.kmu)?.[0] ?? '';
    const deelRoute = () => html`<label class="gveld">Naam<input id="vnaam" maxlength="80" value="${st.naam}" placeholder="Bijvoorbeeld Centrum maandag" autocomplete="off"></label>
      <label class="gveld">Wie gaat dit vegen?<select id="vvoor">${mens()}</select></label>
      <div class="twee"><label class="gveld">Eerste keer<input type="date" id="vdag" value="${st.dag}"></label><label class="gveld">Hoe vaak?<select id="velke">${HERHAAL.map(([n, t]) => html`<option value="${n}" ${n === st.elke && 'selected'}>${t}</option>`)}</select></label></div>
      <label class="gveld">Waarmee?<select id="vmach">${Object.entries(MACHINES).map(([k, [t]]) => html`<option value="${k}" ${machineNaam() === k && 'selected'}>${t}</option>`)}<option value="" ${!machineNaam() && 'selected'}>Zelf invullen</option></select></label>
      <div class="twee"><label class="gveld">Veegbreedte (m)<input id="vbreed" inputmode="decimal" value="${nl(st.machine.breed, st.machine.breed % 1 ? 1 : 0)}"></label><label class="gveld">Snelheid (km/u)<input id="vkmu" inputmode="decimal" value="${nl(st.machine.kmu, st.machine.kmu % 1 ? 1 : 0)}"></label></div>
      <fieldset class="vhoe"><legend>Wat veeg je van een rijbaan?</legend><div class="seg">${[['goot', 'Alleen de goten'], ['vlak', 'Hele breedte']].map(([k, t]) => html`<button type="button" data-v="hoe" data-w="${k}" aria-pressed="${st.machine.hoe === k}">${t}</button>`)}</div></fieldset>
      <label class="gveld">Notitie voor de chauffeur<textarea id="vnotitie" maxlength="300" rows="2" placeholder="Bijvoorbeeld: markt op vrijdag, dan niet">${st.notitie}</textarea></label><div class="gkleuren" role="group" aria-label="Kleur">${KLEUREN.map((k, i) => html`<button type="button" data-v="kleur" data-w="${k}" style="background:${k}" aria-pressed="${k === st.kleur}" aria-label="Kleur ${i + 1}">${icon('check', 18)}</button>`)}</div>`;
    /** Het geraamte blijft staan; alleen wat verandert wordt opnieuw getekend, zodat je niet uit een invulveld valt. */
    function toon() {
      if (!vak?.isConnected || !nog()) return; const s = tekent ? 'teken' : 'form'; vak.dataset.stand = s; el.classList.toggle('klapin', !open && s === 'form'); if (s === 'teken') { vak.dataset.voor = ''; return renew(vak, tekenVak()); }
      if (vak.dataset.voor !== st.stap) {
        vak.dataset.voor = st.stap; vak.shown = null; const i = STAPPEN.findIndex(([k]) => k === st.stap);
        put(vak, html`${kopje(st.id ? 'Veegroute aanpassen' : 'Nieuwe veegroute', true)}<div class="seg vstap" id="glaag">${STAPPEN.map(([k, t], n) => html`<button type="button" data-v="stap" data-w="${k}" aria-pressed="${k === st.stap}">${n + 1}. ${t}</button>`)}</div>
          <div class="grol">${st.stap === 'gebied' ? html`<div class="seg vlaag">${Object.entries(LAAG).map(([k, [, t]]) => html`<button type="button" data-v="laag" data-w="${k}">${t}</button>`)}<button type="button" data-v="teken">${icon('gebied', 18)}Teken</button></div><p id="gstand" role="status"></p><div class="gzoek"><label>${icon('search', 19)}<input id="gnaam" type="search" placeholder="Of typ een wijk of stadsdeel" aria-label="Zoek een wijk, buurt, stadsdeel of gemeente" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search"></label><div id="guit"></div></div>` : ''}<div id="vdeel"></div></div>
          <div class="gvoet vvoet"><div id="vsom"></div><div class="acts">${i < 2 ? html`<button type="button" class="btn" data-v="stap" data-w="${STAPPEN[i + 1][0]}">Volgende</button>` : html`<button type="button" class="btn" data-v="bewaar">Opslaan</button>`}</div></div>`); if (st.stap === 'route') put($('#vdeel', vak), deelRoute());
      }
      if (st.stap === 'gebied') { vak.querySelectorAll('.vlaag [data-w]').forEach(b => b.setAttribute('aria-pressed', b.dataset.w === laagSoort)); $('#gstand', vak).textContent = stand(); renew($('#vdeel', vak), deelGebied()); }
      if (st.stap === 'wegen') renew($('#vdeel', vak), deelWegen()); renew($('#vsom', vak), st.stap === 'gebied' ? st.delen.length ? '' : html`<p>Kies eerst een gebied.</p>` : totaal());
      const b = $('.gvoet .btn', vak); b.disabled = bezig || st.stap === 'gebied' && !st.delen.length || st.stap === 'wegen' && (laadt || !som || som.n > MAX_STUKKEN); vak.querySelectorAll('.vstap [data-w]').forEach(k => { k.disabled = k.dataset.w !== 'gebied' && !st.delen.length && !laag.lijst().length; });
    }
    async function naar(stap) {
      if (stap === st.stap || bezig) return; if (stap === 'route' && st.stap !== 'route' && st.anders && (laadt || !som)) return toast(laadt ? 'Even wachten, de wegen laden nog' : 'Kies eerst welke wegen je wilt vegen');
      const van = st.stap; st.stap = stap; open = true; kleur(); toon(); if (stap === 'gebied') { if (st.delen.length) passend(st.delen.flatMap(d => ringen(d.vorm).flatMap(q => q[0])), 16); grenzen(); }
      if (stap === 'wegen') { if (van === 'gebied' || !vakken) { passend(st.delen.flatMap(d => ringen(d.vorm).flatMap(q => q[0]))); laadWegen(); } }
    }
    async function zoek() {
      clearTimeout(wekker); const q = $('#gnaam', vak)?.value.trim() ?? '', n = ++zoek.nr; if (q.length < 2) { uit = []; const v = $('#guit', vak); return v && put(v, ''); }
      try { const l = await zoekNaam(q, map.getCenter()); if (n !== zoek.nr || !nog()) return; uit = l; const v = $('#guit', vak); if (v) put(v, l.length ? html`<ul>${l.slice(0, 7).map((p, i) => html`<li><button type="button" data-v="kies" data-i="${i}"><b>${p.naam}</b><small>${p.type[0].toUpperCase() + p.type.slice(1)}</small></button></li>`)}</ul>` : html`<p>Niets gevonden. Typ de plaats erbij, of teken het gebied zelf.</p>`); }
      catch { const v = $('#guit', vak); if (n === zoek.nr && v) put(v, html`<p>${navigator.onLine ? 'Zoeken lukt nu niet. Probeer het zo opnieuw.' : 'Zoeken kan alleen met internet.'}</p>`); }
    } zoek.nr = 0;
    async function kies(p) {
      const veld = $('#gnaam', vak); veld.value = ''; veld.blur(); uit = []; zoek.nr++; put($('#guit', vak), html`<p>${p.naam} ophalen…</p>`);
      try { const l = await vlakVan(p); if (!nog()) return; if (!l.length) return toast('De grens van dit gebied is niet gevonden. Teken het zelf'); if (!st.zelfNaam && p.stadsdeel && !st.delen.length) { erbij(l); st.naam = `Vegen ${STADSDEEL[p.stadsdeel]}`; } else erbij(l); passend(st.delen.flatMap(d => ringen(d.vorm).flatMap(q => q[0])), 16); }
      catch { toast('De grens laadt nu niet. Probeer het zo opnieuw'); } finally { const v = $('#guit', vak); if (v && !uit.length) put(v, ''); }
    }
    async function bewaar() {
      if (bezig) return; const u = team.find(y => String(y.id) === String(st.voor)), b = { naam: st.naam.trim(), kleur: st.kleur, notitie: st.notitie, dag: st.dag, elke: st.elke, voor: st.voor, voor_naam: u?.name ?? (st.voor ? r?.voor_naam ?? '' : ''), machine: st.machine, project: x.P.id }; if (!b.naam) { $('#vnaam', vak)?.focus(); return toast('Geef de route een naam'); }
      if (st.anders) { const l = opVolgorde(mee()); if (!l.length) return toast('Kies eerst welke wegen je wilt vegen'); b.stukken = pakStukken(l); b.delen = st.delen; if (b.stukken.length > MAX_TEKST) return toast('Deze route is te groot. Kies een kleiner gebied of minder soorten weg'); if (r?.beurt && !gewaarschuwd) { gewaarschuwd = true; return toast(`${r.beurt.by} is al bezig met deze route. Verander je de wegen, dan begint de voortgang opnieuw. Klik nog eens om toch op te slaan`); } }
      bezig = true; toon(); try { const n = await x.api(st.id ? 'PUT' : 'POST', st.id ? '/veegroutes/' + st.id : '/veegroutes', b); schrijf('bor-veegmachine', st.machine); await x.load(); toast(`${b.naam} is opgeslagen${u && String(u.id) !== String(x.S.me.id) && u.name !== r?.voor_naam ? ` voor ${u.name}` : ''}`); terugNaar('#veegroutes-' + (st.id ?? n.id)); } catch (e) { toast(e.message); } finally { bezig = false; toon(); }
    }
    Object.assign(doe, {
      stap: b => naar(b.dataset.w), laag: b => { laagSoort = b.dataset.w; const z = LAAG[laagSoort][2]; if (map.getZoom() < z) map.setZoom(z, { animate: false }); else grenzen(); }, teken: () => tekenen(true), lasso: b => tekenen(true, b.dataset.w), vlakklaar: vlakKlaar, hoekterug: () => { tekent.pop(); toonHoeken(); toon(); }, tekenstop: () => tekenen(false), klap: () => { open = !open; toon(); },
      kies: b => kies(uit[b.dataset.i]), deelweg: b => { st.delen = st.delen.filter((_, i) => i !== +b.dataset.i); gewijzigd(); }, meer: () => { meer = true; toon(); }, eigen: b => { const g = x.S.gebieden.find(y => String(y.id) === b.dataset.id); if (!st.zelfNaam && !st.delen.length) { st.naam = `Vegen ${g.naam}`.slice(0, 80); st.zelfNaam = true; } erbij(g.delen.map(d => ({ ...d, soort: '' }))); passend(st.delen.flatMap(d => ringen(d.vorm).flatMap(q => q[0])), 16); },
      allesaan: () => { st.uit.clear(); st.anders = true; laag.alles(); tel(); }, opnieuw: () => laadWegen(), kleur: b => { st.kleur = b.dataset.w; vak.querySelectorAll('.gkleuren button').forEach(k => k.setAttribute('aria-pressed', k === b)); kleur(); }, hoe: b => { st.machine.hoe = b.dataset.w; b.parentElement.querySelectorAll('button').forEach(k => k.setAttribute('aria-pressed', k === b)); tel(); }, bewaar,
    });
    vak.oninput = e => { const t = e.target, getal = () => Number(t.value.replace(',', '.')); if (t.id === 'gnaam') { clearTimeout(wekker); wekker = setTimeout(zoek, 220); } if (t.id === 'vnaam') { st.naam = t.value; st.zelfNaam = true; } if (t.id === 'vnotitie') st.notitie = t.value; if (t.id === 'vbreed' || t.id === 'vkmu') { const v = getal(); if (v > 0 && v < 30) { st.machine[t.id === 'vbreed' ? 'breed' : 'kmu'] = v; $('#vmach', vak).value = machineNaam(); tel(); } } };
    vak.onchange = e => { const t = e.target; if (t.dataset.soort) { t.checked ? st.soorten.add(t.dataset.soort) : st.soorten.delete(t.dataset.soort); st.anders = true; laadWegen(); } if (t.id === 'vvoor') st.voor = t.value; if (t.id === 'vdag') st.dag = t.value; if (t.id === 'velke') st.elke = +t.value; if (t.id === 'vmach' && t.value) { const [, b, s] = MACHINES[t.value]; Object.assign(st.machine, { breed: b, kmu: s }); $('#vbreed', vak).value = nl(b, b % 1 ? 1 : 0); $('#vkmu', vak).value = nl(s, s % 1 ? 1 : 0); tel(); } };
    vak.onkeydown = async e => { if (e.key !== 'Enter' || e.target.id !== 'gnaam') return; e.preventDefault(); if (!uit.length) await zoek(); if (uit.length) kies(uit[0]); };
    vak.addEventListener('focusin', e => { if (e.target.id === 'gnaam') vak.classList.add('zoekt'); }); vak.addEventListener('focusout', e => { if (e.target.id === 'gnaam') setTimeout(() => { if (document.activeElement?.id !== 'gnaam') vak.classList.remove('zoekt'); }, 250); });
    rijders(x).then(l => { team = l; const v = $('#vvoor', vak); if (nog() && v) put(v, mens()); }).catch(e => toast(e.message));
    toon(); if (r) kaartVan(r).then(k => { if (!nog()) return; st.delen = k.gebied; st.oud = { soorten: new Set(r.soorten), codes: new Set(k.stukken.map(q => q.k)), gezien: new Set(k.stukken.map(q => q.k)) }; for (const q of k.stukken) laag.bij(q); passend(hoekenVan(k.stukken)); kleur(); tel(); }).catch(e => toast(e.message));
    else { if (x.S.devices.length) fit(map, x.S.devices, rand(), 14); if (map.getZoom() < 11) map.setZoom(12, { animate: false }); grenzen(); }
    return { update() {} };
  }

  /* ---------- onderweg ---------- */
  function rijden(id) {
    const r = vind(id); if (!r || !magVegen(x.S.me, r)) { vervang('#veegroutes'); return null; }
    // Hetzelfde volledige scherm als de navigatie, met het paneel onderin.
    el.className = 'v-navigeer'; el.dataset.fase = 'maaien'; document.body.dataset.scherm = 'navigeer'; vak = null; put(el, html`<div id="map"></div><button class="btn nmidden" id="nmidden" data-v="volg" hidden>${icon('target', 20)}Volg mij</button><button class="btn nbeeld" id="nbeeld" data-v="beeld" hidden></button><section class="nonder veegt" id="nonder"></section>`); bouwKaart();
    const nr = ++beurt, onder = $('#nonder'), sleutel = 'bor-veeg-' + r.id, rij = rijder(), meetlat = new ResizeObserver(() => { el.style.setProperty('--laag', onder.offsetHeight + 'px'); mee?.maat(); }); let mee = null; meetlat.observe(onder);
    let kaart = null, v = null, aan = false, plek = null, vorig = null, volg = true, zwak = false, hard = false, fout = '', ik = null, beeld = 0, waker = null, wacht = null, stuurKlok = null, vuil = false, begin = r.beurt?.begin ?? null, lijn = null, wijst = false, doel = -1, laatsteRoute = 0, zoekt = false, spel = null, eind = false, notitie = '', dood = false, bezig = false, tempo = 1, cab = null, cabDoos = null, doelPlek = null, vlag = null, begint = null, pad = null; const zetPad = p => { pad = p; cab?.route(p); };
    const laag = wegenLaag(q => { const schoon = !!v?.klaar.has(q.i); return { k: NOG, schoon }; }, l => { const klaar = l.every(q => v.klaar.has(q.i)); for (const q of l) { klaar ? v.klaar.delete(q.i) : v.klaar.add(q.i); laag.zet(q); } veranderd(); });
    const sec = () => (Date.now() - begin) / 1000, hele = () => v?.spoor ?? [], deel = () => v ? v.klaar.size >= r.n ? 100 : Math.min(99, Math.floor(v.deel() * 100)) : verVan(r);
    const over = () => kaart.stukken.filter(q => !v.klaar.has(q.i));
    const veranderd = () => { vuil = true; begin ??= Date.now(); schrijf(sleutel, { t: Date.now(), versie: r.versie, begin, klaar: pakKlaar(v.klaar, r.n), spoor: pakSpoor(hele()) }); if (doel >= 0 && v.klaar.has(doel)) { doel = -1; kiesDoel(); } toon(); stuurKlok ??= setTimeout(stuur, 20000); };
    /** De stand en het spoor gaan hooguit elke 20 seconden naar de planner; op dit toestel staat hij altijd meteen. */
    async function stuur() { clearTimeout(stuurKlok); stuurKlok = null; if (!vuil || !v || eind === 'weg') return; vuil = false; try { await x.api('POST', `/veegroutes/${r.id}/stand`, { klaar: pakKlaar(v.klaar, r.n), versie: r.versie, begin, start: aan, deel: deel(), spoor: pakSpoor(hele()) }); } catch (e) { vuil = true; if (/aangepast|bestaat niet/.test(e.message)) toast(e.message); } }
    function toon() {
      if (dood) return; if (mee.aan && (cab || eind || !aan && !spel)) { mee.uit(); if (plek && !cab) map.panTo(plek, { animate: false }); } if (!v) return renew(onder, html`<header><div><h2>${r.naam}</h2><p role="status">${fout || 'Wegen laden…'}</p></div><button class="iconbtn" data-v="sluit" aria-label="Sluiten">${icon('x', 24)}</button></header>`);
      const n = v.klaar.size, p = deel(), rest = over(), alles = !rest.length, m = rekenen(rest, r.machine), ver = plek && doel >= 0 ? map.distance(plek, doelPlek) : 0;
      const zin = alles ? 'Alles is schoon' : spel?.zoekt ? 'De rit uitzetten over de weg…' : spel && spel.wat !== 1 ? spel.wat ? 'Omkeren voor de andere kant' : 'Onderweg naar de volgende straat' : spel ? v.nu.kant && v.andere() ? 'Nu de tweede kant, dan is deze straat klaar' : v.nu.kant ? 'Je veegt één kant. De andere kant moet nog' : 'Je veegt nu' : fout || (zwak ? 'Je gps is nu te onnauwkeurig om te meten' : !aan && !spel ? n || p ? 'Gepauzeerd' : 'Druk op start en ga vegen' : hard ? 'Te snel om te vegen, dit telt niet mee' : v.nu.u ? v.nu.kant ? v.andere() ? 'Deze straat is hier aan allebei de kanten schoon' : 'Je veegt één kant. De andere kant moet nog' : 'Je veegt nu' : plek && v.bij(plek) ? 'Je rijdt over je route' : 'Rijd naar een grijze weg');
      if (eind) return renew(onder, html`<header><div><h2>Route afronden</h2><p>${alles ? 'Alles is schoon.' : `${p}% is schoon. De rest blijft liggen tot de volgende keer.`}</p></div></header><label class="gveld">Wil je iets doorgeven?<textarea id="vklaar" rows="2" maxlength="300" placeholder="Bijvoorbeeld: Dorpsstraat was afgesloten">${notitie}</textarea></label><div class="nacts"><button class="btn" data-v="afronden" ${bezig && 'disabled'}>${icon('check', 19)}Afronden</button><button class="btn quiet" data-v="nogniet">Terug</button></div>`);
      renew(onder, html`<header><div><h2>${r.naam}</h2><p role="status">${zin}</p></div><button class="iconbtn" data-v="sluit" aria-label="Vegen sluiten">${icon('x', 24)}</button></header>
        <div class="maaimeter ${alles && 'klaar'}"><strong>${p}%</strong><div><div class="maaibalk vheel" role="progressbar" aria-label="Geveegd" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100"><i style="width:${p}%"></i></div><small>${alles ? veelStuks(r.n) : `Nog ${veelStuks(rest.length)}, ${km(m.veeg)}, ongeveer ${tijd(m.min)}`}</small></div></div>
        ${!aan && !spel && !p && html`<p class="note">Begin bij de vlag en rijd over de grijze wegen. Elke straat heeft twee kanten. De kant die je veegt wordt groen, en de straat is klaar als allebei de kanten groen zijn. Rijd je te snel, dan telt het niet.</p><p class="note">Tijdens het vegen ziet kantoor waar je rijdt. Op pauze niet.</p>`}${r.notitie && !aan && !spel && html`<p class="vnote">${icon('info', 18)}${r.notitie}</p>`}
        ${wijst && doel >= 0 && !alles && html`<p class="vnaar">${icon('nav', 18)}${WEGEN[kaart.stukken[doel].s].naam}${ver > 15 ? ` op ${km(Math.max(10, ver))}` : ', je bent er'}</p>`}
        <div class="nacts">${alles ? html`<button class="btn" data-v="eind">${icon('check', 19)}Afronden</button>` : spel ? '' : html`<button class="btn ${aan && 'quiet'}" data-v="wissel">${aan ? 'Pauze' : p || n ? 'Verder vegen' : 'Start met vegen'}</button>${(aan || plek) && html`<button class="btn quiet" data-v="wijs" aria-pressed="${wijst}">${wijst ? 'Wijzer uit' : html`${icon('nav', 19)}Wijs de weg`}</button>`}${(n > 0 || p > 0) && html`<button class="btn quiet" data-v="eind">Afronden</button>`}`}${x.PRE && !alles && html`<button class="btn quiet" data-v="speel">${spel ? 'Stop het voorbeeld' : 'Voorbeeld afspelen'}</button>${spel && html`<button class="btn quiet" data-v="tempo" aria-label="Snelheid van het voorbeeld">${TEMPO[cab ? 1 : 0][tempo]}× tempo</button>`}`}</div>`);
      $('#nmidden').hidden = volg || !aan && !spel || !!cab; const k = $('#nbeeld'); k.hidden = eind || !laag.lijnen().length || !(kan ??= kan3d()); renew(k, cab ? html`${icon('map', 20)}Kaart` : html`${icon('eye', 20)}3D-beeld`); cab?.veeg(spel ? spel.wat === 1 : aan); kantjes(); zetVlag();
    }
    /** Boven het 3D-beeld: hoe het met de linker- en de rechterkant staat, zoals jij ze ziet. Je rijdt rechts, dus de kant waar je veegt is rechts. */
    function kantjes() {
      const k = cabDoos?.querySelector('.ckant'); if (!k) return; const op = v.nu.u && (aan || spel), ander = op && v.nu.kant && v.andere();
      renew(k, spel && (spel.wat !== 1 || !op) ? html`<p>${spel.zoekt ? 'De rit uitzetten…' : spel.wat === 2 ? 'Omkeren voor de andere kant' : spel.wat ? 'Je veegt nu' : 'Onderweg naar de volgende straat'}</p>` : !op ? hard && aan ? html`<p class="hard">Te snel, dit telt niet</p>` : html`<p>${aan || spel ? 'Rijd naar een blauwe weg' : 'Druk op start en ga vegen'}</p>` : !v.nu.kant ? html`<p class="nu">${icon('veeg', 19)}Je veegt de hele breedte</p>` : html`<p class="${ander ? 'goed' : ''}"><b>Links</b>${ander ? html`${icon('check', 17)}Schoon` : 'Moet nog'}</p><p class="nu"><b>Rechts</b>${icon('veeg', 17)}Veeg je nu</p>`);
    }
    async function wisselBeeld(wil = !cabDoos) {
      cab?.weg(); cabDoos?.remove(); cab = cabDoos = null; if (wil) {
        const begin = plek ?? laag.lijnen().find(o => o.q.some(q => !v.klaar.has(q.i)))?.lijn[0] ?? [r.lat, r.lng]; cabDoos = document.createElement('div'); cabDoos.className = 'cabine'; cabDoos.innerHTML = '<div class="ckant" role="status"></div><button type="button" class="czicht" data-v="zicht" aria-label="Kijk van boven of van dichtbij">' + icon('eye', 22) + '</button><p class="claadt" role="status">De straat wordt gebouwd…</p><p class="cuitleg"><i></i>Nog vegen<i class="schoon"></i>Schoon</p><small>Kadaster, PDOK (CC BY 4.0)</small>'; $('#map').after(cabDoos);
        const dit = cabDoos; try { const { cabine } = await import('./cabine.js'); if (dood || cabDoos !== dit) return; cab = cabine(cabDoos, { dichtbij: lees('bor-veegzicht') === true, lijnen: laag.lijnen(), begin, rustig: matchMedia('(prefers-reduced-motion:reduce)').matches }); } catch (e) { console.warn(e); } if (!cab) { cabDoos.remove(); cabDoos = null; kan = false; toast('Dit toestel kan het 3D-beeld niet laten zien'); } else { cab.kanten(v); cab.plek(begin, null); cab.route(pad); }
      } else if (plek) map.panTo(plek, { animate: false }); schrijf('bor-veegbeeld', !!cab); toon();
    }
    /** Waar je het best kunt beginnen: het dichtstbijzijnde begin van een straat die nog moet. Geeft { p: [lat, lng], q }. */
    function startpunt(van) {
      let d = Infinity, uit = null; const af = (a, b) => Math.hypot((a[1] - b[1]) * .62, a[0] - b[0]);
      for (const o of laag.lijnen()) { const nog = o.q.filter(q => !v.klaar.has(q.i)); if (!nog.length) continue; for (const p of [o.lijn[0], o.lijn.at(-1)]) { const e = af(p, van); if (e < d) { d = e; uit = { p, nog }; } } }
      return uit && { p: uit.p, q: uit.nog.reduce((a, b) => af([b.lat, b.lng], uit.p) < af([a.lat, a.lng], uit.p) ? b : a) };
    }
    /** De vlag: bij het begin van de route tot je veegt, en met de wijzer aan bij elke volgende straat. */
    function zetVlag() {
      if (dood || !v || !laag.lijnen().length) return; let p = null, tekst = 'Start'; const fris = !deel() && !v.klaar.size;
      if (wijst && doel >= 0) { p = doelPlek; if (!fris) tekst = 'Hier verder'; } else if (fris && !v.nu.u && !spel) { const van = plek ?? [kaart.stukken[0].lat, kaart.stukken[0].lng]; if (!begint || map.distance(begint.van, van) > 60) begint = { van, p: startpunt(van)?.p }; p = begint.p; }
      if (!p) { vlag?.remove(); vlag = null; return; } if (vlag?.tekst === tekst) { const q = vlag.getLatLng(); if (q.lat !== p[0] || q.lng !== p[1]) vlag.setLatLng(p); return; }
      vlag?.remove(); vlag = L.marker(p, { icon: L.divIcon({ className: 'pinwrap', html: `<span class="vvlag"><svg viewBox="0 0 44 56" width="44" height="56" aria-hidden="true"><ellipse cx="9" cy="52" rx="8" ry="3.200" fill="#0b2d1840"/><path d="M11 7c7-4.500 12 3.500 19 .800 3-1.100 5.500-2 8.500-2-2 4-2.500 6.500-2.500 9.700s1 6 3 9c-4-.400-6.500.800-9.500 1.800-7 2.300-11.500-4.300-18.500-.300z" fill="#14803a" stroke="#fff" stroke-width="2.500" stroke-linejoin="round"/><path d="M9 4v47" stroke="#fff" stroke-width="7.500" stroke-linecap="round"/><path d="M9 4v47" stroke="#0b3d1e" stroke-width="3.800" stroke-linecap="round"/></svg><b>${tekst}</b></span>`, iconSize: [0, 0] }), zIndexOffset: 700, interactive: false, keyboard: false }).addTo(map); vlag.tekst = tekst;
    }
    /** De volgende straat, met de blauwe lijn erheen. */
    function kiesDoel() {
      if (!wijst || !plek || !v) return; if (doel < 0) { const s = startpunt(plek); if (s) { doel = s.q.i; doelPlek = s.p; } } if (doel < 0) return lijnWeg();
      const q = kaart.stukken[doel], ver = map.distance(plek, doelPlek); if (ver < 20 || v.bij(plek)?.q.includes(q)) return lijnWeg(); if (zoekt || Date.now() - laatsteRoute < 9000) return; laatsteRoute = Date.now(); zoekt = true; const d0 = doel;
      zoekRoute(net ??= wegennet(), { lat: plek[0], lng: plek[1] }, { lat: doelPlek[0], lng: doelPlek[1] }, ['f', 'v', 'z'].includes(q.s) ? 'fiets' : 'auto').then(strak).then(t => { if (!dood && doel === d0 && wijst) trek([...t.punten.map(([a, b]) => [b, a]), doelPlek]); }).catch(() => { if (!dood && doel === d0 && wijst) trek([plek, doelPlek]); }).finally(() => { zoekt = false; });
    }
    const lijnWeg = () => { lijn?.remove(); lijn = null; zetPad(null); }, trek = p => { lijnWeg(); zetPad(p); lijn = L.layerGroup().addTo(map); for (const className of ['m-kant', 'm-weg']) fijneLijn(p, { className, interactive: false }).addTo(lijn); };
    function gps(g) {
      if (dood || spel) return; const c = g.coords, p = [c.latitude, c.longitude], t = performance.now(), eerst = !plek; fout = ''; plek = p; zwak = c.accuracy > 15; rij.fix({ s: null, plek: [p[1], p[0]], v: c.speed, koers: c.speed > .5 ? c.heading : null, t }); if (!beeld) beeld = requestAnimationFrame(lus);
      const stap = vorig ? meter([vorig.p[1], vorig.p[0]], [p[1], p[0]]) : 0, tussen = vorig ? (t - vorig.t) / 1000 : 0;
      if (aan && v && !zwak) { if (vorig && stap < .3 && tussen < 8) return toon(); rijdt(p, sec()); vorig = { p, t }; } else if (!aan) vorig = null;
      if (eerst && !aan && kaart) overzien(); kiesDoel(); toon();
    }
    /** Eén plek erbij in het spoor: kleurt de kant waar je rijdt. */
    function rijdt(p, t) { const u = v.punt(p[0], p[1], t); hard = v.nu.hard; if (u.lijnen.size) { laag.kanten(v, [...u.lijnen]); cab?.kanten(v); } kantjes(); for (const i of u.nieuw) laag.zet(kaart.stukken[i]); if (u.nieuw.length) navigator.vibrate?.(60); if (u.bewaard) veranderd(); }
    function lus(t) {
      beeld = 0; if (dood || spel) return; beeld = requestAnimationFrame(lus); const q = rij.stap(t); if (!q) return; const p = [q.plek[1], q.plek[0]]; hier(p, q.koers); if (cab) return cab.plek(p, q.koers); volgen(p, q.koers, t, aan && !hard);
    }
    /** Onderweg kijk je van achter de veegwagen mee over de schuine kaart. Sleep je zelf, dan ligt hij weer plat. */
    mee = achterna(map, el, { plaats: () => { const e = el.getBoundingClientRect(), o = onder.getBoundingClientRect(), W = e.width, H = e.height, laag = x.tel() ? o.top - e.top : H; return [x.tel() ? W / 2 : (o.right - e.left + W) / 2, x.tel() ? Math.max(150, laag - 96) : H * .74, W, H]; }, los: () => { volg = false; toon(); } }); meetlat.observe(el);
    function volgen(p, koers, t, veegt) {
      if (!eind && volg && (aan || spel) && (koers !== null || mee.aan)) return mee.beeld(p, koers, t, veegt); mee.uit();
      if (!aan && !spel || !volg || map._animatingZoom || map.touchZoom?._zooming || map._panAnim?._inProgress) return; const s = map.latLngToContainerPoint(p), [a, b, c, d] = vrij();
      if (s.x < a + (c - a) * .25 || s.x > c - (c - a) * .25 || s.y < b + (d - b) * .25 || s.y > d - (d - b) * .25) map.panBy([s.x - (a + c) / 2, s.y - (b + d) / 2], { duration: .7 });
    }
    function hier(p, koers = null) { if (!ik) ik = L.marker(p, { icon: L.divIcon({ className: 'pinwrap', html: '<span class="nik"></span>', iconSize: [0, 0] }), zIndexOffset: 900, interactive: false }).addTo(map); else ik.setLatLng(p); const e = ik._icon?.firstChild; if (e && !!spel !== e.classList.contains('rijdt')) { e.classList.toggle('rijdt', !!spel); e.innerHTML = spel ? WAGEN : ''; } if (e) { e.classList.toggle('veegt', spel?.wat === 1); e.classList.toggle('wijst', koers !== null); if (koers !== null) e.style.setProperty('--k', koers.toFixed(0) + 'deg'); } }
    const vrij = () => { const k = $('#map').getBoundingClientRect(), o = onder.getBoundingClientRect(); return x.tel() ? [0, 40, k.width, o.top - k.top] : [o.right - k.left, 90, k.width - 70, k.height]; };
    function overzien() { const b = L.latLngBounds(hoekenVan(kaart.stukken)), [a, y, c, d] = vrij(), s = map.getSize(); if (plek && map.distance(plek, b.getCenter()) < 3000) b.extend(plek); map.fitBounds(b, { paddingTopLeft: [a + 24, y + 24], paddingBottomRight: [s.x - c + 24, s.y - d + 24], maxZoom: 18, animate: false }); }
    const wakker = async () => { if (aan && document.visibilityState === 'visible') waker = await navigator.wakeLock?.request('screen').catch(() => null); else if (document.visibilityState !== 'visible') stuur(); };
    document.addEventListener('visibilitychange', wakker); map.on('dragstart', () => { if (aan || spel) { volg = false; toon(); } });
    if (navigator.geolocation) wacht = navigator.geolocation.watchPosition(gps, e => { if (plek && e.code !== 1) return; fout = e.code === 1 ? 'MijnBOR mag je locatie niet gebruiken. Zet locatie aan in je browser, of tik zelf aan wat schoon is.' : 'Je locatie is niet gevonden. Je kunt ook zelf aantikken wat schoon is.'; toon(); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }); else fout = 'Dit apparaat kan je locatie niet bepalen. Tik zelf aan wat schoon is.';
    map.on('unload', () => { dood = true; cab?.weg(); cab = null; stuur(); cancelAnimationFrame(spel?.beeld); cancelAnimationFrame(beeld); meetlat.disconnect(); if (wacht !== null) navigator.geolocation.clearWatch(wacht); waker?.release?.(); document.removeEventListener('visibilitychange', wakker); });
    kaartVan(r).then(k => {
      if (dood || nr !== beurt) return; kaart = k; k.stukken.forEach((q, i) => { q.i = i; }); const heb = leesKlaar(r.beurt?.klaar, r.n), hierOp = lees(sleutel); if (hierOp?.versie === r.versie && Date.now() - hierOp.t < 7 * 864e5 && hierOp.begin > (r.laatst ?? 0)) { for (const i of leesKlaar(hierOp.klaar, r.n)) if (!r.beurt || hierOp.begin === r.beurt.begin) heb.add(i); begin = begin ?? hierOp.begin; }
      // Eerst de lijnen, dan pas het spoor: dat telt per kant van een straat.
      laag.klaarMet = async lijnen => {
        if (v || dood) return; let s = hierOp && hierOp.begin === begin ? leesSpoor(hierOp.spoor) : []; if (r.beurt) { const d = await x.api('GET', `/veegroutes/${r.id}/spoor`).catch(() => null); if (dood) return; const l = d?.spoor ? leesSpoor(d.spoor) : []; if ((l.at(-1)?.[2] ?? 0) > (s.at(-1)?.[2] ?? 0)) s = l; }
        const w = volger(lijnen, r.machine, heb); w.speel(s); v = w; laag.kanten(v); laag.alles(); toon(); if (!aan) overzien(); if (lees('bor-veegbeeld') && (kan ??= kan3d())) wisselBeeld(true);
      };
      for (const q of k.stukken) laag.bij(q); toon(); overzien();
    }).catch(e => { fout = navigator.onLine ? e.message : 'Hiervoor heb je internet nodig'; toon(); });
    Object.assign(doe, {
      sluit: () => sluitNaar('#veegroutes-' + r.id), volg: () => { volg = true; if (plek) map.panTo(plek); toon(); },
      wissel: () => { aan = !aan; vorig = null; v.los(); volg = true; if (aan) { begin ??= Date.now(); vuil = true; stuur(); wakker(); if (plek) map.setView(plek, Math.max(18, map.getZoom()), { animate: false }); } else { waker?.release?.(); waker = null; stuur(); } toon(); },
      beeld: () => wisselBeeld(),
      zicht: () => { if (cab) schrijf('bor-veegzicht', cab.zicht() || null); },
      wijs: () => { wijst = !wijst; if (!wijst) { doel = -1; lijnWeg(); } else { laatsteRoute = 0; kiesDoel(); } toon(); },
      eind: () => { eind = true; toon(); }, nogniet: () => { notitie = $('#vklaar').value; eind = false; toon(); },
      afronden: async () => { notitie = $('#vklaar').value; bezig = true; clearTimeout(stuurKlok); vuil = false; try { const n = await x.api('POST', `/veegroutes/${r.id}/klaar`, { klaar: pakKlaar(v.klaar, r.n), versie: r.versie, begin, meters: Math.round(r.meters * deel() / 100), deel: deel(), spoor: pakSpoor(hele()), notitie }); eind = 'weg'; schrijf(sleutel, null); await x.load().catch(() => {}); toast(n.later ? 'Je hebt geen internet. We versturen het zodra dat weer kan' : 'Goed gedaan, de route is afgerond'); terugNaar('#veegroutes'); } catch (e) { bezig = false; toast(e.message); toon(); } },
      tempo: () => { tempo = (tempo + 1) % 3; toon(); },
      speel: async () => {
        if (spel) { cancelAnimationFrame(spel.beeld); spel = null; zetPad(null); v.los(); hier(plek); return toon(); } if (aan) doe.wissel();
        // Eén doorlopende rit over de echte wegen, vanaf waar de wagen staat. De kleuren komen uit dezelfde berekening als bij een echte chauffeur.
        const s0 = spel = { beeld: 0, wat: 0, zoekt: true }; begin ??= Date.now(); volg = true; cancelAnimationFrame(beeld); beeld = 0; toon(); net ??= wegennet(); const s = v.spoor, van = s.at(-1) ?? begint?.p ?? startpunt(plek ?? [r.lat, r.lng])?.p, { gebiedVan, plat, veegrit } = await import('./shared/veegrit.js'); let grond = null;
        try { const { bgtVakken, rijvlak } = await import('./rijvlak.js'), L_ = laag.lijnen(), { xy } = plat(L_[0].lijn[0]), d = gebiedVan(L_), l = await Promise.race([bgtVakken(xy).haal(d), new Promise((_, n) => setTimeout(n, 12000))]); if (l.length) grond = rijvlak([...xy(d[0], d[1]), ...xy(d[2], d[3])], l, kaart.stukken.map(q => q.ringen.map(r => r.map(p => xy(...p))))); } catch { /* zonder deze kaart volgt hij alleen de lijnen */ } if (spel !== s0 || dood) return; s0.zoekt = false;
        const { punten: P } = veegrit(laag.lijnen(), [...net.wegen.values()], r.machine, v, van.slice(0, 2), s.at(-2)?.slice(0, 2), grond), t0 = Math.max(sec(), (s.at(-1)?.[2] ?? 0) + 2); if (!P.length) { spel = null; return toon(); } v.los(); let i = 0, t = 0, vorige = 0;
        plek = P[0].slice(0, 2); if (!cab) map.setView(plek, Math.max(18, map.getZoom()), { animate: false }); else cab.plek(plek, null, 0);
        const stap = nu => {
          if (dood || spel !== s0) return; s0.beeld = requestAnimationFrame(stap); const dt = Math.min(.1, (nu - (vorige || nu)) / 1000); vorige = nu; t += dt * TEMPO[cab ? 1 : 0][tempo];
          while (i < P.length - 1 && P[i + 1][2] <= t) { i++; rijdt(P[i], t0 + P[i][2]); if (spel !== s0) return; }
          if (i >= P.length - 1) { for (const q of over()) { v.klaar.add(q.i); laag.zet(q); } spel = null; zetPad(null); v.los(); hier(plek); veranderd(); return toon(); } // een hoekje bij een kruising dat net buiten het spoor viel
          const a = P[i], b = P[i + 1], f = Math.max(0, Math.min(1, (t - a[2]) / (b[2] - a[2] || 1))), c = P[Math.max(0, i - 1)], d = P[Math.min(P.length - 1, i + 2)]; plek = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; const koers = richting([c[1], c[0]], [d[1], d[0]]); if (b[3] !== s0.wat || b[3] !== 1 && !pad) { s0.wat = b[3]; if (b[3] === 1) zetPad(null); else { let j = i + 1; while (j < P.length - 1 && P[j][3] !== 1) j++; zetPad(P.slice(i, j + 1)); } for (const q of v.bijna()) { v.klaar.add(q); laag.zet(kaart.stukken[q]); } toon(); }
          hier(plek, koers); if (cab) cab.plek(plek, koers, b[3] === 1 ? 5 : 0); else volgen(plek, koers, nu, b[3] === 1);
        }; s0.beeld = requestAnimationFrame(stap); toon();
      },
    });
    toon(); return { update() {}, resize() { if (mee.aan) mee.maat(); else if (kaart && !aan) overzien(); } };
  }

  /* ---------- het scherm ---------- */
  let doe = {};
  function scherm(v, id, sub) {
    el = v; st = null; delete el.dataset.fase; const terug = () => terugNaar(id && sub ? '#veegroutes-' + id : '#veegroutes'); doe = { open: b => { location.hash = 'veegroutes-' + b.dataset.id; }, terug, klap: () => { dicht = !dicht; el.classList.toggle('klapin', dicht); } }; dicht = false; el.classList.remove('klapin', 'tekent');
    el.onclick = e => { const b = map && e.target.closest('[data-v]'); if (b && el.contains(b) && !b.dataset.act && doe[b.dataset.v]) Promise.resolve(doe[b.dataset.v](b)).catch(f => toast(f.message)); };
    if (sub === 'rijden') return rijden(id);
    put(el, html`<div id="map"></div><section class="gpaneel vpaneel" id="gpaneel" aria-label="Veegroutes"></section>`); vak = $('#gpaneel', el); bouwKaart(); vak.dataset.stand = id ? 'kijk' : 'lijst'; return id === 'nieuw' ? maak() : id && sub === 'aanpassen' ? maak(id) : id ? bekijk(id) : overzicht();
  }
  /** Mijn veegroutes van nu, voor op het beginscherm en bij de rondes. */
  function kort() {
    const l = (x.S.veegroutes ?? []).filter(r => mijn(r) && ['bezig', 'telaat', 'vandaag'].includes(standVan(r).s)); if (!l.length || x.S.me.hulp) return '';
    return html`<ul class="ritten">${l.map(r => html`<li><div><b>${r.naam}</b><small>${wanneer(r)}, ${km(r.meters)} vegen</small>${r.beurt && html`<span class="meter"><i style="width:${verVan(r)}%"></i></span>`}</div><a class="btn small" href="#veegroutes-${r.id}${magVegen(x.S.me, r) ? '-rijden' : ''}">${r.beurt ? 'Verder' : 'Start'}</a></li>`)}</ul>`;
  }
  return { scherm, kort };
}
