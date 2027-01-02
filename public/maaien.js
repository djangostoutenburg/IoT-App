// Maaien: geen route naar het grasveld, maar bijhouden waar je hebt gemaaid. Boven de 80% krijgt het veld een andere kleur en staat het als gemaaid genoteerd.
import { BREEDTES, GENOEG, afstandTot, banen, maaibaar, maaivakken, veld } from './shared/maaien.js';
import { soortNaam, soortVan } from './shared/kenmerk.js';
import { leesVorm } from './shared/vorm.js';
import { baan as rijbaan, hoogtemeter, rijder } from './shared/rijden.js';
import { meter, opLijn, strak, zoekRoute } from './shared/weg.js';
import { achterna, scherpDoek } from './kantel.js';
import { html, put, renew, $, icon, nl, opDag, toast } from './ui.js';
import { haalVoertuig, voertuig } from './voertuig.js';
import { maaiWat } from './shared/voertuig.js';
import { makeMap, vormLaag } from './map.js';
import { soortRij } from './kenmerken.js';

const L = window.L, BEWAAR = 2 * 864e5, HARD = 7, BUUR = 60; // sneller dan 25 km/u is rijden, geen maaien
const lees = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, schrijf = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* dan alleen voor nu */ } };
const m2 = v => nl(Math.round(v), 0);

