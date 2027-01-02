import { straksVers, versBlijven } from './vers.js';
import { hervat } from './hervat.js';
import { haalVoertuig, voertuigVak, zetVoertuig } from './voertuig.js';
import { GROEPEN, KINDS, TAKEN, TYPES, METRICS, PLANS, fmt, heeftCode, rulesFor } from './shared/types.js';
import { delenStand } from './shared/maaien.js';
import { BEHEER, beheerNaam, maten, vinkNamen } from './shared/kenmerk.js';
import { beheerVelden, leesBeheer, niveauVeld } from './kenmerken.js';
import { STAAT, dagenVan, gedaan, primair, taakVan } from './shared/beurt.js';
import { bijVorm } from './shared/vorm.js';
import { VOL } from './shared/schatting.js';
import { meerRijen, rijen, html, put, renew, $, icon, badge, mini, ago, until, when, nl, toast, stand, cijfer, herkomst, statusNaam, taak, termijn, elke, nogDagen, merkBlad, ALGEMEEN } from './ui.js';
import { meter, widget } from './widgets.js';
import { plot } from './chart.js';
import { pc } from './pc.js';
import { thuis } from './thuis.js';
import { navigatie } from './navi.js';
import { rondrit } from './ronde.js';
import { rittenbord } from './rittenbord.js';
import { TEL, telefoon } from './mobiel.js';
import { werk } from './werk.js';
import { planner } from './planning.js';
import { verplaatst } from './shared/plan.js';
import { beheer } from './beheer.js';
import { gebruikers } from './gebruikers.js';
import { gebieden } from './gebieden.js';
import { veegroutes } from './veegroutes.js';
import { aanvragen, vraagAan } from './interesse.js';
import { tickets } from './tickets.js';
import { mail } from './mail.js';
import { inlezen } from './inlezen.js';
import { facturen } from './facturen.js';
import { bestellen } from './plaatjes.js';
import { assetkosten } from './assetkosten.js';
import { keuringen } from './keuringen.js';
import { resultaat } from './resultaat.js';
import { fotowerk } from './fotos.js';
import { pushberichten } from './pushberichten.js';
import { grootscherm } from './grootscherm.js';
import { AAN, demobalk } from './demogeven.js';
import { heeft, kijkt, zicht } from './shared/rechten.js';
import { dagenOver, verlopen } from './shared/abonnement.js';
import { kleed } from './kleur.js';
import { leesBord } from './shared/extra.js';
import { toonVorm, makeMap, markers, fit, pickPoint, projectPins } from './map.js';

/** Het hoofdaccount kijkt mee in het account van een klant, alleen in dit tabblad. */
const HULP = (() => { try { return sessionStorage.getItem('bor-hulp'); } catch { return null; } })();
const hulpUit = () => { sessionStorage.removeItem('bor-hulp'); location.hash = 'tickets'; location.reload(); return new Promise(() => {}); };
async function http(method, path, body) {
  const r = await fetch('api' + path, { method, headers: { ...(body && { 'content-type': 'application/json' }), ...(HULP && { 'x-hulp': HULP }) }, body: body && JSON.stringify(body) });
  const data = await r.json().catch(() => ({ error: 'De server gaf geen leesbaar antwoord' }));
  if (HULP && (r.status === 401 || r.ok && method === 'DELETE' && path === '/hulp')) return hulpUit();
  if (r.status === 401 && S) { S = null; login(); }
  if (!r.ok) throw new Error(data.error);
  return data;
}
const PRE = window.borPreview;                       // alleen gezet in de losse voorbeeldversie
const CLOUD = window.borCloud;                      // alleen gezet op Firebase
const echt = (PRE ?? CLOUD)?.api ?? http;
/** De beheerder kan de app bekijken zoals een andere rol hem ziet: { id, naam, rechten }. Dan wordt er niets opgeslagen. */
let als = null;
const api = async (m, pad, b) => { if (als && m !== 'GET') throw new Error(`Je kijkt mee als ${als.naam}. Stop eerst met meekijken om iets te wijzigen.`); return echt(m, pad, b); };
let S = null, P = null, view = null, map = null, openId = null, source = null, stateSeq = 0;

// Kleine voorkeuren, bewaard in deze browser.
const laatste = {}, store = PRE?.demo ? { get: k => laatste[k] ?? {}, set: (k, v) => { laatste[k] = v; } } : { get: k => { try { return JSON.parse(localStorage.getItem('bor-' + k)) ?? {}; } catch { return {}; } }, set: (k, v) => { try { localStorage.setItem('bor-' + k, JSON.stringify(v)); } catch { /* dan alleen voor nu */ } } };
const can = recht => heeft(S.me, recht); // zie shared/rechten.js
const byId = id => S.op.get(Number(id));
const ORDER = { crit: 0, warn: 1, offline: 2, new: 3, ok: 4 };

const wat = me => [me.role, me.rechten, me.zonder, verlopen(me.tot)].join(); // een andere rol: andere knoppen
async function load() {
  const seq = ++stateSeq; let s = await api('GET', '/state');
  if (seq !== stateSeq) return;
  if (als) s = zicht({ ...s, me: { ...s.me, role: als.id, rechten: als.rechten, hoofd: false } });
  const gepland = verplaatst(s.devices, s.klussen ?? []);
  const per = Map.groupBy ? Map.groupBy(s.alerts, a => a.device) : s.alerts.reduce((m, a) => m.set(a.device, [...m.get(a.device) ?? [], a]), new Map());
  for (const d of s.devices) {
    d.plan = gepland.get(d.id);
    const a = per.get(d.id) ?? [];
    d.value = d.last[primair(d)];
    d.status = d.value === undefined ? 'new' : a.some(x => x.severity === 'crit') ? 'crit' : a.length ? 'warn' : 'ok';
  }
  const dicht = new Set(s.geblokkeerd), nfc = new Set(s.nfc); for (const d of s.devices) { d.blok = dicht.has(d.id); d.nfc = nfc.has(d.id); }
  s.op = new Map(s.devices.map(d => [d.id, d])); s.all = s.devices; s.allAlerts = s.alerts;
  const anders = S && wat(S.me) !== wat(s.me); S = s; if (anders) setTimeout(() => { shell(); go(); net(); }); kleed(S.org); choose(P?.id ?? store.get('project').id);
}
/** Kiest het project waar alle schermen over gaan. */
const NONE = { id: 0, name: 'MijnBOR', lat: 52.16, lng: 5.39, none: true }; // er is nog geen project
function choose(id) {
  P = S.projects.find(p => p.id === id) ?? S.projects.reduce((a, b) => !a || b.id < a.id ? b : a, null) ?? NONE;
  S.at = { lat: P.lat, lng: P.lng };
  S.devices = S.all.filter(d => d.project === P.id);
  S.alerts = S.allAlerts.filter(a => S.op.get(a.device)?.project === P.id);
  store.set('project', { id: P.id });
}
function openProject(id) { if (id !== P.id) { choose(id); filter = null; } ['', 'kaart'].includes(location.hash.slice(1)) ? go() : location.hash = 'kaart'; }
let pending;
function refresh() { // bundel snelle opeenvolgende wijzigingen
  pending ??= setTimeout(async () => { pending = null; try { await load(); view?.update?.(); updateNav(); hulpbalk(); } catch { /* volgende melding probeert opnieuw */ } }, 400);
}
function live() {
  source?.close?.();
  if (PRE ?? CLOUD) return (PRE ?? CLOUD).live(refresh);
  source = new EventSource('api/stream' + (HULP ? '?hulp=' + HULP : ''));
  source.onmessage = refresh;
  let lost = false;
  source.onerror = () => { lost = true; };
  source.onopen = () => { if (lost) refresh(); lost = false; };
}

const alertText = a => { const d = byId(a.device); return d?.beurt ? `${taak(d)} is ${a.severity === 'crit' ? 'nu' : 'bijna'} aan de beurt` : a.metric === 'offline' ? 'Geen signaal meer' : d?.geschat ? d.gemeld && !a.closed ? 'Gemeld als vol' : a.severity === 'crit' ? 'Waarschijnlijk vol' : 'Waarschijnlijk bijna vol' : `${METRICS[a.metric].label} ${fmt(a.metric, a.value)}`; };
const etaText = d => d.beurt ? d.eta && `${taak(d).toLowerCase()} ${(n => n < 0 ? termijn(-n) + ' te laat' : n === 0 ? 'vandaag' : n === 1 ? 'morgen' : 'over ' + termijn(n))(nogDagen(d))}` : d.eta && (d.type === 'bin' ? 'waarschijnlijk vol ' : 'te droog ') + until(d.eta);

/* ---------- schil ---------- */
const NAV = [['kaart', 'Kaart', 'map'], ['overzicht', 'Dashboard', 'grid'], ['analyse', 'Analyse', 'chart'], ['meldingen', 'Meldingen', 'bell'], ['rondes', 'Rondes', 'route']];
const MEER = [['planning', 'Planning', 'calendar'], ['veegroutes', 'Veegroutes', 'veeg'], ['problemen', 'Problemen', 'let'], ['apparaten', 'Alle assets', 'asset'], ['keuringen', 'Keuringen', 'keur'], ['resultaat', 'Resultaat', 'ster'], ['assetkosten', 'Kosten per asset', 'chart'], ['regels', 'Slimme regels', 'bell'], ['projecten', 'Projecten en gemeentes', 'layers'], ['gebruikers', 'Gebruikers en rollen', 'mensen'], ['gebieden', 'Gebieden', 'gebied'], ['abonnement', 'Abonnement', 'kaartje'], ['bedrijven', 'Bedrijven', 'bedrijf'], ['prijzen', 'Prijzen', 'chart'], ['mail', 'Mail', 'mail'], ['aanvragen', 'Aanvragen', 'kaartje'], ['facturen', 'Facturen', 'kaartje'], ['pushberichten', 'Pushberichten', 'phone'], ['plaatjes', '3D-plaatjes', 'laag'], ['tickets', 'Tickets', 'ticket'], ['scherm', 'Groot scherm', 'monitor'], ['instellingen', 'Instellingen', 'gear']], NIET_DEMO = ['projecten', 'instellingen', 'tickets', 'scherm', 'plaatjes'], magMeer = ([id]) => PRE?.rondleiding && NIET_DEMO.includes(id) || id === 'tickets' && PRE && !PRE.vrij ? false : id === 'gebieden' ? can('beheerder') && !PRE : ['gebruikers', 'abonnement'].includes(id) ? can('beheerder') : ['bedrijven', 'prijzen', 'mail', 'aanvragen', 'facturen', 'pushberichten'].includes(id) ? S.me.hoofd : id === 'plaatjes' ? !PRE && can('beheerder') : id === 'scherm' ? !TEL.matches && ziet(id) && S.all.length > 0 : id === 'tickets' ? S.me.hoofd || can('ticket') : ziet(id);
const VIEWS = { planning: el => plan.scherm(el), problemen: el => straat.problemen(el), kaart: el => home.kaart(el), navigeer: el => navi.scherm(el, Number(location.hash.split('-')[1])), overzicht, regels, meldingen, apparaten, rondes, instellingen, gebruikers: el => team.scherm(el), gebieden: el => perken.scherm(el), veegroutes: el => bezem.scherm(el, location.hash.split('-')[1], location.hash.split('-')[2]), bedrijven: el => team.bedrijven(el), prijzen: el => team.prijzen(el), mail: el => brieven.scherm(el), aanvragen: el => post.scherm(el), facturen: el => geldin.scherm(el), plaatjes: el => plaat3.scherm(el), assetkosten: el => duur.scherm(el), keuringen: el => keur.scherm(el), resultaat: el => winst.scherm(el), pushberichten: el => klop.scherm(el), scherm: el => TEL.matches || !S.all.length ? (location.hash = 'kaart', null) : tv.scherm(el), tickets: el => hulp.scherm(el), abonnement: el => team.abonnement(el), apparaat, projecten, analyse: el => groot.analyse(el), meer: el => TEL.matches ? tel.meer(el) : (location.hash = 'instellingen', null) };
if (PRE?.rondleiding) for (const v of NIET_DEMO) VIEWS[v] = () => { location.hash = 'kaart'; return null; }; // hoort niet in de demo: er is één vast voorbeeldproject
/** Welk recht hoort bij een scherm. Een scherm dat hier niet staat, mag iedereen openen. */
const ZIEN = { keuringen: 'werk|zgesch', overzicht: () => TEL.matches ? 'zlijst' : 'zdash', analyse: 'zanalyse', meldingen: 'zmeld', rondes: 'zronde', veegroutes: 'zronde', planning: 'zplan', problemen: 'zprob', apparaten: 'zlijst', regels: 'zregels', projecten: 'zproject', scherm: 'zdash', assetkosten: 'zanalyse', resultaat: 'zanalyse' };
const NIETHULP = ['keuringen', 'resultaat', 'instellingen', 'tickets', 'gebruikers', 'gebieden', 'veegroutes', 'abonnement', 'bedrijven', 'prijzen', 'mail', 'aanvragen', 'facturen', 'pushberichten', 'plaatjes', 'assetkosten'];
const ziet = id => { if (S.me.hulp && NIETHULP.includes(id)) return false; const r = ZIEN[id]; return !r || can(typeof r === 'function' ? r() : r); };
const LOGO = html`<img class="mark" src="icon.svg" width="46" height="46" alt=""><span class="word">Mijn<i>BOR</i></span>`;

