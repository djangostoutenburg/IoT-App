// De telefoonversie: eigen schil, startscherm, kaart en sensorscherm. De overige schermen komen uit app.js met opmaak uit mobiel.css.
import { TYPES, METRICS, KINDS, fmt, rulesFor } from './shared/types.js';
import { html, put, renew, raw, $, icon, badge, ago, nl, STATUS } from './ui.js';
import { plot } from './chart.js';

export const TEL = matchMedia('(max-width:800px), (max-height:500px) and (pointer:coarse)');

/* Houdt het scherm op zijn plek: een veeg telt alleen als er onder je vinger iets is dat die kant op kan schuiven. De kaart en schuifregelaars regelen het zelf. */
let duim = null;
const kan = (el, dx, dy) => {
  for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    if (el.matches?.('.leaflet-container,input[type=range],textarea')) return true;
    const s = getComputedStyle(el), schuift = v => v === 'auto' || v === 'scroll';
    if (Math.abs(dx) > Math.abs(dy)) { if (schuift(s.overflowX) && (dx < 0 ? el.scrollLeft + el.clientWidth < el.scrollWidth - 1 : el.scrollLeft > 0)) return true; }
    else if (schuift(s.overflowY) && (dy < 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0)) return true;
    if (el.tagName === 'DIALOG') return false;
  }
  return false;
};
document.addEventListener('touchstart', e => { const t = e.touches[0]; duim = { x: t.clientX, y: t.clientY, mag: false }; }, { passive: true });
document.addEventListener('touchmove', e => {
  if (!TEL.matches || !duim || duim.mag || !e.cancelable) return;
  const t = e.touches[0], dx = t.clientX - duim.x, dy = t.clientY - duim.y;
  if (!dx && !dy) return;
  if (kan(e.target, dx, dy)) duim.mag = true; else e.preventDefault();
}, { passive: false });
// Na het toetsenbord laat iOS het scherm soms verschoven staan.
document.addEventListener('focusout', () => setTimeout(() => { if (TEL.matches && !document.activeElement?.matches('input,select,textarea')) scrollTo(0, 0); }, 60));

/** Een prullenbak die vol loopt. */
const bak = (v, status, cls = '') => {
  const y = 44 - Math.max(0, Math.min(100, v ?? 0)) * .33;
  return raw(`<svg class="bak ${status} ${cls}" viewBox="0 0 40 48" aria-hidden="true"><path class="wand" d="M6 11h28l-2.600 31a3 3 0 0 1-3 2.700H11.600a3 3 0 0 1-3-2.700z"/>
    <rect class="peil" x="5" y="${y.toFixed(1)}" width="30" height="${(44.6 - y).toFixed(1)}"/><path class="buiten" fill-rule="evenodd" d="M0 0h40v48H0zM6 11l2.600 31a3 3 0 0 0 3 2.700h16.800a3 3 0 0 0 3-2.700L34 11z"/>
    <path class="rand" d="M6 11h28l-2.600 31a3 3 0 0 1-3 2.700H11.600a3 3 0 0 1-3-2.700z"/><path class="deksel" d="M4 5.500h32a1.500 1.500 0 0 1 1.500 1.500v2.500h-35V7A1.500 1.500 0 0 1 4 5.500zM15 2.500h10v3H15z"/></svg>`);
};
const beeld = d => d.type === 'bin' ? bak(d.value, d.status) : html`<span class="rond ${d.status}">${icon(d.type, 22)}</span>`;
const ORDE = { crit: 0, warn: 1, offline: 2, ok: 3, new: 4 };
const DIEP = { overzicht: 0, kaart: 0, meldingen: 0, meer: 0, apparaat: 2, navigeer: 3 };
const TERUG = { planning: 'Planning', problemen: 'Problemen', sensoren: 'Sensorbeheer', rondes: 'Rondes', projecten: 'Projecten', instellingen: 'Instellingen', regels: 'Slimme regels', apparaten: 'Meetwaarden', analyse: 'Analyse', apparaat: '', navigeer: 'Route' };
const TITEL = { overzicht: 'Bakken', meldingen: 'Meldingen', meer: 'Meer' };

