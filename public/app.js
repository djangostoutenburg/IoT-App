import { TYPES, METRICS, PLANS, ROLES, fmt, rulesFor } from './shared/types.js';
import { planRoute } from './shared/route.js';
import { html, put, renew, $, icon, badge, mini, ago, until, when, nl, toast, lineChart, STATUS } from './ui.js';
import { meter, pie, widget } from './widgets.js';
import { makeMap, markers, fit, drawRoute, pickPoint } from './map.js';

async function http(method, path, body) {
  const r = await fetch('api' + path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  const data = await r.json().catch(() => ({ error: 'De server gaf geen leesbaar antwoord' }));
  if (r.status === 401 && S) { S = null; login(); }
  if (!r.ok) throw new Error(data.error);
  return data;
}
const PRE = window.borPreview;                       // alleen gezet in de losse voorbeeldversie
const api = PRE ? PRE.api : http;
let S = null, view = null, map = null, openId = null, source = null, stateSeq = 0;

const can = role => ROLES[S.me.role] >= ROLES[role];
const byId = id => S.devices.find(d => d.id === Number(id));
const ORDER = { crit: 0, warn: 1, offline: 2, new: 3, ok: 4 };

async function load() {
  const seq = ++stateSeq, s = await api('GET', '/state');
  if (seq !== stateSeq) return;
  for (const d of s.devices) {
    const a = s.alerts.filter(x => x.device === d.id);
    d.silent = a.some(x => x.metric === 'offline');
    d.value = d.last[TYPES[d.type].primary];
    d.status = !d.last_seen ? 'new' : a.some(x => x.severity === 'crit') ? 'crit' : d.silent ? 'offline' : a.length ? 'warn' : 'ok';
  }
  S = s;
}
let pending;
function refresh() { // bundel snelle opeenvolgende wijzigingen
  pending ??= setTimeout(async () => { pending = null; try { await load(); view?.update?.(); updateNav(); wizardLive(); } catch { /* volgende melding probeert opnieuw */ } }, 400);
}
function live() {
  source?.close?.();
  if (PRE) return PRE.live(refresh);
  source = new EventSource('api/stream');
  source.onmessage = refresh;
  let lost = false;
  source.onerror = () => { lost = true; };
  source.onopen = () => { if (lost) refresh(); lost = false; };
}

const alertText = a => a.metric === 'offline' ? 'Geen signaal meer' : `${METRICS[a.metric].label} ${fmt(a.metric, a.value)}`;
const etaText = d => d.eta && (d.type === 'bin' ? 'bijna vol ' : 'te droog ') + until(d.eta);

/* ---------- schil ---------- */
const NAV = [['overzicht', 'Dashboard', 'map'], ['meldingen', 'Meldingen', 'bell'], ['rondes', 'Rondes', 'route'], ['apparaten', 'Apparaten', 'list'], ['instellingen', 'Instellingen', 'gear']];
const VIEWS = { overzicht, apparaten, rondes, meldingen, instellingen, apparaat };
const opened = new Set();

function shell() {
  put($('#app'), html`<div class="shell">
    <nav class="nav" aria-label="Hoofdmenu">
      <a class="logo" href="#overzicht"><span class="mark"><i></i><i></i><i></i></span><span>BOR-IoT<small>Beheer openbare ruimte</small></span></a>
      ${NAV.map(([id, label, ic]) => html`<a href="#${id}" data-nav="${id}">${icon(ic)}<span>${label}</span><em></em></a>`)}
      <div class="tree" id="tree"></div>
      <div class="who"><b>${S.org.name}</b><button data-act="logout">Uitloggen</button></div>
    </nav>
    <div class="page"><header class="topbar"><button class="iconbtn fold" data-act="fold" aria-label="Menu in- of uitklappen">${icon('menu')}</button><h1 id="title"></h1>
      <label class="find">${icon('search')}<input id="find" type="search" list="names" placeholder="Zoek een plek" aria-label="Zoek een plek"><datalist id="names"></datalist></label>
      <span class="avatar" title="${S.me.name}">${S.me.name.split(/[\s-]+/).slice(0, 2).map(w => w[0].toUpperCase()).join('')}</span></header>
    <main id="view" tabindex="-1"></main></div></div>`);
  $('#find').onchange = e => {
    const v = e.target.value.trim().toLowerCase(), d = v && (S.devices.find(x => x.name.toLowerCase() === v) ?? S.devices.find(x => x.name.toLowerCase().includes(v)));
    if (d) { openDevice(d.id); e.target.value = ''; } else if (v) toast('Geen plek met die naam');
  };
}
function updateNav() {
  const now = location.hash.slice(1).split('-')[0] || 'overzicht', open = S.alerts.filter(a => !a.ack_by).length;
  document.querySelectorAll('[data-nav]').forEach(a => {
    a.toggleAttribute('aria-current', a.dataset.nav === now);
    if (a.dataset.nav === 'meldingen') $('em', a).textContent = open || '';
  });
  renew($('#names'), S.devices.map(d => html`<option value="${d.name}">${TYPES[d.type].label}</option>`));
  renew($('#tree'), S.devices.length > 0 && html`<h2>Locaties</h2>${present().map(t => {
    const l = S.devices.filter(d => d.type === t), on = opened.has(t);
    return html`<button class="group" data-act="group" data-v="${t}" aria-expanded="${on}">${icon(t)}<span>${TYPES[t].plural}</span><small>${l.length}</small>${icon('down', 18)}</button>
      ${on && html`<ul>${l.slice(0, 40).map(d => html`<li><button data-act="open" data-id="${d.id}" ${d.id === openId && 'aria-current'}><i class="${d.status}"></i><span>${d.name}</span></button></li>`)}${l.length > 40 && html`<li><button data-act="more" data-v="${t}"><span>Toon alle ${l.length}</span></button></li>`}</ul>`}`;
  })}`);
}
const present = () => Object.keys(TYPES).filter(t => S.devices.some(d => d.type === t));
function go() {
  if (!S) return;
  const [name, id] = location.hash.slice(1).split('-'), v = Object.hasOwn(VIEWS, name) && (name !== 'apparaat' || byId(id)) ? name : 'overzicht';
  map?.remove(); map = null; openId = v === 'apparaat' ? Number(id) : null; document.body.classList.remove('maxed');
  $('#view').className = 'v-' + v;
  $('#title').textContent = openId ? byId(openId).name : NAV.find(n => n[0] === v)[1];
  if (openId) opened.add(byId(openId).type);
  view = VIEWS[v]($('#view')) ?? null;
  updateNav(); $('#view').scrollTop = 0;
}
addEventListener('hashchange', go);

/* ---------- dashboard ---------- */
const RANGES = [['24h', 'Laatste dag'], ['7d', 'Laatste week'], ['30d', 'Laatste maand']];
const B = { range: '24h', chart: null, pie: 'status' };
let filter = null;
const ST = [['crit', 'var(--crit)'], ['warn', 'var(--warn)', '#141b2d'], ['offline', 'var(--off)'], ['new', 'var(--violet)'], ['ok', 'var(--good)', 'var(--goodink)']];
const TC = { bin: 'var(--s1)', tree: 'var(--s2)', climate: 'var(--s3)', air: 'var(--s4)', water: 'var(--s5)', energy: 'var(--s6)' };
const period = v => html`<label class="period">Periode<select id="period">${RANGES.map(([k, l]) => html`<option value="${k}" ${k === v && 'selected'}>${l}</option>`)}</select></label>`;
const liveBadge = () => PRE ? html`<span class="live still">Momentopname ${when(PRE.taken)}</span>` : html`<span class="live">Live</span>`;
const asks = d => d.status !== 'ok' && d.status !== 'new';

function overzicht(el) {
  const types = present();
  if (filter && !types.includes(filter)) filter = null;
  const list = () => S.devices.filter(d => !filter || d.type === filter);
  // Bij 'Alles' tonen we twee meters: temperatuur en het eerste andere type dat er is.
  const meters = filter ? [filter] : [types.includes('climate') && 'climate', types.find(t => t !== 'climate')].filter(Boolean);
  if (!types.includes(B.chart) || filter) B.chart = filter ?? meters[0];
  put(el, html`<nav class="tabs" aria-label="Type">${[null, ...types].map(t => html`<button data-act="filter" data-v="${t ?? ''}" aria-pressed="${filter === t}">${t ? icon(t) : icon('map')}${t ? TYPES[t].plural : 'Alles'}</button>`)}
      ${can('medewerker') && html`<button class="btn line" data-act="add">${icon('plus')}Apparaat koppelen</button>`}</nav>
    <div class="tools">${period(B.range)}${liveBadge()}<p id="lead"></p></div>
    ${S.devices.length ? html`<div class="board">
      ${widget('pie', 'Verdeling', '', meters.length === 2 ? 'p3' : 'c3', !filter && html`<div class="seg small"><button data-act="piemode" data-v="status" aria-pressed="${B.pie === 'status'}">Status</button><button data-act="piemode" data-v="type" aria-pressed="${B.pie === 'type'}">Type</button></div>`)}
      ${meters.map(t => widget('m-' + t, title(t), '', meters.length === 2 ? 'c2' : 'c3'))}
      ${widget('chart', 'Verloop', html`<div class="plot"></div>`, meters.length === 2 ? 'c5' : 'c6', !filter && types.length > 1 && html`<select id="chartof" aria-label="Type in grafiek">${types.map(t => html`<option value="${t}" ${t === B.chart && 'selected'}>${TYPES[t].plural}</option>`)}</select>`)}
      ${widget('alarm', 'Meldingen', '', 'c5')}
      ${widget('map', 'Kaart', html`<div id="map"></div>`, 'c7 flush')}</div>`
    : html`<section class="widget start"><h2>Koppel je eerste apparaat</h2><p>Kies wat je wilt meten, prik de plek op de kaart en je krijgt een sleutel voor de sensor. Je kunt bij Instellingen ook openbare sensoren uit de buurt laten meelopen.</p>
      ${can('medewerker') && html`<button class="btn" data-act="add">${icon('plus')}Apparaat koppelen</button>`}</section>`}`);
  if (!S.devices.length) return { update: () => S.devices.length && go() };
  map = makeMap($('#map'), S);
  const draw = markers(map, openDevice);
  const n = types.length;
  function update() {
    if (present().length !== n) return go();
    const l = list(), bad = l.filter(asks).length;
    renew($('#lead'), `${bad ? `${bad} van ${l.length} vragen aandacht` : `Alle ${l.length} in orde`}${S.org.demo ? '. Gesimuleerde gegevens' : S.org.public ? '. Echte metingen uit openbare bronnen' : ''}`);
    renew($('#b-pie'), pie(filter || B.pie === 'status' ? ST.map(([k, color, ink]) => ({ key: k, label: STATUS[k], n: l.filter(d => d.status === k).length, color, ink }))
      : types.map(t => ({ key: t, label: TYPES[t].plural, n: l.filter(d => d.type === t).length, color: TC[t], ink: t === 'air' || t === 'tree' || t === 'climate' || t === 'water' ? '#141b2d' : '#fff' })), filter || B.pie === 'status' ? 'pickstatus' : 'filter'));
    for (const t of meters) {
      const [v, d] = extreme(t), m = TYPES[t].primary;
      renew($('#b-m-' + t), html`${meter(t, m, v, rulesFor(S.rules, t, d?.config, m))}<p class="under">${d ? html`<button class="link" data-act="open" data-id="${d.id}">${d.name}</button> ${ago(d.last_seen)}` : 'gemiddeld nu'}</p>`);
    }
    renew($('#b-alarm'), timeline(S.alerts.filter(a => l.some(d => d.id === a.device))));
    draw(l, !!filter);
  }
  async function chart() {
    const t = B.chart, range = B.range, pts = await api('GET', `/trend?type=${t}&range=${range}`).catch(() => []), p = $('#b-chart .plot');
    if (!p || t !== B.chart || range !== B.range) return;
    // Een bron zonder historie begint leeg; open dan met een type dat al wel een verloop heeft.
    const other = types.find(x => x !== t && ['water', 'air'].includes(x));
    if (pts.length < 2 && !B.tried && !filter && other) { B.tried = true; B.chart = other; $('#chartof').value = other; return chart(); }
    const m = TYPES[t].primary;
    $('#w-chart h2').textContent = `${METRICS[m].label}, gemiddeld`;
    lineChart(p, pts, { metric: m, height: Math.max(230, p.parentElement.clientHeight - 30), span: range !== '24h' });
  }
  $('#period').onchange = e => { B.range = e.target.value; chart(); };
  if ($('#chartof')) $('#chartof').onchange = e => { B.chart = e.target.value; chart(); };
  $('#b-alarm').addEventListener('mouseover', e => { const id = e.target.closest('[data-id]')?.dataset.id; document.querySelectorAll('[data-pin]').forEach(p => p.classList.toggle('hot', p.dataset.pin === id)); });
  update(); fit(map, list()); chart();
  return { update, resize: chart, chart, every: chart };
}
// Temperatuur als gemiddelde, de rest als de plek die het eerst aandacht vraagt.
const title = t => ({ bin: 'Volste bak', tree: 'Droogste boom', climate: 'Temperatuur', air: 'Meeste fijnstof', water: 'Hoogste water', energy: 'Hoogste verbruik' })[t];
function extreme(t) {
  const l = S.devices.filter(d => d.type === t && d.value !== undefined && !d.silent);
  if (!l.length) return [undefined, null];
  if (t === 'climate') return [Math.round(l.reduce((s, d) => s + d.value, 0) / l.length * 10) / 10, null];
  const d = l.reduce((a, b) => (t === 'tree' ? b.value < a.value : b.value > a.value) ? b : a);
  return [d.value, d];
}
const timeline = l => l.length ? html`<ul class="timeline">${[...l].sort((a, b) => !!a.ack_by - !!b.ack_by || (b.severity === 'crit') - (a.severity === 'crit') || b.opened - a.opened).slice(0, 30).map(a => {
  const d = byId(a.device), s = a.metric === 'offline' ? 'offline' : a.severity;
  return html`<li><time>${when(a.opened)}</time><i class="${s}"></i><button data-act="open" data-id="${a.device}"><b>${alertText(a)}</b><small>${icon(d.type, 16)}${d.name}${a.ack_by && ', opgepakt door ' + a.ack_by}</small></button>${badge(s)}</li>`; })}</ul>`
  : html`<p class="empty">Geen open meldingen.</p>`;

/* ---------- apparaten ---------- */
const q = { text: '', type: '', status: '' };
function apparaten(el) {
  put(el, html`<header class="tabs"><p class="note" id="count"></p><button class="btn quiet" data-act="export">Exporteer CSV</button>
      ${can('medewerker') && html`<button class="btn" data-act="add">${icon('plus')}Koppelen</button>`}</header>
    <div class="tools"><input id="q" type="search" placeholder="Zoek op naam" aria-label="Zoek op naam" value="${q.text}">
      <select id="qt" aria-label="Type"><option value="">Alle types</option>${Object.entries(TYPES).map(([k, t]) => html`<option value="${k}" ${q.type === k && 'selected'}>${t.plural}</option>`)}</select>
      <select id="qs" aria-label="Status"><option value="">Elke status</option>${Object.entries(STATUS).map(([k, t]) => html`<option value="${k}" ${q.status === k && 'selected'}>${t}</option>`)}</select></div>
    <div class="panel"><table class="devices"><thead><tr><th>Naam</th><th class="wide">Type</th><th>Stand</th><th>Status</th><th class="xwide">Verwachting</th><th class="wide num">Batterij</th><th class="wide">Laatste meting</th></tr></thead><tbody id="tb"></tbody></table></div>`);
  const update = () => {
    $('#count').textContent = `${S.devices.length} apparaten`;
    const list = S.devices.filter(d => (!q.type || d.type === q.type) && (!q.status || d.status === q.status) && d.name.toLowerCase().includes(q.text.toLowerCase()))
      .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name, 'nl'));
    put($('#tb'), list.length ? list.map(d => html`<tr><td><button class="link" data-act="open" data-id="${d.id}">${icon(d.type)}<span>${d.name}</span></button></td><td class="wide">${TYPES[d.type].label}</td>
      <td><span class="stand">${mini(d)}${fmt(TYPES[d.type].primary, d.value)}</span></td><td>${badge(d.status)}</td><td class="xwide">${d.status !== 'crit' && etaText(d) || '–'}</td><td class="wide num">${fmt('battery', d.last.battery)}</td><td class="wide">${ago(d.last_seen)}</td></tr>`)
      : html`<tr><td colspan="7" class="empty">${S.devices.length ? 'Geen apparaten met deze filters.' : 'Nog geen apparaten gekoppeld.'}</td></tr>`);
  };
  $('#q').oninput = e => { q.text = e.target.value; update(); };
  $('#qt').onchange = e => { q.type = e.target.value; update(); };
  $('#qs').onchange = e => { q.status = e.target.value; update(); };
  update();
  return { update };
}

