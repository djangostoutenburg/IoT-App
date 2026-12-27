import { KINDS, TYPES, METRICS, PLANS, ROLES, fmt, rulesFor } from './shared/types.js';
import { planRoute } from './shared/route.js';
import { FIREBASE } from './shared/firebase.js';
import { BEGIN, NETTEN, OPNIEUW, RITME, afstanden, leesCode, offlineAfter, ritme, sketch, vast } from './shared/bord.js';
import { html, put, renew, $, icon, badge, mini, ago, until, when, nl, toast, STATUS } from './ui.js';
import { meter, widget } from './widgets.js';
import { plot } from './chart.js';
import { pc } from './pc.js';
import { TEL, telefoon } from './mobiel.js';
import { makeMap, markers, fit, drawRoute, pickPoint, projectPins } from './map.js';

async function http(method, path, body) {
  const r = await fetch('api' + path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  const data = await r.json().catch(() => ({ error: 'De server gaf geen leesbaar antwoord' }));
  if (r.status === 401 && S) { S = null; login(); }
  if (!r.ok) throw new Error(data.error);
  return data;
}
const PRE = window.borPreview;                       // alleen gezet in de losse voorbeeldversie
const CLOUD = window.borCloud;                      // alleen gezet op Firebase
const api = (PRE ?? CLOUD)?.api ?? http;
let S = null, P = null, view = null, map = null, openId = null, source = null, stateSeq = 0;

// Kleine voorkeuren, bewaard in deze browser.
const store = { get: k => { try { return JSON.parse(localStorage.getItem('bor-' + k)) ?? {}; } catch { return {}; } }, set: (k, v) => { try { localStorage.setItem('bor-' + k, JSON.stringify(v)); } catch { /* dan alleen voor nu */ } } };
const can = role => ROLES[S.me.role] >= ROLES[role];
const byId = id => S.all.find(d => d.id === Number(id));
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
  s.all = s.devices; s.allAlerts = s.alerts;
  S = s; choose(P?.id ?? store.get('project').id);
}
/** Kiest het project waar alle schermen over gaan. */
const NONE = { id: 0, name: 'BOR-IoT', lat: 52.16, lng: 5.39, none: true }; // er is nog geen project
function choose(id) {
  P = S.projects.find(p => p.id === id) ?? S.projects.reduce((a, b) => !a || b.id < a.id ? b : a, null) ?? NONE;
  S.at = { lat: P.lat, lng: P.lng };
  S.devices = S.all.filter(d => d.project === P.id);
  S.alerts = S.allAlerts.filter(a => S.devices.some(d => d.id === a.device));
  store.set('project', { id: P.id });
}
function openProject(id) { if (id !== P.id) { choose(id); filter = null; opened.clear(); } location.hash.slice(1) === 'overzicht' ? go() : location.hash = 'overzicht'; }
let pending;
function refresh() { // bundel snelle opeenvolgende wijzigingen
  pending ??= setTimeout(async () => { pending = null; try { await load(); view?.update?.(); updateNav(); wizardLive(); } catch { /* volgende melding probeert opnieuw */ } }, 400);
}
function live() {
  source?.close?.();
  if (PRE ?? CLOUD) return (PRE ?? CLOUD).live(refresh);
  source = new EventSource('api/stream');
  source.onmessage = refresh;
  let lost = false;
  source.onerror = () => { lost = true; };
  source.onopen = () => { if (lost) refresh(); lost = false; };
}

const alertText = a => a.metric === 'offline' ? 'Geen signaal meer' : `${METRICS[a.metric].label} ${fmt(a.metric, a.value)}`;
const etaText = d => d.eta && (d.type === 'bin' ? 'bijna vol ' : 'te droog ') + until(d.eta);

/* ---------- schil ---------- */
const NAV = [['projecten', 'Projecten', 'layers'], ['meldingen', 'Meldingen', 'bell'], ['rondes', 'Rondes', 'route'], ['apparaten', 'Meetwaarden', 'list'], ['analyse', 'Analyse', 'chart'], ['instellingen', 'Instellingen', 'gear']];
const VIEWS = { overzicht, regels, meldingen, apparaten, kaart, rondes, instellingen, apparaat, projecten, analyse: el => groot.analyse(el, tabbar('analyse')), meer: el => TEL.matches ? tel.meer(el) : (location.hash = 'instellingen', null) };
// Tabbladen van de organisatie; een sensor heeft zijn eigen tabbladen.
const TABS = [['overzicht', 'Dashboard', 'grid'], ['regels', 'Slimme regels', 'gear'], ['meldingen', 'Meldingen', 'bell'], ['apparaten', 'Meetwaarden', 'list'], ['analyse', 'Analyse', 'chart'], ['kaart', 'Locatie', 'nav']];
const tabbar = now => html`<nav class="tabs" aria-label="Onderdelen">${TABS.map(([id, l, ic]) => html`<a href="#${id}" ${id === now && 'aria-current=page'}>${icon(ic, 18)}${l}</a>`)}
  ${can('medewerker') && html`<button class="btn line" data-act="add">${icon('plus', 18)}Sensor koppelen</button>`}</nav>`;
const opened = new Set(), shown = {};
const LOGO = html`<img class="mark" src="icon.svg" width="46" height="46" alt=""><span class="word">BOR<i>-IoT</i></span>`;

function shell() {
  if (TEL.matches) return tel.shell();
  put($('#app'), html`<div class="shell">
    <nav class="nav" aria-label="Hoofdmenu">
      <a class="logo" href="#overzicht">${LOGO}</a>
      <label class="switch"><span id="pname"></span>${icon('caret', 16)}<select id="pick" aria-label="Kies een project of gemeente"></select></label>
      <div class="scroller"><a href="#overzicht" data-nav="overzicht">${icon('grid')}<span>Dashboard</span></a><div class="tree" id="tree"></div>
      ${NAV.map(([id, label, ic]) => html`<a href="#${id}" data-nav="${id}">${icon(ic)}<span>${label}</span><em></em></a>`)}</div>
      <div class="who"><span>${S.org.name}</span><button data-act="logout">Uitloggen</button></div>
    </nav>
    <div class="page"><header class="topbar"><button class="iconbtn fold" data-act="fold" aria-label="Menu in- of uitklappen">${icon('menu')}</button><h1 id="title"></h1>
      <label class="find"><input id="find" type="search" list="names" placeholder="Zoek een plek" aria-label="Zoek een plek">${icon('search', 26)}<datalist id="names"></datalist></label>
      <span class="avatar" title="${S.me.name}">${S.me.name.split(/[\s-]+/).slice(0, 2).map(w => w[0].toUpperCase()).join('')}</span></header>
    <main id="view" tabindex="-1"></main></div></div>`);
  $('#pick').onchange = e => { const v = e.target.value; e.target.value = P.id; v === 'new' ? projectForm() : openProject(Number(v)); };
  $('#find').onchange = e => {
    const v = e.target.value.trim().toLowerCase(), d = v && (S.devices.find(x => x.name.toLowerCase() === v) ?? S.devices.find(x => x.name.toLowerCase().includes(v)));
    if (d) { openDevice(d.id); e.target.value = ''; } else if (v) toast('Geen plek met die naam');
  };
}
function updateNav() {
  if (TEL.matches) return tel.nav();
  const now = location.hash.slice(1).split('-')[0] || 'overzicht', open = S.alerts.filter(a => !a.ack_by).length;
  document.querySelectorAll('[data-nav]').forEach(a => {
    a.toggleAttribute('aria-current', a.dataset.nav === now);
    if (a.dataset.nav === 'meldingen') $('em', a).textContent = open || '';
  });
  renew($('#pname'), html`<b>${P.none ? 'Nog geen project' : P.name}</b><small>${P.none ? 'Maak er een aan' : KINDS[P.kind]}</small>`);
  renew($('#pick'), html`${Object.entries(KINDS).map(([k, l]) => { const g = S.projects.filter(p => p.kind === k); return g.length > 0 && html`<optgroup label="${l}">${g.map(p => html`<option value="${p.id}">${p.name}</option>`)}</optgroup>`; })}${can('beheerder') && html`<option value="new">+ Nieuw project of gemeente</option>`}`);
  $('#pick').value = P.id;
  renew($('#names'), S.devices.map(d => html`<option value="${d.name}">${TYPES[d.type].label}</option>`));
  renew($('#tree'), present().map(t => {
    const l = S.devices.filter(d => d.type === t), on = opened.has(t), n = shown[t] ?? 4, list = l.filter((d, i) => i < n || d.id === openId);
    return html`<button class="group" data-act="group" data-v="${t}" aria-expanded="${on}">${icon(on ? 'folderopen' : 'folder')}<span>${TYPES[t].plural}</span>${icon('down', 18)}</button>
      ${on && html`<ul>${list.map(d => html`<li><button data-act="open" data-id="${d.id}" ${d.id === openId && 'aria-current'}><i class="${d.status}">${icon(t, 14)}</i><span>${d.name}</span></button></li>`)}${l.length > list.length && html`<li><button data-act="more" data-v="${t}">${icon('plus', 18)}<span>Meer laden</span></button></li>`}</ul>`}`;
  }));
}
const present = () => Object.keys(TYPES).filter(t => S.devices.some(d => d.type === t));
function go() {
  if (!S) return;
  const [name, id] = location.hash.slice(1).split('-'), v = Object.hasOwn(VIEWS, name) && (name !== 'apparaat' || byId(id)) ? name : 'overzicht';
  if (v === 'apparaat' && byId(id).project !== P.id) choose(byId(id).project);
  map?.stop().remove(); map = null; openId = v === 'apparaat' ? Number(id) : null; document.body.classList.remove('maxed');
  $('#view').className = 'v-' + v; $('#view').onchange = null; editing = false;
  $('#title').textContent = openId ? byId(openId).name : NAV.find(n => n[0] === v && ['projecten', 'rondes', 'instellingen'].includes(v))?.[1] ?? P.name;
  if (openId) opened.add(byId(openId).type);
  if (TEL.matches) tel.scherm(v);
  view = VIEWS[v]($('#view')) ?? null;
  updateNav(); $('#view').scrollTop = 0;
}
addEventListener('hashchange', go);