/** x geeft toegang tot de toestand en functies van app.js. */
export function telefoon(x) {
  let spoor = [], was = null, kies = '', zoek = '';

  function shell() {
    put($('#app'), html`<div class="tel"><header class="kop"><button class="iconbtn terug" data-act="terug" aria-label="Terug">${icon('back', 26)}</button><h1 id="title"></h1>
        <label class="wissel"><span id="pname"></span>${icon('down', 22)}<select id="pick" aria-label="Kies een project of gemeente"></select></label></header>
      <main id="view" tabindex="-1"></main>
      <nav class="balk" aria-label="Hoofdmenu">${[['kaart', 'Kaart', 'map'], ['overzicht', 'Bakken', 'bin'], null, ['meldingen', 'Meldingen', 'bell'], ['meer', 'Meer', 'dots']].map(k => k
        ? html`<a href="#${k[0]}" data-tab="${k[0]}">${icon(k[2], 25)}<span>${k[1]}</span><em></em></a>`
        : x.can('medewerker') && html`<button class="plus" data-act="add" aria-label="Sensor koppelen">${icon('plus', 28)}</button>`)}</nav></div>`);
    $('#pick').onchange = e => { const v = e.target.value; e.target.value = x.P.id; v === 'new' ? x.projectForm() : x.openProject(Number(v)); };
  }
  /** Titel, terugknop en de richting waarin het scherm binnenschuift. */
  function scherm(v) {
    const hier = location.hash || '#kaart', el = $('#view');
    document.body.classList.toggle('dieper', v in TERUG);
    if (v in TERUG && v !== 'apparaat') $('#title').textContent = TERUG[v]; else if (v in TITEL) $('#title').textContent = TITEL[v];
    if (was && was.hier !== hier) {
      const terug = spoor.at(-1) === hier, a = DIEP[was.v] ?? 1, b = DIEP[v] ?? 1;
      if (terug) spoor.pop(); else if (b === 0) spoor = []; else spoor.push(was.hier);
      el.classList.add(b > a ? 'erin' : b < a ? 'eruit' : 'wisselt');
    }
    was = { hier, v };
  }
  const terug = () => spoor.length ? history.back() : location.hash = was?.v === 'apparaat' ? 'kaart' : 'meer';

  function nav() {
    const { S, P } = x, open = S.alerts.filter(a => !a.ack_by).length, v = document.body.dataset.scherm;
    const actief = v === 'apparaat' ? (spoor.findLast(h => /^#(overzicht|meldingen|meer)$/.test(h)) ?? '#kaart').slice(1) : v in TERUG ? 'meer' : v;
    document.querySelectorAll('[data-tab]').forEach(a => { a.toggleAttribute('aria-current', a.dataset.tab === actief); if (a.dataset.tab === 'meldingen') $('em', a).textContent = open || ''; });
    renew($('#pname'), html`${P.none ? 'BOR-IoT' : P.name}`);
    renew($('#pick'), html`${S.projects.map(p => html`<option value="${p.id}">${p.name}</option>`)}${x.can('beheerder') && html`<option value="new">+ Nieuw project of gemeente</option>`}`);
    $('#pick').value = P.id;
  }

  /* ---------- overzicht ---------- */
  const vol = () => x.S.alerts.filter(a => a.metric === 'fill').map(a => x.byId(a.device));
  function hero() {
    const { S } = x, bakken = S.devices.filter(d => d.type === 'bin' && d.value !== undefined), l = vol(), anders = new Set(S.alerts.filter(a => a.metric !== 'fill').map(a => a.device)).size;
    const volst = [...bakken].sort((a, b) => b.value - a.value)[0];
    if (l.length) return html`<section class="hero actie"><div><h2>${l.length === 1 ? '1 bak moet' : `${l.length} bakken moeten`} geleegd worden</h2><p>${volst.name} is het volst: ${fmt('fill', volst.value)}</p></div><button class="btn" data-act="ronde">${icon('route')}Bekijk de ronde</button></section>`;
    const droog = S.alerts.filter(a => a.metric === 'soil').length;
    if (droog) return html`<section class="hero actie"><div><h2>${droog === 1 ? '1 boom heeft' : `${droog} bomen hebben`} water nodig</h2><p>${volst ? 'Er hoeft nu geen bak geleegd te worden' : 'Bekijk in welke volgorde je het snelst langsgaat'}</p></div><button class="btn" data-act="ronde" data-v="tree">${icon('route')}Bekijk de ronde</button></section>`;
    if (anders) return html`<section class="hero"><div><h2>${anders === 1 ? '1 sensor vraagt' : `${anders} sensoren vragen`} aandacht</h2><p>Er hoeft nu geen bak geleegd te worden</p></div><a class="btn" href="#meldingen">${icon('bell')}Bekijk meldingen</a></section>`;
    if (S.devices.every(d => d.status === 'new')) return html`<section class="hero"><div><h2>Wacht op de eerste meting</h2><p>Zet de sensor aan of druk op RST</p></div></section>`;
    return html`<section class="hero"><div><h2>Alles in orde</h2><p>${volst ? `${volst.name} is het volst: ${fmt('fill', volst.value)}` : `${S.devices.length} sensoren meten`}</p></div></section>`;
  }
  const rij = d => html`<li><button data-act="open" data-id="${d.id}">${beeld(d)}<span><b>${d.name}</b><small>${d.status === 'offline' ? 'Geen signaal, ' : ''}${d.last_seen ? ago(d.last_seen) : 'Wacht op eerste meting'}${d.last.battery < 20 ? `, batterij ${fmt('battery', d.last.battery)}` : ''}</small></span><strong class="${d.status}">${d.value === undefined ? '' : fmt(TYPES[d.type].primary, d.value)}</strong></button></li>`;
  function overzicht(el) {
    const { S, P } = x;
    if (P.none || !S.devices.length) {
      const n = S.devices.length;
      put(el, html`<section class="begin">${bak(P.none ? 0 : 35, 'ok')}<h2>${P.none ? 'Welkom bij BOR-IoT' : 'Koppel je eerste sensor'}</h2>
        <p>${P.none ? 'Maak eerst een project of gemeente aan. Daarna koppel je je sensoren.' : `Vul de sensorcode in en tik aan waar de bak staat in ${P.name}.`}</p>
        ${P.none ? x.can('beheerder') && html`<button class="btn" data-act="newproject">Project aanmaken</button>` : x.can('medewerker') && html`<button class="btn" data-act="add">Sensor koppelen</button>`}</section>`);
      return { update: () => (P.none ? x.P.none : x.S.devices.length === n) || x.go() };
    }
    put(el, html`<div id="mhero"></div>${S.devices.length > 8 && html`<label class="zoek">${icon('search', 20)}<input id="mzoek" type="search" placeholder="Zoek een bak" aria-label="Zoek een bak" value="${zoek}"></label>`}<div class="chips" id="mchips"></div><ul class="lijst" id="mlijst"></ul>`);
    const update = () => {
      const all = x.S.devices; if (!all.length) return x.go();
      const tel = s => all.filter(d => d.status === s).length;
      if (kies && !tel(kies)) kies = '';
      renew($('#mhero'), html`${x.ritten(true)}${hero()}`);
      const soort = Object.keys(ORDE).filter(tel);
      renew($('#mchips'), soort.length > 1 && html`<button data-act="mkies" data-v="" aria-pressed="${!kies}">Alle ${all.length}</button>${soort.map(s => html`<button data-act="mkies" data-v="${s}" aria-pressed="${kies === s}">${STATUS[s]} ${tel(s)}</button>`)}`);
      const l = all.filter(d => (!kies || d.status === kies) && d.name.toLowerCase().includes(zoek.toLowerCase())).sort((a, b) => ORDE[a.status] - ORDE[b.status] || (b.value ?? -1) - (a.value ?? -1));
      renew($('#mlijst'), l.length ? l.map(rij) : html`<li class="empty">Geen bak met die naam.</li>`);
    };
    if ($('#mzoek')) $('#mzoek').oninput = e => { zoek = e.target.value; update(); }; else zoek = '';
    update();
    return { update };
  }

  /* ---------- meer ---------- */
  function meer(el) {
    const { S, P } = x, los = matchMedia('(display-mode: standalone)').matches || navigator.standalone, ios = /iPhone|iPad/.test(navigator.userAgent);
    const link = (href, ic, naam, uitleg) => html`<li><a href="#${href}"><i>${icon(ic, 22)}</i><span><b>${naam}</b>${uitleg && html`<small>${uitleg}</small>`}</span>${icon('next', 20)}</a></li>`;
    put(el, html`<section class="wie"><span class="avatar">${S.me.name[0].toUpperCase()}</span><div><b>${S.me.name}</b><small>${S.org.name}</small></div></section>
      <h2 class="kopje">Werk</h2><ul class="menu">${!x.PRE && html`<li><a href="#meer" data-act="scan"><i>${icon('qr', 22)}</i><span><b>Scan een bak</b><small>Met de QR-sticker</small></span>${icon('next', 20)}</a></li>`}${link('rondes', 'route', 'Rondes', 'De kortste weg langs volle bakken')}${link('planning', 'calendar', 'Planning', 'Wanneer elke bak vol raakt')}${link('problemen', 'let', 'Problemen', x.problemen() ? `${x.problemen()} open` : 'Kapot, graffiti of afval ernaast')}${link('apparaten', 'list', 'Meetwaarden', 'Alle sensoren in een tabel')}${link('analyse', 'chart', 'Analyse', 'Welke bakken vaker of minder vaak legen')}${link('regels', 'bell', 'Slimme regels', 'Wanneer je een melding krijgt')}</ul>
      <h2 class="kopje">Beheer</h2><ul class="menu">${link('sensoren', 'accu', 'Sensorbeheer', 'Batterij, bereik en instellingen')}${link('projecten', 'layers', 'Projecten en gemeentes', P.none ? 'Nog geen project' : `Nu: ${P.name} (${KINDS[P.kind].toLowerCase()})`)}${link('instellingen', 'gear', 'Instellingen', 'Meldingen, huisstijl, wachtwoord en team')}</ul>
      ${!los && !x.PRE && html`<details class="install"><summary><i>${icon('phone', 22)}</i><span><b>Zet BOR-IoT op je beginscherm</b><small>Dan opent hij als een gewone app</small></span></summary><ol class="steps">${ios
        ? html`<li>Open deze pagina in Safari en tik op het deelknopje (vierkant met pijl omhoog).</li><li>Kies <q>Zet op beginscherm</q>.</li><li>Tik op <q>Voeg toe</q>.</li>`
        : html`<li>Tik in Chrome rechtsboven op de drie puntjes.</li><li>Kies <q>Toevoegen aan startscherm</q> of <q>App installeren</q>.</li>`}</ol></details>`}
      ${!x.PRE && html`<button class="uit" data-act="logout">Uitloggen</button>`}`);
    return {};
  }

  /* ---------- sensor ---------- */
  const delen = [['24h', 'Dag'], ['7d', 'Week'], ['30d', 'Maand']];
  function apparaat(el, id, tabs) {
    const D = x.D, t = TYPES[x.byId(id).type], m = t.primary, pub = x.byId(id).config.public, op = x.can('medewerker') && !pub, keep = {}, view = {};
    put(el, html`${tabs}<section class="stand2" id="mstand"></section>
      <div class="doen">${op && (t.visit && html`<button class="btn" data-act="visit" data-id="${id}">${icon('check')}${t.waters ? 'Water gegeven' : 'Geleegd'}</button>`)}<button class="btn quiet" data-act="navigeer" data-id="${id}">${icon('nav')}Route</button><button class="btn quiet" data-act="opkaart" data-id="${id}">${icon('map')}Kaart</button></div>${op && html`<button class="btn quiet demoknop" data-act="pnieuw" data-id="${id}">${icon('let')}Probleem melden</button>`}${op && x.byId(id).demo && html`<button class="btn quiet demoknop" data-act="demo2" data-id="${id}">Demosensor bedienen</button>`}
      <div id="malarm"></div>
      <section class="vlak"><header><h2>Verloop</h2><div class="seg small">${delen.map(([k, l]) => html`<button data-act="mduur" data-v="${k}" aria-pressed="${k === D.range}">${l}</button>`)}</div></header><div class="plot" id="mplot"></div></section>
      <section class="vlak"><dl id="mlijst2"></dl></section>`);
    view.update = () => {
      const d = x.byId(id); if (!d) { location.hash = 'kaart'; return; }
      $('#title').textContent = d.name;
      const eta = x.etaText(d);
      renew($('#mstand'), html`${beeld(d)}<div><strong>${fmt(m, d.value)}</strong>${badge(d.status)}<small>${d.last_seen ? 'Gemeten ' + ago(d.last_seen) : 'Nog geen meting'}</small>${eta && d.status !== 'crit' && html`<small class="eta">${eta[0].toUpperCase() + eta.slice(1)}</small>`}</div>`);
      renew($('#malarm'), x.S.alerts.filter(a => a.device === id).map(a => html`<div class="melding ${a.metric === 'offline' ? 'offline' : a.severity}"><span><b>${x.alertText(a)}</b><small>${a.ack_by ? 'Opgepakt door ' + a.ack_by : ago(a.opened)}</small></span>${!a.ack_by && x.can('medewerker') && html`<button class="btn small quiet" data-act="ack" data-id="${a.id}">Oppakken</button>`}</div>`));
      renew($('#mlijst2'), html`${t.metrics.filter(k => k !== m && d.last[k] !== undefined).map(k => html`<div><dt>${METRICS[k].label}</dt><dd>${fmt(k, d.last[k])}</dd></div>`)}${d.last.distance_cm !== undefined && html`<div><dt>Afstand tot het afval</dt><dd>${nl(d.last.distance_cm, 1)} cm</dd></div>`}${d.config.every_h && html`<div><dt>Meet om de</dt><dd>${d.config.every_h < 1 ? d.config.every_h * 60 + ' min' : d.config.every_h + ' uur'}</dd></div>`}`);
      if ($('#mplot .empty')) teken();
    };
    async function teken() {
      const range = D.range, pts = await x.api('GET', `/devices/${id}/series?metric=${m}&range=${range}`).catch(() => []), box = $('#mplot');
      if (!box || range !== D.range) return;
      const d = x.byId(id); if (!d) return;
      view.redraw = plot(box, [{ metric: m, name: d.name, pts }], { keep, limits: rulesFor(x.S.rules, d.type, d.config, m).map(r => ({ value: r.value, label: `${STATUS[r.severity]} ${fmt(m, r.value)}` })) });
    }
    view.duur = () => { keep.win = [0, 1]; teken(); }; view.every = teken; view.resize = () => view.redraw?.();
    view.update(); teken();
    return view;
  }

  const act = {
    terug,
    mkies: e => { kies = e.dataset.v; x.view.update(); },
    mduur: e => { x.D.range = e.dataset.v; e.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === e)); x.view.duur(); },
    ronde: e => {
      const boom = e?.dataset.v === 'tree'; x.R.keuze = null; x.R.type = boom ? 'tree' : 'bin';
      if (boom) { const g = rulesFor(x.S.rules, 'tree', {}, 'soil').map(r => r.value); if (g.length) x.R.tree = Math.max(10, Math.min(50, Math.ceil(Math.max(...g) / 5) * 5)); location.hash = 'rondes'; return; }
      const g = rulesFor(x.S.rules, 'bin', {}, 'fill').map(r => r.value); if (g.length) x.R.bin = Math.max(10, Math.min(95, Math.floor(Math.min(...g) / 5) * 5)); location.hash = 'rondes'; },
  };
  return { shell, scherm, nav, overzicht, meer, apparaat, act };
}