/* ---------- rondes ---------- */
const R = { type: 'bin', bin: 60, tree: 25 };
const doneNow = new Set();
function rondes(el) {
  put(el, html`<section class="stage panel"><div id="map"></div></section><aside class="side panel" id="side">
    <div class="seg"><button data-act="rtype" data-v="bin" aria-pressed="${R.type === 'bin'}">${icon('bin')}Legen</button><button data-act="rtype" data-v="tree" aria-pressed="${R.type === 'tree'}">${icon('tree')}Water geven</button></div>
    <label class="slider"><span id="rl"></span><input id="rs" type="range" min="10" max="${R.type === 'bin' ? 95 : 50}" step="5" value="${R[R.type]}"></label><div id="rb"></div></aside>`);
  map = makeMap($('#map'), S);
  let layer, key = '';
  const depot = { lat: S.org.lat, lng: S.org.lng };
  const update = () => {
    const bin = R.type === 'bin', lim = R[R.type], t = TYPES[R.type], all = S.devices.filter(d => d.type === R.type && d.value !== undefined);
    const pick = all.filter(d => bin ? d.value >= lim : d.value <= lim), route = planRoute(depot, pick), full = planRoute(depot, all);
    $('#rl').textContent = bin ? `Bakken vanaf ${lim}% vol` : `Bomen met bodemvocht tot ${lim}%`;
    const saved = full.km ? Math.round((1 - route.km / full.km) * 100) : 0;
    put($('#rb'), !pick.length ? html`<p class="empty">${all.length ? 'Niets te doen bij deze grens.' : `Koppel eerst ${t.plural.toLowerCase()}.`}</p>` : html`
      <dl class="figs"><div><dt>Stops</dt><dd>${pick.length}<small> van ${all.length}</small></dd></div><div><dt>Afstand</dt><dd>${nl(route.km, 1)}<small> km</small></dd></div><div><dt>Korter dan alles langs</dt><dd>${saved}<small>%</small></dd></div></dl>
      <p class="note">Hemelsbreed berekend vanaf het startpunt. Over de weg is het langer.</p>
      <ol class="stops">${route.stops.map((d, i) => html`<li class="${doneNow.has(d.id) && 'done'}"><span class="stop ${d.status}">${i + 1}</span><button class="link" data-act="open" data-id="${d.id}"><span><b>${d.name}</b><small>${fmt(t.primary, d.value)}${etaText(d) ? ', ' + etaText(d) : ''}</small></span></button>
        <a class="btn quiet small" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${d.lat},${d.lng}">Route</a>
        ${can('medewerker') && html`<button class="btn small" data-act="visit" data-id="${d.id}" ${doneNow.has(d.id) && 'disabled'}>${doneNow.has(d.id) ? 'Klaar' : t.visit}</button>`}</li>`)}</ol>`);
    const k = route.stops.map(s => s.id + s.status).join();
    if (k !== key) { layer?.remove(); layer = drawRoute(map, depot, route.stops, openDevice); key = k; }
  };
  $('#rs').oninput = e => { R[R.type] = +e.target.value; update(); };
  update(); fit(map, [depot, ...S.devices.filter(d => d.type === R.type)]);
  return { update };
}