export function maaischerm(x, { net, pijl, afstand }) {
  let nu = null;
  function scherm(el, id, alleen = null, ronde = [], door = null) {
    haalVoertuig(x.api);
    /** Hoort dit vak bij deze ronde? Een ronde kan voor een paar soorten gras zijn, zoals alleen bloemrijk. */
    const mee_ = v => !alleen || alleen.includes(soortVan(v.d, v.k));
    const klaarNu = new Map(), klaarMet = v => v.stand === 'fris' || klaarNu.has(v.id) || x.doneNow.has(v.d.id), vakId = (d, k) => d.id + '-' + k, velden = new Map(), rij = rijder(), hoogte = hoogtemeter();
    const m = nu = { aan: false, breed: BREEDTES.includes(lees('bor-maaibreed')) ? lees('bor-maaibreed') : 1.5, id: null, plek: null, volg: true, fout: null, dood: false, zwak: false, hand: false, ver: null, weg: null, rust: 0, zeker: 0, kies: lees('bor-maaibreed') === null, begonnen: false };
    put(el, html`<div id="map"></div><section class="nboven" id="nboven" aria-live="polite"></section><button class="btn nmidden" id="nmidden" data-act="mvolg" hidden>${icon('target', 20)}Volg mij</button><div class="nsnel" id="nsnel" hidden><b>0</b>km/u</div><section class="nonder maai" id="nonder"></section>`); el.dataset.fase = 'maaien';
    const map = x.map = makeMap($('#map'), x.S, { zoom: 'topright' }); map.createPane('vorm').style.zIndex = 390; map.createPane('maai').style.cssText = 'z-index:391;pointer-events:none';
    const doek = scherpDoek({ pane: 'vorm', tolerance: 5, padding: .3 }), vinken = L.layerGroup().addTo(map); let ik = null, waker = null, beeld = 0, vorig = null, bewaard = 0;
    const lijn = o => L.polyline([], { renderer: doek, interactive: false, smoothFactor: 0, lineCap: 'round', ...o }).addTo(map), baan = lijn({ color: '#0b3d1e', weight: 1.6, opacity: .55, dashArray: '5 6' }), heen = lijn({ color: '#1668e8', weight: 4, dashArray: '1 8' }), wegKant = lijn({ color: '#fff', weight: 11 }), wegLijn = lijn({ color: '#1668e8', weight: 7 });
    const meetlat = new ResizeObserver(() => { mee?.maat(); el.style.setProperty('--laag', ($('#nonder')?.offsetHeight ?? 0) + 'px'); }); let mee = null; meetlat.observe($('#nonder'));

    /* ---------- velden ---------- */
    const stijl = v => () => { const k = klaarMet(v), hier = v.id === m.id; if (!mee_(v)) return { color: hier ? '#0b3d1e' : '#7b877f', weight: hier ? 4 : 1.5, fillColor: '#9aa69e', fillOpacity: .18, opacity: .8 }; return { color: hier ? '#0b3d1e' : k ? '#5f8f0e' : '#b86e00', weight: hier ? 4 : 2, fillColor: k ? '#8bc81e' : '#f0a020', fillOpacity: k ? .6 : .35, opacity: 1 }; };
    function teken() {
      const l = x.S.devices.filter(maaibaar), hier = x.byId(id); if (l.length > 300) l.sort((a, b) => Math.hypot(a.lat - hier.lat, a.lng - hier.lng) - Math.hypot(b.lat - hier.lat, b.lng - hier.lng)).splice(300);
      vinken.clearLayers();
      const er = new Set();
      for (const d of l) { const alle = maaivakken(d); for (const q of alle) { const i = vakId(d, q.k); er.add(i); Object.assign(velden.get(i) ?? velden.set(i, { id: i }).get(i), { d, ...q, van: alle.length, naam: alle.length > 1 ? `${d.name}, vak ${q.nr}` : d.name }); } }
      if (!velden.has(m.id) || !er.has(m.id)) { const eigen = [...velden.values()].filter(v => v.d.id === id && er.has(v.id)); m.id = (eigen.find(v => mee_(v) && !klaarMet(v)) ?? eigen.find(mee_) ?? eigen[0])?.id; }
      for (const v of velden.values()) {
        if (!er.has(v.id)) { v.vlak?.remove(); v.laag?.remove(); velden.delete(v.id); continue; }
        ruim(v); const sleutel = '' + mee_(v) + klaarMet(v) + (v.id === m.id);
        if (v.sleutel !== sleutel) { v.sleutel = sleutel; v.vlak?.remove(); v.vlak = vormLaag(v.vorm, stijl(v), { renderer: doek }).addTo(map).on('click', () => { m.hand = true; m.id = v.id; teken(); route(); rit(); toon(); }); }
        if (klaarMet(v)) L.marker(v.vlak.getBounds().getCenter(), { interactive: false, icon: L.divIcon({ className: 'pinwrap', html: String(html`<span class="nbak klaar maaiklaar">${icon('check', 17)}</span>`), iconSize: [0, 0] }) }).addTo(vinken);
      }
    }
    const ver = v => m.plek ? (v.ver ??= afstandTot(v.vorm))(m.plek) : null;
    const beurt = v => ['warn', 'crit'].includes(v.stand ?? v.d.status), eigen = v => v.d.id === id || ronde.includes(v.d.id), over = v => mee_(v) && !klaarMet(v);
    /** Kiest het veld dat het dichtst bij je is en nog gemaaid moet worden: uit deze asset of ronde, of een ander veld waar je vlak naast staat. Is alles hier klaar, dan het volgende grasveld dat aan de beurt is. Tikte je zelf een veld aan, dan blijft dat staan. */
    function dichtbij() {
      const nu_ = velden.get(m.id); if (!m.plek || m.hand || Date.now() < m.rust || m.weg && nu_ && over(nu_)) return; let kan = [];
      for (const v of velden.values()) { if (!over(v)) continue; const a = ver(v).m; if (eigen(v) || a === 0 || beurt(v)) kan.push([a, v, eigen(v) || a < (beurt(v) ? BUUR : 1)]); }
      const hier = kan.filter(k => k[2]); kan = hier.length || !m.aan || ronde.length || !x.can('vrij') ? hier : kan;
      if (!kan.length) return; const [a, v] = kan.reduce((p, q) => q[0] < p[0] ? q : p); if (v === nu_ || nu_ && kan.some(k => k[1] === nu_) && ver(nu_).m < a + 8) return; // niet heen en weer springen tussen twee velden
      m.id = v.id; m.zeker = 0; teken(); return true;
    }
    /** De banen over het gekozen veld, en een stippellijn erheen als je er nog niet bent. */
    function wijs() {
      const v = velden.get(m.id), goed = v && mee_(v) && !klaarMet(v), px = m.breed / (156543.034 * Math.cos((v?.d.lat ?? 52) * Math.PI / 180) / 2 ** map.getZoom()) * (map.schaal ?? 1), k = goed && px > 7 ? `${m.id} ${m.breed}` : '';
      if (k !== m.baan) { m.baan = k; baan.setLatLngs(k ? banen(v.vorm, m.breed) : []); }
      const a = goed && m.aan ? ver(v) : null, w = a && m.weg?.id === v.id && m.weg.r ? m.weg : null, l = w ? [w.plek, ...w.r.punten.slice(w.i + 1)].map(([b, c]) => [c, b]) : []; wegKant.setLatLngs(l); wegLijn.setLatLngs(l);
      const s = w && stap(w), dan = s && w.r.stappen[w.r.stappen.indexOf(s) + 1]; renew($('#nboven'), s ? html`<div class="nbord">${pijl(s)}<div><strong>${afstand(s.op - w.langs)}</strong><p>${s.soort === 'doel' ? `Naar ${v.naam}` : s.tekst}</p></div></div>${dan && dan.op - s.op < 120 && dan.soort !== 'doel' ? html`<div class="ndan">Daarna ${pijl(dan)}${dan.tekst}</div>` : ''}` : '');
      heen.setLatLngs(a && !w && a.m > 4 && a.m < 2000 ? [m.plek, a.punt] : []);
    }
    const stap = w => w.r.stappen.find(s => s.op > w.langs + 4) ?? w.r.stappen.at(-1);
    /** De weg naar het gekozen veld. Dichtbij is dat niet nodig: dan zie je het al liggen. */
    async function route(opnieuw) {
      const v = velden.get(m.id), a = m.aan && m.plek && v && over(v) ? ver(v) : null; if (!a || a.m <= BUUR && !opnieuw) { stopWeg(); return; } if (m.weg?.id === v.id && !opnieuw) return;
      const w = { id: v.id, r: null, langs: 0, i: 0, plek: null, los: 0, t: Date.now() }; if (!opnieuw) stopWeg(); m.weg = opnieuw ? Object.assign(m.weg ?? w, { t: w.t }) : w;
      const r = await zoekRoute(net, { lat: m.plek[0], lng: m.plek[1] }, { lat: a.punt[0], lng: a.punt[1] }, maaiWat(voertuig())).then(strak).catch(() => null); if (m.dood || !m.aan || m.weg?.id !== v.id || m.id !== v.id) return;
      if (!r || r.punten.length < 2) { m.weg.geen = true; return toon(); } // dan blijft de stippellijn staan
      const b = rijbaan(r.punten); m.weg = { ...w, r, op: b.op, plek: r.punten[0] }; rij.route(b); langs(); rit(); toon();
    }
    function stopWeg() { if (!m.weg) return; m.weg = null; rij.route(null); }
    /** De plek op de route, gezocht in de buurt van waar we waren: zo geeft een weg die zichzelf kruist geen sprong. */
    const opWeg = (w, p) => { let j = w.i + 1; while (j < w.op.length - 1 && w.op[j] < w.langs + 400) j++; return opLijn(w.r.punten, p, Math.max(0, w.i - 1), j); };
    /** Waar op de route je nu bent, en of je er al bent. */
    function langs() {
      const w = m.weg, v = velden.get(m.id), a = v && ver(v).m; if (!w) return; if (!v || !over(v) || a < (x.auto ? 1 : 20)) { stopWeg(); return rit(); } if (!w.r) return;
      const p = [m.plek[1], m.plek[0]], o = opWeg(w, p), alles = o.ver > 40 ? opLijn(w.r.punten, p) : o, q = alles.ver < o.ver ? alles : o;
      if (q.ver <= 40) { w.los = 0; w.langs = q.langs; w.i = q.i; w.plek = q.plek; if (w.r.meters - q.langs < (x.auto ? 3 : 15)) { w.er = true; w.r = null; rij.route(null); rit(); } } // aan het eind van de weg: nog een klein stukje, de stippellijn wijst het
      else if (++w.los >= 3 && Date.now() - w.t > 6000) { w.los = 0; route(true); }
    }
    /** Alleen in de demo: daar rijdt een nagedane maaier eerst de route en dan de banen. */
    function rit() {
      if (!x.auto || !m.plek) return; const v = velden.get(m.id), w = m.weg; if (!m.aan || !v || klaarMet(v) || w && !w.r && !w.er && !w.geen) return x.auto.rijd(null);
      x.auto.rijd(w?.r ? w.r.punten : [[m.plek[1], m.plek[0]], ...banen(v.vorm, m.breed, m.plek).flat().map(([a, b]) => [b, a])], w?.r ? 'maaier' : 'maaien');
    }
    /** De vakjes van een veld, met wat er eerder al gemaaid was. Pas maken als het nodig is. */
    function vakjes(v) {
      if (v.veld) return v.veld;
      const g = v.veld = veld(v.vorm), oud = lees('bor-maai-' + v.id); if (oud && Date.now() - oud.t < BEWAAR && !klaarMet(v)) g.laad(oud.v);
      // Fijner dan de vakjes zelf: zo zijn de stroken strak, ook als je er schuin bovenop kijkt.
      const k = v.fijn = Math.max(1, Math.min(7, Math.sqrt(24e5 / (g.b * g.h)))), c = v.doek = Object.assign(document.createElement('canvas'), { width: Math.ceil(g.b * k), height: Math.ceil(g.h * k) }), t = c.getContext('2d'); if (!t) { v.laag = null; return g; }
      const [[z, w], [n, o]] = g.kader; v.op = ([a, b]) => [(b - w) / (o - w) * g.b * k, (n - a) / (n - z) * g.h * k];
      t.beginPath(); for (const d of leesVorm(v.vorm)) if (d.soort === 'V') for (const r of d.ringen) { r.forEach((q, i) => t[i ? 'lineTo' : 'moveTo'](...v.op(q))); t.closePath(); } t.clip('evenodd'); t.lineCap = 'round';
      if (g.deel) { const q = Object.assign(document.createElement('canvas'), { width: g.b, height: g.h }), y = q.getContext('2d'), p = y.createImageData(g.b, g.h); g.vak.forEach((w, i) => w > 1 && p.data.set(TINT[w], i * 4)); y.putImageData(p, 0, 0); t.drawImage(q, 0, 0, g.b * k, g.h * k); q.width = 0; } // wat eerder al gemaaid was
      v.laag = L.svgOverlay(c, g.kader, { pane: 'maai', interactive: false }).addTo(map); return g; // een doek werkt hier net zo goed als een svg
    }
    const TINT = { 2: [104, 170, 20, 235], 3: [139, 200, 30, 235] }; // heen en terug in een andere tint, zoals echte maaibanen
    /** Eén gereden stukje, over de volle maaibreedte. Nooit vooruit: pas als je er geweest bent. */
    const strook = (v, p, q) => { const t = v.doek.getContext('2d'); if (!t || !v.op) return; const [a, b] = v.op(p), [c, d] = v.op(q), heen = Math.abs(d - b) > Math.abs(c - a) ? d < b : c > a; t.strokeStyle = heen ? '#68aa14' : '#8bc81e'; t.lineWidth = m.breed * 1.08 / (v.veld.maat) * v.fijn; t.beginPath(); t.moveTo(a, b); t.lineTo(c, d); t.stroke(); };
    /** Een klaar vak heeft zijn eigen doekje niet meer nodig: een telefoon heeft daar maar weinig ruimte voor. */
    const ruim = v => { if (!v.veld || v.id === m.id || v.bezig || !klaarMet(v)) return; v.laag?.remove(); v.doek.width = 0; v.laag = v.doek = v.veld = null; };
    const hierbij = v => { const b = v.vlak.getBounds(), p = m.plek; return p && p[0] > b.getSouth() - 1e-4 && p[0] < b.getNorth() + 1e-4 && p[1] > b.getWest() - 1.5e-4 && p[1] < b.getEast() + 1.5e-4; };
    const bewaar = () => { for (const v of velden.values()) if (v.vers) { v.vers = false; schrijf('bor-maai-' + v.id, { t: Date.now(), v: v.veld.bewaar() }); } };
    /** Een veld is klaar. Dat zie je meteen en je rijdt door, ook als het opslaan door slecht bereik pas later lukt. */
    function meld(v) {
      if (klaarMet(v)) return; const heel = [...velden.values()].every(q => q.d.id !== v.d.id || q === v || klaarMet(q)); if (v.veld) schrijf('bor-maai-' + v.id, { t: Date.now(), v: v.veld.bewaar() }); v.vers = false;
      klaarNu.set(v.id, Date.now()); stuur(v, heel); navigator.vibrate?.(200); m.hand = false; m.rust = Date.now() + 2900; stopWeg(); teken(); toon(); rit();
      if (m.aan) setTimeout(() => { if (m.dood || !m.aan) return; if (door && ![...velden.values()].some(q => eigen(q) && over(q))) return door(); if (velden.get(m.id) === v && dichtbij()) { route(); rit(); } toon(); }, 3000);
    }
    async function stuur(v, heel, keer = 0) {
      try { await x.visit({ dataset: { id: v.d.id }, ...(v.van > 1 && { vak: v.k, heel, nr: v.nr }) }); schrijf('bor-maai-' + v.id, null); }
      catch (e) { if (!keer) toast(`${v.naam} is nog niet opgeslagen, we blijven het proberen. ${e.message}`); if (keer < 40) return setTimeout(() => stuur(v, heel, keer + 1), 15000); klaarNu.delete(v.id); toast(`${v.naam} is niet opgeslagen. Meld het veld nog een keer af.`); if (!m.dood) { teken(); toon(); } }
    }

    /* ---------- paneel ---------- */
    const midden0 = v => v.vlak.getBounds().getCenter();
    function toon() {
      if (m.dood) return; const v = velden.get(m.id); if (!v) return;
      const g = vakjes(v), onderweg = !!m.weg?.r, zo = m.aan && Date.now() < m.rust, klaar = klaarMet(v), p = Math.floor(g.deel * 100), ver0 = m.plek && !g.binnen(m.plek) ? Math.max(1, ver(v).m) : 0, zover = ver0 > 950 ? `${nl(ver0 / 1000, 1)} km` : `${Math.ceil(ver0 / 5) * 5} meter`, ding = v.van > 1 ? 'vak' : 'veld';
      const rest = [...velden.values()].filter(q => q !== v && mee_(q) && !klaarMet(q) && (q.d.id === v.d.id || (ronde.length ? ronde.includes(q.d.id) : beurt(q)))), van = m.plek ? L.latLng(m.plek) : midden0(v), ver2 = q => midden0(q).distanceTo(van) + (q.d.id === v.d.id ? 0 : 1e6), na = rest.sort((a, b) => ver2(a) - ver2(b))[0], zelf = [...velden.values()].filter(q => q.d.id === v.d.id && mee_(q));
      const zin = m.fout ?? (!mee_(v) ? `${soortNaam(soortVan(v.d, v.k))} hoort niet bij deze ronde` : klaar ? `${v.van > 1 ? 'Dit vak' : 'Dit veld'} is gemaaid, ${opDag(klaarNu.get(v.id) ?? v.ts ?? Date.now())}${zo && na && !door ? `. Je gaat zo door naar ${na.d.id === v.d.id ? `vak ${na.nr}` : na.naam}` : m.aan && !na ? door ? '. Je rijdt zo door' : ronde.length ? '. De ronde is klaar' : '. Al het gras dat aan de beurt was is klaar' : ''}` : m.weg?.r ? m.weg.r.meters - m.weg.langs < 20 ? 'Je bent er bijna' : `Nog ${afstand(m.weg.r.meters - m.weg.langs)} rijden` : m.aan && m.weg && !m.weg.er && !m.weg.geen ? 'De route wordt berekend' : m.zwak ? 'Je gps is nu te onnauwkeurig om te meten' : !m.aan ? p ? 'Gepauzeerd' : ver0 > 5 ? m.hand ? `Dit ${ding} is ${zover} bij je vandaan` : `Dit ${ding} is het dichtst bij je, ${zover}` : 'Druk op start en ga maaien' : m.plek && g.binnen(m.plek) ? m.hard ? 'Je rijdt te hard om te meten' : 'Je maait nu' : ver0 > 5 ? `Rijd naar het ${ding}, nog ${zover}` : 'Rijd het veld op');
      renew($('#nonder'), html`<header><div>${v.van > 1 && html`<small class="nstop">Vak ${v.nr}${alleen ? '' : ` van ${v.van}`}, ${zelf.filter(klaarMet).length}${alleen ? ` van ${zelf.length}` : ''} klaar</small>`}<h2>${v.d.name}</h2><p role="status">${zin}</p>${soortRij(alleen)}</div><button class="iconbtn" data-act="nstop" aria-label="Maaien sluiten">${icon('x', 24)}</button></header>
        ${!onderweg && html`<div class="maaimeter ${klaar && 'klaar'}"><strong>${klaar && !p ? icon('check', 40) : p + '%'}</strong><div><div class="maaibalk" role="progressbar" aria-label="Gemaaid" aria-valuenow="${klaar && !p ? 100 : p}" aria-valuemin="0" aria-valuemax="100"><i style="width:${klaar && !p ? 100 : p}%"></i><b></b></div><small>${klaar ? `${m2(g.m2)} m²` : `${m2(g.m2 * g.deel)} van ${m2(g.m2)} m². Bij 80% is het klaar`}</small></div></div>`}
        ${!klaar && (!m.aan || m.kies && !x.auto && p < 2) && html`<div class="maaibreed"><span id="mbl">Maaibreedte in meters</span><div class="seg" role="group" aria-labelledby="mbl">${BREEDTES.map(b => html`<button type="button" data-act="mbreed" data-v="${b}" aria-pressed="${b === m.breed}">${nl(b, b % 1 ? 1 : 0)}</button>`)}</div></div>`}
        <div class="nacts">${klaar ? na && !zo && html`<button class="btn" data-act="mveld" data-id="${na.id}">Volgende: ${na.d.id === v.d.id ? `vak ${na.nr}` : na.naam}</button>` : html`<button class="btn ${m.aan && 'quiet'}" data-act="maan">${m.aan ? onderweg ? 'Stop navigatie' : 'Pauze' : ver0 > BUUR ? 'Navigeer erheen' : p ? 'Verder maaien' : 'Start met maaien'}</button>${(p > 0 || m.aan) && html`<button class="btn quiet" data-act="mklaar">${Date.now() < m.zeker ? 'Zeker?' : 'Nu al klaar'}</button>`}`}</div>`);
      $('#nmidden').hidden = m.volg || !m.aan; $('#nsnel').hidden = !m.aan; $('#nsnel').classList.toggle('hard', !!m.hard && !onderweg); wijs();
    }

    /* ---------- meten ---------- */
    function gps(g) {
      if (m.dood) return; const c = g.coords, p = [c.latitude, c.longitude], t = performance.now(), eerst = !m.plek; m.fout = null; m.plek = p; m.zwak = c.accuracy > 15;
      rij.fix({ s: m.weg?.r && !m.weg.los ? opWeg(m.weg, [p[1], p[0]]).langs : null, plek: [p[1], p[0]], v: c.speed, koers: c.speed > .5 ? c.heading : null, t }); if (!beeld) beeld = requestAnimationFrame(lus);
      const stap = vorig ? meter([vorig.p[1], vorig.p[0]], [p[1], p[0]]) : 0, sec = vorig ? (t - vorig.t) / 1000 : 0; m.hard = Math.max(Number.isFinite(c.speed) ? c.speed : 0, sec > .5 ? stap / sec : 0) > HARD;
      if (m.aan && !m.zwak) {
        if (vorig && stap < .3 && sec < 8) { if (m.weg) langs(); return toon(); } // stilstaan maait niets
        const uit = vorig && sec < 10 && !m.hard ? vorig.p : null;
        for (const v of velden.values()) {
          if (!hierbij(v)) continue; const q = vakjes(v); if (q.binnen(p) && m.id !== v.id && !klaarMet(v) && !(m.weg?.r && c.speed > 2.5)) { m.id = v.id; m.hand = false; teken(); }
          if (klaarMet(v) || !uit) continue; const n = q.rijd(uit, p, m.breed);
          if (n.length) v.vers = true; strook(v, uit, p);
          if (q.deel >= GENOEG) meld(v);
        }
        vorig = { p, t }; if (t - bewaard > 5000) { bewaard = t; bewaar(); }
      } else vorig = null;
      if (dichtbij() && m.aan) { route(); rit(); } else if (m.aan && !m.weg && over(velden.get(m.id)) && ver(velden.get(m.id)).m > BUUR) { route(); rit(); } if (m.weg) langs(); if (!m.begonnen && c.accuracy < 100) { m.begonnen = true; if (!m.aan && over(velden.get(m.id))) m.wissel(); } if (eerst && !m.aan) begin(); toon();
    }
    function lus(t) {
      beeld = 0; if (m.dood) return; beeld = requestAnimationFrame(lus); const r = rij.stap(t); if (!r) return; const p = [r.plek[1], r.plek[0]]; if (!(t - m.snelT < 400)) { m.snelT = t; $('#nsnel b').textContent = Math.round(r.v * 3.6); }
      if (!ik) ik = L.marker(p, { icon: L.divIcon({ className: 'pinwrap', html: '<span class="nik"></span>', iconSize: [0, 0] }), zIndexOffset: 900, interactive: false }).addTo(map); else ik.setLatLng(p);
      const e = ik._icon?.firstChild; if (e) { e.classList.toggle('wijst', r.koers !== null); if (r.koers !== null) e.style.setProperty('--k', r.koers.toFixed(0) + 'deg'); }
      if (m.aan && m.volg) { // van achter de maaier. Sta je nog stil, dan kijk je naar het veld toe
        let k = r.koers; if (k === null) { const v = velden.get(m.id), a = v && ver(v), b = a?.m > 2 ? a.punt : v && midden0(v), q = Array.isArray(b) ? b : b && [b.lat, b.lng]; k = q ? Math.atan2((q[1] - p[1]) * Math.cos(p[0] * Math.PI / 180), q[0] - p[0]) * 180 / Math.PI : 0; }
        const f = Math.max(.55, Math.min(1.1, m.breed * .34)).toFixed(2); if (f !== m.maat) el.style.setProperty('--maaier', m.maat = f); const weg = !!m.weg?.r, hoog = hoogte(weg ? 'maaiweg' : 'maai', r.v, t); return mee.beeld(p, k, t, !weg, hoog);
      }
      mee.uit(); if (!m.aan || !m.volg || map._animatingZoom || map.touchZoom?._zooming || map._panAnim?._inProgress) return;
      const s = map.latLngToContainerPoint(p), [a, b, c, d] = vrij(); // de kaart schuift pas als je bij de rand komt, zo blijft het beeld rustig
      if (s.x < a + (c - a) * .2 || s.x > c - (c - a) * .2 || s.y < b + (d - b) * .2 || s.y > d - (d - b) * .2) map.panBy([s.x - (a + c) / 2, s.y - (b + d) / 2], { duration: .7 });
    }
    const vrij = () => { const k = $('#map').getBoundingClientRect(), o = $('#nonder').getBoundingClientRect(); return x.tel() ? [0, 40, k.width, o.top - k.top] : [o.right - k.left, 90, k.width - 70, k.height]; };
    /** Het veld in beeld, met jou erbij als je vlakbij bent. */
    function begin() {
      const v = velden.get(m.id); if (!v || mee?.aan) return; const b = L.latLngBounds(v.vlak.getBounds().getSouthWest(), v.vlak.getBounds().getNorthEast()), [a, y, c, d] = vrij(), s = map.getSize(); if (m.plek && map.distance(m.plek, b.getCenter()) < 400) b.extend(m.plek);
      map.fitBounds(b, { paddingTopLeft: [a + 30, y + 30], paddingBottomRight: [s.x - c + 30, s.y - d + 30], maxZoom: 20, animate: false });
    }
    mee = achterna(map, el, { zoom: 20, soort: 'maaier', rustig: .8, scheefst: 180, plaats: () => { const e = el.getBoundingClientRect(), o = $('#nonder').getBoundingClientRect(), W = e.width, H = e.height, laag = x.tel() ? o.top - e.top : H; return [x.tel() ? W / 2 : (o.right - e.left + W) / 2, x.tel() ? Math.max(150, laag - 90) : H * .72, W, H]; }, los: () => { m.volg = false; toon(); } }); meetlat.observe(el); map.on('kantel zoomend', () => wijs());
    const wakker = async () => { if (m.aan && document.visibilityState === 'visible') waker = await navigator.wakeLock?.request('screen').catch(() => null); else if (document.visibilityState !== 'visible') { vorig = null; bewaar(); } };
    document.addEventListener('visibilitychange', wakker);
    map.on('dragstart', () => { if (m.aan) { m.volg = false; toon(); } });
    let wacht = null; if (navigator.geolocation) wacht = navigator.geolocation.watchPosition(gps, e => { if (m.plek && e.code !== 1) return; m.fout = e.code === 1 ? 'MijnBOR mag je locatie niet gebruiken. Sta locatie toe in je browser en open dit scherm opnieuw.' : 'Je locatie is niet gevonden'; toon(); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }); else m.fout = 'Dit apparaat kan je locatie niet bepalen';
    map.on('unload', () => { m.dood = true; x.auto?.rijd(null); bewaar(); cancelAnimationFrame(beeld); meetlat.disconnect(); if (wacht !== null) navigator.geolocation.clearWatch(wacht); waker?.release?.(); document.removeEventListener('visibilitychange', wakker); });
    Object.assign(m, {
      wissel() { m.begonnen = true; m.aan = !m.aan; m.volg = true; vorig = null; if (m.aan) { wakker(); } else { waker?.release?.(); waker = null; bewaar(); mee.uit(); stopWeg(); begin(); } if (m.aan) route(); rit(); toon(); },
      breedte(b) { m.breed = b; m.kies = false; schrijf('bor-maaibreed', b); toon(); if (m.aan) rit(); }, veld(k) { m.hand = true; m.id = k; teken(); if (!m.aan && m.plek) return m.wissel(); route(); toon(); begin(); rit(); }, midden() { m.volg = true; toon(); }, klaar() { const v = velden.get(m.id); if (!v) return; if (Date.now() < m.zeker) { m.zeker = 0; return meld(v); } m.zeker = Date.now() + 4000; toon(); setTimeout(toon, 4050); },
    });
    teken(); toon(); begin();
    return { update() { teken(); toon(); }, resize() { if (!m.aan) begin(); } };
  }
  return { scherm, act: { maan: () => nu.wissel(), mbreed: e => nu.breedte(+e.dataset.v), mveld: e => nu.veld(e.dataset.id), mvolg: () => nu.midden(), mklaar: () => nu.klaar(),
    mstart: e => location.replace('#navigeer-' + e.dataset.id) } };
}
