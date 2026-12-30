// Voor de beheerder: QR-stickers, huisstijl, pushberichten en het maandrapport.
import { KLEUR, LOGO_MAX, PROBLEEM } from './shared/extra.js';
import { TYPES, heeftCode } from './shared/types.js';
import { html, put, raw, $, icon, toast, nl } from './ui.js';
import { kleed } from './kleur.js';
import { gebeurd, maandFotos, maandPdf } from './shared/maandrapport.js';
import { adresVan, nfc } from './nfc.js';

const DAG = 864e5;
const download = (naam, soort, data) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: soort })); a.download = naam; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2e4); };
const kop = t => html`<header><h2>${t}</h2><button class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>`;
export function beheer(x) {
  const dlg = $('#dialog'), open = h => { put(dlg, h); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; };
  const eigen = () => x.S.devices.filter(d => !d.config.public);

  /* ---------- QR-stickers ---------- */
  const adres = adresVan(x);
  async function stickers(id, nieuw, soort = '') {
    const mijn = eigen().filter(d => heeftCode(d.type)), soorten = Object.keys(TYPES).filter(t => mijn.some(d => d.type === t)), l = id ? [x.byId(id)] : mijn.filter(d => !soort || d.type === soort); if (!l.length) throw new Error('Er zijn nog geen assets met een QR-code');
    if (l.some(d => !x.S.borden[d.id])) { await x.api('POST', '/borden', { devices: l.map(d => d.id) }); await x.load(); }
    if (id && l[0].blok) return open(html`${kop('QR-code geblokkeerd')}<div class="qrblok"><span>${icon('lock', 34)}</span><p>De QR-code van <b>${l[0].name}</b> werkt niet meer. Wie hem scant, ziet dat hij geblokkeerd is en kan niets melden. Ook in de app doet hij niets.</p></div>
      ${x.can('blok') ? html`<div class="acts"><button class="btn" data-act="qrblok" data-id="${id}" data-v="">Zet weer aan</button><button class="btn quiet" data-act="qrnieuw" data-sure data-id="${id}">Maak nieuwe QR-code</button></div><p class="note">Met een nieuwe QR-code stopt de oude sticker voorgoed. Druk daarna de nieuwe af.</p>` : html`<p class="note">Alleen een beheerder kan hem weer aanzetten.</p>`}`);
    const uit = l.filter(d => d.blok).length, { qrcode } = await import('./vendor/qr.js'), { S } = x;
    const code = d => { const q = qrcode(0, 'M'); q.addData(`${adres}/?b=${S.borden[d.id]}`); q.make(); const n = q.getModuleCount(); let p = ''; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) p += `M${c} ${r}h1v1h-1z`; return raw(`<svg viewBox="-3 -3 ${n + 6} ${n + 6}" shape-rendering="crispEdges" role="img" aria-label="QR-code"><rect x="-3" y="-3" width="${n + 6}" height="${n + 6}" fill="#fff"/><path d="${p}" fill="#000"/></svg>`); };
    open(html`${kop(nieuw ? l[0].name + ' is geplaatst' : id ? 'QR-sticker' : 'QR-stickers')}<p>${id && l[0].type === 'bin' ? 'Plak de sticker op de bak. Een medewerker scant hem in de app bij het legen en tikt aan hoe vol de bak was. Een bewoner scant hem met de camera en meldt anoniem dat de bak vol of kapot is.' : 'Plak de sticker op of bij de asset. Een medewerker scant hem in de app en tikt aan dat het werk gedaan is. Een bewoner scant hem met de camera en meldt anoniem wat er mis is.'}</p>
      ${!id && soorten.length > 1 && html`<label>Voor welke assets?<select id="stsoort"><option value="">Alles (${mijn.length})</option>${soorten.map(t => html`<option value="${t}" ${t === soort && 'selected'}>${TYPES[t].plural} (${mijn.filter(d => d.type === t).length})</option>`)}</select></label>`}
      <div class="acts"><button class="btn ${nieuw && 'quiet'}" data-act="sprint">${icon('print', 18)}Afdrukken</button>${nieuw && html`<button class="btn" data-act="add" data-v="${l[0].type}">${icon('plus', 18)}Nog een ${l[0].type === 'overig' ? 'asset' : l[0].type === 'aed' ? 'AED' : TYPES[l[0].type].label.toLowerCase()}</button><button class="btn quiet" data-act="add">Iets anders plaatsen</button>`}${id && html`<button class="btn quiet" data-act="nfc" data-id="${id}">${icon('nfc', 18)}${l[0].nfc ? 'NFC-tag opnieuw koppelen' : 'NFC-tag koppelen'}</button><button class="btn quiet" data-act="plaat" data-id="${id}">${icon('laag', 18)}3D-plaatje</button>`}</div>${x.PRE && html`<p class="note">Voorbeeld: in deze proefversie opent de sticker nog niets.</p>`}<p class="note">Gebruik weerbestendig stickervel. Afdrukken gaat het makkelijkst op een computer.${x.CLOUD?.meld && html` De QR-code opent ${adres.replace('https://', '')}.`}</p>
      ${!id && html`<p class="note">De naam boven elke sticker is alleen voor jou. Knip hem eraf.</p>`}${uit > 0 && html`<p class="note">${uit === 1 ? '1 geblokkeerde QR-code staat er niet bij.' : `${uit} geblokkeerde QR-codes staan er niet bij.`}</p>`}<div class="vel ${id && 'een'}">${l.filter(d => !d.blok).map(d => html`<figure>${!id && html`<figcaption>${d.name}</figcaption>`}<section class="plak" style="--k:${leesbaar(S.org.kleur ?? KLEUR)}"><b>${(TYPES[d.type].groep === 'afval' ? ['Vol of', 'kapot?'] : ['Is er', 'iets mis?']).map(t => html`<span>${t}</span>`)}</b><p>Scan en meld het anoniem</p><div>${code(d)}${S.org.logo && html`<img src="${S.org.logo}" alt="">`}</div></section></figure>`)}</div>${id && !nieuw && x.can('blok') && html`<div class="blokrij"><h3>Beveiliging</h3><p class="note">Deze link is uniek en niet te raden. Is de sticker gekopieerd of wordt hij misbruikt? Maak dan een nieuwe: de oude stopt meteen en voorgoed. Of blokkeer hem tijdelijk. Een NFC-tag heeft dezelfde link en doet dus mee.</p><div class="acts"><button class="btn quiet" data-act="qrnieuw" data-sure data-id="${id}">Maak nieuwe QR-code</button><button class="btn danger" data-act="qrblok" data-sure data-id="${id}" data-v="1">Blokkeer QR-code</button></div></div>`}`);
    if ($('#stsoort')) $('#stsoort').onchange = e => stickers(null, false, e.target.value).catch(err => toast(err.message));
  }

  /* ---------- 3D-plaatje: QR-code en NFC-tag in één ---------- */
  let P3 = null; const mm = v => v.toLocaleString('nl-NL', { minimumFractionDigits: 1, maximumFractionDigits: 1 }), LAAG = .2;
  /** Tekent in een vak van b bij h mm en geeft rijen van 0 en 1, op de maat van het printmodel. Buiten het vak telt niet mee. */
  function masker([, b, h], l, teken) {
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); c.width = Math.round(b / l); c.height = Math.round(h / l); g.scale(1 / l, 1 / l); g.lineCap = 'round'; teken(g, b, h);
    const d = g.getImageData(0, 0, c.width, c.height).data; return Array.from({ length: c.height }, (_, r) => Array.from({ length: c.width }, (_, k) => d[(r * c.width + k) * 4 + 3] > 127 ? 1 : 0));
  }
  /** Zet een regel met het midden van de hoofdletters op y, zo groot als past. Tekent op tien keer de maat, want een letter van 5 pixels rondt de browser af. */
  function regel(g, t, x0, y, breed, maat, uit = 'center') {
    g.save(); g.scale(.1, .1); const zet = m => { g.font = `800 ${m * 10}px "Public Sans", sans-serif`; return g.measureText(t).width / 10; }; const m = Math.min(maat, maat * breed / Math.max(.1, zet(maat))); zet(m); g.textAlign = uit; g.fillText(t, x0 * 10, (y + m * .35) * 10); g.restore(); return m;
  }
  /** Het NFC-logo: golven met de letters eronder, 9 bij 9,4 mm. Eigen ontwerp: het officiële teken mag alleen met toestemming. */
  function nfclogo(g, x0) {
    g.lineWidth = 1.1; for (const r of [2.4, 4.8]) { g.beginPath(); g.arc(x0 + 2.2, 3.1, r, -.52, .52); g.stroke(); } g.beginPath(); g.arc(x0 + 2.2, 3.1, .8, 0, 7); g.fill(); regel(g, 'NFC', x0 + 4.5, 7.7, 9, 4.3);
  }
  /** Verdeelt een tekst over twee regels die ongeveer even lang zijn. */
  function twee(t) { const w = t.split(' '); let b = [t]; for (let i = 1; i < w.length; i++) { const p = [w.slice(0, i).join(' '), w.slice(i).join(' ')], lang = q => Math.max(...q.map(z => z.length)); if (lang(p) < lang(b)) b = p; } return b; }
  const drukTekst = (boven, onder, M) => ({
    boven: masker(M.boven, M.letter, (g, b, h) => regel(g, boven, b / 2, h / 2, b - .4, 6.4)),
    onder: masker(M.onder, M.letter, (g, b, h) => { const r = onder ? twee(onder) : [], x0 = r.length ? 2 : (b - 9) / 2; nfclogo(g, x0); const w = b - x0 - 11.4, m = Math.min(...r.map(t => { g.save(); g.globalAlpha = 0; const v = regel(g, t, 0, 0, w, 5); g.restore(); return v; })); r.forEach((t, i) => regel(g, t, x0 + 11.2, h / 2 + (i - (r.length - 1) / 2) * Math.max(4.2, m * .96), w, m, 'left')); }) });
  async function plaat(id) {
    const d = x.byId(id); if (!d) throw new Error('Deze asset bestaat niet meer'); if (d.blok) throw new Error('De code van deze asset is geblokkeerd. Zet hem eerst weer aan.');
    if (!x.S.borden[id]) { await x.api('POST', '/borden', { devices: [d.id] }); await x.load(); }
    const keus = { printer: '', stof: 'petg', ams: true, ...x.store.get('printer') };
    const [{ qrcode }, M, B] = await Promise.all([import('./vendor/qr.js'), import('./plaat3d.js'), import('./bambu.js'), document.fonts.load('800 20px "Public Sans"')]), { MAAT } = M;
    // Hoofdletters passen in minder blokjes, dus het plaatje kan kleiner. Voor een webadres maakt het niet uit.
    const code = i => { const q = qrcode(0, 'M'); q.addData(new URL(adres).origin.toUpperCase() + '/', 'Alphanumeric'); q.addData('?b='); q.addData(x.S.borden[i], 'Alphanumeric'); q.make(); const n = q.getModuleCount(); return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, k) => +q.isDark(r, k))); };
    const kopje = a => TYPES[a.type].groep === 'afval' ? 'Vol of kapot?' : 'Is er iets mis?', meer = eigen().filter(a => heeftCode(a.type) && !a.blok && a.id !== d.id).sort((a, c) => a.name.localeCompare(c.name, 'nl', { numeric: true })), qr0 = code(id), n = qr0.length, { b, h, qr, qy, vlak, letter: l } = MAAT;
    P3 = { M, B, id, naam: d.name, qr: qr0, code, kopje, druk: (boven, onder) => drukTekst(boven, onder, MAAT) };
    const teken = (m, s, y) => { let p = ''; for (const [r, rij] of m.entries()) for (let k = 0; k < rij.length; k++) if (rij[k]) { let e = k; while (rij[e + 1]) e++; p += `M${((b - rij.length * s) / 2 + k * s).toFixed(2)} ${(h / 2 - y + (r - m.length / 2) * s).toFixed(2)}h${((e - k + 1) * s).toFixed(2)}v${s.toFixed(3)}H${((b - rij.length * s) / 2 + k * s).toFixed(2)}z`; k = e; } return p; };
    const gat = [MAAT.gatrand, b - MAAT.gatrand].flatMap(cx => [MAAT.gatrand, h - MAAT.gatrand].map(cy => `<circle cx="${cx}" cy="${cy}" r="${MAAT.kop / 2}" fill="#3a423e"/><circle cx="${cx}" cy="${cy}" r="${MAAT.gat / 2}" fill="#8b9690"/>`)).join('');
    const beeld = () => { Object.assign(P3, drukTekst($('#pboven').value.trim(), $('#ponder').value.trim(), MAAT)); $('#pbeeld').innerHTML = `<svg viewBox="0 0 ${b} ${h}" role="img" aria-label="Zo ziet het plaatje eruit"><rect width="${b}" height="${h}" rx="${MAAT.hoek}" fill="#171b19"/><rect x=".5" y=".5" width="${b - 1}" height="${h - 1}" rx="${MAAT.hoek - .5}" fill="none" stroke="#fff" stroke-opacity=".14"/>${gat}<rect x="${(b - vlak) / 2}" y="${h / 2 - qy - vlak / 2}" width="${vlak}" height="${vlak}" rx="${MAAT.vlakhoek}" fill="#fff"/><path fill="#111" shape-rendering="crispEdges" d="${teken(P3.qr, qr / n, qy)}"/><path fill="#fff" d="${teken(P3.boven, l, MAAT.boven[0]) + teken(P3.onder, l, MAAT.onder[0])}"/></svg>`; };
    open(html`${kop('3D-plaatje')}<div class="plaat3"><div id="pbeeld"></div><p><b>${d.name}</b><small>${mm(b / 10)} bij ${mm(h / 10)} cm. De NFC-tag zit straks onzichtbaar achter de QR-code.</small></p></div>
      <form data-form="plaat"><label>Tekst boven<input id="pboven" maxlength="20" value="${kopje(d)}"></label><label>Tekst naast het NFC-logo<input id="ponder" maxlength="20" value="Scan of tik"></label>
      <label>NFC-tag<select name="tag" id="ptag"><option value="25">Rond, 25 mm</option><option value="30">Rond, 30 mm</option></select><small>De tag mag tot 1 mm dik zijn.</small></label>
      <label>Printer<select name="printer" id="pprinter" required><option value="">Kies je printer</option>${Object.entries(B.PRINTERS).map(([k, p]) => html`<option value="${k}" ${k === keus.printer && 'selected'}>Bambu Lab ${p.naam}</option>`)}<option value="stl" ${keus.printer === 'stl' && 'selected'}>Andere printer (alleen de vorm, STL)</option></select></label>
      <div id="pbambu"><label>Materiaal<select name="stof" id="pstof"></select><small>Voor buiten: PETG of ASA. PLA wordt zacht in de zon, neem dat alleen voor een proef.</small></label>
      <label>Kleur wisselen<select name="ams" id="pams"><option value="1">Ik heb een AMS, dat gaat vanzelf</option><option value="" ${!keus.ams && 'selected'}>Geen AMS, ik wissel zelf</option></select></label>
      </div>${meer.length > 0 && html`<details class="samen"><summary>Meer plaatjes op één printplaat<b id="ptel"></b></summary><p class="note">Elk plaatje krijgt de QR-code van zijn eigen asset. Je krijgt één bestand.</p><label id="pmaat">Je printplaat<select name="maat">${Object.entries(B.PLATEN).map(([k, v]) => html`<option value="${k}" ${k === (keus.maat ?? 'gewoon') && 'selected'}>${v.naam}</option>`)}</select></label><button type="button" class="btn quiet small" id="pvul">Vul de plaat</button><div class="samenlijst">${meer.map(a => html`<label><input type="checkbox" value="${a.id}"><span>${a.name}<small>${TYPES[a.type].label}</small></span></label>`)}</div></details>`}
      <button class="btn">${icon('laag', 18)}Download printbestand</button></form><div id="pzo"><h3>Zo print je hem</h3><ol class="stappen" id="pstap"></ol></div>
      <p class="note">Dit plaatje hoort alleen bij deze asset. Maak je later een nieuwe QR-code, dan heb je ook een nieuw plaatje nodig.</p>${x.PRE && html`<p class="note">Voorbeeld: in deze proefversie opent de code nog niets.</p>`}`);
    $('#pboven').oninput = $('#ponder').oninput = beeld; beeld();
    const kies = () => {
      const k = $('#pprinter').value, p = B.PRINTERS[k], oud = $('#pstof').value || keus.stof, ams = !!$('#pams').value; $('#pbambu').hidden = !p; $('#pzo').hidden = !k;
      if (p) put($('#pstof'), html`${Object.entries(B.STOF).filter(([s]) => p[s]).map(([s, n]) => html`<option value="${s}" ${s === oud && 'selected'}>${n}</option>`)}`);
      const vakjes = [...dlg.querySelectorAll('.samenlijst input')], max = p ? B.past(k) : k ? B.past($('#pmaat select')?.value ?? 'gewoon') : 1; if (meer.length) { dlg.querySelector('.samen').hidden = !k; $('#pmaat').hidden = !!p; } let aan = vakjes.filter(v => v.checked); for (const v of aan.slice(max - 1)) v.checked = false; aan = aan.slice(0, max - 1); for (const v of vakjes) v.disabled = !v.checked && aan.length >= max - 1; if ($('#ptel')) $('#ptel').textContent = `${aan.length + 1} van ${max}`; const veel = aan.length > 0;
      const tag = veel ? html`<li>De printer stopt ${p && 'vanzelf '}net voordat de holtes dichtgaan. Leg in <b>elk plaatje</b> een lege <b>NFC-tag</b>, met de voorkant naar boven, en druk op de printer op <b>doorgaan</b>.</li>` : html`<li>De printer stopt ${p && 'vanzelf '}net voordat de holte dichtgaat. Leg de <b>NFC-tag</b> erin, met de voorkant naar boven, en druk op de printer op <b>doorgaan</b>. Koppel en test de tag vooraf in de app.</li>`, vast = html`${veel && html`<li><b>Scan elk plaatje</b> met de app. Je ziet dan van welke asset het is. Koppel daarna bij die asset de NFC-tag, dat werkt gewoon door het plaatje heen.</li>`}<li>Test de QR-code en de tag. Zet hem vast met vier <b>M3-schroeven</b> met een veiligheidskop, of met popnagels.</li>`;
      put($('#pstap'), p ? html`<li>Open het bestand in <b>Bambu Studio</b>, met <b>Bestand > Project openen</b>. Vraagt hij hoe je wilt openen, kies dan openen als project.</li><li>Kijk of de printer, de printplaat en het filament kloppen met wat jij hebt. ${ams ? 'Filament 1 is wit en filament 2 is zwart.' : 'Begin met wit.'}</li><li>Klik op <b>Slice plate</b>. Rechts bij de lagen zie je ${ams ? 'het woord Pause staan' : 'twee keer het woord Pause staan'}. Print hem dan.</li>${tag}<li>${ams ? 'Daarna wisselt de printer zelf naar zwart.' : html`Bij de <b>tweede stop</b> wissel je zelf naar zwart: haal het wit eruit, laad het zwart en druk op doorgaan.`}</li>${vast}`
        : html`<li>Open het bestand in je printprogramma en laat het liggen zoals het ligt. Neem <b>ASA</b> of PETG en lagen van <b>0,2 mm</b>, ook de eerste. Begin met <b>wit</b>.</li><li>Zet zelf een <b>pauze</b> bij de laag op <b>${mm(MAAT.dik - MAAT.voor + LAAG)} mm</b> en een <b>filamentwissel</b> naar zwart bij de laag op <b>${mm(MAAT.dik + LAAG)} mm</b>. In een STL kan dat niet zitten.</li>${tag}${vast}`);
    };
    $('#pprinter').onchange = $('#pams').onchange = kies; if (meer.length) { dlg.querySelector('.samenlijst').onchange = $('#pmaat select').onchange = kies; $('#pvul').onclick = () => { for (const v of dlg.querySelectorAll('.samenlijst input')) v.checked = true; kies(); }; } kies();
  }

  /** Alle plaatjes van een bestelling, verdeeld over printplaten. Elk bestand is één plaat. */
  async function printBestelling(b) {
    const [{ qrcode }, M, B] = await Promise.all([import('./vendor/qr.js'), import('./plaat3d.js'), import('./bambu.js'), document.fonts.load('800 20px "Public Sans"')]), k = { printer: '', stof: 'petg', ams: true, ...x.store.get('printer') }, gehad = new Set(), kopje = s => TYPES[s.soort]?.groep === 'afval' ? 'Vol of kapot?' : 'Is er iets mis?';
    const code = c => { const q = qrcode(0, 'M'); q.addData(new URL(adres).origin.toUpperCase() + '/', 'Alphanumeric'); q.addData('?b='); q.addData(c, 'Alphanumeric'); q.make(); const n = q.getModuleCount(); return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, i) => +q.isDark(r, i))); };
    open(html`${kop(`Printen voor ${b.orgnaam}`)}<form class="bpprint"><div class="two"><label>Printer<select id="bpprinter"><option value="">Kies je printer</option>${Object.entries(B.PRINTERS).map(([i, p]) => html`<option value="${i}" ${i === k.printer && 'selected'}>Bambu Lab ${p.naam}</option>`)}<option value="stl" ${k.printer === 'stl' && 'selected'}>Andere printer (STL)</option></select></label><label>Materiaal<select id="bpstof"></select></label></div>
      <div class="two"><label>Kleur wisselen<select id="bpams"><option value="1">Met een AMS, vanzelf</option><option value="" ${!k.ams && 'selected'}>Ik wissel zelf</option></select></label><label>NFC-tag<select id="bptag"><option value="25">Rond, 25 mm</option><option value="30">Rond, 30 mm</option></select></label></div><label id="bpmaat">Je printplaat<select>${Object.entries(B.PLATEN).map(([i, v]) => html`<option value="${i}" ${i === (k.maat ?? 'gewoon') && 'selected'}>${v.naam}</option>`)}</select></label></form><div id="bpplaten"></div>
      <p class="note">De printer stopt vanzelf voor de NFC-tags. De klant scant elk plaatje met de app en ziet dan bij welke asset het hoort. Je instellingen en de stappen staan ook bij het 3D-plaatje van een eigen asset.</p>`);
    const v = id => $('#' + id).value, platen = () => { const p = v('bpprinter'), per = !p ? 0 : B.past(p === 'stl' ? $('#bpmaat select').value : p); return per ? Array.from({ length: Math.ceil(b.stuks.length / per) }, (_, i) => b.stuks.slice(i * per, (i + 1) * per)) : []; };
    const toon = () => { const p = B.PRINTERS[v('bpprinter')], oud = v('bpstof') || k.stof; $('#bpmaat').hidden = v('bpprinter') !== 'stl'; $('#bpstof').parentElement.hidden = $('#bpams').parentElement.hidden = !p; if (p) put($('#bpstof'), html`${Object.entries(B.STOF).filter(([s]) => p[s]).map(([s, n]) => html`<option value="${s}" ${s === oud && 'selected'}>${n}</option>`)}`);
      put($('#bpplaten'), html`<ul class="bpplaten">${platen().map((l, i) => html`<li class="${gehad.has(i) && 'ja'}"><span><b>Plaat ${i + 1}</b><small>${l.length} ${l.length === 1 ? 'plaatje' : 'plaatjes'}: ${l.slice(0, 3).map(s => s.naam).join(', ')}${l.length > 3 ? '…' : ''}</small></span><button type="button" class="btn small ${gehad.has(i) && 'quiet'}" data-plaat="${i}">${icon(gehad.has(i) ? 'check' : 'down', 17)}Download</button></li>`)}</ul>`); };
    $('.bpprint', dlg).onchange = e => { if (['bpprinter'].includes(e.target.id) || e.target.closest('#bpmaat')) gehad.clear(); toon(); }; toon();
    $('#bpplaten').onclick = async e => { const t = e.target.closest('[data-plaat]'); if (!t) return; t.disabled = true; try {
      const i = +t.dataset.plaat, los = v('bpprinter') === 'stl', keus = { printer: v('bpprinter'), stof: v('bpstof') || 'petg', ams: !!v('bpams'), maat: $('#bpmaat select').value }; x.store.set('printer', keus); const onder = drukTekst('', 'Scan of tik', M.MAAT).onder;
      const lijst = platen()[i].map(s => ({ ...M.plaatje({ qr: code(s.code), boven: drukTekst(kopje(s), '', M.MAAT).boven, onder, tag: +v('bptag') }), naam: s.naam }));
      download(`${b.orgnaam.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'klant'}-plaat-${i + 1}.${los ? 'stl' : '3mf'}`, los ? 'model/stl' : 'model/3mf', los ? M.stl(...B.plekken(keus.maat, lijst.length).flatMap((w, j) => [lijst[j].wit, lijst[j].zwart].map(m => M.schuif(m, w)))) : await B.bambu(lijst, keus)); gehad.add(i); toon();
    } catch (err) { toast(err.message); t.disabled = false; } };
  }

  /* ---------- huisstijl ---------- */
  let logo = null;
  const stijlVak = () => { logo = x.S.org.logo ?? ''; return html`<section class="panel"><h2>Huisstijl</h2><form data-form="stijl"><label>Kleur<span class="kleurvak"><input type="color" name="kleur" value="${x.S.org.kleur ?? KLEUR}"><span>Voor knoppen, stickers en het rapport</span></span></label>
      <div class="fotovak"><label class="btn quiet">${icon('foto', 19)}Logo kiezen<input type="file" id="lfile" accept="image/png,image/jpeg,image/svg+xml,image/webp" hidden></label><img id="limg" alt="Logo" src="${logo || 'icon.svg'}">${html`<button type="button" class="btn quiet small" data-act="logoweg" id="lweg" ${!logo && 'hidden'}>Zonder logo</button>`}</div>
      <small>Een te lichte kleur maken we iets donkerder, zodat de tekst op knoppen leesbaar blijft. De kleuren van meldingen blijven gelijk.</small><button class="btn">Opslaan</button></form></section>`; };
  async function kiesLogo(f) {
    // Een svg heeft geen vaste maat, dus tekenen via een afbeelding.
    const data = await new Promise((ja, nee) => { const r = new FileReader(); r.onload = () => ja(r.result); r.onerror = nee; r.readAsDataURL(f); }), i = new Image(); i.src = data; await i.decode().catch(() => { throw new Error('Dit bestand is geen afbeelding'); });
    const w = i.naturalWidth || 400, h = i.naturalHeight || 160;
    for (let b = 480; b >= 80; b *= .8) { const s = Math.min(b / w, b * .5 / h), c = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) }); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); const uit = c.toDataURL('image/png'); if (uit.length <= LOGO_MAX) { logo = uit; $('#limg').src = uit; $('#lweg').hidden = false; return; } }
    throw new Error('Dit logo is te groot, kies een eenvoudiger bestand');
  }

  /* ---------- pushberichten ---------- */
  const pushVak = () => x.CLOUD && html`<section class="panel" id="pushvak"><h2>Meldingen op dit toestel</h2><p class="note">Even kijken</p></section>`;
  async function toonPush() {
    const el = $('#pushvak'); if (!el) return; const kan = 'PushManager' in window && 'Notification' in window && 'serviceWorker' in navigator, ios = /iPhone|iPad/.test(navigator.userAgent);
    const inhoud = !kan ? html`<p>${ios ? 'Zet BOR-IoT eerst op je beginscherm (via het deelknopje in Safari) en open hem daar.' : 'Deze browser kan geen meldingen ontvangen.'}</p>`
      : !x.S.push ? html`<p>De app kan een bericht op je telefoon zetten als een bewoner iets meldt of een ronde voor je klaarstaat, en elke ochtend wat er vandaag te doen is. Ook als de app dicht is. Dit staat nog uit.</p>${x.can('beheerder') && html`<details><summary>Zo zet je het aan</summary><ol class="steps"><li>Zet je Firebase-project op het <b>Blaze</b>-abonnement (console, linksonder bij Upgrade). Je betaalt naar gebruik en hebt een betaalkaart nodig. Stel meteen een budgetmelding in.</li><li>Typ in Cloud Shell: <code>cd ~/iot-app && git pull && npm run firebase:push</code></li><li>Wacht een kwartier en open dit scherm opnieuw.</li></ol></details>`}`
      : await x.api('GET', '/push').then(p => html`<form data-form="push"><p>${p.aan ? 'Dit toestel krijgt meldingen.' : 'Krijg een bericht als een bewoner iets meldt, een ronde voor je klaarstaat en elke ochtend wat er vandaag te doen is.'}</p><div class="acts"><button class="btn">${p.aan ? 'Opslaan' : 'Zet aan'}</button>${p.aan && html`<button type="button" class="btn quiet" data-act="pushuit">Zet uit</button>`}</div></form>${x.S.me.hoofd && html`<div class="ptest"><h3>Bericht versturen</h3><p class="note">Welke berichten vanzelf uitgaan, kies je bij <a href="#pushberichten">Pushberichten</a>.</p><p id="ptest" role="status">Naar iedereen die meldingen aan heeft staan, bij alle bedrijven.</p><label>Koptekst<input id="pkop" maxlength="40" placeholder="Bijvoorbeeld Onderhoud vanavond" autocomplete="off"></label><label>Je bericht<input id="ptekst" maxlength="150" placeholder="Leeg is een testbericht" autocomplete="off"></label><label class="laagrij"><span>Pas over 10 seconden versturen</span><input type="checkbox" role="switch" id="plater"></label><div class="acts"><button type="button" class="btn" data-act="pushtest" data-v="allen" data-sure>Stuur naar iedereen</button><button type="button" class="btn quiet" data-act="pushtest" data-v="mij" ${!p.aan && 'disabled'}>Alleen naar mij</button></div></div>`}`).catch(e => html`<p>${e.message}</p>`);
    if (el.isConnected) put(el, html`<h2>Meldingen op dit toestel</h2>${inhoud}`);
  }

  /* ---------- maandrapport ---------- */
  function rapportVraag() {
    const m = Array.from({ length: 12 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); return [`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, d.toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' })]; });
    open(html`${kop('Maandrapport')}<form data-form="rapport"><label>Maand<select name="maand">${m.map(([k, l], i) => html`<option value="${k}">${l}${i ? '' : ' (tot nu toe)'}</option>`)}</select></label>
      <label ${!eigen().some(d => d.type === 'bin') && 'hidden'}>Hoe vaak werd elke bak vroeger geleegd?<span class="unit"><input name="vast" type="number" min="0" max="21" step="0.5" value="${x.store.get('rapport').vast ?? ''}" placeholder="0">keer per week</span><small>Hiermee rekent het rapport uit hoeveel legingen je bespaart. Weet je het niet, laat het dan leeg.</small></label>${x.can('zanalyse') && html`<label class="check"><input type="checkbox" name="kosten" value="1" checked><span>Kosten erin zetten</span></label>`}<button class="btn">${icon('down', 18)}Maak pdf</button></form>`);
  }
  /** Het logo als jpeg op wit, want een pdf kan niet elk soort plaatje aan. */
  async function logoJpeg() { if (!x.S.org.logo) return null; try { const i = new Image(); i.src = x.S.org.logo; await i.decode(); const c = Object.assign(document.createElement('canvas'), { width: i.naturalWidth || 400, height: i.naturalHeight || 160 }), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .92); } catch { return null; } }
  async function rapportPdf(maand, vast, kosten) {
    const { S, P } = x, r = await x.api('GET', `/maand?project=${P.id}&maand=${maand}${kosten ? '&kosten=1' : ''}`); if (!gebeurd(r)) throw new Error('In deze maand is er nog niets gedaan');
    const fotos = await maandFotos(r, async id => (await x.api('GET', '/fotos/' + id)).data), b = maandPdf({ r, org: S.org.name, project: P.name, kleur: S.org.kleur ?? KLEUR, logo: await logoJpeg(), fotos, vast, soorten: PROBLEEM });
    download(`bor-iot-${maand}-${P.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`, 'application/pdf', b);
  }
  /** Bij Instellingen: elke maand vanzelf per mail. */
  const rapportVak = () => x.can('beheerder') && !x.PRE && !x.S.org.zonder?.includes('rapport') && html`<section class="panel"><h2>Maandrapport</h2><p>${x.CLOUD ? 'In de eerste dagen van elke maand krijg je per mail een pdf met wat er is gedaan, foto’s voor en na, opgeloste problemen en kosten.' : 'Een pdf met wat er is gedaan, foto’s voor en na, opgeloste problemen en kosten.'}</p><div id="rapvak"></div><div class="acts"><button class="btn quiet" data-act="maandrapport">${icon('down', 18)}Nu een rapport maken</button></div></section>`;
  async function toonRapport() {
    if (!x.CLOUD || !$('#rapvak')) return; const i = await x.api('GET', '/rapportinstel').catch(() => null); if (!i || !$('#rapvak')) return;
    put($('#rapvak'), html`<form data-form="rapinstel"><label class="check"><input type="checkbox" name="aan" ${i.aan && 'checked'}><span>Elke maand mailen naar alle beheerders</span></label><label class="check"><input type="checkbox" name="kosten" ${i.kosten && 'checked'}><span>Kosten erin zetten</span></label><label>Ook sturen naar<textarea name="mee" rows="2" placeholder="Een adres per regel">${i.mee.join('\n')}</textarea><small>Bijvoorbeeld je opdrachtgever. Hooguit 5 adressen.</small></label><button class="btn">Opslaan</button></form>`);
  }

  return {
    printBestelling,
    geplaatst: id => { const d = x.byId(id); if (heeftCode(d.type) && x.can('code')) return stickers(id, true); open(html`${kop(d.name + ' is geplaatst')}<div class="acts"><button class="btn" data-act="add" data-v="${d.type}">${icon('plus', 18)}Nog een ${TYPES[d.type].label.toLowerCase()}</button><button class="btn quiet" data-act="add">Iets anders plaatsen</button></div>`); }, stijlVak, pushVak, toonPush, rapportVak, logoJpeg, naInstellingen() { toonRapport(); const f = $('#lfile'); if (f) f.onchange = e => e.target.files[0] && kiesLogo(e.target.files[0]).catch(err => toast(err.message)); toonPush(); },
    act: {
      ...nfc(x), plaat: e => plaat(e.dataset.id),
      stickers: e => stickers(e?.dataset.id),
      qrnieuw: async e => { const id = e.dataset.id, tag = x.byId(id)?.nfc; await x.api('POST', `/borden/${id}/nieuw`); await x.load(); await stickers(id); toast(tag ? 'Nieuwe code gemaakt. De oude sticker en NFC-tag werken niet meer.' : 'Nieuwe QR-code gemaakt. Druk hem af en vervang de oude sticker.'); x.refresh(); },
      qrblok: async e => { const aan = !!e.dataset.v, id = e.dataset.id; await x.api('POST', `/borden/${id}/blok`, { aan }); toast(aan ? 'QR-code geblokkeerd' : 'QR-code werkt weer'); await x.load(); x.byId(id).blok = aan; await stickers(id); x.refresh(); }, sprint: () => print(), maandrapport: rapportVraag,
      logoweg: () => { logo = ''; $('#limg').src = 'icon.svg'; $('#lweg').hidden = true; }, pushtest: async b => {
        const zeg = t => { const p = $('#ptest'); if (p) p.textContent = t; }, knoppen = d => document.querySelectorAll('[data-act=pushtest]').forEach(k => { k.disabled = d || k.dataset.v === 'mij' && !hier; }), later = $('#plater').checked, allen = b.dataset.v === 'allen', tekst = $('#ptekst').value, kop = $('#pkop').value, hier = !$('[data-v=mij]').disabled; let er = false;
        const hoor = e => { if (/^test/.test(e.data?.push ?? '')) { er = true; zeg('Gelukt: het bericht is aangekomen op dit toestel.'); } }; navigator.serviceWorker.addEventListener('message', hoor); knoppen(true); zeg(later ? 'Het bericht komt over ongeveer 10 seconden. Sluit de app of doe je telefoon op slot.' : 'Versturen…');
        try {
          const { goed, fout } = await x.api('POST', '/push/test', { na: later, allen, tekst, kop }), weg = fout.filter(c => [404, 410].includes(c)).length, stuk = fout.length - weg, extra = `${weg ? ` ${weg} oud toestel dat niet meer bestaat is opgeruimd.` : ''}${stuk ? ` Bij ${stuk} ${stuk === 1 ? 'toestel' : 'toestellen'} weigerde de meldingendienst het (code ${fout.find(c => ![404, 410].includes(c))}).` : ''}`;
          if (!goed) zeg(fout.length ? `Niet verstuurd: geen toestel nam het bericht aan.${extra} Zet meldingen uit en weer aan.` : 'Nog niemand heeft meldingen aanstaan.'); else if (!hier) zeg(`Verstuurd naar ${goed} ${goed === 1 ? 'toestel' : 'toestellen'}.${extra}`);
          else { if (!er) zeg(`Verstuurd naar ${goed} ${goed === 1 ? 'toestel' : 'toestellen'}. Wachten tot het hier aankomt…`); for (let i = 0; i < 30 && !er; i++) await new Promise(r => setTimeout(r, 500)); zeg(`${er ? allen ? `Gelukt: verstuurd naar ${goed} ${goed === 1 ? 'toestel' : 'toestellen'}, en hier aangekomen.` : 'Gelukt: het bericht is aangekomen op dit toestel.' : `Verstuurd naar ${goed} ${goed === 1 ? 'toestel' : 'toestellen'}, maar hier nog niet gezien. Kijk of meldingen voor BOR-IoT aanstaan in je telefoon of computer, en of Niet storen uit is.`}${extra}`); }
        } catch (e) { zeg(e.message); } finally { navigator.serviceWorker.removeEventListener('message', hoor); knoppen(false); }
      }, pushuit: async () => { await x.api('DELETE', '/push'); toast('Meldingen staan uit'); toonPush(); },
    },
    form: {
      plaat: async f => {
        const { M, B, id, naam, qr, boven, onder, code, kopje, druk } = P3, maak = (qr, boven) => M.plaatje({ qr, boven, onder, tag: +f.tag }), los = f.printer === 'stl', erbij = [...dlg.querySelectorAll('.samenlijst input:checked')].map(v => x.byId(v.value)), keus = { printer: f.printer, maat: f.maat, stof: f.stof || 'petg', ams: !!f.ams }; x.store.set('printer', keus);
        const kaal = erbij.filter(d => !x.S.borden[d.id]).map(d => d.id), tekst = $('#pboven').value.trim(), eigenTekst = tekst !== kopje(x.byId(id)); if (kaal.length) { await x.api('POST', '/borden', { devices: kaal }); await x.load(); }
        const lijst = [{ ...maak(qr, boven), naam }, ...erbij.map(d => ({ ...maak(code(d.id), eigenTekst ? boven : druk(kopje(d), '').boven), naam: d.name }))];
        download(`${lijst.length > 1 ? `${lijst.length}-plaatjes` : 'plaatje'}-${naam.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'asset'}.${los ? 'stl' : '3mf'}`, los ? 'model/stl' : 'model/3mf', los ? M.stl(...B.plekken(f.maat ?? 'gewoon', lijst.length).flatMap((w, i) => [lijst[i].wit, lijst[i].zwart].map(m => M.schuif(m, w)))) : await B.bambu(lijst, keus)); toast('Printbestand gemaakt');
      },
      stijl: async f => { await x.api('PUT', '/stijl', { kleur: f.kleur, logo }); Object.assign(x.S.org, { kleur: f.kleur, logo }); kleed(x.S.org); x.schil(); toast('Huisstijl opgeslagen'); },
      push: async f => { await x.api('POST', '/push', { wat: 'alles' }); toast('Meldingen staan aan'); toonPush(); },
      rapinstel: async f => { await x.api('PUT', '/rapportinstel', { aan: !!f.aan, kosten: !!f.kosten, mee: f.mee.split(/[\s,;]+/).filter(Boolean) }); toast('Opgeslagen'); },
      rapport: async f => { x.store.set('rapport', { vast: f.vast }); await rapportPdf(f.maand, +f.vast || 0, !!f.kosten); dlg.close(); toast('Rapport gemaakt'); },
    },
  };
}