/* ---------- meldingen ---------- */
function meldingen(el) {
  put(el, html`<div class="duo"><section class="panel"><h2>Open</h2><div id="open"></div></section><section class="panel"><h2>Opgelost</h2><div id="hist"></div></section></div>`);
  const item = a => { const d = byId(a.device); return d && html`<li>${a.closed ? '' : badge(a.metric === 'offline' ? 'offline' : a.severity)}<button class="link" data-act="open" data-id="${d.id}">${icon(d.type)}<span><b>${d.name}</b><small>${alertText(a)}</small></span></button>
    <span class="time">${a.closed ? `${when(a.opened)}, opgelost na ${until(Date.now() + a.closed - a.opened).replace('over ', '')}` : ago(a.opened)}</span>
    ${!a.closed && (a.ack_by ? html`<span class="time">Opgepakt door ${a.ack_by}</span>` : can('medewerker') && html`<button class="btn small" data-act="ack" data-id="${a.id}">Oppakken</button>`)}</li>`; };
  const update = () => {
    const l = [...S.alerts].sort((a, b) => !!a.ack_by - !!b.ack_by || (b.severity === 'crit') - (a.severity === 'crit') || b.opened - a.opened);
    put($('#open'), l.length ? html`<ul class="alerts">${l.map(item)}</ul>` : html`<p class="empty">Geen open meldingen.</p>`);
  };
  update();
  api('GET', '/alerts').then(h => $('#hist') && put($('#hist'), h.length ? html`<ul class="alerts">${h.map(item)}</ul>` : html`<p class="empty">Nog niets opgelost.</p>`)).catch(e => toast(e.message));
  return { update };
}

