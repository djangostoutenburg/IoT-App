import { TYPES, METRICS, PLANS, ROLES, fmt } from './shared/types.js';
import { planRoute } from './shared/route.js';
import { html, put, renew, $, icon, badge, mini, gauge, ago, until, when, nl, toast, lineChart, STATUS } from './ui.js';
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
  pending ??= setTimeout(async () => { pending = null; try { await load(); view?.update?.(); updateNav(); updateDrawer(); wizardLive(); } catch { /* volgende melding probeert opnieuw */ } }, 400);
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
const NAV = [['overzicht', 'Overzicht', 'map'], ['apparaten', 'Apparaten', 'list'], ['rondes', 'Rondes', 'route'], ['meldingen', 'Meldingen', 'bell'], ['instellingen', 'Instellingen', 'gear']];
const VIEWS = { overzicht, apparaten, rondes, meldingen, instellingen };

function shell() {
  put($('#app'), html`<div class="shell">
    <nav class="nav" aria-label="Hoofdmenu">
      <a class="logo" href="#overzicht"><span class="mark"><i></i><i></i><i></i></span><span>BOR-IoT<small>Beheer openbare ruimte</small></span></a>
      ${NAV.map(([id, label, ic]) => html`<a href="#${id}" data-nav="${id}">${icon(ic)}<span>${label}</span><em></em></a>`)}
      <div class="who"><b>${S.org.name}</b><span>${S.me.name}</span><button data-act="logout">Uitloggen</button></div>
    </nav>
    <main id="view" tabindex="-1"></main></div>`);
}
function updateNav() {
  const now = location.hash.slice(1).split('-')[0] || 'overzicht', open = S.alerts.filter(a => !a.ack_by).length;
  document.querySelectorAll('[data-nav]').forEach(a => {
    a.toggleAttribute('aria-current', a.dataset.nav === now);
    if (a.dataset.nav === 'meldingen') $('em', a).textContent = open || '';
  });
}
function go() {
  if (!S) return;
  const name = location.hash.slice(1), v = Object.hasOwn(VIEWS, name) ? name : 'overzicht';
  map?.remove(); map = null; closeDrawer();
  $('#view').className = 'v-' + v;
  view = VIEWS[v]($('#view')) ?? null;
  updateNav(); $('#view').scrollTop = 0;
}
addEventListener('hashchange', go);

