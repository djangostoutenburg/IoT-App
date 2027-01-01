// De telefoonversie: eigen schil, startscherm, kaart en sensorscherm. De overige schermen komen uit app.js met opmaak uit mobiel.css.
import { keurbaar } from './shared/keuring.js';
import { TYPES, METRICS, KINDS, fmt, heeftCode, rulesFor } from './shared/types.js';
import { maaibaar } from './shared/maaien.js';
import { gedaan } from './shared/beurt.js';
import { meerRijen, rijen, html, put, renew, $, icon, badge, ago, nl, bak, kanTerug, stand, cijfer, herkomst, statusNaam, feiten, ALGEMEEN } from './ui.js';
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

const beeld = d => d.type === 'bin' ? bak(d.value, d.status) : html`<span class="rond ${d.status}">${icon(d.type, 22)}</span>`;
const ORDE = { crit: 0, warn: 1, ok: 3, new: 4 };
const DIEP = { overzicht: 0, kaart: 0, meldingen: 0, meer: 0, apparaat: 2, navigeer: 3 };
const TERUG = { planning: 'Planning', problemen: 'Problemen', rondes: 'Rondes', veegroutes: 'Veegroutes', projecten: 'Projecten', gebruikers: 'Gebruikers', gebieden: 'Gebieden', bedrijven: 'Bedrijven', prijzen: 'Prijzen', mail: 'Mail', aanvragen: 'Aanvragen', facturen: 'Facturen', plaatjes: '3D-plaatjes', assetkosten: 'Kosten per asset', keuringen: 'Keuringen', resultaat: 'Resultaat', pushberichten: 'Pushberichten', tickets: 'Tickets', abonnement: 'Abonnement', instellingen: 'Instellingen', regels: 'Slimme regels', apparaten: 'Alle assets', analyse: 'Analyse', apparaat: '', navigeer: 'Route' };
const TITEL = { overzicht: 'Assets', meldingen: 'Meldingen', meer: 'Meer' };