/* ---------- instellingen ---------- */
function instellingen(el) {
  const admin = can('beheerder'), plan = PLANS[S.org.plan], used = S.devices.filter(d => !d.config.public).length;
  put(el, html`<div class="settings">
    <section class="panel full"><h2>Abonnement ${plan.label}</h2><p>${used} van ${nl(plan.devices)} apparaten in gebruik</p><div class="meter"><i style="width:${Math.min(100, used / plan.devices * 100)}%"></i></div></section>
    ${admin && html`<section class="panel"><h2>Organisatie</h2><form data-form="org"><label>Naam<input name="name" value="${S.org.name}" required></label>
      <div class="two"><label>Startpunt breedtegraad<input name="lat" type="number" step="any" value="${S.org.lat}" required></label><label>Lengtegraad<input name="lng" type="number" step="any" value="${S.org.lng}" required></label></div>
      <label>Webhook voor meldingen<input name="webhook_url" type="url" placeholder="https://…" value="${S.org.webhook_url ?? ''}"><small>Nieuwe meldingen gaan hier als JSON heen, met een tekstveld dat Slack direct begrijpt.</small></label>
      <div class="acts"><button class="btn">Opslaan</button><button type="button" class="btn quiet" data-act="hooktest">Stuur testbericht</button></div></form></section>`}
    <section class="panel"><h2>Wachtwoord wijzigen</h2><form data-form="password"><label>Huidig wachtwoord<input name="current" type="password" autocomplete="current-password" required></label><label>Nieuw wachtwoord<input name="password" type="password" minlength="10" autocomplete="new-password" required></label><button class="btn">Wijzigen</button></form></section>
    ${admin && html`<section class="panel full"><h2>Openbare sensoren in de buurt</h2><p>Laat echte metingen rond je startpunt meelopen: temperatuur en fijnstof van Sensor.Community, fijnstof van Luchtmeetnet en waterstanden van Rijkswaterstaat. Ze tellen niet mee voor je abonnement.</p>
      <label class="check"><input type="checkbox" id="public" ${S.org.public && 'checked'}><span>Openbare sensoren tonen</span></label></section>`}
    <section class="panel full"><h2>Wanneer krijg je een melding</h2><div class="rules">${Object.entries(TYPES).map(([k, t]) => html`<div><h3>${icon(k)}${t.plural}</h3>${S.rules.filter(r => r.type === k).map(r => html`<div class="rule">
      <label class="check"><input type="checkbox" data-rule="${r.id}" data-k="enabled" ${r.enabled && 'checked'} ${!admin && 'disabled'}><span>${METRICS[r.metric].label} ${r.op === '>' ? 'vanaf' : 'tot'}</span></label>
      <span class="unit"><input type="number" step="any" data-rule="${r.id}" data-k="value" value="${r.value}" aria-label="Grens ${METRICS[r.metric].label}" ${!admin && 'disabled'}>${METRICS[r.metric].unit}</span>${badge(r.severity)}</div>`)}</div>`)}</div></section>
    ${admin && html`<section class="panel"><h2>LoRaWAN via The Things Stack</h2><p>Maak daar een webhook (JSON) met pad <code>${origin()}/api/v1/ttn</code>, zet alleen “Uplink message” aan en voeg de header <code>Authorization: Bearer &lt;token&gt;</code> toe.</p>
      <div id="token"></div><button class="btn quiet" data-act="token" ${S.org.has_token && 'data-sure'}>${S.org.has_token ? 'Vervang token' : 'Maak token'}</button></section>
    <section class="panel"><h2>Team</h2><ul class="team" id="team"></ul><form data-form="user"><div class="two"><label>Naam<input name="name" required></label><label>E-mailadres<input name="email" type="email" required></label></div>
      <label>Rol<select name="role"><option value="medewerker">Medewerker: meldingen, rondes en apparaten</option><option value="kijker">Kijker: alleen bekijken</option><option value="beheerder">Beheerder: alles</option></select></label><button class="btn">Collega toevoegen</button><div id="newuser"></div></form></section>`}</div>`);
  if (admin) team();
  if (admin) $('#public').onchange = async e => {
    try { await api('PUT', '/org/public', { on: e.target.checked }); toast(e.target.checked ? 'Sensoren worden opgehaald, dit duurt ongeveer een minuut' : 'Openbare sensoren verwijderd'); refresh(); }
    catch (err) { e.target.checked = !e.target.checked; toast(err.message); }
  };
  el.onchange = async e => {
    const i = e.target.closest('[data-rule]'); if (!i) return;
    try { await api('PUT', '/rules/' + i.dataset.rule, i.dataset.k === 'enabled' ? { enabled: i.checked } : { value: parseFloat(i.value) }); toast('Grens opgeslagen'); }
    catch (err) { toast(err.message); const r = S.rules.find(x => x.id == i.dataset.rule); if (i.dataset.k === 'value') i.value = r.value; else i.checked = !!r.enabled; }
  };
  return {};
}
const team = () => api('GET', '/users').then(l => $('#team') && put($('#team'), l.map(u => html`<li><span><b>${u.name}</b><small>${u.email}, ${u.role}</small></span>${u.id !== S.me.id && html`<button class="btn quiet small" data-act="deluser" data-sure data-id="${u.id}">Verwijder</button>`}</li>`))).catch(e => toast(e.message));
const origin = () => PRE ? 'https://jouw-domein.nl' : location.origin;
const secret = (v, note) => html`<div class="secret"><code>${v}</code><button type="button" class="btn small" data-act="copy" data-v="${v}">Kopieer</button></div><small>${note}</small>`;