/* ---------- overzicht ---------- */
let filter = null;
function overzicht(el) {
  put(el, html`<header class="top"><div id="lead"></div>
      <label class="find">${icon('search')}<input id="find" type="search" list="names" placeholder="Zoek een plek" aria-label="Zoek een plek"><datalist id="names"></datalist></label>
      ${can('medewerker') && html`<button class="btn" data-act="add">${icon('plus')}Apparaat</button>`}</header>
    <div class="tiles" id="tiles"></div>
    <section class="stage panel"><div id="map"></div></section>
    <aside class="side panel" id="side"></aside><section class="trends" id="trends"></section>`);
  map = makeMap($('#map'), S);
  const draw = markers(map, openDevice);
  const shown = () => S.devices.filter(d => !filter || d.type === filter);
  const asks = d => d.status !== 'ok' && d.status !== 'new';
  const tile = (type, list) => {
    const n = list.filter(asks).length, vals = list.map(d => d.value).filter(v => v !== undefined), key = type && TYPES[type].primary;
    const parts = ['crit', 'warn', 'offline', 'new', 'ok'].map(s => [s, list.filter(d => d.status === s).length]).filter(p => p[1]);
    return html`<button data-act="filter" data-v="${type ?? ''}" aria-pressed="${filter === type}"><span class="cap">${type && icon(type, 18)}${type ? TYPES[type].plural : 'Alles'}</span>
      <strong>${type ? (vals.length ? fmt(key, Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)) : '–') : list.length}</strong>
      <small>${type ? `gemiddeld van ${list.length}` : 'apparaten'}</small>
      <span class="split" aria-hidden="true">${parts.map(([s, c]) => html`<i class="${s}" style="flex-grow:${c}"></i>`)}</span><small class="n">${n ? `${n} ${n === 1 ? 'vraagt' : 'vragen'} aandacht` : 'in orde'}</small></button>`;
  };
  function update() {
    const types = Object.keys(TYPES).filter(t => S.devices.some(d => d.type === t));
    renew($('#tiles'), types.length > 0 && [tile(null, S.devices), types.map(t => tile(t, S.devices.filter(d => d.type === t)))]);
    renew($('#names'), S.devices.map(d => html`<option value="${d.name}">${TYPES[d.type].label}</option>`));
    draw(shown(), !!filter);
    const list = shown(), bad = list.filter(asks).sort((a, b) => ORDER[a.status] - ORDER[b.status] || (a.eta ?? 9e15) - (b.eta ?? 9e15));
    const soon = list.filter(d => d.eta && d.eta < Date.now() + 864e5 && !asks(d)).sort((a, b) => a.eta - b.eta);
    const online = list.filter(d => !d.silent && d.status !== 'new').length;
    renew($('#lead'), S.devices.length ? html`<h1>${bad.length ? `${bad.length} ${bad.length === 1 ? 'plek vraagt' : 'plekken vragen'} aandacht` : 'Alles is in orde'}</h1>
      <p>${online} van ${list.length} apparaten geven signaal${S.org.demo && '. Demo met gesimuleerde gegevens'}</p>` : html`<h1>Welkom, ${S.me.name}</h1><p>Er is nog niets gekoppeld</p>`);
    if (!S.devices.length) return renew($('#side'), html`<h2>Koppel je eerste apparaat</h2><p>Kies wat je wilt meten, prik de plek op de kaart en je krijgt een sleutel voor de sensor.</p>
      ${can('medewerker') && html`<button class="btn" data-act="add">${icon('plus')}Apparaat toevoegen</button>`}`);
    renew($('#side'), html`<h2>Nu oppakken</h2>${bad.length ? html`<ul class="rows">${bad.map(row)}</ul>` : html`<p class="empty">Niets, alle waarden zijn goed.</p>`}
      ${soon.length > 0 && html`<h2>Komende 24 uur</h2><ul class="rows">${soon.map(row)}</ul>`}`);
  }
  // Wijs je in de lijst een plek aan, dan licht die op de kaart op.
  const point = e => { const id = e.target.closest?.('[data-id]')?.dataset.id; document.querySelectorAll('[data-pin]').forEach(p => p.classList.toggle('hot', p.dataset.pin === id)); };
  for (const ev of ['mouseover', 'mouseleave', 'focusin']) $('#side').addEventListener(ev, point);
  $('#find').onchange = e => {
    const v = e.target.value.trim().toLowerCase(), d = v && (S.devices.find(x => x.name.toLowerCase() === v) ?? S.devices.find(x => x.name.toLowerCase().includes(v)));
    if (d) { moved = true; map.setView([d.lat, d.lng], 16); openDevice(d.id); e.target.value = ''; } else if (v) toast('Geen plek met die naam');
  };
  const row = d => {
    const a = S.alerts.filter(x => x.device === d.id).sort((x, y) => (y.severity === 'crit') - (x.severity === 'crit'))[0];
    return html`<li><button data-act="open" data-id="${d.id}">${mini(d)}<span><b>${d.name}</b><small>${a ? alertText(a) : fmt(TYPES[d.type].primary, d.value)}${d.status !== 'crit' && d.status !== 'offline' && etaText(d) ? ', ' + etaText(d) : ''}${d.silent && a?.metric !== 'offline' && ', geen signaal'}${a?.ack_by && ', opgepakt'}</small></span>${d.status === 'ok' ? '' : badge(d.status)}</button></li>`;
  };
  async function trends() {
    const box = $('#trends'), types = filter ? [filter] : ['bin', 'tree', 'climate', 'water', 'air', 'energy'].filter(t => S.devices.some(d => d.type === t && d.last_seen)).slice(0, 3);
    const data = await Promise.all(types.map(t => api('GET', `/trend?type=${t}&range=24h`))).catch(() => []);
    if (!box.isConnected || !data.length) return;
    put(box, types.map(t => html`<figure class="panel"><figcaption>${METRICS[TYPES[t].primary].label}${t !== 'climate' && ' ' + TYPES[t].plural.toLowerCase()}<small>gemiddeld in ${METRICS[TYPES[t].primary].unit}, 24 uur</small></figcaption><div class="plot"></div></figure>`));
    box.querySelectorAll('.plot').forEach((p, i) => lineChart(p, data[i], { metric: TYPES[types[i]].primary, height: 130 }));
  }
  const all = () => fit(map, S.devices);
  let moved = false;
  $('#map').addEventListener('pointerdown', () => { moved = true; }); $('#map').addEventListener('wheel', () => { moved = true; });
  update(); all();
  trends().then(() => { if (!moved && !openId && $('#tiles')) all(); }); // de grafieken maken de kaart iets lager
  const every = setInterval(() => $('#trends') ? trends() : clearInterval(every), 5 * 60e3);
  return { update, refilter() { update(); trends(); }, resize: trends };
}