function shell() {
  if (TEL.matches) return tel.shell();
  put($('#app'), html`<div class="shell"><header class="top"><div class="merk"><a class="logo" href="#kaart" aria-label="MijnBOR, naar de kaart">${S.org.logo ? html`<img class="klantlogo" src="${S.org.logo}" alt="${S.org.name}">` : LOGO}</a>
      <label class="switch"><span id="pname"></span>${icon('down', 18)}<select id="pick" aria-label="Kies een project of gemeente"></select></label></div>
    <nav class="pil" aria-label="Hoofdmenu">${NAV.filter(([id]) => ziet(id)).map(([id, l, ic]) => html`<a href="#${id}" data-nav="${id}">${icon(ic, 19)}<span>${l}</span><em></em></a>`)}
      <details id="meer"><summary>${icon('dots', 19)}<span>Meer</span><em class="tel1" data-teller="samen"></em></summary><div class="menu2">${MEER.filter(magMeer).map(([id, l, ic]) => html`<a href="#${id}" data-nav="${id}">${icon(ic, 19)}${l}${['aanvragen', 'tickets'].includes(id) && html`<em class="tel1" data-teller="${id}"></em>`}</a>`)}${S.me.hoofd && html`<a href="demo" data-act="demogeven">${icon('eye', 19)}Demo geven</a>`}<p>${S.me.name}<small>${S.org.name}</small></p>${!PRE && html`<button data-act="logout">Uitloggen</button>`}</div></details>
      ${can('plaats') && html`<button class="plus2" data-act="add">${icon('plus', 19)}<span>Asset</span></button>`}</nav></header>
    <div class="regel"><button class="iconbtn" data-act="terug" aria-label="Terug">${icon('back', 24)}</button><h1 id="title"></h1></div>
    <main id="view" tabindex="-1"></main></div>`);
  $('#pick').onchange = e => { const v = e.target.value; e.target.value = P.id; v === 'new' ? projectForm() : openProject(Number(v)); };
}
document.addEventListener('click', e => { const m = $('#meer'); if (m?.open && !e.target.closest('#meer summary')) m.open = false; });
document.addEventListener('keydown', e => { const m = $('#meer'); if (e.key === 'Escape' && m?.open) { m.open = false; $('summary', m).focus(); } });
/** De rode getallen in het menu: nieuwe aanvragen en tickets, en bij Meer allebei samen. */
const tellers = {}, tellen = () => document.querySelectorAll('[data-teller], [data-tab=meer] em').forEach(e => { const k = e.dataset.teller; e.textContent = (k && k !== 'samen' ? tellers[k] : Object.values(tellers).reduce((a, b) => a + b, 0)) || ''; });
function updateNav() {
  tellen();
  if (TEL.matches) return tel.nav();
  const now = document.body.dataset.scherm, open = S.alerts.filter(a => !a.ack_by).length;
  document.querySelectorAll('[data-nav]').forEach(a => {
    a.toggleAttribute('aria-current', a.dataset.nav === now);
    if (a.dataset.nav === 'meldingen') $('em', a).textContent = open || ''; if (a.dataset.nav === 'rondes' && !can('vrij')) $('em', a).textContent = straat.mijnRondes() || '';
  });
  $('#meer').classList.toggle('nu', MEER.some(m => m[0] === now));
  renew($('#pname'), html`${P.none ? 'Nog geen project' : P.name}`);
  renew($('#pick'), html`${Object.entries(KINDS).map(([k, l]) => { const g = S.projects.filter(p => p.kind === k); return g.length > 0 && html`<optgroup label="${l}">${g.map(p => html`<option value="${p.id}">${p.name}</option>`)}</optgroup>`; })}${can('project') && html`<option value="new">+ Nieuw project of gemeente</option>`}`);
  $('#pick').value = P.id;
}
const present = () => Object.keys(TYPES).filter(t => S.devices.some(d => d.type === t));
function go() {
  if (!S) return; merkBlad();
  const [name, id] = location.hash.slice(1).split('-'), v = Object.hasOwn(VIEWS, name) && (!['apparaat', 'navigeer'].includes(name) || byId(id)) && ziet(name) ? name : 'kaart';
  if ((v === 'apparaat' || v === 'navigeer') && byId(id).project !== P.id) choose(byId(id).project);
  map?.stop().remove(); map = null; rijen.n = 200; openId = v === 'apparaat' ? Number(id) : null; document.body.classList.remove('maxed');
  $('#view').className = 'v-' + v; $('#view').onchange = null; editing = false;
  $('#title').textContent = openId ? byId(openId).name : [...NAV, ...MEER].find(n => n[0] === v)?.[1] ?? P.name;
  document.body.dataset.scherm = v;
  if (TEL.matches) tel.scherm(v);
  view = VIEWS[v]($('#view')) ?? null;
  updateNav(); $('#view').scrollTop = 0;
}
let stappen = 0;
addEventListener('hashchange', () => { stappen++; go(); });

/** Begint of stopt met meekijken als een rol. */
async function kijkAls(rol) {
  als = rol; await load(); shell(); if (rol) location.hash = 'kaart'; else location.hash = 'gebruikers'; go();
  $('#alsbalk')?.remove(); if (!rol) return;
  const b = document.createElement('div'); b.id = 'alsbalk'; b.setAttribute('role', 'status'); put(b, html`${icon('eye', 20)}<span>Je kijkt mee als <b>${rol.naam}</b></span><button data-act="alsstop">Stop</button>`); document.body.append(b);
}

/** Zolang MijnBOR mag meekijken, staat dat in beeld: bij de klant en bij wie meekijkt. Stoppen kan altijd meteen. */
let balkKlok = null, balkWas = '';
function hulpbalk() {
  if (!S.me.hulp && !S.me.hoofd) hulp.verzoek(); const h = S.me.hulp ?? S.hulp, nu = h && h.tot > Date.now() ? [!!S.me.hulp, h.tot, h.doen].join() : ''; if (nu === balkWas) return; if (!S.me.hulp) hulp.ververs(); balkWas = nu; clearTimeout(balkKlok); $('#hulpbalk')?.remove(); document.body.classList.toggle('hulp', !!nu); if (!nu) return;
  const b = document.createElement('div'); b.id = 'hulpbalk'; b.setAttribute('role', 'status');
  put(b, html`${icon('eye', 20)}<span>${S.me.hulp ? html`<b>${S.org.name}</b> met ${h.naam}` : html`<b>MijnBOR mag ${h.doen ? 'meehelpen' : 'meekijken'}</b>`}<small>${S.me.hulp ? h.doen ? 'Kijken en helpen' : 'Alleen kijken' : 'Zet het uit wanneer je wilt'}</small></span><button data-act="hulpstop">Stop</button>`); document.body.append(b); balkKlok = setTimeout(() => S.me.hulp ? CLOUD ? hulpbalk() : hulpUit() : hulpbalk(), h.tot - Date.now() + 500);
}