/* ---------- dashboard ---------- */
const RANGES = [['24h', 'Laatste dag', 1], ['7d', 'Laatste week', 7], ['30d', 'Laatste maand', 30]];
const B = { range: '7d' };
let filter = null, editing = false;
const day = ts => new Date(ts).toLocaleDateString('nl-NL', { day: '2-digit', month: '2-digit', year: 'numeric' });
const clock = ts => new Date(ts).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
const nowTs = () => Date.now();
const periodText = v => { const [, l, n] = RANGES.find(r => r[0] === v); return html`<b>${l}</b><small>${day(nowTs() - n * 864e5)} – ${day(nowTs())}</small>`; };
const period = v => html`<label class="picker">${icon('calendar', 18)}<span id="ptext">${periodText(v)}</span>${icon('caret', 16)}<select id="period" aria-label="Periode">${RANGES.map(([k, l]) => html`<option value="${k}" ${k === v && 'selected'}>${l}</option>`)}</select></label>`;
const liveBadge = () => PRE ? html`<span class="live still">${icon('clock', 15)}Zonder server</span>` : html`<span class="live">${icon('clock', 15)}Live</span>`;
const typePick = () => html`<label class="picker plain"><span id="ftext">${filter ? TYPES[filter].plural : 'Alle sensoren'}</span>${icon('caret', 16)}<select id="ftype" aria-label="Soort sensor"><option value="">Alle sensoren</option>${present().map(t => html`<option value="${t}" ${t === filter && 'selected'}>${TYPES[t].plural}</option>`)}</select></label>`;
/** Balk onder de tabbladen. */
const toolbar = (range, extra = '') => html`<div class="tools"><button class="flat" data-act="edit">${icon('copy', 18)}<span id="elabel">Widgets bewerken</span></button>${period(range)}${liveBadge()}<p id="lead"></p>${extra}
  ${document.fullscreenEnabled && html`<button class="iconbtn" data-act="full" aria-label="Volledig scherm">${icon('expand', 19)}</button>`}</div>`;

// Volgorde en verborgen widgets, per scherm bewaard in deze browser.
const boardKey = () => openId ? 'sensor' : 'dashboard';
const wid = w => w.dataset.w.startsWith('m-') ? 'm-' + [...w.parentElement.querySelectorAll('[data-w^="m-"]')].indexOf(w) : w.dataset.w;
function arrange() {
  const b = $('.board'); if (!b) return;
  const { order = [], hidden = [] } = store.get(boardKey()), all = [...b.children].map(w => [w, wid(w)]), at = k => { const i = order.indexOf(k); return i < 0 ? 99 : i; };
  all.sort((x, y) => at(x[1]) - at(y[1])).forEach(([w, k]) => { w.dataset.key = k; w.hidden = hidden.includes(k); b.append(w); });
}
const saveBoard = () => { const l = [...$('.board').children]; store.set(boardKey(), { order: l.map(w => w.dataset.key), hidden: l.filter(w => w.hidden).map(w => w.dataset.key) }); };

