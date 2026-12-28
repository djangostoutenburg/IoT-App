// Voor de beheerder: QR-stickers, huisstijl, pushberichten en het maandrapport.
import { KLEUR, LOGO_MAX } from './shared/extra.js';
import { TAKEN, TYPES, isAsset } from './shared/types.js';
import { html, put, raw, $, icon, toast, nl } from './ui.js';
import { kort, pdf } from './pdf.js';

const DAG = 864e5, rgb = k => [1, 3, 5].map(i => parseInt(k.slice(i, i + 2), 16));
const licht = k => { const [r, g, b] = rgb(k).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
/** Donker genoeg voor witte letters, anders zijn knoppen niet te lezen. */
export function leesbaar(k) { while (1.05 / (licht(k) + .05) < 4.6) k = '#' + rgb(k).map(v => Math.floor(v * .94).toString(16).padStart(2, '0')).join(''); return k; }
/** Zet kleur en logo van de organisatie in de app. De kleuren van meldingen veranderen niet mee. */
export function kleed({ kleur, logo }) {
  const r = document.documentElement, eigen = kleur && kleur !== KLEUR, k = eigen ? leesbaar(kleur) : null;
  r.classList.toggle('eigen', !!eigen); for (const v of ['--btn', '--merk']) k ? r.style.setProperty(v, k) : r.style.removeProperty(v); return logo;
}
const download = (naam, soort, data) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: soort })); a.download = naam; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2e4); };
const kop = t => html`<header><h2>${t}</h2><button class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>`;
export function beheer(x) {
  const dlg = $('#dialog'), open = h => { put(dlg, h); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; };
  const eigen = () => x.S.devices.filter(d => !d.config.public);

  /* ---------- QR-stickers ---------- */
  async function stickers(id, nieuw, soort = '') {
    const mijn = eigen().filter(d => isAsset(d.type)), soorten = Object.keys(TYPES).filter(t => mijn.some(d => d.type === t)), l = id ? [x.byId(id)] : mijn.filter(d => !soort || d.type === soort); if (!l.length) throw new Error('Er zijn nog geen assets');
    if (l.some(d => !x.S.borden[d.id])) { await x.api('POST', '/borden', { devices: l.map(d => d.id) }); await x.load(); }
    if (id && l[0].blok) return open(html`${kop('QR-code geblokkeerd')}<div class="qrblok"><span>${icon('lock', 34)}</span><p>De QR-code van <b>${l[0].name}</b> werkt niet meer. Wie hem scant, ziet dat hij geblokkeerd is en kan niets melden. Ook in de app doet hij niets.</p></div>
      ${x.can('beheerder') ? html`<div class="acts"><button class="btn" data-act="qrblok" data-id="${id}" data-v="">Zet weer aan</button><button class="btn quiet" data-act="qrnieuw" data-sure data-id="${id}">Maak nieuwe QR-code</button></div><p class="note">Met een nieuwe QR-code stopt de oude sticker voorgoed. Druk daarna de nieuwe af.</p>` : html`<p class="note">Alleen een beheerder kan hem weer aanzetten.</p>`}`);
    const uit = l.filter(d => d.blok).length, { qrcode } = await import('./vendor/qr.js'), { S } = x;
    const code = d => { const q = qrcode(0, 'M'); q.addData(`${x.PRE ? 'https://bor-iot.web.app' : location.origin}/?b=${S.borden[d.id]}`); q.make(); const n = q.getModuleCount(); let p = ''; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) p += `M${c} ${r}h1v1h-1z`; return raw(`<svg viewBox="-3 -3 ${n + 6} ${n + 6}" shape-rendering="crispEdges" role="img" aria-label="QR-code"><rect x="-3" y="-3" width="${n + 6}" height="${n + 6}" fill="#fff"/><path d="${p}" fill="#000"/></svg>`); };
    open(html`${kop(nieuw ? l[0].name + ' is geplaatst' : id ? 'QR-sticker' : 'QR-stickers')}<p>${id && l[0].type === 'bin' ? 'Plak de sticker op de bak. Een medewerker scant hem in de app bij het legen en tikt aan hoe vol de bak was. Een bewoner scant hem met de camera en meldt anoniem dat de bak vol of kapot is.' : 'Plak de sticker op of bij de asset. Een medewerker scant hem in de app en tikt aan dat het werk gedaan is. Een bewoner scant hem met de camera en meldt anoniem wat er mis is.'}</p>
      ${!id && soorten.length > 1 && html`<label>Voor welke assets?<select id="stsoort"><option value="">Alles (${mijn.length})</option>${soorten.map(t => html`<option value="${t}" ${t === soort && 'selected'}>${TYPES[t].plural} (${mijn.filter(d => d.type === t).length})</option>`)}</select></label>`}
      <div class="acts"><button class="btn ${nieuw && 'quiet'}" data-act="sprint">${icon('print', 18)}Afdrukken</button>${nieuw && html`<button class="btn" data-act="add" data-v="${l[0].type}">${icon('plus', 18)}Nog een ${l[0].type === 'overig' ? 'asset' : l[0].type === 'aed' ? 'AED' : TYPES[l[0].type].label.toLowerCase()}</button><button class="btn quiet" data-act="add">Iets anders plaatsen</button>`}</div>${x.PRE && html`<p class="note">Voorbeeld: in deze proefversie opent de sticker nog niets.</p>`}<p class="note">Gebruik weerbestendig stickervel. Afdrukken gaat het makkelijkst op een computer.</p>
      ${uit > 0 && html`<p class="note">${uit === 1 ? '1 geblokkeerde QR-code staat er niet bij.' : `${uit} geblokkeerde QR-codes staan er niet bij.`}</p>`}<div class="vel">${l.filter(d => !d.blok).map(d => html`<section class="plak" style="--k:${leesbaar(S.org.kleur ?? KLEUR)}">${S.org.logo ? html`<img src="${S.org.logo}" alt="">` : html`<strong>${S.org.name}</strong>`}${code(d)}<b>${TYPES[d.type].groep === 'afval' ? 'Vol of kapot?' : 'Is er iets mis?'}</b><span>Scan en meld het</span><small>${d.name}</small></section>`)}</div>${id && !nieuw && x.can('beheerder') && html`<div class="blokrij"><h3>Beveiliging</h3><p class="note">Deze link is uniek en niet te raden. Is de sticker gekopieerd of wordt hij misbruikt? Maak dan een nieuwe: de oude stopt meteen en voorgoed. Of blokkeer hem tijdelijk.</p><div class="acts"><button class="btn quiet" data-act="qrnieuw" data-sure data-id="${id}">Maak nieuwe QR-code</button><button class="btn danger" data-act="qrblok" data-sure data-id="${id}" data-v="1">Blokkeer QR-code</button></div></div>`}`);
    if ($('#stsoort')) $('#stsoort').onchange = e => stickers(null, false, e.target.value).catch(err => toast(err.message));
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
      : await x.api('GET', '/push').then(p => html`<form data-form="push"><p>${p.aan ? 'Dit toestel krijgt meldingen.' : 'Krijg een bericht als een bewoner iets meldt, een ronde voor je klaarstaat en elke ochtend wat er vandaag te doen is.'}</p><div class="acts"><button class="btn">${p.aan ? 'Opslaan' : 'Zet aan'}</button>${p.aan && html`<button type="button" class="btn quiet" data-act="pushuit">Zet uit</button>`}</div></form>`).catch(e => html`<p>${e.message}</p>`);
    if (el.isConnected) put(el, html`<h2>Meldingen op dit toestel</h2>${inhoud}`);
  }

  /* ---------- maandrapport ---------- */
  function rapportVraag() {
    const m = Array.from({ length: 12 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); return [`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, d.toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' })]; });
    open(html`${kop('Maandrapport')}<form data-form="rapport"><label>Maand<select name="maand">${m.map(([k, l], i) => html`<option value="${k}">${l}${i ? '' : ' (tot nu toe)'}</option>`)}</select></label>
      <label ${!eigen().some(d => d.type === 'bin') && 'hidden'}>Hoe vaak werd elke bak vroeger geleegd?<span class="unit"><input name="vast" type="number" min="0" max="21" step="0.5" value="${x.store.get('rapport').vast ?? ''}" placeholder="0">keer per week</span><small>Hiermee rekent het rapport uit hoeveel legingen je bespaart. Weet je het niet, laat het dan leeg.</small></label><button class="btn">${icon('down', 18)}Maak pdf</button></form>`);
  }
  async function rapportPdf(maand, vast) {
    const { S, P } = x, r = await x.api('GET', `/maand?project=${P.id}&maand=${maand}`), l = r.bakken.filter(b => b.legingen.length), werk = r.werk ?? []; if (!l.length && !werk.length) throw new Error('In deze maand is er nog niets gedaan');
    const naam = new Date(r.van + 5 * DAG).toLocaleDateString('nl-NL', { month: 'long', year: 'numeric', timeZone: 'Europe/Amsterdam' }), dag = t => new Date(t).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', timeZone: 'Europe/Amsterdam' }), k = leesbaar(S.org.kleur ?? KLEUR), grijs = '#52655a';
    const n = l.reduce((s, b) => s + b.legingen.length, 0), van = l.flatMap(b => b.legingen.map(y => y.van)).filter(y => y !== null), over = van.filter(y => y === 100).length, weken = (r.tot - r.van) / 7 / DAG, plan = Math.round(vast * weken * l.length);
    const d = pdf(`Maandrapport ${naam}, ${P.name}`); d.vlak(0, 0, 595, 8, k); let y = 44;
    if (S.org.logo) { const i = new Image(); i.src = S.org.logo; await i.decode(); const c = Object.assign(document.createElement('canvas'), { width: i.naturalWidth, height: i.naturalHeight }), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0); const s = Math.min(130 / c.width, 44 / c.height); d.afbeelding(c.toDataURL('image/jpeg', .92), c.width, c.height).plaats(553 - c.width * s, 28, c.width * s, c.height * s); }
    d.tekst(42, y, S.org.name, { maat: 11, kleur: grijs }).tekst(42, y + 28, 'Maandrapport ' + naam, { maat: 24, vet: true }).tekst(42, y + 48, `${kort(P.name, 11, false, 260)}, ${dag(r.van)} tot en met ${dag(r.tot - 1)}`, { maat: 11, kleur: grijs }); y = 122;
    const beurten = werk.reduce((s, w) => s + w.aantal, 0), vakken = !l.length ? [['Werk gedaan', nl(beurten), 'keer in deze periode'], ['Assets', nl(werk.reduce((s, w) => s + w.assets, 0)), 'waar iets is gedaan'], ['Problemen', nl(r.problemen.eigen + r.problemen.bewoner), 'gemeld'], ['Opgelost', nl(r.problemen.klaar), 'problemen']] : [['Legingen', nl(n), `${l.length} ${l.length === 1 ? 'bak' : 'bakken'} geleegd`], ['Gevuld bij legen', van.length ? nl(van.reduce((a, b) => a + b, 0) / van.length) + '%' : '–', 'gemiddeld'], ['Vol aangetroffen', nl(over), van.length ? `${nl(over / van.length * 100)}% van de legingen` : ''], vast > 0 ? [plan >= n ? 'Minder legingen' : 'Extra legingen', nl(Math.abs(plan - n)), `dan vast ${nl(vast, vast % 1 ? 1 : 0)} keer per week`] : ['Problemen', nl(r.problemen.eigen + r.problemen.bewoner), `${r.problemen.klaar} opgelost`]];
    vakken.forEach(([a, b, c], i) => { const px = 42 + i * 130; d.vlak(px, y, 121, 74, '#f0f4f1').vlak(px, y, 3, 74, k).tekst(px + 13, y + 20, a, { maat: 9.5, kleur: grijs }).tekst(px + 13, y + 45, b, { maat: 20, vet: true }).tekst(px + 13, y + 62, kort(c, 8, false, 104), { maat: 8, kleur: grijs }); }); y += 104;
    if (vast > 0 && l.length) { d.tekst(42, y, `Vast legen zou in deze periode neerkomen op ${nl(plan)} legingen: ${nl(vast, vast % 1 ? 1 : 0)} keer per week, ${l.length} bakken. Het werden er ${nl(n)}.`, { maat: 10 }); y += 18; }
    d.tekst(42, y, `Gemelde problemen: ${r.problemen.eigen} door medewerkers en ${r.problemen.bewoner} door bewoners. Daarvan zijn er ${r.problemen.klaar} opgelost.`, { maat: 10 }); y += 32;
    const kol = [[42, 'Bak'], [282, 'Legingen'], [360, 'Gevuld bij legen'], [434, 'Vult per dag'], [553, 'Keer vol']], tabel = () => { kol.forEach(([px, t], i) => d.tekst(px, y, t, { maat: 8.5, vet: true, kleur: grijs, rechts: i > 0 })); y += 7; d.vlak(42, y, 511, 1, k); y += 15; };
    if (werk.length) {
      d.tekst(42, y, l.length ? 'Ander werk' : 'Werk per soort', { maat: 14, vet: true }); y += 20; [[42, 'Soort'], [282, 'Taak'], [434, 'Assets'], [553, 'Keer gedaan']].forEach(([px, t], i) => d.tekst(px, y, t, { maat: 8.5, vet: true, kleur: grijs, rechts: i > 1 })); y += 7; d.vlak(42, y, 511, 1, k); y += 15;
      for (const w of werk) { if (y > 780) { d.nieuw().vlak(0, 0, 595, 8, k); y = 48; } [[42, TYPES[w.type]?.plural ?? w.type], [282, TAKEN[w.taak]?.[0] ?? w.taak], [434, w.assets], [553, w.aantal]].forEach(([px, t], i) => d.tekst(px, y, t, { maat: 10, rechts: i > 1 })); y += 6; d.vlak(42, y, 511, .5, '#dfe6e1'); y += 14; }
      y += 18; if (y > 700) { d.nieuw().vlak(0, 0, 595, 8, k); y = 48; }
    }
    if (l.length) { d.tekst(42, y, 'Per bak', { maat: 14, vet: true }); y += 20; tabel(); }
    for (const b of [...l].sort((a, c) => c.vol - a.vol || a.name.localeCompare(c.name, 'nl'))) {
      if (y > 780) { d.nieuw().vlak(0, 0, 595, 8, k); y = 48; tabel(); }
      [[42, kort(b.name, 10, false, 178)], [282, b.legingen.length], [360, b.bij === null ? '–' : nl(b.bij) + '%'], [434, b.per_dag === null ? '–' : nl(b.per_dag) + '%'], [553, b.vol]].forEach(([px, t], i) => d.tekst(px, y, t, { maat: 10, rechts: i > 0 })); y += 6; d.vlak(42, y, 511, .5, '#dfe6e1'); y += 14;
    }
    if (y > 775) { d.nieuw(); y = 48; }
    d.tekst(42, y + 10, !l.length ? 'Gebaseerd op wat medewerkers in de app hebben aangetikt.' : 'Gebaseerd op wat medewerkers bij elke leging aantikten: leeg, kwart, half, driekwart of vol. Vult per dag is een schatting.', { maat: 8, kleur: grijs });
    download(`bor-iot-${maand}-${P.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`, 'application/pdf', d.maak());
  }

  return {
    geplaatst: id => stickers(id, true), stijlVak, pushVak, toonPush, naInstellingen() { const f = $('#lfile'); if (f) f.onchange = e => e.target.files[0] && kiesLogo(e.target.files[0]).catch(err => toast(err.message)); toonPush(); },
    act: {
      stickers: e => stickers(e?.dataset.id),
      qrnieuw: async e => { const id = e.dataset.id; await x.api('POST', `/borden/${id}/nieuw`); await x.load(); await stickers(id); toast('Nieuwe QR-code gemaakt. Druk hem af en vervang de oude sticker.'); x.refresh(); },
      qrblok: async e => { const aan = !!e.dataset.v, id = e.dataset.id; await x.api('POST', `/borden/${id}/blok`, { aan }); toast(aan ? 'QR-code geblokkeerd' : 'QR-code werkt weer'); await x.load(); x.byId(id).blok = aan; await stickers(id); x.refresh(); }, sprint: () => print(), maandrapport: rapportVraag,
      logoweg: () => { logo = ''; $('#limg').src = 'icon.svg'; $('#lweg').hidden = true; }, pushuit: async () => { await x.api('DELETE', '/push'); toast('Meldingen staan uit'); toonPush(); },
    },
    form: {
      stijl: async f => { await x.api('PUT', '/stijl', { kleur: f.kleur, logo }); Object.assign(x.S.org, { kleur: f.kleur, logo }); kleed(x.S.org); x.schil(); toast('Huisstijl opgeslagen'); },
      push: async f => { await x.api('POST', '/push', { wat: 'alles' }); toast('Meldingen staan aan'); toonPush(); },
      rapport: async f => { x.store.set('rapport', { vast: f.vast }); await rapportPdf(f.maand, +f.vast || 0); dlg.close(); toast('Rapport gemaakt'); },
    },
  };
}