/* ---------- apparaat ---------- */
const D = { tab: 'dashboard', metric: null, range: '24h' };
function openDevice(id) { D.tab = 'dashboard'; location.hash = 'apparaat-' + id; }
function apparaat(el) {
  const id = openId, d = byId(id), t = TYPES[d.type], op = can('medewerker'), pub = d.config.public;
  if (!t.metrics.includes(D.metric) || D.last !== id) D.metric = t.primary;
  D.last = id;
  const rules = m => rulesFor(S.rules, d.type, byId(id).config, m);
  const tabs = [['dashboard', 'Dashboard', 'map'], ['gegevens', 'Meetwaarden', 'list'], ['logboek', 'Logboek', 'bell'], (op && !pub || can('beheerder')) && ['aanpassen', 'Instellingen', 'gear']].filter(Boolean);
  if (!tabs.some(x => x[0] === D.tab)) D.tab = 'dashboard';
  const metrics = t.metrics.filter(m => m === t.primary || d.last[m] !== undefined);
  const meters = metrics.filter(m => m !== 'battery').slice(0, 2);
  const pick = html`<select id="dm" aria-label="Meetwaarde">${metrics.map(m => html`<option value="${m}" ${m === D.metric && 'selected'}>${METRICS[m].label}</option>`)}</select>`;
  put(el, html`<nav class="tabs" aria-label="Onderdeel">${tabs.map(([k, l, ic]) => html`<button data-act="dtab" data-v="${k}" aria-pressed="${k === D.tab}">${icon(ic)}${l}</button>`)}</nav>
    <div class="tools">${['dashboard', 'gegevens'].includes(D.tab) && period(D.range)}${liveBadge()}<p id="dlead"></p></div>
    ${D.tab === 'dashboard' ? html`<div class="board">${meters.map(m => widget('m-' + m, METRICS[m].label, '', meters.length === 1 ? 'c4' : 'c3'))}
      ${widget('chart', 'Verloop', html`<div class="plot"></div>`, meters.length === 1 ? 'c8' : 'c6', pick)}
      ${widget('now', 'Status', '', 'c5')}${widget('map', 'Kaart', html`<div id="map"></div>`, 'c7 flush')}</div>`
    : D.tab === 'gegevens' ? widget('table', 'Meetwaarden', '', '', pick)
    : D.tab === 'logboek' ? widget('log', 'Logboek', html`<ul class="log" id="dlog"></ul>`)
    : pub ? html`<section class="widget start"><h2>Openbare sensor</h2><p>Deze sensor is van ${pub.source}. Naam, plek en metingen komen daar vandaan. De plek is bij Sensor.Community bij benadering.</p><button class="btn danger" data-act="deldevice" data-sure data-id="${id}">Verwijder uit BOR-IoT</button></section>`
    : html`<section class="widget start"><form data-form="device"><label>Naam<input name="name" value="${d.name}" required></label>
      <div class="two"><label>Breedtegraad<input name="lat" type="number" step="any" value="${d.lat}" required></label><label>Lengtegraad<input name="lng" type="number" step="any" value="${d.lng}" required></label></div>
      ${extra(d.type, d.config)}<label>Melding bij geen signaal na<span class="unit"><input name="offline_h" type="number" min="1" max="720" value="${d.config.offline_h ?? 6}">uur</span></label>
      <label>DevEUI (alleen bij LoRaWAN)<input name="dev_eui" value="${d.dev_eui ?? ''}"></label><button class="btn">Opslaan</button></form>
      ${can('beheerder') && html`<div class="acts"><button class="btn quiet" data-act="newkey" data-sure data-id="${id}">Nieuwe sleutel</button><button class="btn danger" data-act="deldevice" data-sure data-id="${id}">Verwijder apparaat</button></div><div id="dkey"></div>`}</section>`}`);
  let draw;
  if (D.tab === 'dashboard') {
    map = makeMap($('#map'), S); draw = markers(map, x => x !== id && openDevice(x)); map.setView([d.lat, d.lng], 15.5);
    // Het waterformulier staat los, zodat een nieuwe meting het invulveld niet wist.
    put($('#b-now'), html`<div id="dnow"></div>${op && !pub && html`<div class="acts">${t.waters && !d.dev_eui && html`<form data-form="water" class="inline"><span class="unit"><input name="liters" type="number" min="1" max="500" value="${d.config.auto?.liters ?? 40}" aria-label="Liters">liter</span><button class="btn">Geef water</button></form>`}
      ${(d.type === 'bin' || t.waters) && html`<button class="btn quiet" data-act="visit" data-id="${id}">${t.waters ? 'Handmatig water gegeven' : 'Markeer als geleegd'}</button>`}</div>`}`);
  }
  async function log() {
    const x = await api('GET', '/devices/' + id).catch(() => null), el2 = $('#dlog');
    if (!x || !el2 || openId !== id) return;
    const CS = { queued: 'staat klaar', sent: 'verstuurd, nog niet bevestigd', done: 'uitgevoerd' };
    const rows = [...x.commands.map(c => [c.created, `${c.by}: ${nl(c.liters)} liter water, ${CS[c.status]}`]), ...x.visits.map(v => [v.ts, `${v.by}: ${t.visit?.toLowerCase() ?? 'bezocht'}`]),
      ...x.alerts.map(a => [a.opened, `${alertText(a)}${a.closed ? ', opgelost' : ''}`])].sort((a, b) => b[0] - a[0]).slice(0, 40);
    renew(el2, rows.length ? rows.map(([ts, s]) => html`<li><span>${s}</span><time>${when(ts)}</time></li>`) : html`<li class="empty">Nog niets gebeurd.</li>`);
  }
  async function chart() {
    const box = $('#b-chart .plot') ?? $('#b-table'); if (!box) return;
    const m = D.metric, range = D.range, pts = await api('GET', `/devices/${id}/series?metric=${m}&range=${range}`).catch(e => (toast(e.message), []));
    if (openId !== id || m !== D.metric || range !== D.range || !box.isConnected) return;
    if (box.id === 'b-table') return put(box, pts.length ? html`<table><thead><tr><th>Tijd</th><th class="num">${METRICS[m].label}</th></tr></thead><tbody>${[...pts].reverse().map(p => html`<tr><td>${when(p.ts)}</td><td class="num">${fmt(m, p.value)}</td></tr>`)}</tbody></table>` : html`<p class="empty">Geen metingen in deze periode.</p>`);
    lineChart(box, pts, { metric: m, height: Math.max(230, box.parentElement.clientHeight - 30), span: range !== '24h', limits: rules(m).map(r => ({ value: r.value, label: `${STATUS[r.severity]} ${fmt(m, r.value)}` })) });
  }
  function update() {
    const d = byId(id); if (!d) { location.hash = 'overzicht'; return; }
    renew($('#dlead'), `${t.label}, ${d.last_seen ? 'laatste meting ' + ago(d.last_seen) : 'nog geen meting'}${pub ? '. Bron: ' + pub.source : ''}`);
    $('#title').textContent = d.name;
    log();
    if (D.tab !== 'dashboard') return;
    for (const m of meters) renew($('#b-m-' + m), meter(d.type, m, d.last[m], rules(m)));
    renew($('#dnow'), html`${badge(d.status)}${etaText(d) && d.status !== 'crit' && html`<p class="eta">Verwacht ${etaText(d)}</p>`}
      <dl>${metrics.map(m => html`<div><dt>${METRICS[m].label}</dt><dd>${fmt(m, d.last[m])}</dd></div>`)}</dl>
      ${S.alerts.filter(a => a.device === id).map(a => html`<p class="alarmline">${badge(a.metric === 'offline' ? 'offline' : a.severity)}<span>${alertText(a)}${a.ack_by && ', opgepakt door ' + a.ack_by}</span>${!a.ack_by && op && html`<button class="btn small" data-act="ack" data-id="${a.id}">Oppakken</button>`}</p>`)}`);
    draw(S.devices.filter(x => x.id === id || x.type === d.type), true);
  }
  if ($('#period')) $('#period').onchange = e => { D.range = e.target.value; chart(); };
  if ($('#dm')) $('#dm').onchange = e => { D.metric = e.target.value; chart(); };
  update(); chart();
  return { update, resize: chart, every: chart };
}
const extra = (type, c = {}) => type === 'bin' ? html`<label>Diepte van de bak<span class="unit"><input name="depth_cm" type="number" min="5" max="1000" value="${c.depth_cm ?? 100}">cm</span><small>Nodig om afstand om te rekenen naar vulgraad.</small></label>`
  : TYPES[type].waters ? html`<fieldset><legend>Automatisch water geven</legend><label class="check"><input type="checkbox" name="auto_on" ${c.auto?.on && 'checked'}><span>Aan, hooguit één keer per 6 uur</span></label>
    <div class="two"><label>Bij bodemvocht tot<span class="unit"><input name="auto_below" type="number" min="0" max="100" value="${c.auto?.below ?? 20}">%</span></label><label>Hoeveelheid<span class="unit"><input name="auto_liters" type="number" min="1" max="500" value="${c.auto?.liters ?? 40}">liter</span></label></div></fieldset>` : '';
