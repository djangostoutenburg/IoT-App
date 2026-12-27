// Navigeren van je eigen plek naar een sensor: route, gesproken aanwijzingen en een kaart die meebeweegt.
import { TYPES } from './shared/types.js';
import { html, put, renew, raw, $, icon, nl, toast } from './ui.js';
import { makeMap } from './map.js';
import { VERVOER, meter, opLijn, wegennet, zoekRoute } from './shared/weg.js';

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
  let stem = lees('bor-stem') !== 'uit', meedraaien = lees('bor-draai') !== 'uit', nu = null, rit = [], doorrijden = false;
  const spreek = t => { if (!stem || !window.speechSynthesis) return; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'nl-NL'; u.voice = speechSynthesis.getVoices().find(v => v.lang.startsWith('nl')) ?? null; speechSynthesis.speak(u); };

  function scherm(el, id) {
    if (!rit.includes(id)) rit = [];
    const nr = rit.indexOf(id), straks = rit[nr + 1], direct = doorrijden; doorrijden = false;
    const doel = x.byId(id), n = nu = { id, fase: 'plek', wat: vervoer(), plek: null, route: null, langs: 0, los: 0, gezegd: new Set(), volg: true, dood: false, beurt: 0, lijst: false };
    put(el, html`<div id="map"></div><section class="nboven" id="nboven" aria-live="polite"></section><button class="btn nmidden" id="nmidden" data-act="nmidden" hidden>${icon('target', 20)}Volg mij</button><button class="nkompas" id="nkompas" data-act="ndraai" hidden></button><section class="nonder" id="nonder"></section>`);
    const map = x.map = makeMap($('#map'), x.S, { zoom: 'topright' });
    map.setView([doel.lat, doel.lng], 15, { animate: false });
    // De knoppen horen niet mee te draaien met de kaart.
    const knoppen = document.createElement('div'); knoppen.className = 'leaflet-container leaflet-touch nknoppen'; knoppen.append($('.leaflet-control-container', $('#map'))); $('#map').after(knoppen);
    L.marker([doel.lat, doel.lng], { zIndexOffset: 500, title: doel.name, icon: L.divIcon({ className: 'pinwrap', html: String(html`<span class="ndoel">${icon(doel.type, 22)}</span>`), iconSize: [0, 0] }) }).addTo(map);
    const lagen = L.layerGroup().addTo(map), wit = L.polyline([], { className: 'm-rand', interactive: false }).addTo(lagen), weg = L.polyline([], { className: 'm-weg', interactive: false }).addTo(lagen), voet = L.polyline([], { className: 'm-voet', interactive: false }).addTo(lagen);
    let ik = null, waker = null, wacht = null, laatst = 0;

    const meetlat = new ResizeObserver(() => el.style.setProperty('--laag', $('#nonder')?.offsetHeight + 'px') ?? (n.draait && maat())); meetlat.observe($('#nonder'));

    /* ---------- tekenen ---------- */
    const rest = () => n.route.meters - n.langs, tijd = () => n.route.sec * Math.max(0, rest()) / Math.max(1, n.route.meters);
    const volgende = () => n.route.stappen.find(s => s.op > n.langs + 4) ?? n.route.stappen.at(-1);
    const keuze = () => html`<div class="seg">${Object.entries(VERVOER).map(([k, l]) => html`<button type="button" data-act="nwat" data-v="${k}" aria-pressed="${k === n.wat}">${l}</button>`)}</div>`;
    const buiten = () => html`<a class="btn quiet" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${doel.lat},${doel.lng}">Open in Google Maps</a>`;
    const regel = s => html`<li>${pijl(s)}<span>${s.tekst}</span><small>${s.op ? afstand(Math.max(20, s.op - n.langs)) : ''}</small></li>`;
    function toon() {
      if (n.dood) return;
      el.dataset.fase = n.fase;
      const r = n.route, s = r && volgende();
      renew($('#nboven'), n.fase === 'rijden' ? html`<div class="nbord">${pijl(s)}<div><strong>${afstand(s.op - n.langs)}</strong><p>${s.tekst}</p></div></div>${(() => { const na = r.stappen[r.stappen.indexOf(s) + 1]; return na && na.op - s.op < 120 && na.soort !== 'doel' && html`<div class="ndan">Daarna ${pijl(na)}${na.tekst}</div>`; })()}` : '');
      const kop = html`<header><div>${rit.length > 1 && html`<small class="nstop">Stop ${nr + 1} van ${rit.length}</small>`}<h2>${doel.name}</h2><p>${n.fase === 'plek' ? 'Je locatie wordt gezocht' : n.fase === 'reken' ? 'De route wordt berekend' : r ? html`<b>${duur(tijd())}</b>, ${afstand(rest())}, aankomst ${klok(tijd())}` : ''}</p></div><button class="iconbtn" data-act="nstop" aria-label="Navigatie sluiten">${icon('x', 24)}</button></header>`;
      renew($('#nonder'), n.fase === 'er' ? html`<header><div><h2>Je bent er</h2><p>${r?.voet > 25 && !n.dichtbij ? `Loop de laatste ${afstand(r.voet)} naar ${doel.name}` : doel.name}</p></div><button class="iconbtn" data-act="nstop" aria-label="Navigatie sluiten">${icon('x', 24)}</button></header>
          <div class="nacts">${TYPES[doel.type].visit && !doel.config.public && x.can('medewerker') && html`<button class="btn" data-act="nleeg" data-id="${id}">${icon('check')}${TYPES[doel.type].visit}${straks && doel.type === 'bin' ? ' en door' : ''}</button>`}${straks ? html`<button class="btn quiet" data-act="nvolgende">Overslaan</button>` : html`<button class="btn quiet" data-act="nstop">Klaar</button>`}</div>`
        : n.fase === 'rijden' ? html`${kop}<div class="nacts"><button class="btn quiet" data-act="nstem" aria-pressed="${stem}">${icon(stem ? 'volume' : 'stil', 21)}${stem ? 'Stem aan' : 'Stem uit'}</button><button class="btn quiet" data-act="nlijst">${n.lijst ? 'Verberg stappen' : 'Alle stappen'}</button></div>${n.lijst && html`<ol class="nstappen">${r.stappen.filter(y => y.op > n.langs + 4).map(regel)}</ol>`}`
        : n.fase === 'fout' ? html`${kop}<p class="nfout" role="alert">${n.fout}</p>${n.tik ? html`<p>Je kunt ook op de kaart aanwijzen waar je bent.</p>` : ''}<div class="nacts"><button class="btn" data-act="nopnieuw">Probeer opnieuw</button>${buiten()}</div>`
        : html`${kop}${keuze()}${r ? html`<div class="nacts">${n.vast ? '' : html`<button class="btn" data-act="nstart">${icon('nav', 20)}Start navigatie</button>`}</div>${n.vast && html`<p class="note">Je hebt je plek zelf aangewezen. Zet je locatie aan om mee te rijden met de route.</p>`}<ol class="nstappen">${r.stappen.map(regel)}</ol><p class="note">Bron: Nationaal Wegenbestand. Kijk altijd naar de borden: afsluitingen en afslagverboden staan er niet in.</p>` : html`<div class="nlaad"><i></i></div>`}`);
      $('#nmidden').hidden = n.fase !== 'rijden' || n.volg;
      const k = $('#nkompas'); k.hidden = n.fase !== 'rijden'; k.setAttribute('aria-pressed', meedraaien); k.title = meedraaien ? 'Noorden boven zetten' : 'Kaart laten meedraaien'; k.setAttribute('aria-label', k.title); if (!k.firstChild) put(k, icon('kompas', 26));
    }
    function teken() {
      const r = n.route, p = r.punten.map(q => [q[1], q[0]]); wit.setLatLngs(p); weg.setLatLngs(p);
      voet.setLatLngs(r.voet > 12 ? [p.at(-1), [doel.lat, doel.lng]] : []);
    }
    const ruimte = () => { const o = $('#nonder').getBoundingClientRect(), k = $('#map').getBoundingClientRect(); return x.tel() ? { paddingTopLeft: [40, 90], paddingBottomRight: [40, Math.min(k.height * .6, k.bottom - o.top) + 30] } : { paddingTopLeft: [o.right - k.left + 50, 110], paddingBottomRight: [90, 60] }; };
    const heel = () => map.fitBounds(L.latLngBounds([...n.route.punten.map(q => [q[1], q[0]]), [doel.lat, doel.lng]]), { ...ruimte(), maxZoom: 17, animate: false });
    function zetIk(koers) {
      const p = [n.plek.lat, n.plek.lng], h = String(html`<span class="nik ${koers === null ? '' : 'wijst'}" style="--k:${Math.round(koers ?? 0)}deg"></span>`), ic = () => L.divIcon({ className: 'pinwrap', html: h, iconSize: [0, 0] });
      if (!ik) ik = L.marker(p, { icon: ic(), zIndexOffset: 900, interactive: false }).addTo(map); else { ik.setLatLng(p); const e = $('.nik', ik.getElement()); e.classList.toggle('wijst', koers !== null); if (koers !== null) e.style.setProperty('--k', Math.round(koers) + 'deg'); }
    }
    /* ---------- meedraaien ---------- */
    // De kaart wordt een vierkant rond jouw plek op het scherm, zo groot dat er bij elke draai geen lege hoek ontstaat.
    const vlak = $('#map'), GREEP = ['dragging', 'touchZoom', 'scrollWheelZoom', 'doubleClickZoom'];
    function maat() {
      const W = el.clientWidth, H = el.clientHeight, o = $('#nonder').getBoundingClientRect(), e = el.getBoundingClientRect(), laag = x.tel() ? o.top - e.top : H;
      const cx = x.tel() ? W / 2 : (o.right - e.left + W) / 2, cy = 150 + Math.max(60, laag - 150) * .7, r = Math.ceil(Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)));
      if (n.maat === `${cx},${cy},${r}`) return; n.maat = `${cx},${cy},${r}`;
      Object.assign(vlak.style, { inset: 'auto', left: cx - r + 'px', top: cy - r + 'px', width: 2 * r + 'px', height: 2 * r + 'px' }); map.invalidateSize({ pan: false, animate: false });
      map.setView([n.plek.lat, n.plek.lng], map.getZoom(), { animate: false });
    }
    function draaiAan() {
      if (n.draait) return; n.draait = true; n.hoek ??= 0; map.draai = 0; n.getekend = 0;
      map.stop(); map.setZoom(n.wat === 'auto' ? 17 : 18, { animate: false }); GREEP.forEach(g => map[g]?.disable()); maat(); vlak.classList.add('draait');
    }
    function draaiUit() {
      if (!n.draait) return; n.draait = false; n.maat = null; n.hoek = 0; delete map.draai; vlak.classList.remove('draait'); vlak.removeAttribute('style'); el.style.setProperty('--draai', '0deg');
      map.stop(); map.invalidateSize({ pan: false, animate: false }); GREEP.forEach(g => map[g]?.enable()); volgMij(true); map.fire('draai');
    }
    function draai(koers) {
      const d = ((-koers - n.hoek + 540) % 360 + 360) % 360 - 180; if (Math.abs(d) < 3) return; // kortste kant op, en niet trillen
      n.hoek += d; vlak.style.transform = `rotate(${n.hoek.toFixed(1)}deg)`; el.style.setProperty('--draai', n.hoek.toFixed(1) + 'deg');
      map.draai = n.hoek * Math.PI / 180; if (Math.abs(n.hoek - n.getekend) > 12) { n.getekend = n.hoek; map.fire('draai'); }
    }
    // Slepen zet de kaart weer recht, zodat je vrij kunt rondkijken.
    let greep = null;
    vlak.addEventListener('pointerdown', e => { greep = n.draait ? [e.clientX, e.clientY] : null; });
    vlak.addEventListener('pointermove', e => { if (greep && n.draait && Math.hypot(e.clientX - greep[0], e.clientY - greep[1]) > 10) { greep = null; n.volg = false; draaiUit(); toon(); } });
    function volgMij(eerst) {
      if (n.fase === 'rijden' && meedraaien && n.volg && !eerst) { draaiAan(); if (Number.isFinite(n.kijk)) draai(n.kijk); map.setView([n.plek.lat, n.plek.lng], map.getZoom(), { animate: true, duration: .9, easeLinearity: 1 }); return; }
      const z = n.wat === 'auto' ? 17 : 18, s = map.getSize(), r = ruimte(), dx = x.tel() ? 0 : (r.paddingTopLeft[0] - r.paddingBottomRight[0]) / 2, dy = x.tel() ? (r.paddingBottomRight[1] - 150) / 2 : 0;
      const c = map.unproject(map.project([n.plek.lat, n.plek.lng], z).add([-dx, dy]), z); if (s.x) map.setView(c, z, { animate: map.getZoom() === z, duration: .8, easeLinearity: .5 });
    }

    /* ---------- rekenen ---------- */
    async function reken(stil) {
      const beurt = ++n.beurt; laatst = Date.now();
      if (!stil) { n.fase = 'reken'; n.route = null; toon(); }
      try {
        const r = await zoekRoute(net, n.plek, doel, n.wat);
        if (n.dood || beurt !== n.beurt) return;
        n.route = r; n.langs = 0; n.los = 0; n.gezegd.clear(); teken();
        if (stil) { spreek('Nieuwe route. ' + r.stappen[0].tekst); meet(); } else { n.fase = 'kijk'; toon(); heel(); if (direct && !n.vast) n.start(); }
      } catch (e) { if (n.dood || beurt !== n.beurt) return; if (stil) return toast('Nieuwe route lukt nu niet, we proberen het zo weer'); fout(e instanceof TypeError ? 'De wegenkaart is niet bereikbaar. Controleer je verbinding.' : e.message); }
      toon();
    }
    const fout = (t, tik = false) => { n.fase = 'fout'; n.fout = t; n.tik = tik; toon(); };
    function start(p) { n.plek = p; zetIk(null); reken(); }

    /* ---------- onderweg ---------- */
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
      if (o.ver <= marge) { n.langs = o.langs; n.los = 0; } else n.los++;
      if (n.dichtbij || o.ver <= marge && rest() < (n.wat === 'auto' ? 25 : 12)) { n.fase = 'er'; draaiUit(); spreek(r.voet > 25 && !n.dichtbij ? `Loop de laatste ${zeg(r.voet)} naar ${doel.name}` : 'Je bent er'); klaar(); return; }
      if (n.los >= 3 && Date.now() - laatst > 9000) { reken(true); return; }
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
      if (n.fase === 'er') return;
      n.plek = p; n.vast = false; if (eerst) { clearTimeout(n.grof); return start(p); }
      if (n.fase === 'rijden') meet();
      const rijdt = c.speed > 1 && Number.isFinite(c.heading) ? c.heading : n.fase === 'rijden' && !n.los ? n.koers ?? null : null;
      if (rijdt !== null) n.kijk = rijdt; zetIk(rijdt); if (n.fase === 'rijden' && n.volg) volgMij(); if (n.fase === 'rijden' || n.fase === 'er') toon();
    }
    function zoekPlek() {
      if (!navigator.geolocation) return fout('Dit apparaat kan je locatie niet bepalen.', true);
      n.fase = 'plek'; toon(); if (wacht !== null) navigator.geolocation.clearWatch(wacht);
      wacht = navigator.geolocation.watchPosition(gps, e => { if (!n.plek && !n.dood) fout(e.code === 1 ? 'BOR-IoT mag je locatie niet gebruiken. Sta locatie toe in je browser en probeer het opnieuw.' : 'Je locatie is niet gevonden.', true); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
    }
    map.on('click', e => { if (n.fase === 'fout' && n.tik || n.vast) { n.vast = true; start({ lat: e.latlng.lat, lng: e.latlng.lng }); } });
    map.on('dragstart', () => { if (n.fase === 'rijden') { n.volg = false; toon(); } });
    const wakker = async () => { if (n.fase === 'rijden' && document.visibilityState === 'visible') waker = await navigator.wakeLock?.request('screen').catch(() => null); };
    document.addEventListener('visibilitychange', wakker);
    function klaar() { waker?.release?.(); waker = null; }
    map.on('unload', () => { n.dood = true; meetlat.disconnect(); clearTimeout(n.grof); if (wacht !== null) navigator.geolocation.clearWatch(wacht); klaar(); document.removeEventListener('visibilitychange', wakker); window.speechSynthesis?.cancel(); });

    Object.assign(n, {
      straks,
      start() { n.fase = 'rijden'; n.volg = true; n.lijst = false; const [een, twee] = n.route.stappen, snel = twee.soort !== 'doel' && twee.op < VOORAF[n.wat][0];
        if (snel) n.gezegd.add('1v').add('1n'); spreek(een.tekst + (snel ? `. Over ${zeg(twee.op)}: ${twee.tekst}` : '')); meet(); if (n.fase === 'rijden') { wakker(); toon(); n.kijk = n.koers ?? 0; zetIk(n.kijk); volgMij(); } else toon(); },
      draai() { meedraaien = !meedraaien; schrijf('bor-draai', meedraaien ? 'aan' : 'uit'); n.volg = true; if (!meedraaien) draaiUit(); volgMij(); toon(); },
      kies(v) { n.wat = v; schrijf(KEUS, v); n.plek ? reken() : toon(); },
      opnieuw() { n.plek && !n.vast ? reken() : zoekPlek(); }, midden() { n.volg = true; volgMij(); toon(); }, toon,
    });
    zoekPlek();
    return { update() {}, resize() { if (n.fase === 'kijk') heel(); else if (n.draait) maat(); } };
  }
  const weg = () => history.length > 1 ? history.back() : location.hash = 'kaart';
  /** Naar de volgende stop van de ronde, zonder tussenstap. */
  const volgendeStop = () => { if (!nu.straks) return weg(); doorrijden = true; location.replace('#navigeer-' + nu.straks); };
  const act = {
    nvolgende: volgendeStop,
    navigeer: e => { rit = []; location.hash = 'navigeer-' + e.dataset.id; }, nstop: weg, nstart: () => nu.start(), nwat: e => nu.kies(e.dataset.v), nopnieuw: () => nu.opnieuw(), nmidden: () => nu.midden(), ndraai: () => nu.draai(),
    nlijst: () => { nu.lijst = !nu.lijst; nu.toon(); }, nstem: () => { stem = !stem; schrijf('bor-stem', stem ? 'aan' : 'uit'); stem ? spreek('Stem aan') : window.speechSynthesis?.cancel(); nu.toon(); },
    nleeg: e => { x.visit(e).catch(err => toast(err.message)); volgendeStop(); },
  };
  return { scherm, act, ronde: ids => { rit = ids; location.hash = 'navigeer-' + ids[0]; } };
}