/** x geeft toegang tot de toestand en functies van app.js. */
export function telefoon(x) {
  let spoor = [], was = null, kies = '', soort = '', zoek = '';

  /** Onderin staan de schermen die deze rol het meest nodig heeft. Mag iemand een scherm niet zien, dan schuift het volgende op. */
  function tabs() {
    const l = [['overzicht', 'Assets', 'asset'], ['meldingen', 'Meldingen', 'bell'], ['rondes', 'Rondes', 'route'], ['planning', 'Planning', 'calendar'], ['problemen', 'Problemen', 'let']].filter(([id]) => x.ziet(id)).slice(0, 2), links = l[0]?.[0] === 'meldingen' ? [l[1], l[0]] : l; // meldingen staan altijd rechts
    return [['kaart', 'Kaart', 'map'], links[0], null, links[1], ['meer', 'Meer', 'dots']].filter(k => k !== undefined);
  }
  function shell() {
    put($('#app'), html`<div class="tel"><header class="kop"><button class="iconbtn terug" data-act="terug" aria-label="Terug">${icon('back', 26)}</button><h1 id="title"></h1>
        <label class="wissel"><span id="pname"></span>${icon('down', 22)}<select id="pick" aria-label="Kies een project of gemeente"></select></label></header>
      <main id="view" tabindex="-1"></main>
      <nav class="balk" aria-label="Hoofdmenu">${tabs().map(k => k
        ? html`<a href="#${k[0]}" data-tab="${k[0]}">${icon(k[2], 25)}<span>${k[1]}</span><em></em></a>`
        : x.can('werk') && html`<button class="plus" data-act="scan" aria-label="Scan een asset">${icon('qr', 27)}</button>`)}</nav></div>`);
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
  const terug = () => kanTerug() ? history.back() : location.hash = was?.v === 'apparaat' ? 'kaart' : 'meer';

  function nav() {
    const { S, P } = x, open = S.alerts.filter(a => !a.ack_by).length, v = document.body.dataset.scherm;
    const actief = v === 'apparaat' ? (spoor.findLast(h => /^#(overzicht|meldingen|meer)$/.test(h)) ?? '#kaart').slice(1) : $(`[data-tab="${v}"]`) ? v : v in TERUG ? 'meer' : v;
    document.querySelectorAll('[data-tab]').forEach(a => { a.toggleAttribute('aria-current', a.dataset.tab === actief); if (a.dataset.tab === 'meldingen') $('em', a).textContent = open || ''; if (a.dataset.tab === 'rondes') $('em', a).textContent = x.mijnRondes() || ''; });
    renew($('#pname'), html`${P.none ? 'MijnBOR' : P.name}`);
    renew($('#pick'), html`${S.projects.map(p => html`<option value="${p.id}">${p.name}</option>`)}${x.can('project') && html`<option value="new">+ Nieuw project of gemeente</option>`}`);
    $('#pick').value = P.id;
  }

  /* ---------- overzicht ---------- */
  const vol = () => x.S.alerts.filter(a => a.metric === 'fill').map(a => x.byId(a.device));
  function hero() {
    const { S } = x, bakken = S.devices.filter(d => d.type === 'bin' && d.value !== undefined), l = vol(), anders = new Set(S.alerts.filter(a => a.metric !== 'fill').map(a => a.device)).size;
    const volst = [...bakken].sort((a, b) => b.value - a.value)[0];
    const beurt = S.alerts.filter(a => a.metric === 'beurt'), nu = beurt.filter(a => a.severity === 'crit').length, bijna = beurt.length - nu;
    if (beurt.length) return html`<section class="hero actie"><div><h2>${nu ? `${nu} ${nu === 1 ? 'asset is' : 'assets zijn'} aan de beurt` : `${bijna} ${bijna === 1 ? 'asset is' : 'assets zijn'} bijna aan de beurt`}</h2><p>${l.length ? `En ${l.length} ${l.length === 1 ? 'bak is' : 'bakken zijn'} vol of bijna vol` : nu && bijna ? `Nog ${bijna} bijna aan de beurt` : 'Bekijk in welke volgorde je het snelst langsgaat'}</p></div>${x.can('vrij') && html`<button class="btn" data-act="ronde" data-v="alles">${icon('route')}Bekijk de ronde</button>`}</section>`;
    if (l.length) return html`<section class="hero actie"><div><h2>${l.length === 1 ? '1 bak is' : `${l.length} bakken zijn`} vol of bijna vol</h2><p>${volst.gemeld ? `${volst.name} is gemeld als vol` : `${volst.name} is waarschijnlijk het volst`}</p></div>${x.can('vrij') && html`<button class="btn" data-act="ronde">${icon('route')}Bekijk de ronde</button>`}</section>`;
    const droog = S.alerts.filter(a => a.metric === 'soil').length;
    if (droog) return html`<section class="hero actie"><div><h2>${droog === 1 ? '1 boom heeft' : `${droog} bomen hebben`} water nodig</h2><p>${volst ? 'Er hoeft nu geen bak geleegd te worden' : 'Bekijk in welke volgorde je het snelst langsgaat'}</p></div>${x.can('vrij') && html`<button class="btn" data-act="ronde" data-v="tree">${icon('route')}Bekijk de ronde</button>`}</section>`;
    if (anders) return html`<section class="hero"><div><h2>${anders} ${anders === 1 ? 'plek vraagt' : 'plekken vragen'} aandacht</h2><p>Er hoeft nu geen bak geleegd te worden</p></div><a class="btn" href="#meldingen">${icon('bell')}Bekijk meldingen</a></section>`;
    if (S.devices.every(d => d.type === 'bin' && d.status === 'new')) return html`<section class="hero"><div><h2>De app leert je bakken kennen</h2><p>Leeg je een bak? Scan de sticker en tik aan hoe vol hij was.</p></div></section>`;
    return html`<section class="hero"><div><h2>Alles in orde</h2><p>${volst ? `${volst.name} is het volst: ${stand(volst)}` : 'Er is nu niets aan de beurt'}</p></div></section>`;
  }
  const rij = d => html`<li><button data-act="open" data-id="${d.id}">${beeld(d)}<span><b>${d.name}</b><small>${herkomst(d)}</small></span><strong class="${d.status} ${d.beurt && 'woord'}">${cijfer(d)}</strong></button></li>`;
  function overzicht(el) {
    const { S, P } = x;
    if (P.none || !S.devices.length) {
      const n = S.devices.length;
      put(el, html`<section class="begin"><span class="beginic">${icon('asset', 84)}</span><h2>${P.none ? 'Welkom bij MijnBOR' : 'Plaats je eerste asset'}</h2>
        <p>${P.none ? 'Maak eerst een project of gemeente aan. Daarna plaats je alles wat er buiten staat.' : `Een prullenbak, boom, speeltoestel, bank of iets anders. Kies wat het is en tik aan waar het staat in ${P.name}.`}</p>
        ${P.none ? x.can('project') && html`<button class="btn" data-act="newproject">Project aanmaken</button>` : x.can('plaats') && html`<button class="btn" data-act="add">Asset plaatsen</button>`}</section>`);
      return { update: () => (P.none ? x.P.none : x.S.devices.length === n) || x.go() };
    }
    put(el, html`<div id="mhero"></div>${x.can('plaats') && html`<button class="btn quiet plaatsknop" data-act="add">${icon('plus', 20)}Asset plaatsen</button>`}${S.devices.length > 8 && html`<label class="zoek">${icon('search', 20)}<input id="mzoek" type="search" placeholder="Zoek een asset" aria-label="Zoek een asset" value="${zoek}"></label>`}<div class="chips" id="msoort"></div><div class="chips dun" id="mchips"></div><ul class="lijst" id="mlijst"></ul>`);
    const update = () => {
      const alles = x.S.devices; if (!alles.length) return x.go();
      const soorten = Object.keys(TYPES).filter(t => alles.some(d => d.type === t)); if (!soorten.includes(soort)) soort = '';
      const all = alles.filter(d => !soort || d.type === soort);
      renew($('#msoort'), soorten.length > 1 && html`<button data-act="msoort" data-v="" aria-pressed="${!soort}">${icon('asset', 19)}Alles</button>${soorten.map(t => html`<button data-act="msoort" data-v="${t}" aria-pressed="${t === soort}">${icon(t, 19)}${TYPES[t].plural}</button>`)}`);
      const tel = s => all.filter(d => d.status === s).length;
      if (kies && !tel(kies)) kies = '';
      renew($('#mhero'), html`${x.veeg()}${x.ritten()}${hero()}`);
      const standen = Object.keys(ORDE).filter(tel), naam = s => soort === 'bin' ? statusNaam(s) : ALGEMEEN[s];
      renew($('#mchips'), standen.length > 1 && html`<button data-act="mkies" data-v="" aria-pressed="${!kies}">Alle ${all.length}</button>${standen.map(s => html`<button data-act="mkies" data-v="${s}" aria-pressed="${kies === s}">${naam(s)} ${tel(s)}</button>`)}`);
      const l = all.filter(d => (!kies || d.status === kies) && d.name.toLowerCase().includes(zoek.toLowerCase())).sort((a, b) => ORDE[a.status] - ORDE[b.status] || (b.value ?? -1) - (a.value ?? -1));
      renew($('#mlijst'), l.length ? html`${l.slice(0, rijen.n).map(rij)}${l.length > rijen.n && html`<li>${meerRijen(l.length)}</li>`}` : html`<li class="empty">Geen asset met die naam.</li>`);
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
      <h2 class="kopje">Werk</h2><ul class="menu">${x.can('plaats') && html`<li><a href="#meer" data-act="add"><i>${icon('plus', 22)}</i><span><b>Asset plaatsen</b><small>${x.can('code') ? 'Met meteen een QR-sticker' : 'Zelf prikken of kiezen uit de kaart'}</small></span>${icon('next', 20)}</a></li>`}${x.ziet('rondes') && link('rondes', 'route', 'Rondes', x.can('vrij') ? 'De kortste weg langs alles wat aan de beurt is' : 'De rondes die voor jou klaarstaan')}${x.ziet('veegroutes') && link('veegroutes', 'veeg', 'Veegroutes', x.can('ronde') ? 'Wegen kiezen en verdelen' : 'De routes die voor jou klaarstaan')}${x.ziet('planning') && link('planning', 'calendar', 'Planning', 'Wat er wanneer moet gebeuren')}${x.ziet('keuringen') && x.S.devices.some(d => keurbaar(d.type)) && link('keuringen', 'keur', 'Keuringen', 'Speeltoestellen veilig houden')}${x.ziet('problemen') && link('problemen', 'let', 'Problemen', x.problemen() ? `${x.problemen()} open` : 'Kapot, gevaarlijk of vies')}${x.ziet('apparaten') && link('apparaten', 'asset', 'Alle assets', 'Lijst met stand en laatste keer')}${x.ziet('analyse') && link('analyse', 'chart', 'Analyse', 'Welke bakken vaker of minder vaak legen')}${x.ziet('resultaat') && link('resultaat', 'ster', 'Resultaat', 'Besparing, cijfer per wijk, toen en nu')}${x.ziet('regels') && link('regels', 'bell', 'Slimme regels', 'Wanneer je een melding krijgt')}</ul>
      <h2 class="kopje">Beheer</h2><ul class="menu">${x.can('code') && html`<li><a href="#meer" data-act="stickers"><i>${icon('qr', 22)}</i><span><b>QR-stickers</b><small>Afdrukken voor al je assets</small></span>${icon('next', 20)}</a></li>`}${!x.PRE?.rondleiding && x.ziet('projecten') && link('projecten', 'layers', 'Projecten en gemeentes', P.none ? 'Nog geen project' : `Nu: ${P.name} (${KINDS[P.kind].toLowerCase()})`)}${x.can('beheerder') && link('gebruikers', 'mensen', 'Gebruikers en rollen', 'Wie mag wat')}${x.can('beheerder') && !x.PRE && link('gebieden', 'gebied', 'Gebieden', 'Wie beheert welk deel van de kaart')}${x.can('beheerder') && link('abonnement', 'kaartje', 'Abonnement', 'Wat erin zit en hoeveel je gebruikt')}${S.me.hoofd && link('bedrijven', 'bedrijf', 'Bedrijven', 'Klanten en hun gebruikers')}${S.me.hoofd && link('mail', 'mail', 'Mail', 'Lezen en schrijven')}${S.me.hoofd && html`<li><a href="#aanvragen"><i>${icon('kaartje', 22)}</i><span><b>Aanvragen</b><small>Offertes en demo’s van nieuwe klanten</small></span><em class="tel1" data-teller="aanvragen"></em>${icon('next', 20)}</a></li>`}${S.me.hoofd && link('facturen', 'kaartje', 'Facturen', 'Wat er binnenkomt en wat nog open staat')}${!x.PRE && x.can('beheerder') && link('plaatjes', 'laag', '3D-plaatjes', S.me.hoofd ? 'Bestellingen om te printen' : 'Bestel QR-plaatjes die blijven zitten')}${(!x.PRE || x.PRE.vrij) && (S.me.hoofd || x.can('ticket')) && html`<li><a href="#tickets"><i>${icon('ticket', 22)}</i><span><b>${S.me.hoofd ? 'Tickets' : 'Hulp en tickets'}</b><small>${S.me.hoofd ? 'Vragen en problemen van klanten' : 'Werkt er iets niet of heb je een vraag?'}</small></span><em class="tel1" data-teller="tickets"></em>${icon('next', 20)}</a></li>`}${S.me.hoofd && html`<li><a href="demo" data-act="demogeven"><i>${icon('eye', 22)}</i><span><b>Demo geven</b><small>De hele app met voorbeelddata</small></span>${icon('next', 20)}</a></li>`}${S.me.hoofd && link('prijzen', 'chart', 'Prijzen', 'Wat een klant per maand betaalt')}${!x.PRE?.demo && link('instellingen', 'gear', 'Instellingen', x.can('stijl') ? 'Meldingen, huisstijl en wachtwoord' : 'Meldingen en wachtwoord')}</ul>
      ${!los && !x.PRE && html`<details class="install"><summary><i>${icon('phone', 22)}</i><span><b>Zet MijnBOR op je beginscherm</b><small>Dan opent hij als een gewone app</small></span></summary><ol class="steps">${ios
        ? html`<li>Open deze pagina in Safari en tik op het deelknopje (vierkant met pijl omhoog).</li><li>Kies <q>Zet op beginscherm</q>.</li><li>Tik op <q>Voeg toe</q>.</li>`
        : html`<li>Tik in Chrome rechtsboven op de drie puntjes.</li><li>Kies <q>Toevoegen aan startscherm</q> of <q>App installeren</q>.</li>`}</ol></details>`}
      ${!x.PRE && html`<button class="uit" data-act="logout">Uitloggen</button>`}`);
    return {};
  }

  /* ---------- sensor ---------- */
  const delen = [['24h', 'Dag'], ['7d', 'Week'], ['30d', 'Maand']];
  function apparaat(el, id, tabs) {
    const D = x.D, eerst = x.byId(id), t = TYPES[eerst.type], m = t.primary, kaal = !!eerst.beurt, klaar = gedaan(eerst), pub = eerst.config.public, op = x.can('werk') && !pub, mag = r => !pub && x.can(r), extra = [op && klaar && ['fwerk', 'foto', 'Met foto’s'], keurbaar(eerst.type) && !pub && x.ziet('keuringen') && ['kropen', 'keur', 'Keuringen'], mag('meld') && ['pnieuw', 'let', 'Probleem'], mag('code') && heeftCode(eerst.type) && ['stickers', 'qr', 'Sticker'], mag('pas') && ['aanpassen', 'gear', 'Aanpassen']].filter(Boolean), keep = {}, view = {};
    put(el, html`${tabs}<section class="stand2" id="mstand"></section>
      <div class="doen ${kaal && 'breed'}">${op && (klaar && html`<button class="btn" data-act="visit" data-id="${id}">${icon('check')}${klaar}</button>`)}<button class="btn quiet" data-act="navigeer" data-id="${id}">${icon(op && maaibaar(eerst) ? eerst.type : 'nav')}${op && maaibaar(eerst) ? 'Maaien' : 'Route'}</button><button class="btn quiet" data-act="opkaart" data-id="${id}">${icon('map')}Kaart</button></div>${op && t.primary === 'fill' && html`<button class="btn quiet plaatsknop" data-act="visit" data-kijk="1" data-id="${id}">Vulgraad invullen</button>`}${extra.length > 0 && html`<div class="doen ${extra.length === 3 && 'drie'} ${extra.length > 3 && 'vier'}">${extra.map(([a, i, t]) => html`<button class="btn quiet" data-act="${a}" data-id="${id}">${icon(i)}${t}</button>`)}</div>`}
      <div id="malarm"></div>
      ${!kaal && x.can('zgesch') && html`<section class="vlak"><header><h2>Verloop</h2><div class="seg small">${delen.map(([k, l]) => html`<button data-act="mduur" data-v="${k}" aria-pressed="${k === D.range}">${l}</button>`)}</div></header><div class="plot" id="mplot"></div></section>`}
      <section class="vlak"><dl id="mlijst2"></dl></section>`);
    view.update = () => {
      const d = x.byId(id); if (!d) { location.hash = 'kaart'; return; }
      $('#title').textContent = d.name;
      const eta = x.etaText(d);
      renew($('#mstand'), html`${beeld(d)}<div><strong class="${d.beurt && 'woord'}">${cijfer(d, true) || (d.beurt ? t.label : '?')}</strong>${badge(d.status, d)}<small>${herkomst(d)}</small>${eta && d.status !== 'crit' && html`<small class="eta">${eta[0].toUpperCase() + eta.slice(1)}</small>`}</div>`);
      renew($('#malarm'), [...(x.S.problemen ?? []).filter(p => p.device === id && p.soort === 'gevaar').map(p => html`<div class="melding crit"><span><b>${p.tekst.startsWith('Keuring: ') ? 'Afgesloten na keuring' : 'Gevaarlijke situatie'}</b><small>${p.tekst.replace(/^Keuring: /, '')}</small></span></div>`), ...x.S.alerts.filter(a => a.device === id).map(a => html`<div class="melding ${a.severity}"><span><b>${x.alertText(a)}</b><small>${a.ack_by ? 'Opgepakt door ' + a.ack_by : ago(a.opened)}</small></span>${!a.ack_by && x.can('werk') && html`<button class="btn small quiet" data-act="ack" data-id="${a.id}">Oppakken</button>`}</div>`)]);
      renew($('#mlijst2'), html`${(kaal || d.type === 'bin') && feiten(d).map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}${kaal ? '' : d.type === 'bin' ? html`<div><dt>Vult per dag</dt><dd>${d.per_dag == null ? 'nog niet bekend' : 'ongeveer ' + nl(d.per_dag) + '%'}</dd></div><div><dt>Laatst geleegd</dt><dd>${d.geleegd ? ago(d.geleegd) : 'nog niet'}</dd></div>` : t.metrics.filter(k => k !== m && d.last[k] !== undefined).map(k => html`<div><dt>${METRICS[k].label}</dt><dd>${fmt(k, d.last[k])}</dd></div>`)}`);
      if ($('#mplot .empty')) teken();
    };
    async function teken() {
      const range = D.range, pts = await x.api('GET', `/devices/${id}/series?metric=${m}&range=${range}`).catch(() => []), box = $('#mplot');
      if (!box || range !== D.range) return;
      const d = x.byId(id); if (!d) return;
      view.redraw = plot(box, [{ metric: m, name: d.geschat ? 'geschat uit de legingen' : d.name, pts }], { keep, limits: rulesFor(x.S.rules, d.type, d.config, m).map(r => ({ value: r.value, label: `${statusNaam(r.severity, d)} ${fmt(m, r.value)}` })) });
    }
    view.duur = () => { keep.win = [0, 1]; teken(); }; view.every = $('#mplot') ? teken : null; view.resize = () => view.redraw?.();
    view.update(); if ($('#mplot')) teken();
    return view;
  }

  const act = {
    terug,
    msoort: e => { soort = e.dataset.v; kies = ''; x.view.update(); },
    mkies: e => { kies = e.dataset.v; x.view.update(); },
    mduur: e => { x.D.range = e.dataset.v; e.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === e)); x.view.duur(); },
    ronde: e => {
      const v = e?.dataset.v || 'bin', boom = v === 'tree'; x.R.keuze = x.R.geef = null; x.R.type = v; if (!boom && v !== 'bin') { location.hash = 'rondes-nieuw'; return; }
      if (boom) { const g = rulesFor(x.S.rules, 'tree', {}, 'soil').map(r => r.value); if (g.length) x.R.tree = Math.max(10, Math.min(50, Math.ceil(Math.max(...g) / 5) * 5)); location.hash = 'rondes-nieuw'; return; }
      const g = rulesFor(x.S.rules, 'bin', {}, 'fill').map(r => r.value); if (g.length) x.R.bin = Math.max(10, Math.min(95, Math.floor(Math.min(...g) / 5) * 5)); location.hash = 'rondes-nieuw'; },
  };
  return { shell, scherm, nav, overzicht, meer, apparaat, act };
}