/* ---------- dashboard ---------- */
const RANGES = [['24h', 'Laatste dag', 1], ['7d', 'Laatste week', 7], ['30d', 'Laatste maand', 30]];
const B = { range: '7d' };
let filter = null, editing = false;
const day = ts => new Date(ts).toLocaleDateString('nl-NL', { day: '2-digit', month: '2-digit', year: 'numeric' });
const clock = ts => new Date(ts).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
const nowTs = () => Date.now();
const periodText = v => { const [, l, n] = RANGES.find(r => r[0] === v); return html`<b>${l}</b><small>${day(nowTs() - n * 864e5)} – ${day(nowTs())}</small>`; };
const period = v => html`<label class="picker">${icon('calendar', 18)}<span id="ptext">${periodText(v)}</span>${icon('caret', 16)}<select id="period" aria-label="Periode">${RANGES.map(([k, l]) => html`<option value="${k}" ${k === v && 'selected'}>${l}</option>`)}</select></label>`;
const liveBadge = () => PRE ? html`<span class="live still">${icon('clock', 15)}${PRE.demo ? 'Voorbeeld' : 'Zonder server'}</span>` : html`<span class="live">${icon('clock', 15)}Live</span>`;
const typePick = () => html`<label class="picker plain"><span id="ftext">${filter ? TYPES[filter].plural : 'Alles'}</span>${icon('caret', 16)}<select id="ftype" aria-label="Soort"><option value="">Alles</option>${present().map(t => html`<option value="${t}" ${t === filter && 'selected'}>${TYPES[t].plural}</option>`)}</select></label>`;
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
  const d = byId(a.device), s = a.closed ? 'ok' : a.severity;
  return d && html`<li><time><b>${new Date(a.opened).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' })}</b>${clock(a.opened)}</time><i></i><button data-act="open" data-id="${d.id}"><span class="bell ${s}">${icon('bell', 26)}<em>!</em></span><span><b>${alertText(a)}</b><small>${icon(d.type, 15)}${d.name}</small>${a.ack_by && html`<small>Opgepakt door ${a.ack_by}</small>`}</span></button></li>`; })}</ul>`
  : html`<p class="empty">Geen open meldingen.</p>`;
const alarmBar = () => html`<div class="subbar">${PRE ? html`<span>Meldingen van je eigen assets</span>` : html`<span>Automatisch verversen</span><b id="ticker">30</b><button class="iconbtn" data-act="reload" aria-label="Nu verversen">${icon('refresh', 18)}</button>`}</div>`;
let left = 30;
setInterval(() => { const c = $('#ticker'); if (!c || document.hidden) return; if (--left <= 0) { left = 30; refresh(); } c.textContent = left; }, 1000);

// Temperatuur als gemiddelde, de rest als de plek die het eerst aandacht vraagt.
const title = t => ({ bin: 'Volste bak', tree: 'Droogste boom', climate: 'Temperatuur', air: 'Hoogste fijnstof', water: 'Hoogste water', energy: 'Hoogste verbruik' })[t];
function reading(t, m) {
  const l = S.devices.filter(d => d.type === t && d.last[m] !== undefined), first = m === TYPES[t].primary;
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
  if (!S.devices.length) {
    put(el, html`<section class="widget start"><h2>${P.none ? 'Nog geen project' : 'Nog geen assets'}</h2><p>${P.none ? 'Maak eerst een project of gemeente aan.' : `Zodra je een prullenbak, boom, speeltoestel of iets anders plaatst in ${P.name}, zie je hier alle cijfers.`}</p>
      <div class="acts">${P.none ? can('project') && html`<button class="btn" data-act="newproject">${icon('plus')}Project aanmaken</button>` : can('plaats') && html`<button class="btn" data-act="add">${icon('plus')}Asset plaatsen</button>`}</div></section>`);
    return { update: () => S.devices.length && go() };
  }
  const list = () => S.devices.filter(d => !filter || d.type === filter);
  const meet = types.filter(t => S.devices.some(d => d.type === t && !d.beurt)), main = filter ? meet.find(t => t === filter) : meet.includes('climate') ? 'climate' : meet[0], other = !filter && meet.find(t => t !== main), extra = main && second(main, S.devices);
  const meters = !main ? [] : [[main, TYPES[main].primary, title(main)], other ? [other, TYPES[other].primary, title(other)] : extra && [main, extra, METRICS[extra].label]].filter(Boolean);
  const lines = main ? [TYPES[main].primary, extra].filter(Boolean) : [], keep = {};
  put(el, html`${toolbar(B.range, typePick())}<div id="kpis"></div><div class="board">
    ${meters.map(([, , name], i) => widget('m-' + i, name, '', 'c3 gaugew'))}
    ${main && widget('chart', main === 'bin' ? 'Hoe vol waren de bakken' : lines.map(m => METRICS[m].label).join(' / '), html`<div class="plot"></div>`, meters.length === 2 ? 'c6' : 'c9')}
    ${widget('alarm', 'Meldingen', html`${alarmBar()}<div id="alarms"></div>`, 'c5 flush')}
    ${widget('map', 'Kaart', html`<div id="map"></div>`, 'c7 flush')}${groot.extra(list(), filter)}</div>`);
  arrange();
  map = makeMap($('#map'), S, { all: list });
  const draw = markers(map, openDevice), n = types.length;
  function update() {
    if (present().length !== n) return go();
    const l = list(), bad = l.filter(d => d.status !== 'ok' && d.status !== 'new').length;
    renew($('#lead'), l.every(d => d.type === 'bin' && d.status === 'new') ? 'De app leert nog hoe snel je bakken vullen' : `${bad ? `${bad} van ${l.length} ${bad === 1 ? 'vraagt' : 'vragen'} aandacht` : 'Alles in orde'}${S.org.demo ? ' (simulatie)' : ''}`);
    meters.forEach(([t, m], i) => { const { v, d, n, ts } = reading(t, m);
      renew($('#b-m-' + i), html`${meter(t, m, d?.geschat ? Math.round(v / 5) * 5 : v, rulesFor(S.rules, t, d?.config, m), d?.geschat ? d.gemeld ? 'gemeld' : d.per_dag == null && d.ingevuld ? 'ingevuld' : 'geschat' : ts)}<p class="under">${d ? html`<button class="link" data-act="open" data-id="${d.id}">${d.name}</button>` : n ? `gemiddelde van ${n} plekken` : t === 'bin' ? 'de app leert nog' : 'nog geen meting'}</p>`); });
    renew($('#alarms'), timeline(S.alerts.filter(a => !filter || byId(a.device)?.type === filter)));
    draw(l, !!filter); groot.vul(l);
    if ($('#b-chart .empty')) chart(); // de historie komt soms later binnen
  }
  async function chart() {
    if (!main) return;
    const range = B.range, pid = P.id, got = await Promise.all(lines.map(m => api('GET', `/trend?project=${pid}&type=${main}&metric=${m}&range=${range}`).catch(() => []))), p = $('#b-chart .plot');
    if (p && range === B.range && pid === P.id && $('#w-chart')) view.redraw = plot(p, lines.map((m, i) => ({ metric: m, name: `gemiddelde van ${S.devices.filter(d => d.type === main && d.last[m] !== undefined).length} ${main === 'bin' ? 'bakken, geschat uit de legingen' : 'plekken'}`, pts: got[i] })), { keep });
  }
  $('#period').onchange = e => { B.range = e.target.value; keep.win = [0, 1]; renew($('#ptext'), periodText(B.range)); chart(); };
  $('#ftype').onchange = e => { filter = e.target.value || null; go(); };
  $('#b-alarm').addEventListener('mouseover', e => { const id = e.target.closest('[data-id]')?.dataset.id; draw.kies(id ? Number(id) : null); });
  update(); chart();
  const worst = [...S.alerts].sort(byAlarm).map(a => byId(a.device)).find(d => list().includes(d));
  // Zo dichtbij dat de straatnamen leesbaar zijn; de knop rechtsboven toont alles.
  if (worst) map.setView([worst.lat, worst.lng], 17); else if (filter) fit(map, list());
  return { update, resize: () => view.redraw?.(), every: chart };
}

/* ---------- slimme regels ---------- */
function regels(el) {
  const admin = can('regels');
  put(el, html`<div class="settings"><section class="panel full"><h2>Wanneer krijg je een melding</h2><p class="note">De app schat hoe vol een bak is. Vanaf deze grenzen krijg je een melding. Meldt iemand dat een bak vol is, dan telt dat meteen. Voor bomen, speeltoestellen en al het andere stel je bij de asset zelf in om de hoeveel tijd hij aan de beurt is.</p><div class="rules">${Object.entries(TYPES).filter(([k, t]) => k === 'bin' || t.rules.length && S.all.some(d => d.type === k && !d.beurt)).map(([k, t]) => html`<div><h3>${icon(k)}${t.plural}</h3>${S.rules.filter(r => r.type === k && (k !== 'bin' || r.metric === 'fill')).map(r => html`<div class="rule">
      <label class="check"><input type="checkbox" data-rule="${r.id}" data-k="enabled" ${r.enabled && 'checked'} ${!admin && 'disabled'}><span>${METRICS[r.metric].label} ${r.op === '>' ? 'vanaf' : 'tot'}</span></label>
      <span class="unit"><input type="number" step="any" data-rule="${r.id}" data-k="value" value="${r.value}" aria-label="Grens ${METRICS[r.metric].label}" ${!admin && 'disabled'}>${METRICS[r.metric].unit}</span>${badge(r.severity, k)}</div>`)}</div>`)}</div></section></div>`);
  el.onchange = async e => {
    const i = e.target.closest('[data-rule]'); if (!i) return;
    try { await api('PUT', '/rules/' + i.dataset.rule, i.dataset.k === 'enabled' ? { enabled: i.checked } : { value: parseFloat(i.value) }); toast('Regel opgeslagen'); refresh(); }
    catch (err) { toast(err.message); const r = S.rules.find(x => x.id == i.dataset.rule); if (i.dataset.k === 'value') i.value = r.value; else i.checked = !!r.enabled; }
  };
  return {};
}

/* ---------- apparaten ---------- */
const q = { text: '', status: '', soort: '', sort: 'status', om: false };
const SORT = { status: (a, b) => ORDER[a.status] - ORDER[b.status], naam: (a, b) => a.name.localeCompare(b.name, 'nl'), stand: (a, b) => (b.value ?? -1e9) - (a.value ?? -1e9), eta: (a, b) => (a.eta ?? 9e15) - (b.eta ?? 9e15), soort: (a, b) => TYPES[a.type].label.localeCompare(TYPES[b.type].label, 'nl'), gemeten: (a, b) => (b.geleegd ?? 0) - (a.geleegd ?? 0) };
function apparaten(el) {
  put(el, html`<div class="tools"><p class="note" id="count"></p><input id="q" type="search" placeholder="Zoek op naam" aria-label="Zoek op naam" value="${q.text}">
      <select id="qt" aria-label="Soort"><option value="">Alle soorten</option>${present().map(t => html`<option value="${t}" ${q.soort === t && 'selected'}>${TYPES[t].plural}</option>`)}</select><select id="qs" aria-label="Status"><option value="">Elke status</option>${Object.entries(ALGEMEEN).map(([k, t]) => html`<option value="${k}" ${q.status === k && 'selected'}>${t}</option>`)}</select>${can('code') && html`<button class="btn quiet" data-act="stickers">${icon('qr', 18)}QR-stickers</button>`}${can('export') && html`<button class="btn quiet" data-act="exportlijst">Lijst als CSV</button>`}<button class="btn quiet" data-act="export">Logboek als CSV</button></div>
    <div class="panel"><table class="devices"><thead><tr>${[['naam', 'Naam', ''], ['soort', 'Soort', 'wide'], ['stand', 'Stand', ''], ['status', 'Status', ''], ['eta', 'Verwachting', 'wide'], ['gemeten', 'Laatst gedaan', 'wide']].map(([k, l, c]) => html`<th class="${c}" data-sort="${k}"><button data-act="sorteer" data-v="${k}">${l}${icon('caret', 13)}</button></th>`)}</tr></thead><tbody id="tb"></tbody></table><div id="tmeer"></div></div>`);
  const update = () => {
    $('#count').textContent = `${S.devices.length} ${S.devices.length === 1 ? 'asset' : 'assets'}`;
    if (q.soort && !present().includes(q.soort)) q.soort = '';
    const list = S.devices.filter(d => (!q.soort || d.type === q.soort) && (!q.status || d.status === q.status) && `${d.name} ${d.config.nummer ?? ''} ${d.config.merk ?? ''} ${beheerNaam(d.type, d.config) ?? ''} ${d.config.uitvoerder ?? ''} ${d.config.bestek ?? ''}`.toLowerCase().includes(q.text.toLowerCase()))
      .sort((a, b) => (q.om ? -1 : 1) * SORT[q.sort](a, b) || SORT.naam(a, b));
    el.querySelectorAll('[data-sort]').forEach(h => h.setAttribute('aria-sort', h.dataset.sort === q.sort ? q.om ? 'descending' : 'ascending' : 'none'));
    put($('#tb'), list.length ? list.slice(0, rijen.n).map(d => html`<tr><td><button class="link" data-act="open" data-id="${d.id}">${icon(d.type)}<span>${d.name}</span></button></td><td class="wide">${TYPES[d.type].label}</td><td><span class="stand">${mini(d)}${cijfer(d) || '–'}</span></td><td>${badge(d.status, d)}</td><td class="wide">${d.status !== 'crit' && etaText(d) || '–'}</td><td class="wide">${d.geleegd ? ago(d.geleegd) : 'nog niet'}</td></tr>`)
      : html`<tr><td colspan="6" class="empty">${S.devices.length ? 'Geen assets met deze filters.' : 'Nog geen assets geplaatst.'}</td></tr>`); put($('#tmeer'), meerRijen(list.length) || '');
  };
  $('#q').oninput = e => { q.text = e.target.value; update(); };
  $('#qt').onchange = e => { q.soort = e.target.value; update(); };
  $('#qs').onchange = e => { q.status = e.target.value; update(); };
  update();
  return { update };
}

/* ---------- rondes ---------- */
const R = { type: null, bin: 60, tree: 25, langs: store.get('slim').langs ?? 7, dagen: PRE?.demo ? 0 : 7 };
const doneNow = new Set();
function rondes(el) { return ronde.scherm(el); }

/* ---------- meldingen ---------- */
function meldingen(el) {
  put(el, html`<div class="duo"><section class="panel"><h2>Open</h2><div id="open"></div></section><section class="panel"><h2>Opgelost</h2><div id="hist"></div></section></div>`);
  const item = a => { const d = byId(a.device); return d?.project === P.id && html`<li>${a.closed ? '' : badge(a.severity, d)}<button class="link" data-act="open" data-id="${d.id}">${icon(d.type)}<span><b>${d.name}</b><small>${alertText(a)}</small></span></button>
    <span class="time">${a.closed ? `${when(a.opened)}, opgelost na ${until(Date.now() + a.closed - a.opened).replace('over ', '')}` : ago(a.opened)}</span>
    ${!a.closed && (a.ack_by ? html`<span class="time">Opgepakt door ${a.ack_by}</span>` : can('werk') && html`<button class="btn small" data-act="ack" data-id="${a.id}">Oppakken</button>`)}</li>`; };
  const update = () => {
    const l = [...S.alerts].sort((a, b) => !!a.ack_by - !!b.ack_by || (b.severity === 'crit') - (a.severity === 'crit') || b.opened - a.opened);
    put($('#open'), l.length ? html`<ul class="alerts">${l.slice(0, rijen.n).map(item)}</ul>${meerRijen(l.length)}` : html`<p class="empty">Geen open meldingen.</p>`);
  };
  update();
  api('GET', '/alerts').then(h => $('#hist') && put($('#hist'), h.length ? html`<ul class="alerts">${h.map(item)}</ul>` : html`<p class="empty">Nog niets opgelost.</p>`)).catch(e => toast(e.message));
  return { update };
}

/* ---------- instellingen ---------- */
function instellingen(el) {
  const admin = can('beheerder'), stijl = can('stijl'), plan = { ...PLANS[S.org.plan], ...S.org.limiet }, used = S.all.filter(d => !d.config.public).length;
  put(el, html`<div class="settings">
    ${admin && html`<section class="panel full"><h2>Abonnement ${plan.label}</h2><p>${used} van ${nl(plan.devices)} assets en ${S.projects.length} van ${nl(plan.projects)} projecten in gebruik</p><div class="meter"><i style="width:${Math.min(100, used / plan.devices * 100)}%"></i></div><div class="acts"><a class="btn quiet" href="#abonnement">${icon('kaartje', 19)}Bekijk abonnement</a></div></section>`}
    ${admin && html`<section class="panel"><h2>Gebruikers en rollen</h2><p>Voeg collega’s toe, geef ze een rol en bepaal per rol wat wel en niet mag.</p><div class="acts"><a class="btn quiet" href="#gebruikers">${icon('mensen', 19)}Gebruikers beheren</a>${S.me.hoofd && html`<a class="btn quiet" href="#bedrijven">${icon('bedrijf', 19)}Bedrijven</a><a class="btn quiet" href="#prijzen">${icon('chart', 19)}Prijzen</a><a class="btn quiet" href="#mail">${icon('mail', 19)}Mail</a><a class="btn quiet" href="#aanvragen">${icon('kaartje', 19)}Aanvragen</a><a class="btn quiet" href="#facturen">${icon('kaartje', 19)}Facturen</a><a class="btn quiet" href="demo" data-act="demogeven">${icon('eye', 19)}Demo geven</a>`}</div></section>`}
    ${magMeer(['tickets']) && html`<section class="panel"><h2>${S.me.hoofd ? 'Tickets' : 'Hulp nodig?'}</h2><p>${S.me.hoofd ? 'Vragen en problemen van al je klanten.' : 'Werkt er iets niet of heb je een vraag? Maak een ticket, dan kijkt MijnBOR ernaar.'}</p><div class="acts"><a class="btn quiet" href="#tickets">${icon('ticket', 19)}${S.me.hoofd ? 'Bekijk tickets' : 'Hulp en tickets'}</a></div></section>`}
    ${stijl && html`<section class="panel"><h2>Organisatie</h2><form data-form="org"><label>Naam<input name="name" value="${S.org.name}" required></label>
      ${!CLOUD && !PRE?.vrij && admin && html`<label>Webhook voor meldingen<input name="webhook_url" type="url" placeholder="https://…" value="${S.org.webhook_url ?? ''}"><small>Nieuwe meldingen gaan hier als JSON heen, met een tekstveld dat Slack direct begrijpt.</small></label>`}
      <div class="acts"><button class="btn">Opslaan</button>${!CLOUD && !PRE?.vrij && admin && html`<button type="button" class="btn quiet" data-act="hooktest">Stuur testbericht</button>`}</div></form></section>`}
    ${admin && html`<section class="panel" id="voertuigen">${voertuigVak()}</section>`}
    ${baas.rapportVak()}${stijl && baas.stijlVak()}${baas.pushVak()}
    ${!PRE && html`<section class="panel"><h2>Uitleg</h2><p>Loop stap voor stap door de app, met voorbeeldgegevens. Er verandert niets aan jullie eigen gegevens.</p><div class="acts"><a class="btn quiet" href="${uitlegLink()}">${icon('eye', 19)}Bekijk de uitleg</a></div></section>`}
    ${!PRE?.vrij && html`<section class="panel"><h2>Wachtwoord wijzigen</h2><form data-form="password"><label>Huidig wachtwoord<input name="current" type="password" autocomplete="current-password" required></label><label>Nieuw wachtwoord<input name="password" type="password" minlength="10" autocomplete="new-password" required></label><button class="btn">Wijzigen</button></form></section>`}</div>`);
  baas.naInstellingen(); if (admin) haalVoertuig(api).then(() => { const v = $('#voertuigen', el); if (v && !v.contains(document.activeElement)) put(v, voertuigVak()); });
  return {};
}
const secret = (v, note) => html`<div class="secret"><code>${v}</code><button type="button" class="btn small" data-act="copy" data-v="${v}">Kopieer</button></div><small>${note}</small>`;

/* ---------- apparaat ---------- */
const D = { tab: 'dashboard', metric: null, range: '7d' };
function openDevice(id) { D.tab = 'dashboard'; location.hash = 'apparaat-' + id; }
function apparaat(el) {
  const id = openId, d = byId(id), t = TYPES[d.type], op = can('werk'), pub = d.config.public, bin = d.type === 'bin', kaal = !!d.beurt, eigen = !pub && heeftCode(d.type), gesch = can('zgesch');
  if (!t.metrics.includes(D.metric) || D.last !== id) D.metric = primair(d);
  D.last = id;
  const rules = m => rulesFor(S.rules, d.type, byId(id).config, m);
  const tabs = [['dashboard', 'Overzicht', 'grid'], !bin && !kaal && ['gegevens', 'Meetwaarden', 'list'], ['logboek', 'Logboek', 'bell']].filter(Boolean).filter(([k]) => k === 'dashboard' || gesch);
  if (!tabs.some(x => x[0] === D.tab)) D.tab = 'dashboard';
  const tabbladen = tabs.length > 1 && html`<nav class="tabs" aria-label="Onderdeel">${tabs.map(([k, l, ic]) => html`<button data-act="dtab" data-v="${k}" aria-pressed="${k === D.tab}">${icon(ic, 18)}${TEL.matches && k === 'gegevens' ? 'Metingen' : l}</button>`)}</nav>`;
  if (TEL.matches && D.tab === 'dashboard') return tel.apparaat(el, id, tabbladen);
  const metrics = kaal ? [] : bin ? ['fill'] : t.metrics.filter(m => m === t.primary || d.last[m] !== undefined);
  const meters = metrics.filter(m => m !== 'battery').slice(0, 2);
  const pick = html`<select id="dm" aria-label="Meetwaarde">${metrics.map(m => html`<option value="${m}" ${m === D.metric && 'selected'}>${METRICS[m].label}</option>`)}</select>`;
  put(el, html`${tabbladen}
    ${D.tab === 'dashboard' && !kaal && gesch ? toolbar(D.range) : html`<div class="tools">${D.tab === 'gegevens' && period(D.range)}${liveBadge()}<p id="lead"></p></div>`}
    ${D.tab === 'dashboard' ? html`<div class="board">${meters.map((m, i) => widget('m-' + i, bin ? 'Hoe vol' : METRICS[m].label, '', 'c3 gaugew'))}
      ${!kaal && gesch && widget('chart', bin ? 'Verloop' : meters.map(m => METRICS[m].label).join(' / '), html`<div class="plot"></div>`, meters.length === 1 ? 'c9' : 'c6')}
      ${widget('now', 'Status', '', !kaal && !gesch ? meters.length === 1 ? 'c9' : 'c6' : 'c5')}${widget('map', 'Kaart', html`<div id="map"></div>`, 'c7 flush')}
      ${eigen && widget('info', bin ? 'Over deze bak' : 'Gegevens', '', 'c5')}${bin && !pub && gesch && widget('leeg', 'Legingen', '', 'c7')}${kaal && gesch && widget('log2', 'Logboek', html`<ul class="log" id="dlog"></ul>`, 'c7')}</div>`
    : D.tab === 'gegevens' ? widget('table', 'Meetwaarden', '', '', pick)
    : widget('log', 'Logboek', html`<ul class="log" id="dlog"></ul>`)}`);
  let draw; const keep = {};
  if (D.tab === 'dashboard') {
    arrange();
    map = makeMap($('#map'), S); draw = markers(map, x => x !== id && openDevice(x)); map.setView([d.lat, d.lng], 17);
    put($('#b-now'), html`<div id="dnow"></div>${!pub ? html`<div class="acts">${op && gedaan(d) && html`<button class="btn" data-act="visit" data-id="${id}">${icon('check')}${gedaan(d)}</button>`}${op && bin && html`<button class="btn quiet" data-act="visit" data-kijk="1" data-id="${id}">Vulgraad invullen</button>`}${op && gedaan(d) && html`<button class="btn quiet" data-act="fwerk" data-id="${id}">${icon('foto', 19)}Met foto’s</button>`}${keur.mag(d) && ziet('keuringen') && html`<button class="btn quiet" data-act="kropen" data-id="${id}">${icon('keur', 19)}Keuringen</button>`}${can('meld') && html`<button class="btn quiet" data-act="pnieuw" data-id="${id}">Probleem melden</button>`}${eigen && can('code') && html`<button class="btn quiet" data-act="stickers" data-id="${id}">${icon('qr', 18)}QR-sticker</button><button class="btn quiet" data-act="nfc" data-id="${id}">${icon('nfc', 18)}NFC-tag</button>`}${can('pas') && html`<button class="btn quiet" data-act="aanpassen" data-id="${id}">Aanpassen</button>`}</div>`
      : pub && can('weg') && html`<p>Deze sensor is van ${pub.source}. Naam, plek en metingen komen daar vandaan.</p><div class="acts"><button class="btn danger" data-act="deldevice" data-sure data-id="${id}">Verwijder uit MijnBOR</button></div>`}`);
  }
  async function log() {
    if (!gesch) return;
    const x = await api('GET', '/devices/' + id).catch(() => null), el2 = $('#dlog');
    if (!x || !el2 || openId !== id) return;
    const rows = [...x.visits.map(v => [v.ts, v.kijk ? `${v.by}: vulgraad ingevuld, ${VOL[v.vol].toLowerCase()}` : `${v.by}: ${v.vak ? (q => q ? (q.naam ?? q.label.toLowerCase()) + ' ' : 'vak ')(delenStand(d).find(q => q.k === v.vak)) : ''}${gedaan(d)?.toLowerCase() ?? 'bezocht'}${v.vol == null ? '' : ', was ' + VOL[v.vol].toLowerCase()}`, kiek.knop(v, d.name, gedaan(d) ?? 'Bezocht')]),
      ...x.alerts.map(a => [a.opened, `${alertText(a)}${a.closed ? ', opgelost' : ''}`])].sort((a, b) => b[0] - a[0]).slice(0, 40);
    renew(el2, rows.length ? rows.map(([ts, s, foto]) => html`<li><span>${s}</span>${foto}<time>${when(ts)}</time></li>`) : html`<li class="empty">Nog niets gebeurd.</li>`);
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
    const got = await Promise.all(meters.map(get));
    if (range !== D.range || !box.isConnected) return;
    view.redraw = plot(box, meters.map((m, i) => ({ metric: m, name: byId(id)?.geschat ? 'geschat uit de legingen' : byId(id)?.name ?? '', pts: got[i] })), { keep, limits: rules(meters[0]).map(r => ({ value: r.value, label: `${statusNaam(r.severity, d)} ${fmt(meters[0], r.value)}` })) });
  }
  function update() {
    const d = byId(id); if (!d) { location.hash = 'kaart'; return; }
    renew($('#lead'), pub ? `${t.label}, bron: ${pub.source}` : herkomst(d));
    $('#title').textContent = d.name;
    log();
    if (D.tab !== 'dashboard') return;
    meters.forEach((m, i) => renew($('#b-m-' + i), meter(d.type, m, d.geschat && d.last[m] !== undefined ? Math.round(d.last[m] / 5) * 5 : d.last[m], rules(m), d.geschat ? d.value === undefined ? 'leert nog' : d.gemeld ? 'gemeld' : d.per_dag == null && d.ingevuld ? 'ingevuld' : 'geschat' : d.last_seen)));
    renew($('#dnow'), html`${(S.problemen ?? []).filter(p => p.device === id && p.soort === 'gevaar').map(p => html`<div class="melding crit"><span><b>${p.tekst.startsWith('Keuring: ') ? 'Afgesloten na keuring' : 'Gevaarlijke situatie'}</b><small>${p.tekst.replace(/^Keuring: /, '')}</small></span></div>`)}${badge(d.status, d)}${etaText(d) && d.status !== 'crit' && html`<p class="eta">${etaText(d)[0].toUpperCase() + etaText(d).slice(1)}</p>`}
      ${bin || kaal ? html`<p>${herkomst(d)}</p>` : html`<dl>${metrics.map(m => html`<div><dt>${METRICS[m].label}</dt><dd>${fmt(m, d.last[m])}</dd></div>`)}</dl>`}
      ${S.alerts.filter(a => a.device === id).map(a => html`<p class="alarmline">${badge(a.severity, d)}<span>${alertText(a)}${a.ack_by && ', opgepakt door ' + a.ack_by}</span>${!a.ack_by && op && html`<button class="btn small" data-act="ack" data-id="${a.id}">Oppakken</button>`}</p>`)}`);
    if ($('#b-info')) renew($('#b-info'), groot.bakinfo(d));
    draw(S.devices.filter(x => x.id === id || x.type === d.type), true); draw.kies(id);
  }
  if ($('#period')) $('#period').onchange = e => { D.range = e.target.value; keep.win = [0, 1]; renew($('#ptext'), periodText(D.range)); chart(); };
  if ($('#dm')) $('#dm').onchange = e => { D.metric = e.target.value; chart(); };
  update(); chart();
  return { update, resize: () => view.redraw?.(), every: chart };
}

/* ---------- projecten ---------- */
function projecten(el) {
  put(el, html`<div class="tools"><p class="note" id="count"></p>${can('project') && html`<button class="btn" data-act="newproject">${icon('plus', 18)}Nieuw project of gemeente</button>`}</div>
    <div class="projects"><ul id="plist"></ul><div class="bigmap"><div id="map"></div></div></div>`);
  map = makeMap($('#map'), S, { all: () => S.projects }); if (P.none) map.setZoom(8, { animate: false });
  projectPins(map, S.projects.map(p => ({ ...p, now: p.id === P.id })), openProject); fit(map, S.projects, 60, 11);
  const key = () => JSON.stringify(S.projects), was = key();
  const update = () => {
    if (key() !== was) return go();
    $('#count').textContent = S.projects.length ? `${S.projects.length} ${S.projects.length === 1 ? 'project' : 'projecten'}, ${S.all.length} ${S.all.length === 1 ? 'asset' : 'assets'}` : 'Nog geen projecten';
    renew($('#plist'), S.projects.map(p => {
      const l = S.all.filter(d => d.project === p.id), n = l.filter(d => d.status !== 'ok' && d.status !== 'new').length;
      return html`<li class="${p.id === P.id && 'now'}"><button class="open" data-act="openproject" data-id="${p.id}"><small>${KINDS[p.kind]}</small><b>${p.name}</b>
        <span class="counts">${Object.keys(TYPES).map(t => [t, l.filter(d => d.type === t).length]).filter(x => x[1]).map(([t, c]) => html`<span title="${TYPES[t].plural}">${icon(t, 17)}${c}</span>`)}${!l.length && html`<span>Nog geen assets</span>`}</span></button>
        <span class="side2">${n > 0 && html`<span class="badge crit">${n} ${n === 1 ? 'melding' : 'meldingen'}</span>`}${can('project') && html`<button class="iconbtn" data-act="editproject" data-id="${p.id}" aria-label="${p.name} aanpassen">${icon('gear')}</button>`}</span></li>`; }));
  };
  update();
  return { update };
}
let towns;
const HOEVER = z => z < 10 ? 'Provincie' : z < 12 ? 'Regio' : z < 14 ? 'Hele stad' : z < 16 ? 'Wijk' : z < 18 ? 'Straat' : 'Heel dichtbij';
async function projectForm(p) {
  towns ??= await fetch('gemeenten.json').then(r => r.json()).catch(() => []);
  const el = $('#dialog'), own = p && S.all.some(d => d.project === p.id && !d.config.public), n = p && S.all.filter(d => d.project === p.id).length;
  W = { project: p?.id, lat: p?.lat ?? S.at.lat, lng: p?.lng ?? S.at.lng, placed: !!p };
  put(el, html`<header><h2>${p ? `${p.name} aanpassen` : 'Nieuw project of gemeente'}</h2><button class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>
    <form data-form="project"><fieldset class="kinds"><legend>Soort</legend>${Object.entries(KINDS).map(([k, l]) => html`<label><input type="radio" name="kind" value="${k}" ${k === (p?.kind ?? 'gemeente') && 'checked'}><span>${l}</span></label>`)}</fieldset>
      <label id="townrow">Gemeente<input id="town" list="towns" placeholder="Typ de naam, bijvoorbeeld Amersfoort" autocomplete="off" value="${p?.kind === 'gemeente' ? p.name : ''}"><datalist id="towns">${towns.map(t => html`<option value="${t[0]}"></option>`)}</datalist></label>
      <label id="namerow">Naam<input name="name" maxlength="120" value="${p?.name ?? ''}" placeholder="Bijvoorbeeld Nieuwe aanplant Stationsplein"></label>
      <div><span class="lab">Middelpunt, ${TEL.matches ? 'tik' : 'klik'} op de kaart om te verplaatsen</span><div id="wmap"></div></div>
      <fieldset class="kinds"><legend>Zoom bij het openen van de kaart</legend>${[['', 'Automatisch'], ['zelf', 'Zelf instellen']].map(([k, l]) => html`<label><input type="radio" name="zoomkeus" value="${k}" ${!k === !p?.zoom && 'checked'}><span>${l}</span></label>`)}</fieldset>
      <p class="note" id="zauto">Alle assets komen vanzelf in beeld.</p>
      <div id="zelf" class="zoomkeus"><div><output id="zhoe"></output><small>Zo ver staat de kaart ingezoomd, met het middelpunt in het midden.</small></div><input type="range" id="zoom" min="8" max="19" step="1" value="${p?.zoom ?? 13}" aria-label="Zoom van de kaart"></div>
      ${PRE ? html`<p class="note">Je project wordt bewaard in deze browser. Op een ander apparaat zie je het niet.</p>` : !CLOUD && html`<label class="check"><input type="checkbox" name="public" ${p?.public && 'checked'}><span>Openbare sensoren in de buurt tonen<br><small>Echte metingen van Sensor.Community, Luchtmeetnet en Rijkswaterstaat. Ze tellen niet mee voor je abonnement.</small></span></label>`}
      <div class="acts"><button class="btn">${p ? 'Opslaan' : 'Aanmaken'}</button>${p && (PRE || CLOUD || S.projects.length > 1) && (own ? html`<small>Verwijderen kan als er geen assets meer in staan.</small>` : html`<button type="button" class="btn danger" data-act="delproject" data-sure data-id="${p.id}">Verwijder project${n ? ` met ${n} plekken` : ''}</button>`)}</div></form>`);
  if (!el.open) el.showModal();
  W.map = makeMap($('#wmap'), S); W.map.setView([W.lat, W.lng], p ? p.zoom ?? 12 : 8);
  W.set = pickPoint(W.map, W, at => { Object.assign(W, at); W.placed = true; });
  const m = W.map, schuif = $('#zoom'), zelf = () => el.querySelector('[name=zoomkeus]:checked').value === 'zelf';
  const toonZoom = () => { $('#zelf').hidden = !zelf(); $('#zauto').hidden = zelf(); put($('#zhoe'), HOEVER(+schuif.value)); schuif.setAttribute('aria-valuetext', HOEVER(+schuif.value)); };
  const zoomNu = () => { toonZoom(); if (zelf()) m.setView([W.lat, W.lng], +schuif.value, { animate: false }); };
  el.querySelectorAll('[name=zoomkeus]').forEach(i => { i.onchange = zoomNu; }); schuif.oninput = zoomNu; toonZoom();
  m.on('zoomend', () => { if (schuif.isConnected && zelf()) { schuif.value = m.getZoom(); toonZoom(); } }); // zoomen op het kaartje zelf telt ook
  const kind = () => el.querySelector('[name=kind]:checked').value, rows = () => { $('#namerow').hidden = kind() === 'gemeente'; $('#townrow').firstChild.data = kind() === 'gemeente' ? 'Gemeente' : 'Ligt in gemeente (zet de kaart op de goede plek)'; };
  el.querySelectorAll('[name=kind]').forEach(i => { i.onchange = rows; }); rows();
  $('#town').oninput = e => { const t = towns.find(x => x[0].toLowerCase() === e.target.value.trim().toLowerCase()); if (t) { W.set({ lat: t[1], lng: t[2] }); W.map.setView([t[1], t[2]], zelf() ? +schuif.value : 12, { animate: false }); } };
  if (!TEL.matches) $('#town').focus(); // op een telefoon springt anders meteen het toetsenbord op
}

/* ---------- een asset plaatsen ---------- */
let W = null;
const VULTIJD = { '': 'Weet ik niet, de app leert het zelf', 1: '1 dag', 2: '2 dagen', 3: '3 dagen', 4: '4 dagen', 5: '5 dagen', 7: '1 week', 10: '10 dagen', 14: '2 weken', 21: '3 weken', 30: '1 maand' };
const TERMIJN = [1, 2, 3, 5, 7, 14, 30, 61, 91, 182, 365, 730, 1825];
/** Eerst kiezen wat je plaatst. */
function kiesSoort() {
  if (P.none) return projectForm();
  const el = $('#dialog'); W?.map?.remove(); W = null;
  put(el, html`<header><h2>Wat wil je plaatsen?</h2><button class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>
    <label class="zoeksoort">${icon('search', 19)}<input id="kq" type="search" placeholder="Zoek, bijvoorbeeld bank" aria-label="Zoek een soort"></label>${(!PRE || PRE.demo) && S.tiles === 'pdok' && html`<button class="bgtknop" data-act="bgt"><i>${icon('layers', 24)}</i><span><b>Aanklikken op de kaart</b><small>Kies assets die al in de BGT staan, de kaart van alle gemeentes</small></span>${icon('next', 20)}</button>`}<button class="bgtknop" data-act="inlezen"><i>${icon('bestand', 24)}</i><span><b>Uit een bestand</b><small>Excel, pdf, kaart, tekening of foto’s. De app haalt de assets eruit</small></span>${icon('next', 20)}</button><div id="ksoorten" class="soorten"></div>`);
  const toon = () => { const z = $('#kq').value.trim().toLowerCase(), l = Object.entries(TYPES).filter(([, t]) => t.groep && `${t.label} ${t.plural} ${GROEPEN[t.groep]}`.toLowerCase().includes(z));
    renew($('#ksoorten'), html`${Object.entries(GROEPEN).map(([g, naam]) => { const hier = l.filter(([, t]) => t.groep === g); return hier.length > 0 && html`<section><h3>${naam}</h3><div>${hier.map(([k, t]) => html`<button data-act="add" data-v="${k}">${icon(k, 28)}<span>${t.label}</span></button>`)}</div></section>`; })}${!l.length && html`<p class="empty">Niet gevonden. Kies dan “Iets anders”.</p><div><button data-act="add" data-v="overig">${icon('overig', 28)}<span>Iets anders</span></button></div>`}`); };
  $('#kq').oninput = toon; toon(); if (!el.open) el.showModal(); el.scrollTop = 0; if (!TEL.matches) $('#kq').focus();
}
/** Nieuwe asset van een soort, of een bestaande aanpassen. */
function assetForm(d, type = d?.type) {
  if (P.none) return projectForm();
  const t = TYPES[type], c = d?.config ?? {}, bin = type === 'bin', groen = t.groep === 'groen', tk = d ? taakVan(d) : t.taak, n = d ? dagenVan({ ...d, config: { ...c, taak: undefined } }) ?? t.dagen : t.dagen, nr = S.devices.filter(x => x.type === type).length + 1;
  const el = $('#dialog'); W?.map?.remove(); W = { id: d?.id, type, ...(d ? { lat: d.lat, lng: d.lng } : S.at) };
  put(el, html`<header><h2>${d ? d.name + ' aanpassen' : `${type === 'overig' ? 'Asset' : t.label} plaatsen`}</h2><button class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>
    <form data-form="asset">${!d && html`<div class="gekozen"><i>${icon(type, 26)}</i><b>${t.label}</b><button type="button" class="btn quiet small" data-act="add">Andere soort</button></div>`}
      <label>Naam<input name="name" value="${d?.name ?? (type === 'overig' ? '' : `${t.label} ${nr}`)}" placeholder="Bijvoorbeeld Marktplein noord" required maxlength="120"></label>
      <div><span class="lab">${TEL.matches ? 'Tik' : 'Klik'} op de plek op de kaart</span><div id="wmap"></div>${!PRE && html`<div class="acts"><button type="button" class="btn quiet small" data-act="here">${icon('target', 17)}Ik sta er nu bij</button></div>`}</div>
      ${bin && html`<label>Na hoeveel tijd is hij meestal vol?<select name="vol_dagen">${Object.entries(VULTIJD).sort((a, b) => a[0] - b[0]).map(([k, l]) => html`<option value="${k}" ${k === String(c.vol_dagen ?? '') && 'selected'}>${l}</option>`)}</select><small>Weet je het ongeveer, dan voorspelt de app meteen na de eerste leging. Hij past dit zelf aan op wat hij leert.</small></label>`}
      ${t.taak && html`<div class="two"><label>Wat moet er gebeuren?<select name="taak">${Object.entries(TAKEN).map(([k, [l]]) => html`<option value="${k}" ${k === tk && 'selected'}>${l}</option>`)}</select></label>
        <label id="fdagen">Hoe vaak?<select name="dagen">${[...new Set([...TERMIJN, n])].sort((a, b) => a - b).map(x => html`<option value="${x}" ${x === n && 'selected'}>${elke(x).replace('elk', 'Elk')}</option>`)}</select></label></div>
        ${!d?.beurt?.vorige && html`<label id="flaatst">Wanneer is dat voor het laatst gedaan?<input name="laatst" type="date" max="${new Date().toLocaleDateString('sv')}"><small>Weet je het niet, laat het dan leeg. De app telt dan vanaf vandaag.</small></label>`}`}
      ${t.groep && beheerVelden(type, c)}
      <details class="meergeg" ${d && ['nummer', 'merk', 'jaar', 'staat', 'niveau', 'uitvoerder', 'bestek', 'notitie'].some(k => c[k]) && 'open'}><summary>Meer gegevens</summary>
        <div class="two"><label>Nummer<input name="nummer" maxlength="60" value="${c.nummer ?? ''}" placeholder="Zoals in je eigen beheer"></label><label>${t.merk ?? 'Merk of type'}<input name="merk" maxlength="80" value="${c.merk ?? ''}" placeholder="${type === 'tree' ? 'Bijvoorbeeld winterlinde' : ''}"></label></div>
        <div class="two"><label>${groen ? 'Geplant in' : 'Geplaatst in'}<input name="jaar" type="number" min="1500" max="${new Date().getFullYear() + 1}" value="${c.jaar ?? ''}" placeholder="Jaartal"></label><label>Staat<select name="staat"><option value="">Niet ingevuld</option>${Object.entries(STAAT).map(([k, l]) => html`<option value="${k}" ${k === c.staat && 'selected'}>${l}</option>`)}</select></label></div>
        ${niveauVeld(c)}<div class="two"><label>Uitvoerder<input name="uitvoerder" maxlength="80" value="${c.uitvoerder ?? ''}" placeholder="Eigen dienst of aannemer"></label><label>Bestek of contract<input name="bestek" maxlength="80" value="${c.bestek ?? ''}" placeholder="Nummer of post"></label></div>
        <label>Notitie<textarea name="notitie" rows="3" maxlength="500">${c.notitie ?? ''}</textarea></label></details>
      <div class="acts"><button class="btn">${d ? 'Opslaan' : 'Plaatsen'}</button>${d && can('weg') && html`<button type="button" class="btn danger" data-act="deldevice" data-sure data-id="${d.id}">Verwijder asset</button>`}</div></form>`);
  if (!el.open) el.showModal(); el.scrollTop = 0;
  const f = $('[name=taak]', el), zet = () => { const uit = f.value === 'geen'; $('#fdagen').hidden = uit; if ($('#flaatst')) $('#flaatst').hidden = uit; }; if (f) { f.onchange = zet; zet(); }
  const vaak = $('[name=dagen]', el); let voorstel = d ? null : vaak?.value; if (vaak) vaak.onchange = () => { voorstel = null; }; // alleen bij een nieuwe asset, en alleen zolang je zelf niets koos
  if (voorstel) el.querySelectorAll('[name=beheer]').forEach(i => { i.onchange = () => { const n = BEHEER[type][i.value]?.[2] ?? t.dagen; if (voorstel !== null && [...vaak.options].some(o => +o.value === n)) vaak.value = voorstel = String(n); }; });
  W.map = makeMap($('#wmap'), S); if (d) W.map.setView([d.lat, d.lng], 18); else if (plaats?.project === P.id) { Object.assign(W, { lat: plaats.lat, lng: plaats.lng }); W.map.setView([W.lat, W.lng], 18); }
  const vlak = toonVorm(W.map, d); if (vlak) W.map.fitBounds(vlak.getBounds(), { padding: [20, 20], maxZoom: 19, animate: false });
  W.set = pickPoint(W.map, W, p => { Object.assign(W, p); });
  if (!TEL.matches && !d) $('[name=name]', el).select();
}
let plaats = null; // de vorige plek, handig als je er een rij van plaatst
function csv(naam, koppen, rijen) {
  const t = s => s == null ? '' : typeof s === 'number' ? String(s).replace('.', ',') : `"${(/^[=+\-@]/.test(s) ? "'" + s : String(s)).replaceAll('"', '""')}"`, a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + [koppen, ...rijen].map(r => r.map(t).join(';')).join('\r\n')], { type: 'text/csv' }));
  a.download = `mijnbor-${naam}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
}
$('#dialog').addEventListener('close', e => { if (e.target.open) return; W?.map?.remove(); W = null; }); // het signaal komt iets later: staat er alweer een nieuw venster, dan blijft dat heel