const byAlarm = (a, b) => !!a.ack_by - !!b.ack_by || (b.severity === 'crit') - (a.severity === 'crit') || b.opened - a.opened;
const timeline = l => l.length ? html`<ul class="timeline">${[...l].sort(byAlarm).slice(0, 30).map(a => {
  const d = byId(a.device), s = a.closed ? 'ok' : a.metric === 'offline' ? 'offline' : a.severity;
  return d && html`<li><time><b>${new Date(a.opened).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' })}</b>${clock(a.opened)}</time><i></i><button data-act="open" data-id="${d.id}"><span class="bell ${s}">${icon('bell', 26)}<em>!</em></span><span><b>${alertText(a)}</b><small>${icon(d.type, 15)}${d.name}</small>${a.ack_by && html`<small>Opgepakt door ${a.ack_by}</small>`}</span></button></li>`; })}</ul>`
  : html`<p class="empty">Geen open meldingen.</p>`;
const alarmBar = () => html`<div class="subbar">${PRE ? html`<span>Meldingen van je eigen sensoren</span>` : html`<span>Automatisch verversen</span><b id="ticker">30</b><button class="iconbtn" data-act="reload" aria-label="Nu verversen">${icon('refresh', 18)}</button>`}</div>`;
let left = 30;
setInterval(() => { const c = $('#ticker'); if (!c || document.hidden) return; if (--left <= 0) { left = 30; refresh(); } c.textContent = left; }, 1000);

// Temperatuur als gemiddelde, de rest als de plek die het eerst aandacht vraagt.
const title = t => ({ bin: 'Volste bak', tree: 'Droogste boom', climate: 'Temperatuur', air: 'Hoogste fijnstof', water: 'Hoogste water', energy: 'Hoogste verbruik' })[t];
function reading(t, m) {
  const l = S.devices.filter(d => d.type === t && d.last[m] !== undefined && !d.silent), first = m === TYPES[t].primary;
  if (!l.length) return {};
  if (t === 'climate' || !first) return { v: Math.round(l.reduce((s, d) => s + d.last[m], 0) / l.length * 10) / 10, n: l.length, ts: Math.max(...l.map(d => d.last_seen)) };
  const d = l.reduce((a, b) => (t === 'tree' ? b.value < a.value : b.value > a.value) ? b : a);
  return { v: d.value, d, ts: d.last_seen };
}
const second = (t, l) => TYPES[t].metrics.find(m => m !== TYPES[t].primary && m !== 'battery' && l.some(d => d.type === t && d.last[m] !== undefined));

function overzicht(el) {
  if (TEL.matches) return tel.overzicht(el);
  const types = present();
  if (filter && !types.includes(filter)) filter = null;
  if (P.none) {
    put(el, html`<section class="widget start"><h2>Maak je eerste project of gemeente</h2><p>Daarna koppel je er je eigen sensoren aan.</p>
      <div class="acts">${can('beheerder') && html`<button class="btn" data-act="newproject">${icon('plus')}Nieuw project of gemeente</button>`}</div></section><div class="bigmap"><div id="map"></div></div>`);
    map = makeMap($('#map'), S); map.setZoom(8, { animate: false });
    return { update: () => P.none || go() };
  }
  if (!S.devices.length) {
    put(el, html`${tabbar('overzicht')}<section class="widget start"><h2>${P.public && !PRE ? 'Sensoren worden opgehaald' : `Koppel de eerste sensor in ${P.name}`}</h2><p>${P.public && !PRE ? 'De openbare sensoren in de buurt verschijnen hier vanzelf, meestal binnen een minuut.' : 'Vul de code van je vulgraadsensor in, geef de bak een naam en prik de plek op de kaart.'}</p>
      <div class="acts">${can('medewerker') && html`<button class="btn" data-act="add">${icon('plus')}Sensor koppelen</button>`}${can('beheerder') && html`<button class="btn quiet" data-act="editproject" data-id="${P.id}">Project aanpassen</button>`}</div></section><div class="bigmap"><div id="map"></div></div>`);
    map = makeMap($('#map'), S);
    return { update: () => S.devices.length && go() };
  }
  const list = () => S.devices.filter(d => !filter || d.type === filter);
  const main = filter ?? (types.includes('climate') ? 'climate' : types[0]), other = !filter && types.find(t => t !== main), extra = second(main, S.devices);
  const meters = [[main, TYPES[main].primary, title(main)], other ? [other, TYPES[other].primary, title(other)] : extra && [main, extra, METRICS[extra].label]].filter(Boolean);
  const lines = [TYPES[main].primary, extra].filter(Boolean), keep = {};
  put(el, html`${tabbar('overzicht')}${toolbar(B.range, typePick())}<div id="kpis"></div><div class="board">
    ${meters.map(([, , name], i) => widget('m-' + i, name, '', 'c3 gaugew'))}
    ${widget('chart', lines.map(m => METRICS[m].label).join(' / '), html`<div class="plot"></div>`, meters.length === 2 ? 'c6' : 'c9')}
    ${widget('alarm', 'Meldingen', html`${alarmBar()}<div id="alarms"></div>`, 'c5 flush')}
    ${widget('map', 'Kaart', html`<div id="map"></div>`, 'c7 flush')}${groot.extra(list())}</div>`);
  arrange();
  map = makeMap($('#map'), S, { all: list });
  const draw = markers(map, openDevice), n = types.length;
  function update() {
    if (present().length !== n) return go();
    const l = list(), bad = l.filter(d => d.status !== 'ok' && d.status !== 'new').length;
    renew($('#lead'), l.every(d => d.status === 'new') ? 'Nog geen metingen binnen' : `${bad ? `${bad} van ${l.length} sensoren vragen aandacht`.replace('1 van', '1 van').replace(/^1 van (\d+) sensoren vragen/, '1 van $1 sensoren vraagt') : `Alle ${l.length} sensoren in orde`}${S.org.demo ? ' (simulatie)' : ''}`);
    meters.forEach(([t, m], i) => { const { v, d, n, ts } = reading(t, m);
      renew($('#b-m-' + i), html`${meter(t, m, v, rulesFor(S.rules, t, d?.config, m), ts)}<p class="under">${d ? html`<button class="link" data-act="open" data-id="${d.id}">${d.name}</button>` : n ? `gemiddelde van ${n} plekken` : 'nog geen meting'}</p>`); });
    renew($('#alarms'), timeline(S.alerts.filter(a => l.some(d => d.id === a.device))));
    draw(l, !!filter); groot.vul(l);
    if ($('#b-chart .empty')) chart(); // de historie komt soms later binnen
  }
  async function chart() {
    const range = B.range, pid = P.id, got = await Promise.all(lines.map(m => api('GET', `/trend?project=${pid}&type=${main}&metric=${m}&range=${range}`).catch(() => []))), p = $('#b-chart .plot');
    if (p && range === B.range && pid === P.id && $('#w-chart')) view.redraw = plot(p, lines.map((m, i) => ({ metric: m, name: `gemiddelde van ${S.devices.filter(d => d.type === main && d.last[m] !== undefined).length} plekken`, pts: got[i] })), { keep });
  }
  $('#period').onchange = e => { B.range = e.target.value; keep.win = [0, 1]; renew($('#ptext'), periodText(B.range)); chart(); };
  $('#ftype').onchange = e => { filter = e.target.value || null; go(); };
  $('#b-alarm').addEventListener('mouseover', e => { const id = e.target.closest('[data-id]')?.dataset.id; document.querySelectorAll('[data-pin]').forEach(p => p.classList.toggle('hot', p.dataset.pin === id)); });
  update(); chart();
  const worst = [...S.alerts].sort(byAlarm).map(a => byId(a.device)).find(d => list().includes(d));
  // Zo dichtbij dat de straatnamen leesbaar zijn; de knop rechtsboven toont alles.
  if (worst) map.setView([worst.lat, worst.lng], 17); else if (filter) fit(map, list());
  return { update, resize: () => view.redraw?.(), every: chart };
}

/* ---------- locatie ---------- */
function kaart(el) {
  if (TEL.matches) return tel.kaart(el);
  put(el, html`${tabbar('kaart')}<div class="tools">${typePick()}<p class="note">Klik links op een sensor om erheen te gaan, of op een plek op de kaart voor de metingen</p></div><div class="mapview"><aside class="panel"><input id="mq" type="search" placeholder="Zoek op naam" aria-label="Zoek op naam"><ul id="mlist"></ul></aside><div class="bigmap"><div id="map"></div></div></div>`);
  const list = () => S.devices.filter(d => !filter || d.type === filter);
  map = makeMap($('#map'), S, { all: list });
  const draw = markers(map, openDevice), hot = id => document.querySelectorAll('[data-pin]').forEach(p => p.classList.toggle('hot', p.dataset.pin === id));
  const update = () => {
    draw(list(), true);
    const l = list().filter(d => d.name.toLowerCase().includes($('#mq').value.toLowerCase())).sort((a, b) => ORDER[a.status] - ORDER[b.status] || (b.value ?? -1) - (a.value ?? -1));
    renew($('#mlist'), l.length ? l.map(d => html`<li data-id="${d.id}"><button data-act="fly" data-id="${d.id}">${mini(d)}<span><b>${d.name}</b><small>${STATUS[d.status]}, ${ago(d.last_seen)}</small></span><strong>${d.value === undefined ? '' : fmt(TYPES[d.type].primary, d.value)}</strong></button><button class="iconbtn" data-act="open" data-id="${d.id}" aria-label="Open ${d.name}">${icon('next', 18)}</button></li>`) : html`<li class="empty">Geen sensoren gevonden.</li>`);
  };
  $('#mq').oninput = update; $('#mlist').onmouseover = e => hot(e.target.closest('li')?.dataset.id); $('#mlist').onmouseleave = () => hot();
  $('#ftype').onchange = e => { filter = e.target.value || null; go(); };
  update(); fit(map, list(), 60, 16);
  return { update };
}

/* ---------- slimme regels ---------- */
function regels(el) {
  const admin = can('beheerder');
  put(el, html`${tabbar('regels')}<div class="settings"><section class="panel full"><h2>Wanneer krijg je een melding</h2><div class="rules">${Object.entries(TYPES).map(([k, t]) => html`<div><h3>${icon(k)}${t.plural}</h3>${S.rules.filter(r => r.type === k).map(r => html`<div class="rule">
      <label class="check"><input type="checkbox" data-rule="${r.id}" data-k="enabled" ${r.enabled && 'checked'} ${!admin && 'disabled'}><span>${METRICS[r.metric].label} ${r.op === '>' ? 'vanaf' : 'tot'}</span></label>
      <span class="unit"><input type="number" step="any" data-rule="${r.id}" data-k="value" value="${r.value}" aria-label="Grens ${METRICS[r.metric].label}" ${!admin && 'disabled'}>${METRICS[r.metric].unit}</span>${badge(r.severity)}</div>`)}</div>`)}</div></section></div>`);
  el.onchange = async e => {
    const i = e.target.closest('[data-rule]'); if (!i) return;
    try { await api('PUT', '/rules/' + i.dataset.rule, i.dataset.k === 'enabled' ? { enabled: i.checked } : { value: parseFloat(i.value) }); toast('Regel opgeslagen'); refresh(); }
    catch (err) { toast(err.message); const r = S.rules.find(x => x.id == i.dataset.rule); if (i.dataset.k === 'value') i.value = r.value; else i.checked = !!r.enabled; }
  };
  return {};
}

/* ---------- apparaten ---------- */
const q = { text: '', type: '', status: '', sort: 'status', om: false };
const SORT = { status: (a, b) => ORDER[a.status] - ORDER[b.status], naam: (a, b) => a.name.localeCompare(b.name, 'nl'), type: (a, b) => a.type.localeCompare(b.type), stand: (a, b) => (b.value ?? -1e9) - (a.value ?? -1e9), eta: (a, b) => (a.eta ?? 9e15) - (b.eta ?? 9e15), accu: (a, b) => (a.last.battery ?? 999) - (b.last.battery ?? 999), gemeten: (a, b) => (b.last_seen ?? 0) - (a.last_seen ?? 0) };
function apparaten(el) {
  put(el, html`${tabbar('apparaten')}<div class="tools"><p class="note" id="count"></p><input id="q" type="search" placeholder="Zoek op naam" aria-label="Zoek op naam" value="${q.text}">
      <select id="qt" aria-label="Type"><option value="">Alle types</option>${Object.entries(TYPES).map(([k, t]) => html`<option value="${k}" ${q.type === k && 'selected'}>${t.plural}</option>`)}</select>
      <select id="qs" aria-label="Status"><option value="">Elke status</option>${Object.entries(STATUS).map(([k, t]) => html`<option value="${k}" ${q.status === k && 'selected'}>${t}</option>`)}</select><button class="btn quiet" data-act="export">Exporteer CSV</button></div>
    <div class="panel"><table class="devices"><thead><tr>${[['naam', 'Naam', ''], ['type', 'Type', 'wide'], ['stand', 'Stand', ''], ['status', 'Status', ''], ['eta', 'Verwachting', 'xwide'], ['accu', 'Batterij', 'wide num'], ['gemeten', 'Laatste meting', 'wide']].map(([k, l, c]) => html`<th class="${c}" data-sort="${k}"><button data-act="sorteer" data-v="${k}">${l}${icon('caret', 13)}</button></th>`)}</tr></thead><tbody id="tb"></tbody></table></div>`);
  const update = () => {
    $('#count').textContent = `${S.devices.length} sensoren`;
    const list = S.devices.filter(d => (!q.type || d.type === q.type) && (!q.status || d.status === q.status) && d.name.toLowerCase().includes(q.text.toLowerCase()))
      .sort((a, b) => (q.om ? -1 : 1) * SORT[q.sort](a, b) || SORT.naam(a, b));
    el.querySelectorAll('[data-sort]').forEach(h => h.setAttribute('aria-sort', h.dataset.sort === q.sort ? q.om ? 'descending' : 'ascending' : 'none'));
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
  const depot = S.at;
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
  put(el, html`${tabbar('meldingen')}<div class="duo"><section class="panel"><h2>Open</h2><div id="open"></div></section><section class="panel"><h2>Opgelost</h2><div id="hist"></div></section></div>`);
  const item = a => { const d = byId(a.device); return d?.project === P.id && html`<li>${a.closed ? '' : badge(a.metric === 'offline' ? 'offline' : a.severity)}<button class="link" data-act="open" data-id="${d.id}">${icon(d.type)}<span><b>${d.name}</b><small>${alertText(a)}</small></span></button>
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
  const admin = can('beheerder'), plan = PLANS[S.org.plan], used = S.all.filter(d => !d.config.public).length;
  put(el, html`<div class="settings">
    <section class="panel full"><h2>Abonnement ${plan.label}</h2><p>${used} van ${nl(plan.devices)} eigen apparaten en ${S.projects.length} van ${nl(plan.projects)} projecten in gebruik</p><div class="meter"><i style="width:${Math.min(100, used / plan.devices * 100)}%"></i></div></section>
    ${admin && html`<section class="panel"><h2>Organisatie</h2><form data-form="org"><label>Naam<input name="name" value="${S.org.name}" required></label>
      ${!CLOUD && html`<label>Webhook voor meldingen<input name="webhook_url" type="url" placeholder="https://…" value="${S.org.webhook_url ?? ''}"><small>Nieuwe meldingen gaan hier als JSON heen, met een tekstveld dat Slack direct begrijpt.</small></label>`}
      <div class="acts"><button class="btn">Opslaan</button>${!CLOUD && html`<button type="button" class="btn quiet" data-act="hooktest">Stuur testbericht</button>`}</div></form></section>`}
    <section class="panel"><h2>Wachtwoord wijzigen</h2><form data-form="password"><label>Huidig wachtwoord<input name="current" type="password" autocomplete="current-password" required></label><label>Nieuw wachtwoord<input name="password" type="password" minlength="10" autocomplete="new-password" required></label><button class="btn">Wijzigen</button></form></section>
    ${admin && html`<section class="panel"><h2>Team</h2><ul class="team" id="team"></ul><form data-form="user"><div class="two"><label>Naam<input name="name" required></label><label>E-mailadres<input name="email" type="email" required></label></div>
      <label>Rol<select name="role"><option value="medewerker">Medewerker: meldingen, rondes en apparaten</option><option value="kijker">Kijker: alleen bekijken</option><option value="beheerder">Beheerder: alles</option></select></label><button class="btn">Collega toevoegen</button><div id="newuser"></div></form></section>`}</div>`);
  if (admin) team();
  return {};
}
const team = () => api('GET', '/users').then(l => $('#team') && put($('#team'), l.map(u => html`<li><span><b>${u.name}</b><small>${u.email}, ${u.role}</small></span>${u.id !== S.me.id && html`<button class="btn quiet small" data-act="deluser" data-sure data-id="${u.id}">Verwijder</button>`}</li>`))).catch(e => toast(e.message));
const secret = (v, note) => html`<div class="secret"><code>${v}</code><button type="button" class="btn small" data-act="copy" data-v="${v}">Kopieer</button></div><small>${note}</small>`;

/* ---------- apparaat ---------- */
const D = { tab: 'dashboard', metric: null, range: '7d' };
function openDevice(id) { D.tab = 'dashboard'; location.hash = 'apparaat-' + id; }
function apparaat(el) {
  const id = openId, d = byId(id), t = TYPES[d.type], op = can('medewerker'), pub = d.config.public;
  if (!t.metrics.includes(D.metric) || D.last !== id) D.metric = t.primary;
  D.last = id;
  const rules = m => rulesFor(S.rules, d.type, byId(id).config, m);
  const tabs = [['dashboard', 'Dashboard', 'grid'], ['gegevens', 'Meetwaarden', 'list'], ['logboek', 'Logboek', 'bell'], (op && !pub || can('beheerder')) && ['aanpassen', 'Instellingen', 'gear']].filter(Boolean);
  if (!tabs.some(x => x[0] === D.tab)) D.tab = 'dashboard';
  const tabbladen = html`<nav class="tabs" aria-label="Onderdeel">${tabs.map(([k, l, ic]) => html`<button data-act="dtab" data-v="${k}" aria-pressed="${k === D.tab}">${icon(ic, 18)}${TEL.matches ? { dashboard: 'Stand', gegevens: 'Metingen', aanpassen: 'Instellen' }[k] ?? l : l}</button>`)}</nav>`;
  if (TEL.matches && D.tab === 'dashboard') return tel.apparaat(el, id, tabbladen);
  const metrics = t.metrics.filter(m => m === t.primary || d.last[m] !== undefined);
  const meters = metrics.filter(m => m !== 'battery').slice(0, 2);
  const pick = html`<select id="dm" aria-label="Meetwaarde">${metrics.map(m => html`<option value="${m}" ${m === D.metric && 'selected'}>${METRICS[m].label}</option>`)}</select>`;
  put(el, html`${tabbladen}
    ${D.tab === 'dashboard' ? toolbar(D.range) : html`<div class="tools">${D.tab === 'gegevens' && period(D.range)}${liveBadge()}<p id="lead"></p></div>`}
    ${D.tab === 'dashboard' ? html`<div class="board">${meters.map((m, i) => widget('m-' + i, METRICS[m].label, '', 'c3 gaugew'))}
      ${widget('chart', meters.map(m => METRICS[m].label).join(' / '), html`<div class="plot"></div>`, meters.length === 1 ? 'c9' : 'c6')}
      ${widget('now', 'Status', '', 'c5')}${widget('map', 'Kaart', html`<div id="map"></div>`, 'c7 flush')}
      ${!pub && widget('info', 'Gegevens van de sensor', '', 'c5')}${d.type === 'bin' && widget('leeg', 'Legingen', '', 'c7')}${d.last.battery !== undefined && widget('accu', 'Batterij', html`<div class="plot"></div>`, 'c12')}</div>`
    : D.tab === 'gegevens' ? widget('table', 'Meetwaarden', '', '', pick)
    : D.tab === 'logboek' ? widget('log', 'Logboek', html`<ul class="log" id="dlog"></ul>`)
    : pub ? html`<section class="widget start"><h2>Openbare sensor</h2><p>Deze sensor is van ${pub.source}. Naam, plek en metingen komen daar vandaan. De plek is bij Sensor.Community bij benadering.</p><button class="btn danger" data-act="deldevice" data-sure data-id="${id}">Verwijder uit BOR-IoT</button></section>`
    : html`<section class="widget start"><form data-form="device"><label>Naam<input name="name" value="${d.name}" required></label>
      <div class="two"><label>Breedtegraad<input name="lat" type="number" step="any" value="${d.lat}" required></label><label>Lengtegraad<input name="lng" type="number" step="any" value="${d.lng}" required></label></div>
      ${extra(d.type, d.config, d.last.distance_cm)}<label>Melding bij geen signaal na<span class="unit"><input name="offline_h" type="number" min="1" max="720" value="${d.config.offline_h ?? 6}">uur</span></label>
      ${d.type === 'bin' && html`${ritmeFields(d.config)}<small>De sensor neemt een ander ritme over bij zijn volgende bericht. Je hoeft er niet mee naar Arduino.</small>
      <label>Andere sensor op deze plek<input name="code" placeholder="Nieuwe sensorcode" maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false"><small>Alleen invullen als je de sensor hebt vervangen. De metingen van deze plek blijven bewaard.</small></label>`}<button class="btn">Opslaan</button></form>
      ${can('beheerder') && html`<div class="acts"><button class="btn danger" data-act="deldevice" data-sure data-id="${id}">Verwijder sensor</button></div>`}</section>
      ${d.type === 'bin' && html`<section class="widget start"><h2>Programma voor Arduino</h2><p>Simkaart, netwerk en nauwkeurigheid staan vast in het programma. Wil je die wijzigen, zet dan een nieuw programma op de sensor. De sensorcode blijft gelijk.</p><div class="acts"><button class="btn quiet" data-act="prep">Instellen en programma maken</button></div></section>`}`}`);
  let draw, redraw2; const keep = {}, keep2 = {};
  if (D.tab === 'dashboard') {
    arrange();
    map = makeMap($('#map'), S); draw = markers(map, x => x !== id && openDevice(x)); map.setView([d.lat, d.lng], 17);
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
    const range = D.range, box = $('#b-chart .plot') ?? $('#b-table'); if (!box) return;
    const get = m => api('GET', `/devices/${id}/series?metric=${m}&range=${range}`).catch(e => (toast(e.message), []));
    if (box.id === 'b-table') {
      const m = D.metric, pts = await get(m);
      if (m === D.metric && range === D.range && box.isConnected) put(box, pts.length ? html`<table><thead><tr><th>Tijd</th><th class="num">${METRICS[m].label}</th></tr></thead><tbody>${[...pts].reverse().map(p => html`<tr><td>${when(p.ts)}</td><td class="num">${fmt(m, p.value)}</td></tr>`)}</tbody></table>` : html`<p class="empty">Geen metingen in deze periode.</p>`);
      return;
    }
    if ($('#b-leeg')) groot.legingen($('#b-leeg'), byId(id), range);
    if ($('#b-accu')) get('battery').then(pts => { const b = $('#b-accu .plot'); if (b && range === D.range) redraw2 = plot(b, [{ metric: 'battery', name: byId(id)?.name ?? '', pts }], { keep: keep2, limits: rules('battery').map(r => ({ value: r.value, label: 'Bijna leeg ' + fmt('battery', r.value) })) }); });
    const got = await Promise.all(meters.map(get));
    if (range !== D.range || !box.isConnected) return;
    view.redraw = plot(box, meters.map((m, i) => ({ metric: m, name: byId(id)?.name ?? '', pts: got[i] })), { keep, limits: rules(meters[0]).map(r => ({ value: r.value, label: `${STATUS[r.severity]} ${fmt(meters[0], r.value)}` })) });
  }
  function update() {
    const d = byId(id); if (!d) { location.hash = 'overzicht'; return; }
    renew($('#lead'), `${t.label}${d.last_seen ? '' : ', nog geen meting'}${pub ? ', bron: ' + pub.source : ''}`);
    $('#title').textContent = d.name;
    log();
    if (D.tab !== 'dashboard') return;
    meters.forEach((m, i) => renew($('#b-m-' + i), meter(d.type, m, d.last[m], rules(m), d.last_seen)));
    renew($('#dnow'), html`${badge(d.status)}${etaText(d) && d.status !== 'crit' && html`<p class="eta">Verwacht ${etaText(d)}</p>`}
      <dl>${metrics.map(m => html`<div><dt>${METRICS[m].label}</dt><dd>${fmt(m, d.last[m])}</dd></div>`)}</dl>
      ${S.alerts.filter(a => a.device === id).map(a => html`<p class="alarmline">${badge(a.metric === 'offline' ? 'offline' : a.severity)}<span>${alertText(a)}${a.ack_by && ', opgepakt door ' + a.ack_by}</span>${!a.ack_by && op && html`<button class="btn small" data-act="ack" data-id="${a.id}">Oppakken</button>`}</p>`)}`);
    if ($('#b-info')) renew($('#b-info'), groot.sensor(d));
    draw(S.devices.filter(x => x.id === id || x.type === d.type), true);
  }
  if ($('#period')) $('#period').onchange = e => { D.range = e.target.value; keep.win = [0, 1]; keep2.win = [0, 1]; renew($('#ptext'), periodText(D.range)); chart(); };
  if ($('#dm')) $('#dm').onchange = e => { D.metric = e.target.value; chart(); };
  update(); chart();
  return { update, resize: () => { view.redraw?.(); redraw2?.(); }, every: chart };
}
const extra = (type, c = {}, last) => type === 'bin' ? html`<div class="two"><label>Afstand bij een lege bak<span class="unit"><input name="depth_cm" type="number" step="any" min="5" max="200" value="${c.depth_cm ?? BEGIN.depth_cm}">cm</span></label><label>Afstand bij een volle bak<span class="unit"><input name="full_cm" type="number" step="any" min="0" max="195" value="${c.full_cm ?? 0}">cm</span></label></div>
  ${last !== undefined && html`<div class="acts"><button type="button" class="btn quiet small" data-act="isempty" data-v="${last}">De bak is nu leeg: gebruik ${nl(last, 1)} cm</button></div>`}`
  : TYPES[type].waters ? html`<fieldset><legend>Automatisch water geven</legend><label class="check"><input type="checkbox" name="auto_on" ${c.auto?.on && 'checked'}><span>Aan, hooguit één keer per 6 uur</span></label>
    <div class="two"><label>Bij bodemvocht tot<span class="unit"><input name="auto_below" type="number" min="0" max="100" value="${c.auto?.below ?? 20}">%</span></label><label>Hoeveelheid<span class="unit"><input name="auto_liters" type="number" min="1" max="500" value="${c.auto?.liters ?? 40}">liter</span></label></div></fieldset>` : '';
/** De sensorcode uit een formulier, zoals de sensor hem stuurt. */
const codeOf = (v, must) => {
  if (!v?.trim() && !must) return undefined;
  const c = leesCode(v); if (!c) throw new Error('Deze sensorcode klopt niet, kijk hem nog eens na');
  return c;
};
const opts = (o, now) => Object.entries(o).sort((a, b) => a[0] - b[0] || 0).map(([k, l]) => html`<option value="${k}" ${k === String(now) && 'selected'}>${l}</option>`);
const HOURS = Object.fromEntries([...Array(24).keys()].map(h => [h, `${h}:00`]));
const ritmeFields = c => { c = { ...BEGIN, ...c }; return html`<fieldset><legend>Hoe vaak meten?</legend>
  <label>Normaal om de<select name="every_h">${opts(RITME, c.every_h)}</select><small>Vaker meten kost meer batterij en data.</small></label>
  <div class="opt"><label class="check"><input type="checkbox" name="fast" ${c.fast && 'checked'}><span>Vaker meten als de bak vol raakt</span></label>
    <div class="two"><label>Vanaf een vulgraad van<span class="unit"><input name="fast_at" type="number" min="1" max="99" value="${c.fast_at}">%</span></label><label>Dan om de<select name="fast_h">${opts(RITME, c.fast_h)}</select></label></div></div>
  <div class="opt"><label class="check"><input type="checkbox" name="night" ${c.night && 'checked'}><span>'s Nachts niet meten</span></label>
    <div class="two"><label>Van<select name="night_from">${opts(HOURS, c.night_from)}</select></label><label>Tot<select name="night_to">${opts(HOURS, c.night_to)}</select></label></div></div></fieldset>`; };
const stop = (ok, msg) => { if (!ok) throw new Error(msg); };
/** Zet de velden uit een formulier om naar instellingen, en houdt fouten tegen. */
const ritmeOf = f => ritme({ every_h: +f.every_h, night: !!f.night, night_from: +f.night_from, night_to: +f.night_to, fast: !!f.fast, fast_at: +f.fast_at, fast_h: +f.fast_h }, stop);
const prepOf = f => {
  stop(!f.pin || /^\d{4,8}$/.test(f.pin), 'Een pincode heeft 4 tot 8 cijfers');
  return { save: { ...afstanden({ depth_cm: +f.depth_cm, full_cm: +f.full_cm }, stop), ...ritmeOf(f), ...vast({ apn: f.apn, net: f.net, samples: +f.samples, retry_min: +f.retry_min }, stop) }, once: { pin: f.pin, test: !!f.test } };
};
const program = el => { const { save, once } = prepOf(Object.fromEntries(new FormData(el))); return { save, code: sketch(PRE || CLOUD ? { firebase: FIREBASE.projectId } : location.origin + '/api/v1/measurements', { ...save, ...once }) }; };
const confOf = f => {
  const r = f.every_h && ritmeOf(f);
  return { ...r, ...(f.offline_h && { offline_h: r ? offlineAfter(r, +f.offline_h) : +f.offline_h }), ...(f.depth_cm && afstanden({ depth_cm: +f.depth_cm, full_cm: +f.full_cm }, stop)),
    ...(f.auto_below && { auto: { on: !!f.auto_on, below: +f.auto_below, liters: +f.auto_liters } }) };
};

/* ---------- projecten ---------- */
function projecten(el) {
  put(el, html`<div class="tools"><p class="note" id="count"></p>${can('beheerder') && html`<button class="btn" data-act="newproject">${icon('plus', 18)}Nieuw project of gemeente</button>`}</div>
    <div class="projects"><ul id="plist"></ul><div class="bigmap"><div id="map"></div></div></div>`);
  map = makeMap($('#map'), S, { all: () => S.projects }); if (P.none) map.setZoom(8, { animate: false });
  projectPins(map, S.projects.map(p => ({ ...p, now: p.id === P.id })), openProject); fit(map, S.projects, 60, 11);
  const key = () => JSON.stringify(S.projects), was = key();
  const update = () => {
    if (key() !== was) return go();
    $('#count').textContent = S.projects.length ? `${S.projects.length} ${S.projects.length === 1 ? 'project' : 'projecten'}, ${S.all.length} ${S.all.length === 1 ? 'sensor' : 'sensoren'}` : 'Nog geen projecten';
    renew($('#plist'), S.projects.map(p => {
      const l = S.all.filter(d => d.project === p.id), n = l.filter(d => d.status !== 'ok' && d.status !== 'new').length;
      return html`<li class="${p.id === P.id && 'now'}"><button class="open" data-act="openproject" data-id="${p.id}"><small>${KINDS[p.kind]}</small><b>${p.name}</b>
        <span class="counts">${Object.keys(TYPES).map(t => [t, l.filter(d => d.type === t).length]).filter(x => x[1]).map(([t, c]) => html`<span title="${TYPES[t].plural}">${icon(t, 17)}${c}</span>`)}${!l.length && html`<span>Nog geen sensoren</span>`}</span></button>
        <span class="side2">${n > 0 && html`<span class="badge crit">${n} ${n === 1 ? 'melding' : 'meldingen'}</span>`}${can('beheerder') && html`<button class="iconbtn" data-act="editproject" data-id="${p.id}" aria-label="${p.name} aanpassen">${icon('gear')}</button>`}</span></li>`; }));
  };
  update();
  return { update };
}
let towns;
async function projectForm(p) {
  towns ??= await fetch('gemeenten.json').then(r => r.json()).catch(() => []);
  const el = $('#dialog'), own = p && S.all.some(d => d.project === p.id && !d.config.public), n = p && S.all.filter(d => d.project === p.id).length;
  W = { project: p?.id, lat: p?.lat ?? S.at.lat, lng: p?.lng ?? S.at.lng, placed: !!p };
  put(el, html`<header><h2>${p ? `${p.name} aanpassen` : 'Nieuw project of gemeente'}</h2><button class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>
    <form data-form="project"><fieldset class="kinds"><legend>Soort</legend>${Object.entries(KINDS).map(([k, l]) => html`<label><input type="radio" name="kind" value="${k}" ${k === (p?.kind ?? 'gemeente') && 'checked'}><span>${l}</span></label>`)}</fieldset>
      <label id="townrow">Gemeente<input id="town" list="towns" placeholder="Typ de naam, bijvoorbeeld Amersfoort" autocomplete="off" value="${p?.kind === 'gemeente' ? p.name : ''}"><datalist id="towns">${towns.map(t => html`<option value="${t[0]}"></option>`)}</datalist></label>
      <label id="namerow">Naam<input name="name" maxlength="120" value="${p?.name ?? ''}" placeholder="Bijvoorbeeld Nieuwe aanplant Stationsplein"></label>
      <div><span class="lab">Middelpunt, ${TEL.matches ? 'tik' : 'klik'} op de kaart om te verplaatsen</span><div id="wmap"></div></div>
      ${PRE ? html`<p class="note">Je project wordt bewaard in deze browser. Op een ander apparaat zie je het niet.</p>` : !CLOUD && html`<label class="check"><input type="checkbox" name="public" ${p?.public && 'checked'}><span>Openbare sensoren in de buurt tonen<br><small>Echte metingen van Sensor.Community, Luchtmeetnet en Rijkswaterstaat. Ze tellen niet mee voor je abonnement.</small></span></label>`}
      <div class="acts"><button class="btn">${p ? 'Opslaan' : 'Aanmaken'}</button>${p && (PRE || CLOUD || S.projects.length > 1) && (own ? html`<small>Verwijderen kan als er geen eigen apparaten meer in zitten.</small>` : html`<button type="button" class="btn danger" data-act="delproject" data-sure data-id="${p.id}">Verwijder project${n ? ` met ${n} sensoren` : ''}</button>`)}</div></form>`);
  if (!el.open) el.showModal();
  W.map = makeMap($('#wmap'), S); W.map.setView([W.lat, W.lng], p ? 12 : 8);
  W.set = pickPoint(W.map, W, at => { Object.assign(W, at); W.placed = true; });
  const kind = () => el.querySelector('[name=kind]:checked').value, rows = () => { $('#namerow').hidden = kind() === 'gemeente'; $('#townrow').firstChild.data = kind() === 'gemeente' ? 'Gemeente' : 'Ligt in gemeente (zet de kaart op de goede plek)'; };
  el.querySelectorAll('[name=kind]').forEach(i => { i.onchange = rows; }); rows();
  $('#town').oninput = e => { const t = towns.find(x => x[0].toLowerCase() === e.target.value.trim().toLowerCase()); if (t) { W.set({ lat: t[1], lng: t[2] }); W.map.setView([t[1], t[2]], 12, { animate: false }); } };
  if (!TEL.matches) $('#town').focus(); // op een telefoon springt anders meteen het toetsenbord op
}

/* ---------- koppelen ---------- */
let W = null;
function wizard(prep) {
  if (P.none) return projectForm();
  // Wie nog geen sensor heeft, begint bij het instellen.
  W = { type: 'bin', tab: prep === true || !S.all.some(d => d.type === 'bin' && !d.config.public) ? 'prep' : 'pair', ...S.at };
  $('#dialog').showModal(); wizardStep();
}
function wizardStep() {
  const el = $('#dialog'), x = html`<button class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button>`;
  W.map?.remove(); W.map = null; el.scrollTop = 0;
  const tabs = html`<div class="seg">${[['prep', '1. Instellen'], ['pair', '2. Koppelen']].map(([k, l]) => html`<button type="button" data-act="wtab" data-v="${k}" aria-pressed="${k === W.tab}">${l}</button>`)}</div>`;
  if (W.id) return put(el, html`<header><h2>${W.name} is gekoppeld</h2>${x}</header>
    <p class="wait" id="wait">${PRE ? 'Dit is de proefversie. Metingen komen alleen binnen in de echte app op Firebase.' : 'Wacht op de eerste meting. Zet de sensor aan of druk op RST, dan stuurt hij meteen.'}</p>
    <h3>Als hij in de bak hangt</h3><p>Open de sensor in BOR-IoT terwijl de bak leeg is en kies bij Instellingen <q>De bak is nu leeg</q>. Dan klopt de vulgraad voor jouw bak.</p>
    <div class="acts"><button class="btn" data-act="wclose">Klaar</button></div>`);
  if (W.tab === 'prep') return prepare(el, x, tabs);
  put(el, html`<header><h2>Vulgraadsensor koppelen</h2>${x}</header>${tabs}<form data-form="add">
    <label>Sensorcode<input name="code" class="code" placeholder="XXXX-XXXX-XXXX-XXXX" required maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false"><small>16 tekens, staan op het etiket van de sensor. Nog geen code? Begin bij Instellen.</small></label>
    <label>Naam van de bak<input name="name" placeholder="Bijvoorbeeld Marktplein noord" required maxlength="120"></label>
    <div><span class="lab">${TEL.matches ? 'Tik' : 'Klik'} op de plek op de kaart</span><div id="wmap"></div><div class="acts"><span id="wpos" class="note">${nl(W.lat, 5)}, ${nl(W.lng, 5)}</span>${!PRE && html`<button type="button" class="btn quiet small" data-act="here">Gebruik mijn locatie</button>`}</div></div>
    <div class="acts"><button class="btn">Koppelen</button></div></form>`);
  W.map = makeMap($('#wmap'), S);
  W.set = pickPoint(W.map, W, p => { Object.assign(W, p); $('#wpos').textContent = `${nl(p.lat, 5)}, ${nl(p.lng, 5)}`; });
  if (!TEL.matches) $('input', el).focus();
}
/** Alles wat je kiest voor het programma naar Arduino gaat. Het programma eronder verandert meteen mee. */
function prepare(el, x, tabs) {
  const c = S.org.sensor;
  put(el, html`<header><h2>Sensor instellen</h2>${x}</header>${tabs}
    <form data-form="prep" id="prep">${ritmeFields(c)}
      <fieldset><legend>De bak</legend>${extra('bin', c)}<small>Gemeten vanaf de sensor. Weet je dit nog niet, laat het dan zo staan. Je kunt het later per bak aanpassen.</small></fieldset>
      <fieldset><legend>Simkaart</legend><div class="two"><label>APN<input name="apn" value="${c.apn}" required maxlength="63" autocapitalize="off" autocomplete="off" spellcheck="false"></label><label>Netwerk<select name="net">${opts(NETTEN, c.net)}</select></label></div>
        <label>Pincode<input name="pin" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="Leeg als er geen is"><small>Komt alleen in het programma en wordt niet bewaard.</small></label></fieldset>
      <fieldset><legend>Meten en versturen</legend><div class="two"><label>Metingen per keer<input name="samples" type="number" min="3" max="15" value="${c.samples}" required><small>De middelste telt. Meer is nauwkeuriger.</small></label><label>Versturen mislukt? Opnieuw na<select name="retry_min">${opts(OPNIEUW, c.retry_min)}</select></label></div>
        <label class="check"><input type="checkbox" name="test"><span>Slaaptest<br><small>Radio uit, om het stroomverbruik te meten (Testen 7). Maak daarna een programma zonder slaaptest.</small></span></label></fieldset>
      ${PRE && html`<p class="note">Dit is de proefversie. Het programma stuurt naar Firebase, dus koppel de sensor in de echte app.</p>`}
      <p class="err" id="perr" role="alert" hidden></p>
      <div class="acts"><button class="btn">Bewaar en kopieer programma</button></div></form>
    <details><summary>Bekijk het programma</summary><pre id="pcode"></pre></details>
    <h3>Op de sensor zetten</h3><ol class="steps">
      <li>Sluit antenne, simkaart en afstandssensor aan zoals in de bouwstappen <q>Klikken 1 tot en met 7</q> van je 3D-ontwerp. Zet de simkaart aan bij je provider.</li>
      <li>Installeer op je computer Arduino IDE. Zoek bij de bordenbeheerder <q>esp32</q> van Espressif, versie 4.0 of nieuwer, en bij de bibliotheken <q>XPowersLib</q> en <q>VL53L0X</q> van Pololu.</li>
      <li>Kies het bord <q>ESP32S3 Dev Module</q> en zet <q>USB CDC On Boot</q> op Enabled, <q>Flash Size</q> op 16MB en <q>Partition Scheme</q> op 16M Flash (3MB APP/9.9MB FATFS).</li>
      <li>Plak het programma in een leeg project en klik op uploaden. Lukt dat niet, houd dan BOOT ingedrukt, druk kort op RST en probeer het opnieuw.</li>
      <li>Open de seriële monitor op 115200 en druk op RST. Daar staat de <b>sensorcode</b>. Schrijf hem op het etiket en ga naar Koppelen.</li></ol>`);
  const f = $('#prep'), show = () => {
    let err = ''; try { $('#pcode').textContent = program(f).code; } catch (e) { err = e.message; }
    $('#perr').textContent = err; $('#perr').hidden = !err;
  };
  f.oninput = show; show();
}
function wizardLive() {
  const d = W?.id && byId(W.id), w = $('#wait');
  if (d?.last_seen && w) { w.className = 'wait ok'; w.textContent = `Verbonden: ${METRICS[TYPES[d.type].primary].label.toLowerCase()} ${fmt(TYPES[d.type].primary, d.value)}`; }
}
$('#dialog').addEventListener('close', () => { W?.map?.remove(); W = null; });

/* ---------- acties ---------- */
const act = {
  open: e => openDevice(e.dataset.id), add: () => wizard(), prep: () => wizard(true), wtab: e => { W.tab = e.dataset.v; wizardStep(); },
  newproject: () => projectForm(), editproject: e => projectForm(S.projects.find(p => p.id === Number(e.dataset.id))), openproject: e => openProject(Number(e.dataset.id)),
  delproject: async e => { await api('DELETE', '/projects/' + e.dataset.id); $('#dialog').close(); await load(); toast('Project verwijderd'); location.hash.slice(1) === 'projecten' ? go() : location.hash = 'projecten'; },
  more: e => { shown[e.dataset.v] = (shown[e.dataset.v] ?? 4) + 20; updateNav(); },
  reload: () => { left = 30; refresh(); view?.every?.(); },
  edit: () => { editing = !editing; const b = $('.board'); b.classList.toggle('edit', editing); $('#elabel').textContent = editing ? 'Klaar met bewerken' : 'Widgets bewerken'; if (!editing) saveBoard(); view.resize?.(); },
  shift: e => { const w = e.closest('.widget'), n = e.dataset.v < 0 ? w.previousElementSibling : w.nextElementSibling; if (n) { e.dataset.v < 0 ? n.before(w) : n.after(w); saveBoard(); e.focus(); } },
  hide: e => { const w = e.closest('.widget'); w.hidden = !w.hidden; saveBoard(); },
  full: () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(),
  group: e => { const t = e.dataset.v; opened.has(t) ? opened.delete(t) : opened.add(t); updateNav(); },
  fold: () => { document.body.classList.toggle('folded'); setTimeout(() => dispatchEvent(new Event('resize')), 50); },
  max: e => { const w = e.closest('.widget'), on = w.classList.toggle('max'); document.body.classList.toggle('maxed', on); view.resize?.(); },
  fly: e => { const d = byId(e.dataset.id); map.flyTo([d.lat, d.lng], 18, { duration: .8 }); },
  sorteer: e => { const k = e.dataset.v; q.om = q.sort === k && !q.om; q.sort = k; view.update(); },
  dtab: e => { D.tab = e.dataset.v; go(); },
  rtype: e => { R.type = e.dataset.v; go(); },
  isempty: e => { $('#view [name=depth_cm]').value = e.dataset.v; toast('Klik op Opslaan om dit te bewaren'); },
  wclose: () => $('#dialog').close(),
  here: () => navigator.geolocation?.getCurrentPosition(p => { const at = { lat: p.coords.latitude, lng: p.coords.longitude }; W?.set?.(at); W?.map?.setView(at, 17); }, () => toast('Je locatie is niet beschikbaar')),
  copy: async e => { try { await navigator.clipboard.writeText(e.dataset.v); toast('Gekopieerd'); } catch { toast('Kopiëren lukte niet, selecteer de tekst'); } },
  ack: async e => { await api('POST', `/alerts/${e.dataset.id}/ack`); toast('Melding opgepakt'); refresh(); },
  visit: async e => { await api('POST', `/devices/${e.dataset.id}/visit`); doneNow.add(+e.dataset.id); setTimeout(() => doneNow.delete(+e.dataset.id), 3600e3); toast('Genoteerd in het logboek'); refresh(); },
  deldevice: async e => { await api('DELETE', '/devices/' + e.dataset.id); toast('Sensor verwijderd'); location.hash = 'overzicht'; refresh(); },
  deluser: async e => { await api('DELETE', '/users/' + e.dataset.id); team(); },
  hooktest: async () => { await api('POST', '/org/webhook-test'); toast('Testbericht verstuurd'); },
  export: () => { const t = q.type || 'bin'; if (PRE) return toast('Exporteren kan alleen in de echte app');
    if (CLOUD) return api('GET', `/export?project=${P.id}&type=${t}`).then(v => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([v], { type: 'text/csv' })); a.download = `bor-iot-${t}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); });
    location.href = `api/export.csv?project=${P.id}&type=${t}&range=30d`; toast(`Export van ${TYPES[t].plural.toLowerCase()}, laatste 30 dagen`); },
  reset: async () => {
    const email = $('[data-form=login] [name=email]').value.trim(); if (!email) throw new Error('Vul eerst je e-mailadres in');
    await api('POST', '/reset', { email }); toast('Als dit adres bekend is, krijg je een e-mail met een link');
  },
  logout: async () => { await api('POST', '/logout'); location.reload(); },
  demo: async () => { await api('POST', '/demo-login'); start(); },
  mode: e => login(e.dataset.v),
};
const tel = telefoon({ get S() { return S; }, get P() { return P; }, get view() { return view; }, set map(m) { map = m; }, D, R, PRE, api, can, byId, go, openProject, projectForm, etaText, alertText });
const groot = pc({ get S() { return S; }, get P() { return P; }, get view() { return view; }, q, api, byId, ronde: () => tel.act.ronde() });
Object.assign(act, tel.act, groot.act);
TEL.addEventListener('change', () => { if (S) { shell(); go(); } }); // telefoon gedraaid of venster versmald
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
  org: async f => { await api('PUT', '/org', f); toast('Opgeslagen'); },
  user: async (f, el) => { const r = await api('POST', '/users', f); el.reset(); put($('#newuser'), secret(r.password, `Tijdelijk wachtwoord voor ${f.email}. Geef het zelf door.`)); team(); },
  password: async (f, el) => { await api('POST', '/password', f); el.reset(); toast('Wachtwoord gewijzigd'); },
  water: async f => { await api('POST', `/devices/${openId}/water`, { liters: +f.liters }); toast('Opdracht staat klaar, de klep haalt hem op bij het volgende bericht'); refresh(); },
  project: async (f, el) => {
    const town = $('#town', el).value.trim(), name = f.kind === 'gemeente' ? towns.find(t => t[0].toLowerCase() === town.toLowerCase())?.[0] : f.name.trim();
    if (!name) throw new Error(f.kind === 'gemeente' ? 'Kies een gemeente uit de lijst' : 'Geef het project een naam');
    if (!W.placed) throw new Error('Kies een gemeente of klik op de kaart');
    const body = { kind: f.kind, name, lat: W.lat, lng: W.lng, public: !!f.public }, id = W.project;
    const got = await api(id ? 'PUT' : 'POST', id ? '/projects/' + id : '/projects', body);
    $('#dialog').close(); await load(); toast(id ? 'Opgeslagen' : `${name} is aangemaakt`);
    if (id) { choose(P.id); go(); } else openProject(got.id);
  },
  device: async f => { await api('PATCH', '/devices/' + openId, { name: f.name, lat: +f.lat, lng: +f.lng, code: codeOf(f.code), config: confOf(f) }); toast('Opgeslagen'); await load(); go(); },
  add: async f => {
    const { depth_cm, full_cm, ...c } = S.org.sensor, r = ritme(c, stop);
    const got = await api('POST', '/devices', { project: P.id, type: W.type, code: codeOf(f.code, true), name: f.name, lat: W.lat, lng: W.lng, config: { depth_cm, full_cm, ...r, offline_h: offlineAfter(r) } });
    Object.assign(W, { id: got.id, name: f.name }); wizardStep(); refresh();
  },
  prep: async (f, el) => {
    const { save, code } = program(el);
    // Eerst kopiëren: sommige browsers staan dat alleen direct na de klik toe.
    const copied = await navigator.clipboard.writeText(code).then(() => true, () => false);
    await api('PUT', '/org/sensor', save); S.org.sensor = save;
    if (!copied) el.parentElement.querySelector('details').open = true;
    toast(copied ? 'Bewaard en programma gekopieerd' : 'Bewaard. Kopiëren lukte niet, selecteer het programma hieronder');
  },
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
  put($('#app'), html`<div class="login"><div class="poster" aria-hidden="true"><p>Weet waar het vol, droog of heet is, voordat er iemand belt.</p></div>
    <div class="entry"><a class="logo">${LOGO}</a><h1>${reg ? 'Account aanmaken' : 'Inloggen'}</h1>
    <form data-form="${mode}">${reg && html`<label>Organisatie<input name="org" required autocomplete="organization"></label><label>Je naam<input name="name" required autocomplete="name"></label>`}
      <label>E-mailadres<input name="email" type="email" required autocomplete="email"></label><label>Wachtwoord<input name="password" type="password" required ${reg && 'minlength=10'} autocomplete="${reg ? 'new-password' : 'current-password'}">${reg && html`<small>Minstens 10 tekens</small>`}</label>
      <button class="btn">${reg ? 'Account aanmaken' : 'Inloggen'}</button></form>
    ${pub.signup && html`<button class="link" data-act="mode" data-v="${reg ? 'login' : 'register'}">${reg ? 'Ik heb al een account' : 'Nieuw? Maak een account'}</button>`}
    ${pub.reset && !reg && html`<button class="link" data-act="reset">Wachtwoord vergeten?</button>`}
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