const confOf = f => ({ ...(f.offline_h && { offline_h: +f.offline_h }), ...(f.depth_cm && { depth_cm: +f.depth_cm }), ...(f.auto_below && { auto: { on: !!f.auto_on, below: +f.auto_below, liters: +f.auto_liters } }) });

/* ---------- koppelen ---------- */
let W = null;
function wizard() {
  W = { step: 1, lat: S.org.lat, lng: S.org.lng };
  $('#dialog').showModal(); wizardStep();
}
function wizardStep() {
  const el = $('#dialog'), t = W.type && TYPES[W.type], x = html`<button class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button>`;
  W.map?.remove(); W.map = null;
  if (W.step === 1) return put(el, html`<header><h2>Wat wil je meten?</h2>${x}</header><div class="types">${Object.entries(TYPES).map(([k, v]) => html`<button data-act="wtype" data-v="${k}">${icon(k, 28)}<b>${v.label}</b><small>${v.hint}</small></button>`)}</div>`);
  if (W.step === 2) {
    put(el, html`<header><h2>${t.label} plaatsen</h2>${x}</header><form data-form="add"><label>Naam<input name="name" placeholder="Bijvoorbeeld Marktplein noord" required maxlength="120"></label>
      <div><span class="lab">Klik op de plek op de kaart</span><div id="wmap"></div><div class="acts"><span id="wpos" class="note">${nl(W.lat, 5)}, ${nl(W.lng, 5)}</span>${!PRE && html`<button type="button" class="btn quiet small" data-act="here">Gebruik mijn locatie</button>`}</div></div>
      ${extra(W.type)}<label>DevEUI (alleen bij LoRaWAN)<input name="dev_eui" placeholder="16 tekens, staat op de sensor"></label>
      <div class="acts"><button class="btn">Koppelen</button><button type="button" class="btn quiet" data-act="wback">Terug</button></div></form>`);
    W.map = makeMap($('#wmap'), S);
    W.set = pickPoint(W.map, W, p => { Object.assign(W, p); $('#wpos').textContent = `${nl(p.lat, 5)}, ${nl(p.lng, 5)}`; });
    return $('input', el).focus();
  }
  const sample = JSON.stringify({ [t.primary]: { fill: 42, soil: 31, temperature: 18.5, pm25: 12, level: 74, power: 9.5 }[t.primary], ...(t.metrics.includes('battery') && { battery: 95 }) });
  const url = origin() + '/api/v1/measurements';
  put(el, html`<header><h2>${W.name} is aangemaakt</h2>${x}</header>
    <p class="wait" id="wait">Wacht op de eerste meting…</p>
    ${W.eui ? html`<p>Dit apparaat stuurt via The Things Stack. Stel de webhook één keer in bij Instellingen. Daarna komt de eerste uplink hier vanzelf binnen.</p>` : html`
    <h3>Apparaatsleutel</h3>${secret(W.key, 'Bewaar hem nu, de sleutel is later niet meer op te vragen.')}
    <h3>Testen vanaf je computer</h3><pre>curl -X POST ${url} \\
  -H "X-Device-Key: ${W.key}" \\
  -H "Content-Type: application/json" \\
  -d '${sample}'</pre>
    <details><summary>Voorbeeld voor ESP32 (Arduino)</summary><pre>#include &lt;WiFi.h&gt;
#include &lt;HTTPClient.h&gt;

void setup() {
  WiFi.begin("NETWERK", "WACHTWOORD");
  while (WiFi.status() != WL_CONNECTED) delay(250);
}

void loop() {
  HTTPClient http;
  http.begin("${url}");
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", "${W.key}");
  // vervang de vaste waarden door je sensoruitlezing
  int code = http.POST(R"(${sample})");
  ${t.waters ? 'String antwoord = http.getString(); // bevat commands: [{id, type, liters}]\n  // geef water en meld af met {"done":[id]}' : '// code 200 = ontvangen'}
  http.end();
  delay(15 * 60 * 1000UL); // elk kwartier
}</pre></details>`}
    <div class="acts"><button class="btn" data-act="wclose">Klaar</button></div>`);
}
function wizardLive() {
  const d = W?.id && byId(W.id), w = $('#wait');
  if (d?.last_seen && w) { w.className = 'wait ok'; w.textContent = `Verbonden: ${METRICS[TYPES[d.type].primary].label.toLowerCase()} ${fmt(TYPES[d.type].primary, d.value)}`; }
}
$('#dialog').addEventListener('close', () => { W?.map?.remove(); W = null; });