/* ---------- acties ---------- */
const LATER = 'Bewaard. Wordt verstuurd zodra er internet is.';
const act = {
  alsstop: () => kijkAls(null),
  open: e => openDevice(e.dataset.id), bekijk: e => { $('#dialog').close(); openDevice(e.dataset.id); }, add: e => e?.dataset.v ? assetForm(null, e.dataset.v) : kiesSoort(), aanpassen: e => assetForm(byId(e.dataset.id)),
  newproject: () => projectForm(), editproject: e => projectForm(S.projects.find(p => p.id === Number(e.dataset.id))), openproject: e => openProject(Number(e.dataset.id)),
  delproject: async e => { await api('DELETE', '/projects/' + e.dataset.id); $('#dialog').close(); await load(); toast('Project verwijderd'); location.hash.slice(1) === 'projecten' ? go() : location.hash = 'projecten'; },
  reload: () => { left = 30; refresh(); view?.every?.(); },
  edit: () => { editing = !editing; const b = $('.board'); b.classList.toggle('edit', editing); $('#elabel').textContent = editing ? 'Klaar met bewerken' : 'Widgets bewerken'; if (!editing) saveBoard(); view.resize?.(); },
  shift: e => { const w = e.closest('.widget'), n = e.dataset.v < 0 ? w.previousElementSibling : w.nextElementSibling; if (n) { e.dataset.v < 0 ? n.before(w) : n.after(w); saveBoard(); e.focus(); } },
  hide: e => { const w = e.closest('.widget'); w.hidden = !w.hidden; saveBoard(); },
  full: () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(),
  max: e => { const w = e.closest('.widget'), on = w.classList.toggle('max'); document.body.classList.toggle('maxed', on); view.resize?.(); },
  sorteer: e => { const k = e.dataset.v; q.om = q.sort === k && !q.om; q.sort = k; view.update(); },
  dtab: e => { D.tab = e.dataset.v; go(); },
  wclose: () => $('#dialog').close(),
  here: () => navigator.geolocation?.getCurrentPosition(p => { const at = { lat: p.coords.latitude, lng: p.coords.longitude }; W?.set?.(at); W?.map?.setView(at, 17); }, () => toast('Je locatie is niet beschikbaar')),
  copy: async e => { try { await navigator.clipboard.writeText(e.dataset.v); toast('Gekopieerd'); } catch { toast('Kopiëren lukte niet, selecteer de tekst'); } },
  ack: async e => { const r = await api('POST', `/alerts/${e.dataset.id}/ack`); toast(r.later ? LATER : 'Melding opgepakt'); refresh(); },
  exportlijst: () => {
    if (!S.devices.length) return toast('Er zijn nog geen assets');
    const dag = t => t ? new Date(t).toLocaleDateString('nl-NL', { timeZone: 'Europe/Amsterdam' }) : '';
    csv('assets', ['naam', 'soort', 'nummer', 'merk of soort', 'jaar', 'staat', 'taak', 'om de dagen', 'laatste keer', 'volgende keer', 'breedtegraad', 'lengtegraad', 'notitie', 'soort beheer', 'kwaliteitsniveau', 'let op', 'uitvoerder', 'bestek', 'm2', 'meter'], S.devices.map(d => [d.name, TYPES[d.type].label, d.config.nummer, d.config.merk, d.config.jaar, STAAT[d.config.staat], d.beurt ? taak(d) : d.type === 'bin' ? 'Legen' : '', d.beurt?.dagen, dag(d.geleegd), dag(d.eta), d.lat, d.lng, d.config.notitie, beheerNaam(d.type, d.config), d.config.niveau, vinkNamen(d.type, d.config).join(', '), d.config.uitvoerder, d.config.bestek, maten(d.config.vorm).opp, maten(d.config.vorm).lengte]));
  },
  // Bij een bak vraagt de app hoe vol hij is; e.vol is gevuld als dat al gevraagd is. kijk: alleen de stand ingevuld, niet geleegd.
  visit: async e => {
    const id = +e.dataset.id, d = byId(id); let { vol, kijk, vak, heel, nr, deel } = e; if (vol === undefined && d?.type === 'bin') { const a = await straat.vraag(id, { kijk: !!e.dataset.kijk }); if (!a) return; ({ vol, kijk } = a); }
    const r = await api('POST', `/devices/${id}/visit`, { ...(vak ? { vak, heel } : vol == null ? {} : kijk ? { vol, kijk } : { vol }), ...e.fotos }); if (!kijk && !vak) { doneNow.add(id); setTimeout(() => doneNow.delete(id), 3600e3); }
    toast(r.later ? LATER : deel ? `Genoteerd: ${deel}, ${gedaan(d).toLowerCase()}` : vak ? `Genoteerd: ${d.name}, vak ${nr} gemaaid` : vol == null ? `Genoteerd: ${d.name}, ${(gedaan(d) ?? 'bezocht').toLowerCase()}` : `Genoteerd: ${d.name} ${kijk ? 'is' : 'was'} ${VOL[vol].toLowerCase()}`); if (!r.later || (CLOUD && !S.bewaard)) refresh(); else view?.update?.(); return true;
  },
  meerrijen: () => { rijen.n += 300; view?.update?.(); },
  deldevice: async e => { await api('DELETE', '/devices/' + e.dataset.id); $('#dialog').close(); toast('Verwijderd'); location.hash = 'kaart'; refresh(); },
  hooktest: async () => { await api('POST', '/org/webhook-test'); toast('Testbericht verstuurd'); },
  export: () => {
    const l = (S.visits ?? []).map(v => ({ ...v, d: byId(v.device) })).filter(v => v.d?.project === P.id).sort((a, b) => b.ts - a.ts); if (!l.length) return toast('Er is nog niets gedaan');
    csv('logboek', ['naam', 'soort', 'wanneer', 'wat', 'hoe vol', 'door'], l.map(v => [v.d.name, TYPES[v.d.type].label, new Date(v.ts).toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam' }).replace(',', ''), gedaan(v.d), v.vol == null ? '' : VOL[v.vol], v.by]));
  },
  reset: async () => {
    const email = $('[data-form=login] [name=email]').value.trim(); if (!email) throw new Error('Vul eerst je e-mailadres in');
    await api('POST', '/reset', { email }); toast('Als dit adres bekend is, krijg je een e-mail met een link');
  },
  toonww: e => { const i = e.previousElementSibling, aan = i.type === 'password'; i.type = aan ? 'text' : 'password'; e.textContent = aan ? 'Verberg' : 'Toon'; e.setAttribute('aria-label', aan ? 'Wachtwoord verbergen' : 'Wachtwoord tonen'); i.focus(); },
  logout: async () => { await api('POST', '/logout'); if (CLOUD?.meld) location.assign('./'); else if (DICHT || POORT) location.assign('inloggen'); else location.reload(); },
  demogeven: () => { sessionStorage.setItem(AAN, 'vrij'); }, // daarna opent de link /demo
  kosten: () => kosten(), vraagaan: () => aanvraag(),
  mode: e => login(e.dataset.v),
};
const tel = telefoon({ veeg: () => bezem.kort(), get S() { return S; }, get P() { return P; }, get view() { return view; }, set map(m) { map = m; }, D, R, PRE, api, can, ziet, byId, go, ritten: () => straat.ritten(), mijnRondes: () => straat.mijnRondes(), problemen: () => straat.aantal(), openProject, projectForm, etaText, alertText });
const groot = pc({ get S() { return S; }, get P() { return P; }, get view() { return view; }, q, api, can, byId, ronde: v => tel.act.ronde({ dataset: { v } }), problemen: () => straat.aantal() });
const straat = werk({ get S() { return S; }, get P() { return P; }, get view() { return view; }, get map() { return map; }, R, api, can, byId, refresh, rijd: (ids, s) => navi.ronde(ids, s), stops: () => ronde.stops(), soorten: () => ronde.soorten(), naarBord: dag => rbord.naar(dag), opKaart: id => home.act.opkaart({ dataset: { id } }), visit: e => act.visit(e) });
const plan = planner({ get S() { return S; }, get P() { return P; }, get view() { return view; }, tel: () => TEL.matches, R, api, can, byId, load, go, foto: (...a) => kiek.knop(...a), visit: e => act.visit(e), open: openDevice, opKaart: id => home.act.opkaart({ dataset: { id } }) });
const baas = beheer({ get S() { return S; }, get P() { return P; }, PRE, CLOUD, api, can, byId, refresh, load, store, schil: () => { shell(); go(); } });
const navi = navigatie({ get S() { return S; }, get view() { return view; }, set map(m) { map = m; }, tel: () => TEL.matches, auto: PRE?.auto, api, R, doneNow, can, byId, visit: e => act.visit(e), vraag: id => straat.vraag(id, { rijdt: true }) });
const rbord = rittenbord({ get S() { return S; }, get P() { return P; }, tel: () => TEL.matches, R, api, can, byId, refresh, etaText });
const ronde = rondrit({ store, go, get view() { return view; }, get S() { return S; }, get P() { return P; }, set map(m) { map = m; }, tel: () => TEL.matches, R, doneNow, can, etaText, bord: el => rbord.scherm(el), eigen: () => { const v = bezem.kort(); return [v, v && !(S.ritten ?? []).some(r => String(r.voor) === String(S.me.id)) ? '' : straat.eigen()]; }, open: openDevice, rijd: (ids, s) => navi.ronde(ids, s) });
const team = gebruikers({ get S() { return S; }, PRE, api, can, load, kijkAls });
const kiek = fotowerk({ get S() { return S; }, get view() { return view; }, PRE, api, byId, load, visit: e => act.visit(e) }), plaat3 = bestellen({ get S() { return S; }, api, can, load, print: b => baas.printBestelling(b) }), duur = assetkosten({ get S() { return S; }, get P() { return P; }, PRE, api, can });
const keur = keuringen({ get S() { return S; }, get P() { return P; }, get view() { return view; }, PRE, api, can, byId, load, logo: () => baas.logoJpeg() });
const winst = resultaat({ get S() { return S; }, get P() { return P; }, set map(m) { map = m; }, PRE, api, can });
const perken = gebieden({ get S() { return S; }, get P() { return P; }, set map(m) { map = m; }, tel: () => TEL.matches, api, can, load });
const bezem = veegroutes({ get S() { return S; }, get P() { return P; }, get view() { return view; }, set map(m) { map = m; }, tel: () => TEL.matches, PRE, api, can, load, refresh });
const telOp = (k, n) => { tellers[k] = n; tellen(); };
const hulp = tickets({ get S() { return S; }, PRE, api, load, balk: () => hulpbalk(), tel: telOp });
const lees = inlezen({ get S() { return S; }, get P() { return P; }, get view() { return view; }, PRE, api, can, load, csv, get map() { return map; }, openProject, sluitKaart: () => { W?.map?.remove(); W = null; } });
const brieven = mail({ get S() { return S; }, api, tel: () => TEL.matches });
const post = aanvragen({ get S() { return S; }, PRE, api, tel: telOp, klant: (...a) => team.klant(...a), zetKlaar: o => team.zetKlaar(o) });
const geldin = facturen({ get S() { return S; }, api }), klop = pushberichten({ get S() { return S; }, api }), tv = grootscherm({ api, get S() { return S; }, get P() { return P; }, set map(m) { map = m; }, ziet, byId });
const home = thuis({ eigenGebied: () => S.gebieden?.some(g => g.leden.includes(String(S.me.id))) ?? false, get S() { return S; }, get P() { return P; }, get view() { return view; }, get map() { return map; }, set map(m) { map = m; }, tel: () => TEL.matches, PRE, store, api, can, byId, go, load, etaText, visit: e => act.visit(e), problemen: m => straat.opKaart(m) });
Object.assign(act, winst.act, tel.act, groot.act, home.act, navi.act, ronde.act, rbord.act, straat.act, plan.act, baas.act, team.act, post.act, brieven.act, hulp.act, lees.act, geldin.act, kiek.act, plaat3.act, duur.act, keur.act, klop.act, tv.act, { terug: () => TEL.matches ? tel.act.terug() : stappen ? history.back() : location.hash = 'kaart' });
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
  login: async f => { const r = await api('POST', '/login', f); if (!r?.nieuw) return binnen(); tijdelijk = f.password; return start(); },
  eerste: async f => { await api('POST', '/password', { current: f.current ?? tijdelijk, password: f.password }); tijdelijk = ''; await start(); },
  register: async f => { await api('POST', '/register', f); binnen(); },
  voertuig: async f => { await zetVoertuig(api, f); toast('Opgeslagen. Geldt vanaf de volgende rit'); },
  org: async f => { await api('PUT', '/org', f); toast('Opgeslagen'); },
  password: async (f, el) => { await api('POST', '/password', f); el.reset(); toast('Wachtwoord gewijzigd'); },
  project: async (f, el) => {
    const town = $('#town', el).value.trim(), name = f.kind === 'gemeente' ? towns.find(t => t[0].toLowerCase() === town.toLowerCase())?.[0] : f.name.trim();
    if (!name) throw new Error(f.kind === 'gemeente' ? 'Kies een gemeente uit de lijst' : 'Geef het project een naam');
    if (!W.placed) throw new Error('Kies een gemeente of klik op de kaart');
    const body = { kind: f.kind, name, lat: W.lat, lng: W.lng, zoom: f.zoomkeus ? +$('#zoom', el).value : null, public: !!f.public }, id = W.project;
    const got = await api(id ? 'PUT' : 'POST', id ? '/projects/' + id : '/projects', body);
    $('#dialog').close(); await load(); toast(id ? 'Opgeslagen' : `${name} is aangemaakt`);
    if (id) { choose(P.id); go(); } else openProject(got.id);
  },
  asset: async f => {
    const { id, type } = W, g = k => f[k] ? +f[k] : null, body = { name: f.name, lat: W.lat, lng: W.lng, config: { nummer: f.nummer, merk: f.merk, notitie: f.notitie, staat: f.staat, jaar: g('jaar'), ...leesBeheer(f), uitvoerder: f.uitvoerder, bestek: f.bestek,
      ...('vol_dagen' in f && { vol_dagen: g('vol_dagen') }), ...('taak' in f && { taak: f.taak, dagen: g('dagen'), ...(!id && { sinds: Date.now() }), ...(f.laatst && { laatst: Math.min(Date.now(), +new Date(f.laatst + 'T12:00')) }) }) } };
    if (id) { const o = byId(id), v = o?.config.vorm; if (v && (o.lat !== W.lat || o.lng !== W.lng) && !bijVorm(v, W)) body.config.vorm = body.config.bgt = null; // verplaatst: dan klopt het vlak niet meer
      await api('PATCH', '/devices/' + id, body); $('#dialog').close(); toast('Opgeslagen'); await load(); return go(); }
    const got = await api('POST', '/devices', { type, project: P.id, ...body }); home.laatZien({ type }); plaats = { project: P.id, lat: body.lat, lng: body.lng }; await load(); if (got.bord && S.borden) S.borden[got.id] ??= got.bord;
    if (!byId(got.id)) await new Promise(r => setTimeout(r, 600)).then(load); go(); await baas.geplaatst(got.id);
  },
};
document.addEventListener('submit', async ev => {
  const el = ev.target.closest('[data-form]'); if (!el) return;
  ev.preventDefault();
  const b = ev.submitter ?? $('button:not([type=button])', el); b.disabled = true;
  try { await form[el.dataset.form]({ ...Object.fromEntries(new FormData(el)), ...(b?.name && { [b.name]: b.value }) }, el); } catch (e) { toast(e.message); } finally { b.disabled = false; }
});
Object.assign(form, winst.form, post.form, brieven.form, hulp.form, rbord.form, straat.form, plan.form, baas.form, team.form, geldin.form, plaat3.form, duur.form, keur.form);
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { view?.resize?.(); }, 200); });