/* ---------- apparaten ---------- */
const q = { text: '', type: '', status: '' };
function apparaten(el) {
  put(el, html`<header class="head"><h1>Apparaten</h1><button class="btn quiet" data-act="export">Exporteer CSV</button>
      ${can('medewerker') && html`<button class="btn" data-act="add">${icon('plus')}Toevoegen</button>`}</header>
    <div class="tools"><input id="q" type="search" placeholder="Zoek op naam" aria-label="Zoek op naam" value="${q.text}">
      <select id="qt" aria-label="Type"><option value="">Alle types</option>${Object.entries(TYPES).map(([k, t]) => html`<option value="${k}" ${q.type === k && 'selected'}>${t.plural}</option>`)}</select>
      <select id="qs" aria-label="Status"><option value="">Elke status</option>${Object.entries(STATUS).map(([k, t]) => html`<option value="${k}" ${q.status === k && 'selected'}>${t}</option>`)}</select></div>
    <div class="panel"><table class="devices"><thead><tr><th>Naam</th><th class="wide">Type</th><th>Stand</th><th>Status</th><th class="xwide">Verwachting</th><th class="wide num">Batterij</th><th class="wide">Laatste meting</th></tr></thead><tbody id="tb"></tbody></table></div>`);
  const update = () => {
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
  put(el, html`<header class="top"><div><h1>Rondes</h1><p>Alleen langs de plekken waar het nodig is</p></div></header><section class="stage panel"><div id="map"></div></section><aside class="side panel" id="side">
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
  put(el, html`<header class="head"><h1>Meldingen</h1></header><div class="duo"><section class="panel"><h2>Open</h2><div id="open"></div></section><section class="panel"><h2>Opgelost</h2><div id="hist"></div></section></div>`);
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
  const admin = can('beheerder'), plan = PLANS[S.org.plan], used = S.devices.length;
  put(el, html`<header class="head"><h1>Instellingen</h1></header><div class="settings">
    <section class="panel full"><h2>Abonnement ${plan.label}</h2><p>${used} van ${nl(plan.devices)} apparaten in gebruik</p><div class="meter"><i style="width:${Math.min(100, used / plan.devices * 100)}%"></i></div></section>
    ${admin && html`<section class="panel"><h2>Organisatie</h2><form data-form="org"><label>Naam<input name="name" value="${S.org.name}" required></label>
      <div class="two"><label>Startpunt breedtegraad<input name="lat" type="number" step="any" value="${S.org.lat}" required></label><label>Lengtegraad<input name="lng" type="number" step="any" value="${S.org.lng}" required></label></div>
      <label>Webhook voor meldingen<input name="webhook_url" type="url" placeholder="https://…" value="${S.org.webhook_url ?? ''}"><small>Nieuwe meldingen gaan hier als JSON heen, met een tekstveld dat Slack direct begrijpt.</small></label>
      <div class="acts"><button class="btn">Opslaan</button><button type="button" class="btn quiet" data-act="hooktest">Stuur testbericht</button></div></form></section>`}
    <section class="panel"><h2>Wachtwoord wijzigen</h2><form data-form="password"><label>Huidig wachtwoord<input name="current" type="password" autocomplete="current-password" required></label><label>Nieuw wachtwoord<input name="password" type="password" minlength="10" autocomplete="new-password" required></label><button class="btn">Wijzigen</button></form></section>
    <section class="panel full"><h2>Wanneer krijg je een melding</h2><div class="rules">${Object.entries(TYPES).map(([k, t]) => html`<div><h3>${icon(k)}${t.plural}</h3>${S.rules.filter(r => r.type === k).map(r => html`<div class="rule">
      <label class="check"><input type="checkbox" data-rule="${r.id}" data-k="enabled" ${r.enabled && 'checked'} ${!admin && 'disabled'}><span>${METRICS[r.metric].label} ${r.op === '>' ? 'vanaf' : 'tot'}</span></label>
      <span class="unit"><input type="number" step="any" data-rule="${r.id}" data-k="value" value="${r.value}" aria-label="Grens ${METRICS[r.metric].label}" ${!admin && 'disabled'}>${METRICS[r.metric].unit}</span>${badge(r.severity)}</div>`)}</div>`)}</div></section>
    ${admin && html`<section class="panel"><h2>LoRaWAN via The Things Stack</h2><p>Maak daar een webhook (JSON) met pad <code>${origin()}/api/v1/ttn</code>, zet alleen “Uplink message” aan en voeg de header <code>Authorization: Bearer &lt;token&gt;</code> toe.</p>
      <div id="token"></div><button class="btn quiet" data-act="token" ${S.org.has_token && 'data-sure'}>${S.org.has_token ? 'Vervang token' : 'Maak token'}</button></section>
    <section class="panel"><h2>Team</h2><ul class="team" id="team"></ul><form data-form="user"><div class="two"><label>Naam<input name="name" required></label><label>E-mailadres<input name="email" type="email" required></label></div>
      <label>Rol<select name="role"><option value="medewerker">Medewerker: meldingen, rondes en apparaten</option><option value="kijker">Kijker: alleen bekijken</option><option value="beheerder">Beheerder: alles</option></select></label><button class="btn">Collega toevoegen</button><div id="newuser"></div></form></section>`}</div>`);
  if (admin) team();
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

/* ---------- apparaatpaneel ---------- */
const D = { metric: null, range: '24h' };
let lastFocus;
function openDevice(id) {
  const d = byId(id); if (!d) return;
  if (!openId) lastFocus = document.activeElement;
  openId = d.id; D.metric = TYPES[d.type].primary;
  const t = TYPES[d.type], op = can('medewerker'), el = $('#drawer');
  put(el, html`<header><div><h2>${d.name}</h2><p>${t.label}</p></div><button class="iconbtn" data-act="close" aria-label="Sluiten">${icon('x')}</button></header>
    <div id="dnow"></div>
    ${op && html`<div class="acts">${t.waters && !d.dev_eui && html`<form data-form="water" class="inline"><span class="unit"><input name="liters" type="number" min="1" max="500" value="${d.config.auto?.liters ?? 40}" aria-label="Liters">liter</span><button class="btn">Geef water</button></form>`}
      ${d.type === 'bin' || t.waters ? html`<button class="btn quiet" data-act="visit" data-id="${d.id}">${t.waters ? 'Handmatig water gegeven' : 'Markeer als geleegd'}</button>` : ''}</div>`}
    <div class="seg" id="dm">${t.metrics.map(m => html`<button data-act="metric" data-v="${m}" aria-pressed="${m === D.metric}">${METRICS[m].label}</button>`)}</div>
    <div class="seg small" id="dr">${[['24h', '24 uur'], ['7d', '7 dagen'], ['30d', '30 dagen']].map(([k, l]) => html`<button data-act="range" data-v="${k}" aria-pressed="${k === D.range}">${l}</button>`)}</div>
    <div class="plot" id="dplot"></div><div id="dtable"></div>
    <h3>Logboek</h3><ul class="log" id="dlog"></ul>
    ${op && html`<details><summary>Apparaat aanpassen</summary><form data-form="device"><label>Naam<input name="name" value="${d.name}" required></label>
      <div class="two"><label>Breedtegraad<input name="lat" type="number" step="any" value="${d.lat}" required></label><label>Lengtegraad<input name="lng" type="number" step="any" value="${d.lng}" required></label></div>
      ${extra(d.type, d.config)}<label>Melding bij geen signaal na<span class="unit"><input name="offline_h" type="number" min="1" max="720" value="${d.config.offline_h ?? 6}">uur</span></label>
      <label>DevEUI (alleen bij LoRaWAN)<input name="dev_eui" value="${d.dev_eui ?? ''}"></label><button class="btn">Opslaan</button></form>
      ${can('beheerder') && html`<div class="acts"><button class="btn quiet" data-act="newkey" data-sure data-id="${d.id}">Nieuwe sleutel</button><button class="btn danger" data-act="deldevice" data-sure data-id="${d.id}">Verwijder apparaat</button></div><div id="dkey"></div>`}</details>`}`);
  el.hidden = false; el.scrollTop = 0; document.body.classList.add('has-drawer');
  updateDrawer(); plot(); $('.iconbtn', el).focus({ preventScroll: true });
}
function closeDrawer() { if (!openId) return; openId = null; $('#drawer').hidden = true; document.body.classList.remove('has-drawer'); lastFocus?.focus?.({ preventScroll: true }); }
const extra = (type, c = {}) => type === 'bin' ? html`<label>Diepte van de bak<span class="unit"><input name="depth_cm" type="number" min="5" max="1000" value="${c.depth_cm ?? 100}">cm</span><small>Nodig om afstand om te rekenen naar vulgraad.</small></label>`
  : TYPES[type].waters ? html`<fieldset><legend>Automatisch water geven</legend><label class="check"><input type="checkbox" name="auto_on" ${c.auto?.on && 'checked'}><span>Aan, hooguit één keer per 6 uur</span></label>
    <div class="two"><label>Bij bodemvocht tot<span class="unit"><input name="auto_below" type="number" min="0" max="100" value="${c.auto?.below ?? 20}">%</span></label><label>Hoeveelheid<span class="unit"><input name="auto_liters" type="number" min="1" max="500" value="${c.auto?.liters ?? 40}">liter</span></label></div></fieldset>` : '';
const confOf = f => ({ ...(f.offline_h && { offline_h: +f.offline_h }), ...(f.depth_cm && { depth_cm: +f.depth_cm }), ...(f.auto_below && { auto: { on: !!f.auto_on, below: +f.auto_below, liters: +f.auto_liters } }) });

async function updateDrawer() {
  const d = openId && byId(openId);
  if (!d) return closeDrawer();
  const t = TYPES[d.type], mine = S.alerts.filter(a => a.device === d.id);
  put($('#dnow'), html`<div class="now">${gauge(d, S.rules.filter(r => r.type === d.type && r.metric === t.primary && r.enabled))}<div>${badge(d.status)}<p class="big">${fmt(t.primary, d.value)}</p><p>${METRICS[t.primary].label.toLowerCase()}, ${ago(d.last_seen)}</p>
    ${etaText(d) && d.status !== 'crit' && html`<p class="eta">Verwacht ${etaText(d)}</p>`}
    <dl>${t.metrics.slice(1).map(m => html`<div><dt>${METRICS[m].label}</dt><dd>${fmt(m, d.last[m])}</dd></div>`)}</dl>
    ${mine.filter(a => !a.ack_by && can('medewerker')).map(a => html`<button class="btn small" data-act="ack" data-id="${a.id}">${alertText(a)}: oppakken</button>`)}</div></div>`);
  const x = await api('GET', '/devices/' + d.id).catch(() => null);
  if (!x || openId !== d.id) return;
  const CS = { queued: 'staat klaar', sent: 'verstuurd, nog niet bevestigd', done: 'uitgevoerd' };
  const log = [...x.commands.map(c => [c.created, `${c.by}: ${nl(c.liters)} liter water, ${CS[c.status]}`]), ...x.visits.map(v => [v.ts, `${v.by}: ${t.visit?.toLowerCase() ?? 'bezocht'}`]),
    ...x.alerts.map(a => [a.opened, `${alertText(a)}${a.closed ? ', opgelost' : ''}`])].sort((a, b) => b[0] - a[0]).slice(0, 12);
  put($('#dlog'), log.length ? log.map(([ts, s]) => html`<li><span>${s}</span><time>${when(ts)}</time></li>`) : html`<li class="empty">Nog niets gebeurd.</li>`);
}
async function plot() {
  const d = byId(openId), metric = D.metric, range = D.range;
  try {
    const pts = await api('GET', `/devices/${d.id}/series?metric=${metric}&range=${range}`);
    if (openId !== d.id || D.metric !== metric || D.range !== range) return;
    const seen = new Set();
    lineChart($('#dplot'), pts, { metric, height: 200, span: range !== '24h', limits: S.rules.filter(r => r.type === d.type && r.metric === metric && r.enabled).map(r => ({ value: r.value, label: `${STATUS[r.severity]} ${fmt(metric, r.value)}` })) });
    put($('#dtable'), pts.length > 1 && html`<details><summary>Bekijk als tabel</summary><div class="scroll"><table><thead><tr><th>Tijd</th><th class="num">${METRICS[metric].label}</th></tr></thead><tbody>${[...pts].reverse().map(p => html`<tr><td>${when(p.ts)}</td><td class="num">${fmt(metric, p.value)}</td></tr>`)}</tbody></table></div></details>`);
  } catch (e) { toast(e.message); }
}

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
  open: e => openDevice(e.dataset.id), close: closeDrawer, add: wizard,
  filter: e => { filter = e.dataset.v || null; view.refilter(); },
  rtype: e => { R.type = e.dataset.v; go(); },
  metric: e => { D.metric = e.dataset.v; press(e); plot(); }, range: e => { D.range = e.dataset.v; press(e); plot(); },
  wtype: e => { W.type = e.dataset.v; W.step = 2; wizardStep(); }, wback: () => { W.step = 1; wizardStep(); }, wclose: () => $('#dialog').close(),
  here: () => navigator.geolocation?.getCurrentPosition(p => { const at = { lat: p.coords.latitude, lng: p.coords.longitude }; W?.set?.(at); W?.map?.setView(at, 17); }, () => toast('Je locatie is niet beschikbaar')),
  copy: async e => { try { await navigator.clipboard.writeText(e.dataset.v); toast('Gekopieerd'); } catch { toast('Kopiëren lukte niet, selecteer de tekst'); } },
  ack: async e => { await api('POST', `/alerts/${e.dataset.id}/ack`); toast('Melding opgepakt'); refresh(); },
  visit: async e => { await api('POST', `/devices/${e.dataset.id}/visit`); doneNow.add(+e.dataset.id); setTimeout(() => doneNow.delete(+e.dataset.id), 3600e3); toast('Genoteerd in het logboek'); refresh(); },
  newkey: async e => { const r = await api('POST', `/devices/${e.dataset.id}/key`); put($('#dkey'), secret(r.key, 'De oude sleutel werkt niet meer.')); },
  deldevice: async e => { await api('DELETE', '/devices/' + e.dataset.id); toast('Apparaat verwijderd'); closeDrawer(); refresh(); },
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
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#dialog').open) closeDrawer(); });

const form = {
  login: async f => { await api('POST', '/login', f); start(); },
  register: async f => { await api('POST', '/register', f); start(); },
  org: async f => { await api('PUT', '/org', { ...f, lat: +f.lat, lng: +f.lng }); toast('Opgeslagen'); },
  user: async (f, el) => { const r = await api('POST', '/users', f); el.reset(); put($('#newuser'), secret(r.password, `Tijdelijk wachtwoord voor ${f.email}. Geef het zelf door.`)); team(); },
  password: async (f, el) => { await api('POST', '/password', f); el.reset(); toast('Wachtwoord gewijzigd'); },
  water: async f => { await api('POST', `/devices/${openId}/water`, { liters: +f.liters }); toast('Opdracht staat klaar, de klep haalt hem op bij het volgende bericht'); refresh(); },
  device: async f => { await api('PATCH', '/devices/' + openId, { name: f.name, lat: +f.lat, lng: +f.lng, dev_eui: f.dev_eui, config: confOf(f) }); toast('Opgeslagen'); $('#drawer h2').textContent = f.name; refresh(); },
  add: async f => { const r = await api('POST', '/devices', { type: W.type, name: f.name, lat: W.lat, lng: W.lng, dev_eui: f.dev_eui, config: confOf(f) }); Object.assign(W, { ...r, name: f.name, eui: f.dev_eui, step: 3 }); wizardStep(); refresh(); },
};
document.addEventListener('submit', async ev => {
  const el = ev.target.closest('[data-form]'); if (!el) return;
  ev.preventDefault();
  const b = $('button:not([type=button])', el); b.disabled = true;
  try { await form[el.dataset.form](Object.fromEntries(new FormData(el)), el); } catch (e) { toast(e.message); } finally { b.disabled = false; }
});
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { view?.resize?.(); if (openId) plot(); }, 200); });

/* ---------- inloggen ---------- */
let pub = {};
function login(mode = 'login') {
  source?.close?.(); map?.remove(); map = null; closeDrawer(); view = null;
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
