// Maaien: geen route naar het grasveld, maar bijhouden waar je hebt gemaaid. Boven de 80% krijgt het veld een andere kleur en staat het als gemaaid genoteerd.
import { BREEDTES, GENOEG, maaibaar, maaivakken, veld } from './shared/maaien.js';
import { soortNaam, soortVan } from './shared/kenmerk.js';
import { rijder } from './shared/rijden.js';
import { meter } from './shared/weg.js';
import { html, put, renew, $, icon, nl, opDag, toast } from './ui.js';
import { makeMap, vormLaag } from './map.js';
import { soortRij } from './kenmerken.js';

const L = window.L, BEWAAR = 2 * 864e5, HARD = 7; // sneller dan 25 km/u is rijden, geen maaien
const lees = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, schrijf = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* dan alleen voor nu */ } };
const m2 = v => nl(Math.round(v), 0);

export function maaischerm(x, spreek) {
  let nu = null;
  function scherm(el, id, alleen = null) {
    /** Hoort dit vak bij deze ronde? Een ronde kan voor een paar soorten gras zijn, zoals alleen bloemrijk. */
    const mee = v => !alleen || alleen.includes(soortVan(v.d, v.k));
    const klaarNu = new Map(), klaarMet = v => v.stand === 'fris' || klaarNu.has(v.id) || x.doneNow.has(v.d.id), vakId = (d, k) => d.id + '-' + k, velden = new Map(), rij = rijder();
    const m = nu = { aan: false, breed: BREEDTES.includes(lees('bor-maaibreed')) ? lees('bor-maaibreed') : 1.5, id: null, plek: null, volg: true, fout: null, dood: false, zwak: false };
    put(el, html`<div id="map"></div><button class="btn nmidden" id="nmidden" data-act="mvolg" hidden>${icon('target', 20)}Volg mij</button><section class="nonder maai" id="nonder"></section>`); el.dataset.fase = 'maaien';
    const map = x.map = makeMap($('#map'), x.S, { zoom: 'topright' }); map.createPane('vorm').style.zIndex = 390; map.createPane('maai').style.cssText = 'z-index:391;pointer-events:none';
    const doek = L.canvas({ pane: 'vorm', tolerance: 5, padding: .3 }), vinken = L.layerGroup().addTo(map); let ik = null, waker = null, beeld = 0, vorig = null, bewaard = 0;
    const meetlat = new ResizeObserver(() => el.style.setProperty('--laag', ($('#nonder')?.offsetHeight ?? 0) + 'px')); meetlat.observe($('#nonder'));

    /* ---------- velden ---------- */
    const stijl = v => () => { const k = klaarMet(v), hier = v.id === m.id; if (!mee(v)) return { color: hier ? '#0b3d1e' : '#7b877f', weight: hier ? 4 : 1.5, fillColor: '#9aa69e', fillOpacity: .18, opacity: .8 }; return { color: hier ? '#0b3d1e' : k ? '#5f8f0e' : '#b86e00', weight: hier ? 4 : 2, fillColor: k ? '#8bc81e' : '#f0a020', fillOpacity: k ? .6 : .35, opacity: 1 }; };
    function teken() {
      const l = x.S.devices.filter(maaibaar), hier = x.byId(id); if (l.length > 300) l.sort((a, b) => Math.hypot(a.lat - hier.lat, a.lng - hier.lng) - Math.hypot(b.lat - hier.lat, b.lng - hier.lng)).splice(300);
      vinken.clearLayers();
      const er = new Set();
      for (const d of l) { const alle = maaivakken(d); for (const q of alle) { const i = vakId(d, q.k); er.add(i); Object.assign(velden.get(i) ?? velden.set(i, { id: i }).get(i), { d, ...q, van: alle.length, naam: alle.length > 1 ? `${d.name}, vak ${q.nr}` : d.name }); } }
      if (!velden.has(m.id) || !er.has(m.id)) { const eigen = [...velden.values()].filter(v => v.d.id === id && er.has(v.id)); m.id = (eigen.find(v => mee(v) && !klaarMet(v)) ?? eigen.find(mee) ?? eigen[0])?.id; }
      for (const v of velden.values()) {
        if (!er.has(v.id)) { v.vlak?.remove(); v.laag?.remove(); velden.delete(v.id); continue; }
        const sleutel = '' + mee(v) + klaarMet(v) + (v.id === m.id);
        if (v.sleutel !== sleutel) { v.sleutel = sleutel; v.vlak?.remove(); v.vlak = vormLaag(v.vorm, stijl(v), { renderer: doek }).addTo(map).on('click', () => { m.id = v.id; teken(); toon(); }); }
        if (klaarMet(v)) L.marker(v.vlak.getBounds().getCenter(), { interactive: false, icon: L.divIcon({ className: 'pinwrap', html: String(html`<span class="nbak klaar maaiklaar">${icon('check', 17)}</span>`), iconSize: [0, 0] }) }).addTo(vinken);
      }
    }
    /** De vakjes van een veld, met wat er eerder al gemaaid was. Pas maken als het nodig is. */
    function vakjes(v) {
      if (v.veld) return v.veld;
      const g = v.veld = veld(v.vorm), oud = lees('bor-maai-' + v.id); if (oud && Date.now() - oud.t < BEWAAR && !klaarMet(v)) g.laad(oud.v);
      const c = v.doek = Object.assign(document.createElement('canvas'), { width: g.b, height: g.h }), t = c.getContext('2d'); v.punten = t.createImageData(g.b, g.h);
      for (let i = 0; i < g.vak.length; i++) if (g.vak[i] > 1) kleur(v, i); t.putImageData(v.punten, 0, 0);
      v.laag = L.svgOverlay(c, g.kader, { pane: 'maai', interactive: false }).addTo(map); return g; // een doek werkt hier net zo goed als een svg
    }
    const kleur = (v, i) => v.punten.data.set(v.veld.vak[i] === 2 ? [104, 170, 20, 235] : [139, 200, 30, 235], i * 4); // heen en terug in een andere tint, zoals echte maaibanen
    const hierbij = v => { const b = v.vlak.getBounds(), p = m.plek; return p && p[0] > b.getSouth() - 1e-4 && p[0] < b.getNorth() + 1e-4 && p[1] > b.getWest() - 1.5e-4 && p[1] < b.getEast() + 1.5e-4; };
    const bewaar = () => { for (const v of velden.values()) if (v.vers) { v.vers = false; schrijf('bor-maai-' + v.id, { t: Date.now(), v: v.veld.bewaar() }); } };
    async function meld(v) {
      if (v.bezig || klaarMet(v)) return; v.bezig = true; v.vers = false;
      try { const heel = [...velden.values()].every(q => q.d.id !== v.d.id || q === v || klaarMet(q)); await x.visit({ dataset: { id: v.d.id }, ...(v.van > 1 && { vak: v.k, heel, nr: v.nr }) }); klaarNu.set(v.id, Date.now()); schrijf('bor-maai-' + v.id, null); if (!m.dood) { spreek(heel ? `${v.d.name} is helemaal gemaaid` : `Vak ${v.nr} is gemaaid`); navigator.vibrate?.(200); teken(); toon(); } }
      catch (e) { v.wacht = Date.now() + 15000; v.vers = true; toast(`${v.naam} is nog niet opgeslagen, we proberen het zo weer. ${e.message}`); } finally { v.bezig = false; }
    }

    /* ---------- paneel ---------- */
    const midden0 = v => v.vlak.getBounds().getCenter();
    function toon() {
      if (m.dood) return; const v = velden.get(m.id); if (!v) return;
      const g = vakjes(v), klaar = klaarMet(v), p = Math.floor(g.deel * 100), ver = m.plek && !g.binnen(m.plek) ? meter([m.plek[1], m.plek[0]], [midden0(v).lng, midden0(v).lat]) : 0;
      const rest = [...velden.values()].filter(q => q !== v && mee(q) && !klaarMet(q) && (q.d.id === v.d.id || ['warn', 'crit'].includes(q.stand ?? q.d.status))), van = m.plek ? L.latLng(m.plek) : midden0(v), ver2 = q => midden0(q).distanceTo(van) + (q.d.id === v.d.id ? 0 : 1e6), na = rest.sort((a, b) => ver2(a) - ver2(b))[0], zelf = [...velden.values()].filter(q => q.d.id === v.d.id && mee(q));
      const zin = m.fout ?? (!mee(v) ? `${soortNaam(soortVan(v.d, v.k))} hoort niet bij deze ronde` : klaar ? `${v.van > 1 ? 'Dit vak' : 'Dit veld'} is gemaaid, ${opDag(klaarNu.get(v.id) ?? v.ts ?? Date.now())}` : m.zwak ? 'Je gps is nu te onnauwkeurig om te meten' : !m.aan ? p ? 'Gepauzeerd' : 'Druk op start en ga maaien' : m.plek && g.binnen(m.plek) ? m.hard ? 'Je rijdt te hard om te meten' : 'Je maait nu' : 'Rijd het veld op');
      renew($('#nonder'), html`<header><div>${v.van > 1 && html`<small class="nstop">Vak ${v.nr}${alleen ? '' : ` van ${v.van}`}, ${zelf.filter(klaarMet).length}${alleen ? ` van ${zelf.length}` : ''} klaar</small>`}<h2>${v.d.name}</h2><p role="status">${zin}</p>${soortRij(alleen)}</div><button class="iconbtn" data-act="nstop" aria-label="Maaien sluiten">${icon('x', 24)}</button></header>
        <div class="maaimeter ${klaar && 'klaar'}"><strong>${klaar && !p ? icon('check', 40) : p + '%'}</strong><div><div class="maaibalk" role="progressbar" aria-label="Gemaaid" aria-valuenow="${klaar && !p ? 100 : p}" aria-valuemin="0" aria-valuemax="100"><i style="width:${klaar && !p ? 100 : p}%"></i><b></b></div><small>${klaar ? `${m2(g.m2)} m²` : `${m2(g.m2 * g.deel)} van ${m2(g.m2)} m². Bij 80% is het klaar`}</small></div></div>
        ${!klaar && !m.aan && html`<div class="maaibreed"><span id="mbl">Maaibreedte in meters</span><div class="seg" role="group" aria-labelledby="mbl">${BREEDTES.map(b => html`<button type="button" data-act="mbreed" data-v="${b}" aria-pressed="${b === m.breed}">${nl(b, b % 1 ? 1 : 0)}</button>`)}</div></div>`}
        <div class="nacts">${klaar ? na && html`<button class="btn" data-act="mveld" data-id="${na.id}">Volgende: ${na.d.id === v.d.id ? `vak ${na.nr}` : na.naam}</button>` : html`<button class="btn ${m.aan && 'quiet'}" data-act="maan">${m.aan ? 'Pauze' : p ? 'Verder maaien' : 'Start met maaien'}</button>${(p > 0 || m.aan) && html`<button class="btn quiet" data-act="mklaar" data-sure="Zeker?">Nu al klaar</button>`}`}${!m.aan && !(ver && ver < 60) && (ver || !m.plek) && html`<button class="btn quiet" data-act="mroute" data-id="${v.d.id}">${icon('nav', 19)}Route erheen</button>`}</div>`);
      $('#nmidden').hidden = m.volg || !m.aan;
    }

    /* ---------- meten ---------- */
    function gps(g) {
      if (m.dood) return; const c = g.coords, p = [c.latitude, c.longitude], t = performance.now(), eerst = !m.plek; m.fout = null; m.plek = p; m.zwak = c.accuracy > 15;
      rij.fix({ s: null, plek: [p[1], p[0]], v: c.speed, koers: c.speed > .5 ? c.heading : null, t }); if (!beeld) beeld = requestAnimationFrame(lus);
      const stap = vorig ? meter([vorig.p[1], vorig.p[0]], [p[1], p[0]]) : 0, sec = vorig ? (t - vorig.t) / 1000 : 0; m.hard = Math.max(Number.isFinite(c.speed) ? c.speed : 0, sec > .5 ? stap / sec : 0) > HARD;
      if (m.aan && !m.zwak) {
        if (vorig && stap < .3 && sec < 8) return toon(); // stilstaan maait niets
        const door = vorig && sec < 10 && !m.hard ? vorig.p : null;
        for (const v of velden.values()) {
          if (!hierbij(v)) continue; const q = vakjes(v); if (q.binnen(p) && m.id !== v.id) { m.id = v.id; teken(); }
          if (klaarMet(v) || !door) continue; const n = q.rijd(door, p, m.breed);
          if (n.length) { n.forEach(i => kleur(v, i)); v.doek.getContext('2d').putImageData(v.punten, 0, 0); v.vers = true; }
          if (q.deel >= GENOEG && !(v.wacht > Date.now())) meld(v);
        }
        vorig = { p, t }; if (t - bewaard > 5000) { bewaard = t; bewaar(); }
      } else vorig = null;
      if (eerst && !m.aan) begin(); toon();
    }
    function lus(t) {
      beeld = 0; if (m.dood) return; beeld = requestAnimationFrame(lus); const r = rij.stap(t); if (!r) return; const p = [r.plek[1], r.plek[0]];
      if (!ik) ik = L.marker(p, { icon: L.divIcon({ className: 'pinwrap', html: '<span class="nik"></span>', iconSize: [0, 0] }), zIndexOffset: 900, interactive: false }).addTo(map); else ik.setLatLng(p);
      const e = ik._icon?.firstChild; if (e) { e.classList.toggle('wijst', r.koers !== null); if (r.koers !== null) e.style.setProperty('--k', r.koers.toFixed(0) + 'deg'); }
      if (!m.aan || !m.volg || map._animatingZoom || map.touchZoom?._zooming || map._panAnim?._inProgress) return;
      const s = map.latLngToContainerPoint(p), [a, b, c, d] = vrij(); // de kaart schuift pas als je bij de rand komt, zo blijft het beeld rustig
      if (s.x < a + (c - a) * .2 || s.x > c - (c - a) * .2 || s.y < b + (d - b) * .2 || s.y > d - (d - b) * .2) map.panBy([s.x - (a + c) / 2, s.y - (b + d) / 2], { duration: .7 });
    }
    const vrij = () => { const k = $('#map').getBoundingClientRect(), o = $('#nonder').getBoundingClientRect(); return x.tel() ? [0, 40, k.width, o.top - k.top] : [o.right - k.left, 90, k.width - 70, k.height]; };
    /** Het veld in beeld, met jou erbij als je vlakbij bent. */
    function begin() {
      const v = velden.get(m.id); if (!v) return; const b = L.latLngBounds(v.vlak.getBounds().getSouthWest(), v.vlak.getBounds().getNorthEast()), [a, y, c, d] = vrij(), s = map.getSize(); if (m.plek && map.distance(m.plek, b.getCenter()) < 400) b.extend(m.plek);
      map.fitBounds(b, { paddingTopLeft: [a + 30, y + 30], paddingBottomRight: [s.x - c + 30, s.y - d + 30], maxZoom: 20, animate: false });
    }
    const wakker = async () => { if (m.aan && document.visibilityState === 'visible') waker = await navigator.wakeLock?.request('screen').catch(() => null); else if (document.visibilityState !== 'visible') { vorig = null; bewaar(); } };
    document.addEventListener('visibilitychange', wakker);
    map.on('dragstart', () => { if (m.aan) { m.volg = false; toon(); } });
    let wacht = null; if (navigator.geolocation) wacht = navigator.geolocation.watchPosition(gps, e => { if (m.plek && e.code !== 1) return; m.fout = e.code === 1 ? 'MijnBOR mag je locatie niet gebruiken. Sta locatie toe in je browser en open dit scherm opnieuw.' : 'Je locatie is niet gevonden'; toon(); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }); else m.fout = 'Dit apparaat kan je locatie niet bepalen';
    map.on('unload', () => { m.dood = true; bewaar(); cancelAnimationFrame(beeld); meetlat.disconnect(); if (wacht !== null) navigator.geolocation.clearWatch(wacht); waker?.release?.(); document.removeEventListener('visibilitychange', wakker); });
    Object.assign(m, {
      wissel() { m.aan = !m.aan; m.volg = true; vorig = null; if (m.aan) { wakker(); spreek('Je kunt gaan maaien'); } else { waker?.release?.(); waker = null; bewaar(); } toon(); },
      breedte(b) { m.breed = b; schrijf('bor-maaibreed', b); toon(); }, veld(k) { m.id = k; teken(); toon(); begin(); }, midden() { m.volg = true; if (m.plek) map.panTo(m.plek); toon(); }, klaar() { const v = velden.get(m.id); if (v) meld(v); },
    });
    teken(); toon(); begin();
    return { update() { teken(); toon(); }, resize() { if (!m.aan) begin(); } };
  }
  return { scherm, act: { maan: () => nu.wissel(), mbreed: e => nu.breedte(+e.dataset.v), mveld: e => nu.veld(e.dataset.id), mvolg: () => nu.midden(), mklaar: () => nu.klaar(),
    mroute: e => location.replace(`#navigeer-${e.dataset.id}-route`), mstart: e => location.replace('#navigeer-' + e.dataset.id) } };
}