/* ---------- inloggen ---------- */
let pub = {};
/** Net ingelogd: eerst de film, terwijl de app erachter alvast klaargaat. Zonder film of als hij mislukt gewoon meteen de app. */
async function binnen() {
  const film = await import('./film.js').catch(() => null); if (!film || film.stil()) return start();
  // de gegevens komen alvast binnen, maar de app wordt pas opgebouwd als de film klaar is: samen gaat de film haperen
  const vooraf = load(); vooraf.catch(() => {}); $('.login')?.classList.add('vertrekt'); await film.speel(() => start(vooraf));
}
let tijdelijk = ''; // het wachtwoord waarmee iemand net voor het eerst inlogde, zodat die het niet nog eens hoeft te typen
const uitlegLink = () => `demo?welkom=${can('beheerder') ? 'beheer' : 'werk'}`;
/** Voor het eerst ingelogd: eerst een eigen wachtwoord kiezen, dan de uitleg. Geeft true als de app nog moet wachten. */
function nieuweling() {
  const n = S.me.nieuw ?? 0;
  if (location.hash === '#klaar') { history.replaceState(null, '', location.pathname); if (n === 1) { S.me.nieuw = 0; api('POST', '/gezien').catch(() => {}); setTimeout(() => toast(`Welkom ${S.me.name}, dit is je eigen app`), 600); } if (n < 2) return false; }
  if (n >= 2) {
    put($('#app'), html`<div class="login"><div class="poster"><img src="poster.webp" alt=""></div><div class="entry"><a class="logo">${LOGO}</a><h1>Kies een eigen wachtwoord</h1><p class="note">Welkom ${S.me.name}. Je bent ingelogd met een tijdelijk wachtwoord. Kies er nu zelf een, dan weet alleen jij het.</p>
      <form data-form="eerste"><input type="email" name="email" value="${S.me.email}" autocomplete="username" hidden>${!tijdelijk && html`<label>Tijdelijk wachtwoord<input name="current" type="password" required autocomplete="current-password"></label>`}
        <label>Nieuw wachtwoord<span class="ww"><input name="password" type="password" required minlength="10" autocomplete="new-password"><button type="button" data-act="toonww" aria-label="Wachtwoord tonen">Toon</button></span><small>Minstens 10 tekens</small></label><button class="btn">Opslaan en verder</button></form><button class="link" data-act="logout">Uitloggen</button></div></div>`); return true;
  }
  if (n === 1 && navigator.onLine) { location.replace(uitlegLink()); return true; }
  return false;
}
/** Een offerte of demo aanvragen, ook zonder account. */
const aanvraag = soort => vraagAan(api, { soort });
/** De prijscalculator, ook zonder account. */
const kosten = () => import('./kosten.js').then(k => k.kosten(api)).catch(e => toast(e.message));
function login(mode = 'login') {
  source?.close?.(); map?.remove(); map = null; openId = null; view = null;
  const reg = mode === 'register';
  put($('#app'), html`<div class="login"><div class="poster"><img src="poster.webp" alt=""></div>
    <div class="entry"><a class="logo">${LOGO}</a><h1>${reg ? 'Account aanmaken' : 'Inloggen'}</h1><p class="lead">Alles wat buiten staat op één kaart. Je ziet wat vandaag aandacht nodig heeft.</p>
    <form data-form="${mode}">${reg && html`<label>Organisatie<input name="org" required autocomplete="organization"></label><label>Je naam<input name="name" required autocomplete="name"></label>`}
      <label>E-mailadres<input name="email" type="email" required autocomplete="email"></label><label>Wachtwoord<span class="ww"><input name="password" type="password" required ${reg && 'minlength=10'} autocomplete="${reg ? 'new-password' : 'current-password'}"><button type="button" data-act="toonww" aria-label="Wachtwoord tonen">Toon</button></span>${reg && html`<small>Minstens 10 tekens</small>`}</label>
      <button class="btn">${reg ? 'Account aanmaken' : 'Inloggen'}</button></form>
    ${!reg && html`<div class="kennis"><p>Nog geen klant?</p><a class="btn quiet" href="demo">${icon('eye', 19)}Bekijk de demo</a><button type="button" class="btn quiet" data-act="kosten">${icon('kaartje', 19)}Wat kost het?</button><button type="button" class="btn quiet breed" data-act="vraagaan">${icon('mail', 19)}Offerte of demo aanvragen</button></div>`}
    ${pub.signup || reg ? html`<button class="link" data-act="mode" data-v="${reg ? 'login' : 'register'}">${reg ? 'Ik heb al een account' : 'Nieuw? Maak een account'}</button>` : ''}
    ${pub.reset && !reg && html`<button class="link" data-act="reset">Wachtwoord vergeten?</button>`}</div></div>`);
  if (/^#(prijs|offerte)$/.test(location.hash)) { const prijs = location.hash === '#prijs'; history.replaceState(null, '', location.pathname); prijs ? kosten() : aanvraag(); }
  setTimeout(() => import('./film.js').then(f => $('.poster') && f.rijAlvast($('.poster'), $('.entry'))).catch(() => {}), 300); // de rit achter het inloggen
}
/* Melden de bewoners op een eigen adres, dan is het gewone adres van de app het inlogscherm. Staat alles op één adres, zoals op een eigen server, dan geldt dit:
   wie een sticker scant en de code uit het adres haalt, mag niet bij het inlogscherm uitkomen. Inloggen kan dan alleen op /inloggen en in de app
   op het beginscherm. In een tabblad waarin een sticker is gescand, gaat ook een ingelogde medewerker niet vanzelf door naar de app. */
const POORT = /\/inloggen\/?$/.test(location.pathname), DICHT = !PRE && !CLOUD?.meld && !POORT && !matchMedia('(display-mode: standalone)').matches && !navigator.standalone;
const gescand = zet => { try { if (zet === undefined) return !!sessionStorage.getItem('gescand'); if (zet) sessionStorage.setItem('gescand', '1'); else sessionStorage.removeItem('gescand'); } catch { /* opslag staat uit */ } };
const bord = leesBord(new URLSearchParams(location.search).get('b'));
const brief = leesBord(new URLSearchParams(location.search).get('o')), rekening = leesBord(new URLSearchParams(location.search).get('f')); // de link naar een offerte of factuur
async function start(vooraf) {
  if (POORT && CLOUD?.meld) history.replaceState(null, '', './' + location.search + location.hash); // het oude adres blijft werken
  if (rekening && !PRE) return (await import('./factuurbrief.js')).factuurPagina(rekening, api);
  if (brief && !PRE) return (await import('./offertebrief.js')).offertePagina(brief, api);
  // De sticker met de gewone camera gescand: alleen anoniem melden over deze ene asset, ook voor wie is ingelogd. Meer kan door in de app te scannen.
  if (bord && CLOUD?.meld) { gescand(true); return location.replace(`${CLOUD.meld}/?b=${bord}`); } // een oude sticker, van voor de losse meldsite
  const buiten = await import('./bewoner.js');
  if (bord) { gescand(true); return buiten.bewoner(bord, api); }
  if (DICHT && gescand()) return buiten.welkom();
  try { await (vooraf || load()); } catch (e) {
    if (DICHT) return buiten.welkom();
    pub = await api('GET', '/public').catch(() => ({}));
    return login(location.hash === '#hoofdaccount' ? 'register' : 'login'); // het hoofdaccount maakt zichzelf één keer aan
  }
  if (!PRE && !S.bewaard && !S.me.hulp && nieuweling()) return;
  if (!PRE?.demo) gescand(false); if (POORT) history.replaceState(null, '', location.pathname.replace(/inloggen\/?$/, '') + location.hash);
  if (PRE?.demo) history.replaceState(null, '', '#kaart');
  hervat(S.me.id); shell(); go(); if (PRE?.vrij) demobalk({ PRE, act, R, get S() { return S; }, ronde: ids => navi.ronde(ids) }); else if (PRE?.demo) import('./uitleg.js').then(u => u.uitleg({ get S() { return S; }, act }));
  if (!S.bewaard) live(); post.start(); hulp.start(); hulpbalk(); net(); const over = dagenOver(S.me.tot); if (over !== null && over > 0 && over <= 14 && can('beheerder')) toast(`Je abonnement loopt over ${over} ${over === 1 ? 'dag' : 'dagen'} af`);
}
/** Zonder internet: laat de bewaarde stand zien en ververs zodra er weer verbinding is. */
let rij = 0;
function net() { if (S && verlopen(S.me.tot) && navigator.onLine) { $('#net').hidden = false; $('#net').textContent = 'Het abonnement is afgelopen. Je kunt alleen kijken.'; return; } $('#net').hidden = !CLOUD || !S || (navigator.onLine && !S.bewaard); $('#net').textContent = rij ? `Geen internet. ${rij} ${rij === 1 ? 'actie wacht' : 'acties wachten'} tot er weer verbinding is.` : 'Geen internet. Je ziet de laatst bewaarde stand.'; }
addEventListener('bor-rij', e => { const klaar = rij && !e.detail && navigator.onLine; rij = e.detail; net(); if (klaar) toast('Alles is verstuurd'); });
addEventListener('offline', net); addEventListener('online', () => { net(); if (S?.bewaard) straksVers(); });
if (CLOUD && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('Bewaren voor zonder internet:', e.message));
versBlijven(); start();
setInterval(() => S && view?.update?.(), 60e3); // "x min geleden" bijhouden
setInterval(() => { if (S) view?.every?.(); }, 5 * 60e3);
