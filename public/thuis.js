// Het beginscherm: de kaart met een knop die de lijst opent, en het kaartje van de gekozen sensor. Op de telefoon is de lijst een lade onderaan.
import { TYPES, rulesFor } from './shared/types.js';
import { gedaan, primair } from './shared/beurt.js';
import { html, put, renew, raw, $, icon, bak, share, stand, cijfer, bron, herkomst } from './ui.js';
import { makeMap, markers, fit, randkleur } from './map.js';
import { zoeker } from './zoek.js';

const DAG = 864e5, ORDE = { crit: 0, warn: 1, ok: 3, new: 4 };

/** x geeft toegang tot de toestand en functies van app.js. */
export function thuis(x) {
  let gekozen, project = null, zoek = '', soort = '', lade = false, uit = false, lijnen = {};

  function kop() {
    const { S } = x, vol = new Set(S.alerts.filter(a => a.metric === 'fill').map(a => a.device)), beurt = S.alerts.filter(a => a.metric === 'beurt'), nu = beurt.filter(a => a.severity === 'crit').length, rest = new Set(S.alerts.filter(a => !vol.has(a.device) && a.metric !== 'beurt').map(a => a.device)).size, dingen = n => `${n} ${n === 1 ? 'asset' : 'assets'}`;
    const straks = S.devices.filter(d => d.type === 'bin' && d.eta && d.eta < Date.now() + DAG && !vol.has(d.id)).length, bakken = S.devices.some(d => d.type === 'bin');
    const droog = S.alerts.filter(a => a.metric === 'soil').length, dorst = `${droog} ${droog === 1 ? 'boom heeft' : 'bomen hebben'} water nodig`;
    const over = new Set(S.alerts.filter(a => a.metric === 'fill' && a.severity === 'crit').map(a => a.device)).size, haast = vol.size - over, telt = n => `${n} ${n === 1 ? 'bak' : 'bakken'}`;
    const bijna = beurt.length - nu, eerste = nu && over ? `${nu + over} assets nu te doen` : nu ? `${dingen(nu)} aan de beurt` : over ? `${telt(over)} waarschijnlijk vol` : vol.size ? `${telt(vol.size)} bijna vol` : S.devices.every(d => d.type === 'bin' && d.status === 'new') ? 'De app leert je bakken kennen' : droog ? dorst : bijna ? `${dingen(bijna)} bijna aan de beurt` : rest ? `${rest} ${rest === 1 ? 'plek vraagt' : 'plekken vragen'} aandacht` : 'Alles in orde';
    const kleur = over || nu ? 'crit' : vol.size || rest || bijna ? 'warn' : S.devices.every(d => d.status === 'new') ? 'new' : 'ok';
    return { eerste, kleur, vak: html`<div class="tkop"><div><h2>${eerste}</h2><p>${nu && over ? `${telt(over)} vol, ${nu} ${nu === 1 ? 'asset' : 'assets'} aan de beurt` : nu && bijna ? `Nog ${bijna} bijna aan de beurt` : vol.size && droog ? dorst : over && haast ? `Nog ${haast} bijna vol` : straks ? `${vol.size ? 'Nog ' : ''}${straks} ${straks === 1 ? 'raakt' : 'raken'} binnen 24 uur vol` : `${dingen(S.devices.length)} in ${x.P.name}`}${S.org.demo ? ' (simulatie)' : ''}</p></div>
      ${beurt.length ? html`<button class="btn" data-act="ronde" data-v="alles">${icon('route')}<span>Start de ronde</span></button>` : vol.size > 0 ? html`<button class="btn" data-act="ronde">${icon('route')}<span>Start de ronde</span></button>` : droog ? html`<button class="btn" data-act="ronde" data-v="tree">${icon('route')}<span>Start de ronde</span></button>` : bakken && rest > 0 ? html`<a class="btn quiet" href="#meldingen">${icon('bell')}<span>Bekijk meldingen</span></a>` : ''}</div>` };
  }
  const rij = d => html`<li><button data-act="tkies" data-id="${d.id}" aria-pressed="${d.id === gekozen}"><span>${icon(d.type, 18)}${d.name}</span><b class="${d.status}">${cijfer(d) || (d.beurt ? '' : 'Leert nog')}</b><i class="lijn2"><i class="${d.status}" style="width:${share(d) * 100}%"></i></i></button></li>`;
  const leegkop = () => x.P.none ? 'Welkom bij BOR-IoT' : x.P.public && !x.PRE ? 'Meetpunten worden opgehaald' : 'Plaats je eerste asset';
  const leeg = () => { const { P } = x, none = P.none; return html`<div class="tleeg"><h2>${leegkop()}</h2>
    <p>${none ? 'Maak eerst een project of gemeente aan. Daarna plaats je alles wat er buiten staat.' : P.public && !x.PRE ? 'Ze verschijnen hier vanzelf, meestal binnen een minuut.' : `Een prullenbak, boom, speeltoestel, bank of iets anders. Kies wat het is en prik op de kaart waar het staat in ${P.name}. Je krijgt meteen een QR-sticker.`}</p>
    ${none ? x.can('beheerder') && html`<button class="btn" data-act="newproject">${icon('plus')}Project aanmaken</button>` : x.can('medewerker') && html`<button class="btn" data-act="add">${icon('plus')}Asset plaatsen</button>`}
    ${!none && x.can('beheerder') && html`<button class="btn quiet" data-act="editproject" data-id="${P.id}">Project aanpassen</button>`}</div>`; };

  /** Klein verloop van de laatste week, met de grens waarop een melding komt. */
  function lijn(d) {
    const p = lijnen[d.id]; if (d.beurt || !p || p.length < 3) return '';
    const [lo, hi] = TYPES[d.type].scale, t0 = p[0].ts, t1 = p.at(-1).ts, X = t => ((t - t0) / (t1 - t0) * 300).toFixed(1), Y = v => (92 - Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * 86).toFixed(1);
    const pad = p.map((q, i) => `${i ? 'L' : 'M'}${X(q.ts)} ${Y(q.value)}`).join(''), g = rulesFor(x.S.rules, d.type, d.config, TYPES[d.type].primary).find(r => r.severity === 'crit');
    return raw(`<svg class="lijn3" viewBox="0 0 300 96" preserveAspectRatio="none" role="img" aria-label="Verloop van de laatste week"><path class="vlak3" d="${pad}L300 96L0 96Z"/>${g ? `<path class="grens" d="M0 ${Y(g.value)}H300"/>` : ''}<path class="streep" d="${pad}"/></svg>`);
  }
  function kaartje(d) {
    const klaar = gedaan(d), eta = d.status !== 'crit' && x.etaText(d);
    return html`<section class="tkaart"><button class="iconbtn dicht" data-act="tdicht" aria-label="Sluiten">${icon('x', 20)}</button><header><div><h2>${d.name}</h2><p>${herkomst(d)}</p></div><div class="tstand ${d.status}">${d.type === 'bin' ? bak(d.value, d.status, 'klein') : icon(d.type, 26)}${stand(d) && html`<span><strong class="${d.beurt && 'woord'}">${cijfer(d, true)}</strong>${bron(d) && html`<small>${bron(d)}</small>`}</span>`}</div></header>
      ${lijn(d)}${eta && html`<p class="teta">${eta[0].toUpperCase() + eta.slice(1)}</p>`}
      <div class="tknop">${klaar && !d.config.public && x.can('medewerker') && html`<button class="btn" data-act="visit" data-id="${d.id}">${klaar}</button>`}<button class="btn quiet" data-act="open" data-id="${d.id}">Openen</button><button class="btn quiet" data-act="navigeer" data-id="${d.id}">${icon('nav', 18)}Route</button></div></section>`;
  }

  function kaart(el) {
    const tel = x.tel(), n = x.S.devices.length;
    if (project !== x.P.id) { project = x.P.id; gekozen = undefined; zoek = soort = ''; lijnen = {}; }
    uit = lade = false; el.classList.remove('uitgeklapt', 'gekozen');
    put(el, html`<div id="map"></div><button class="tklap ${!n && 'eerst'}" id="tklap" data-act="tklap" aria-expanded="false" aria-controls="paneel">${n ? '' : html`<span>${leegkop()}</span>${icon('down', 18)}`}</button>
      <section class="paneel" id="paneel"><button class="iconbtn tsluit" data-act="tklap" aria-label="Sluiten">${icon('x', 20)}</button>${tel && html`<button class="greep" data-act="tlade" aria-label="Lijst groter of kleiner"></button>`}
      ${n ? html`<div id="tkop"></div>${n > 8 && html`<label class="tzoek">${icon('search', 19)}<input id="mq" type="search" placeholder="Zoek op naam" aria-label="Zoek op naam" value="${zoek}"></label>`}<div class="chips" id="msoort"></div><ul id="mlist"></ul>` : leeg()}</section><div id="tkaart"></div>`);
    const map = x.map = makeMap($('#map'), x.S, { all: () => x.S.devices, pad: () => ruimte(), zoom: 'topright', zoek: () => zoekt() }), zoekt = zoeker(map, el), draw = markers(map, id => kies(id, false)); if (tel) randkleur(map); const pinnen = x.problemen(map);
    // Bij het openen de hele stad in beeld; inzoomen doe je zelf.
    const begin = tel ? 12 : 13;
    map.setZoom(x.P.none ? 8 : begin, { animate: false });
    /** Vrije ruimte op de kaart, naast of boven de panelen. */
    const ruimte = () => tel ? { paddingTopLeft: [40, 96], paddingBottomRight: [40, Math.max(80, $('#paneel').offsetHeight + 30)] } : { paddingTopLeft: uit ? [450, 110] : [70, 190], paddingBottomRight: [innerWidth > 1300 && gekozen !== null ? 400 : 70, 70] };
    function toonBij(d, zoom) {
      const z = Math.max(map.getZoom(), zoom), r = ruimte(), s = map.getSize(), dx = (r.paddingTopLeft[0] - r.paddingBottomRight[0]) / 2, dy = (r.paddingTopLeft[1] - r.paddingBottomRight[1]) / 2;
      const c = map.unproject(map.project([d.lat, d.lng], z).subtract([dx, dy]), z); s.x && map.flyTo(c, z, { duration: .6 });
    }
    function kies(id, vlieg = true) {
      gekozen = id; update();
      const d = x.byId(id); if (!d) return;
      if (tel) { lade = false; $('#paneel').classList.remove('open'); }
      if (vlieg || tel) toonBij(d, vlieg ? 16 : 0);
      haal(d);
    }
    async function haal(d) {
      if (d.beurt) return;
      const pts = await x.api('GET', `/devices/${d.id}/series?metric=${primair(d)}&range=7d`).catch(() => []);
      lijnen[d.id] = pts; if (gekozen === d.id && $('#tkaart')) toon();
    }
    function toon() {
      const d = gekozen && x.S.devices.find(y => y.id === gekozen);
      renew($('#tkaart'), d ? kaartje(d) : ''); el.classList.toggle('gekozen', !!d);
      document.querySelectorAll('[data-pin]').forEach(p => p.classList.toggle('hot', Number(p.dataset.pin) === gekozen));
    }
    function update() {
      if (!!x.S.devices.length !== !!n || (n > 8) !== (x.S.devices.length > 8) || x.P.id !== project) return x.go();
      const soorten = Object.keys(TYPES).filter(t => x.S.devices.some(d => d.type === t)); if (!soorten.includes(soort)) soort = '';
      const hier = x.S.devices.filter(d => !soort || d.type === soort); draw(hier, true); pinnen(); if (n) {
        renew($('#msoort'), soorten.length > 1 && html`<button data-act="tsoort" data-v="" aria-pressed="${!soort}">Alles</button>${soorten.map(t => html`<button data-act="tsoort" data-v="${t}" aria-pressed="${t === soort}">${icon(t, 17)}${TYPES[t].plural}</button>`)}`);
        const k = kop();
        renew($('#tkop'), k.vak); renew($('#tklap'), html`<i class="${k.kleur}"></i><span>${k.eerste}</span>${icon('down', 18)}`);
        const l = hier.filter(d => d.name.toLowerCase().includes(zoek.toLowerCase())).sort((a, b) => ORDE[a.status] - ORDE[b.status] || (b.value ?? -1) - (a.value ?? -1));
        renew($('#mlist'), l.length ? l.map(rij) : html`<li class="empty">Geen asset met die naam.</li>`);
      }
      toon();
    }
    if ($('#mq')) $('#mq').oninput = e => { zoek = e.target.value; update(); };
    $('#paneel').addEventListener('mouseover', e => { const id = e.target.closest('[data-id]')?.dataset.id; document.querySelectorAll('[data-pin]').forEach(p => p.classList.toggle('hot', p.dataset.pin === id || Number(p.dataset.pin) === gekozen)); });
    if (tel) sleep($('#paneel'));
    map.on('click', () => uit && klap(false)); el.onkeydown = e => { if (e.key === 'Escape' && uit) klap(false); };
    gekozen ??= null;
    if (n) fit(map, x.S.devices, ruimte(), begin);
    update();
    const d = gekozen && x.S.devices.find(y => y.id === gekozen); if (d) { haal(d); if (tel) toonBij(d, 16); }
    /** Alle sensoren in beeld houden naast de lade. */
    const passend = () => n && fit(map, x.S.devices, ruimte(), map.getZoom());
    return { update, kies, passend };
  }
  /** De lijst openen of sluiten; bij het openen van de app is hij altijd dicht. */
  function klap(open = !uit) {
    const p = $('#paneel'); if (!p) return;
    uit = open; if (!open) { lade = false; p.classList.remove('open'); }
    p.parentElement.classList.toggle('uitgeklapt', open); $('#tklap').setAttribute('aria-expanded', open);
    if (x.tel()) x.view.passend();
    $(open ? '.tsluit' : '#tklap').focus({ preventScroll: true });
  }
  /** De lade met de vinger omhoog of omlaag trekken. */
  function sleep(p) {
    const g = $('.greep', p); let y0, h0, dy = 0;
    g.onpointerdown = e => { y0 = e.clientY; h0 = p.offsetHeight; dy = 0; g.setPointerCapture(e.pointerId); p.classList.add('sleept'); };
    g.onpointermove = e => { if (y0 === undefined) return; dy = y0 - e.clientY; p.style.height = Math.max(140, Math.min(p.parentElement.clientHeight - 84, h0 + dy)) + 'px'; };
    g.onpointerup = g.onpointercancel = () => { y0 = undefined; p.classList.remove('sleept'); p.style.height = ''; if (Math.abs(dy) > 24) { if (dy < 0 && !lade) return klap(false); lade = dy > 0; p.classList.toggle('open', lade); } };
    g.onclick = e => { if (Math.abs(dy) > 24) e.stopPropagation(); };
  }
  const act = {
    tklap: () => klap(),
    tkies: e => x.view.kies(Number(e.dataset.id)),
    tdicht: () => { gekozen = null; x.view.update(); },
    tsoort: e => { soort = e.dataset.v; const d = gekozen && x.byId(gekozen); if (soort && d && d.type !== soort) gekozen = null; x.view.update(); },
    tlade: () => { lade = !lade; $('#paneel').classList.toggle('open', lade); },
    opkaart: e => { project = x.P.id; gekozen = Number(e.dataset.id); soort = ''; location.hash = 'kaart'; },
  };
  return { kaart, act };
}