/* ---------- acties ---------- */
const act = {
  open: e => openDevice(e.dataset.id), add: wizard,
  filter: e => { filter = e.dataset.v || null; go(); },
  piemode: e => { B.pie = e.dataset.v; press(e); view.update(); },
  pickstatus: e => { Object.assign(q, { status: e.dataset.v, type: filter ?? '', text: '' }); location.hash = 'apparaten'; },
  more: e => { Object.assign(q, { status: '', type: e.dataset.v, text: '' }); location.hash === '#apparaten' ? go() : location.hash = 'apparaten'; },
  group: e => { const t = e.dataset.v; opened.has(t) ? opened.delete(t) : opened.add(t); updateNav(); },
  fold: () => { document.body.classList.toggle('folded'); setTimeout(() => dispatchEvent(new Event('resize')), 50); },
  max: e => { const w = e.closest('.widget'), on = w.classList.toggle('max'); document.body.classList.toggle('maxed', on); view.resize?.(); },
  dtab: e => { D.tab = e.dataset.v; go(); },
  rtype: e => { R.type = e.dataset.v; go(); },
  wtype: e => { W.type = e.dataset.v; W.step = 2; wizardStep(); }, wback: () => { W.step = 1; wizardStep(); }, wclose: () => $('#dialog').close(),
  here: () => navigator.geolocation?.getCurrentPosition(p => { const at = { lat: p.coords.latitude, lng: p.coords.longitude }; W?.set?.(at); W?.map?.setView(at, 17); }, () => toast('Je locatie is niet beschikbaar')),
  copy: async e => { try { await navigator.clipboard.writeText(e.dataset.v); toast('Gekopieerd'); } catch { toast('Kopiëren lukte niet, selecteer de tekst'); } },
  ack: async e => { await api('POST', `/alerts/${e.dataset.id}/ack`); toast('Melding opgepakt'); refresh(); },
  visit: async e => { await api('POST', `/devices/${e.dataset.id}/visit`); doneNow.add(+e.dataset.id); setTimeout(() => doneNow.delete(+e.dataset.id), 3600e3); toast('Genoteerd in het logboek'); refresh(); },
  newkey: async e => { const r = await api('POST', `/devices/${e.dataset.id}/key`); put($('#dkey'), secret(r.key, 'De oude sleutel werkt niet meer.')); },
  deldevice: async e => { await api('DELETE', '/devices/' + e.dataset.id); toast('Apparaat verwijderd'); location.hash = 'overzicht'; refresh(); },
  deluser: async e => { await api('DELETE', '/users/' + e.dataset.id); team(); },
  token: async () => { const r = await api('POST', '/org/token'); put($('#token'), secret(r.token, 'Bewaar hem nu, later is hij niet meer op te vragen.')); },
  hooktest: async () => { await api('POST', '/org/webhook-test'); toast('Testbericht verstuurd'); },
  export: () => { const t = q.type || 'bin'; if (PRE) return toast('Exporteren kan niet in dit voorbeeld'); location.href = `api/export.csv?type=${t}&range=30d`; toast(`Export van ${TYPES[t].plural.toLowerCase()}, laatste 30 dagen`); },
  logout: async () => { await api('POST', '/logout'); location.reload(); },
  demo: async () => { await api('POST', '/demo-login'); start(); },
  mode: e => login(e.dataset.v),
};
const press = e => e.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === e));
document.addEventListener('click', async ev => {
  const e = ev.target.closest('[data-act]'); if (!e) return;
  if (e.hasAttribute('data-sure') && !e.dataset.armed) { // tweede klik bevestigt
    const old = e.textContent; e.dataset.armed = 1; e.textContent = 'Zeker weten?';
    return setTimeout(() => { delete e.dataset.armed; e.textContent = old; }, 4000);
  }
  try { await act[e.dataset.act](e); } catch (err) { toast(err.message); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#dialog').open) { const b = $('.widget.max [data-act=max]'); if (b) act.max(b); } });

const form = {
  login: async f => { await api('POST', '/login', f); start(); },
  register: async f => { await api('POST', '/register', f); start(); },
  org: async f => { await api('PUT', '/org', { ...f, lat: +f.lat, lng: +f.lng }); toast('Opgeslagen'); },
  user: async (f, el) => { const r = await api('POST', '/users', f); el.reset(); put($('#newuser'), secret(r.password, `Tijdelijk wachtwoord voor ${f.email}. Geef het zelf door.`)); team(); },
  password: async (f, el) => { await api('POST', '/password', f); el.reset(); toast('Wachtwoord gewijzigd'); },
  water: async f => { await api('POST', `/devices/${openId}/water`, { liters: +f.liters }); toast('Opdracht staat klaar, de klep haalt hem op bij het volgende bericht'); refresh(); },
  device: async f => { await api('PATCH', '/devices/' + openId, { name: f.name, lat: +f.lat, lng: +f.lng, dev_eui: f.dev_eui, config: confOf(f) }); toast('Opgeslagen'); refresh(); },
  add: async f => { const r = await api('POST', '/devices', { type: W.type, name: f.name, lat: W.lat, lng: W.lng, dev_eui: f.dev_eui, config: confOf(f) }); Object.assign(W, { ...r, name: f.name, eui: f.dev_eui, step: 3 }); wizardStep(); refresh(); },
};
document.addEventListener('submit', async ev => {
  const el = ev.target.closest('[data-form]'); if (!el) return;
  ev.preventDefault();
  const b = $('button:not([type=button])', el); b.disabled = true;
  try { await form[el.dataset.form](Object.fromEntries(new FormData(el)), el); } catch (e) { toast(e.message); } finally { b.disabled = false; }
});
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { view?.resize?.(); }, 200); });

/* ---------- inloggen ---------- */
let pub = {};
function login(mode = 'login') {
  source?.close?.(); map?.remove(); map = null; openId = null; view = null;
  const reg = mode === 'register';
  const blocks = Array.from({ length: 14 }, (_, i) => html`<i class="${i % 2 && 'r'}"></i>`);
  put($('#app'), html`<div class="login"><div class="poster" aria-hidden="true"><div class="staff">${blocks}</div><p>Weet waar het vol, droog of heet is, voordat er iemand belt.</p></div>
    <div class="entry"><a class="logo"><span class="mark"><i></i><i></i><i></i></span>BOR-IoT</a><h1>${reg ? 'Account aanmaken' : 'Inloggen'}</h1>
    <form data-form="${mode}">${reg && html`<label>Organisatie<input name="org" required autocomplete="organization"></label><label>Je naam<input name="name" required autocomplete="name"></label>`}
      <label>E-mailadres<input name="email" type="email" required autocomplete="email"></label><label>Wachtwoord<input name="password" type="password" required ${reg && 'minlength=10'} autocomplete="${reg ? 'new-password' : 'current-password'}">${reg && html`<small>Minstens 10 tekens</small>`}</label>
      <button class="btn">${reg ? 'Account aanmaken' : 'Inloggen'}</button></form>
    ${pub.signup && html`<button class="link" data-act="mode" data-v="${reg ? 'login' : 'register'}">${reg ? 'Ik heb al een account' : 'Nieuw? Maak een account'}</button>`}
    ${pub.demo && html`<button class="btn quiet" data-act="demo">Bekijk de demo</button>`}</div></div>`);
}
async function start() {
  try { await load(); } catch (e) {
    pub = await api('GET', '/public').catch(() => ({}));
    return login();
  }
  shell(); go(); live();
}
start();
setInterval(() => S && view?.update?.(), 60e3); // "x min geleden" bijhouden
setInterval(() => S && view?.every?.(), 5 * 60e3);
