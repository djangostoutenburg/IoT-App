// Voor de beheerder: sensorbeheer, QR-stickers, huisstijl, pushberichten en het maandrapport.
import { fmt } from './shared/types.js';
import { BEGIN, OPNIEUW, RITME } from './shared/bord.js';
import { KLEUR, LOGO_MAX } from './shared/extra.js';
import { html, put, raw, renew, $, icon, ago, toast, nl } from './ui.js';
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
const opts = (o, nu) => Object.entries(o).sort((a, b) => a[0] - b[0]).map(([k, l]) => html`<option value="${k}" ${k === String(nu) && 'selected'}>${l}</option>`);
export const meetVelden = c => html`<div class="two"><label>Metingen per keer<input name="samples" type="number" min="3" max="15" value="${c.samples ?? BEGIN.samples}" required><small>De middelste telt. Meer is nauwkeuriger.</small></label><label>Versturen mislukt? Opnieuw na<select name="retry_min">${opts(OPNIEUW, c.retry_min ?? BEGIN.retry_min)}</select></label></div>`;

export function beheer(x) {
  const dlg = $('#dialog'), open = h => { put(dlg, h); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; };
  const eigen = () => x.S.devices.filter(d => !d.config.public);

  /* ---------- sensorbeheer ---------- */
  let H = {}; const duurt = ms => { const d = Math.max(1, Math.round(ms / DAG)); return d < 60 ? `${d} ${d === 1 ? 'dag' : 'dagen'}` : `${Math.round(d / 30.4)} maanden`; };
  const sterkte = d => { const s = d.last.signaal; return s === undefined || s > 31 ? '' : `signaal ${s >= 20 ? 'goed' : s >= 10 ? 'redelijk' : 'zwak'}`; };
  /** Wat er met een sensor moet gebeuren, het dringendste eerst. */
  function oordeel(d) {
    const h = H[d.id]; if (!d.last_seen) return [3, 'new', 'Wacht op eerste meting']; if (d.silent) return [0, 'crit', 'Geen signaal'];
    if (d.last.battery < 15) return [1, 'crit', 'Batterij opladen']; if (h?.leeg && h.leeg < Date.now() + 30 * DAG) return [2, 'warn', 'Batterij binnenkort leeg'];
    if (h?.bereik != null && h.bereik < 80) return [2, 'warn', 'Mist berichten']; if (d.last.signaal < 6) return [2, 'warn', 'Zwak signaal']; return [4, 'ok', 'In orde'];
  }
  function sensoren(el) {
    put(el, html`<div class="tools"><p class="note" id="stel"></p>${x.can('medewerker') && html`<button class="btn quiet" data-act="sritme">${icon('clock', 18)}Meetritme voor alle</button>`}${!x.PRE && html`<button class="btn quiet" data-act="stickers">${icon('qr', 18)}QR-stickers</button>`}</div><ul class="gezond" id="slijst"></ul>
      <p class="note">Bereik: hoeveel van de verwachte berichten er de laatste zeven dagen binnenkwamen.</p>`);
    const update = () => {
      const l = eigen().map(d => ({ d, o: oordeel(d), h: H[d.id] })).sort((a, b) => a.o[0] - b.o[0] || (a.d.last.battery ?? 999) - (b.d.last.battery ?? 999)), mis = l.filter(y => y.o[0] < 3).length;
      $('#stel').textContent = !l.length ? 'Nog geen sensoren' : mis ? `${mis} van ${l.length} ${mis === 1 ? 'vraagt' : 'vragen'} aandacht` : `Alle ${l.length} sensoren in orde`;
      renew($('#slijst'), l.map(({ d, o, h }) => { const a = d.last.battery; return html`<li><button data-act="open" data-id="${d.id}"><span class="gn"><b>${d.name}</b><span class="badge ${o[1]}">${o[2]}</span></span>
        <span class="gv"><small>Batterij</small><b>${fmt('battery', a)}</b><i class="meter"><i style="width:${a ?? 0}%" class="${a < 15 ? 'crit' : a < 30 ? 'warn' : ''}"></i></i><small>${h?.leeg ? 'leeg over ' + duurt(h.leeg - Date.now()) : a === undefined ? '' : 'duur nog niet te schatten'}</small></span>
        <span class="gv"><small>Bereik</small><b>${h?.bereik == null ? '–' : h.bereik + '%'}</b><small>${sterkte(d) || (h?.bereik == null ? 'nog te weinig gemeten' : 'van de berichten')}</small></span>
        <span class="gv"><small>Laatste contact</small><b>${ago(d.last_seen)}</b><small>${d.gezet && d.config.every_h ? d.last_seen > d.gezet ? 'instellingen overgenomen' : 'nieuwe instellingen volgen' : d.config.every_h ? `meet om de ${RITME[d.config.every_h]}` : ''}</small></span></button></li>`; }));
    };
    const haal = () => x.api('GET', '/gezondheid?project=' + x.P.id).then(l => { H = Object.fromEntries(l.map(h => [h.id, h])); if ($('#slijst')) update(); }).catch(e => console.warn('Gezondheid:', e.message));
    update(); haal(); return { update, every: haal };
  }
  function ritmeAlle() {
    const n = eigen().filter(d => d.type === 'bin').length; if (!n) throw new Error('Er zijn nog geen bakken met een sensor');
    open(html`${kop('Meetritme voor alle bakken')}<p>Geldt voor ${n === 1 ? 'je ene bak' : `alle ${n} bakken`} in ${x.P.name}. Elke sensor neemt het over bij zijn volgende bericht, zonder computer.</p>
      <form data-form="allesritme">${x.ritmeFields(eigen().find(d => d.type === 'bin').config)}<fieldset><legend>Meten en versturen</legend>${meetVelden(eigen().find(d => d.type === 'bin').config)}<small>Alleen voor sensoren waar het nieuwste programma uit de app op staat.</small></fieldset><button class="btn">Toepassen</button></form>`);
  }

  /* ---------- QR-stickers ---------- */
  async function stickers(id) {
    const l = id ? [x.byId(id)] : eigen().filter(d => d.type === 'bin'); if (!l.length) throw new Error('Er zijn nog geen bakken');
    if (l.some(d => !x.S.borden[d.id])) { await x.api('POST', '/borden', { devices: l.map(d => d.id) }); await x.load(); }
    const { qrcode } = await import('./vendor/qr.js'), { S } = x;
    const code = d => { const q = qrcode(0, 'M'); q.addData(`${location.origin}/?b=${S.borden[d.id]}`); q.make(); const n = q.getModuleCount(); let p = ''; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) p += `M${c} ${r}h1v1h-1z`; return raw(`<svg viewBox="-3 -3 ${n + 6} ${n + 6}" shape-rendering="crispEdges" role="img" aria-label="QR-code"><rect x="-3" y="-3" width="${n + 6}" height="${n + 6}" fill="#fff"/><path d="${p}" fill="#000"/></svg>`); };
    open(html`${kop(id ? 'QR-sticker' : 'QR-stickers')}<p>Plak de sticker op de bak. Een bewoner meldt ermee dat hij vol of kapot is. Een medewerker scant hem in de app (Meer, Scan een bak) en ziet meteen de juiste bak.</p>
      <div class="acts"><button class="btn" data-act="sprint">${icon('print', 18)}Afdrukken</button></div><p class="note">Gebruik weerbestendig stickervel. Afdrukken gaat het makkelijkst op een computer.</p>
      <div class="vel">${l.map(d => html`<section class="plak" style="--k:${leesbaar(S.org.kleur ?? KLEUR)}">${S.org.logo ? html`<img src="${S.org.logo}" alt="">` : html`<strong>${S.org.name}</strong>`}${code(d)}<b>Vol of kapot?</b><span>Scan en meld het</span><small>${d.name}</small></section>`)}</div>`);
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
      : !x.S.push ? html`<p>De app kan een bericht op je telefoon zetten als een bak vol is, ook als hij dicht is. Dit staat nog uit.</p>${x.can('beheerder') && html`<details><summary>Zo zet je het aan</summary><ol class="steps"><li>Zet je Firebase-project op het <b>Blaze</b>-abonnement (console, linksonder bij Upgrade). Je betaalt naar gebruik en hebt een betaalkaart nodig. Stel meteen een budgetmelding in.</li><li>Typ in Cloud Shell: <code>cd ~/iot-app && git pull && npm run firebase:push</code></li><li>Wacht een kwartier en open dit scherm opnieuw.</li></ol></details>`}`
      : await x.api('GET', '/push').then(p => html`<form data-form="push"><p>${p.aan ? 'Dit toestel krijgt meldingen.' : 'Krijg een bericht als een bak vol is, ook als de app dicht is.'}</p><label>Waarvoor?<select name="wat"><option value="dringend">Alleen als iets dringend is</option><option value="alles" ${p.wat === 'alles' && 'selected'}>Bij elke melding</option></select><small>Een ronde die voor jou is uitgezet en meldingen van bewoners krijg je altijd.</small></label><div class="acts"><button class="btn">${p.aan ? 'Opslaan' : 'Zet aan'}</button>${p.aan && html`<button type="button" class="btn quiet" data-act="pushuit">Zet uit</button>`}</div></form>`).catch(e => html`<p>${e.message}</p>`);
    if (el.isConnected) put(el, html`<h2>Meldingen op dit toestel</h2>${inhoud}`);
  }

  /* ---------- maandrapport ---------- */
  function rapportVraag() {
    const m = Array.from({ length: 12 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); return [`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, d.toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' })]; });
    open(html`${kop('Maandrapport')}<form data-form="rapport"><label>Maand<select name="maand">${m.map(([k, l], i) => html`<option value="${k}">${l}${i ? '' : ' (tot nu toe)'}</option>`)}</select></label>
      <label>Hoe vaak werd elke bak vroeger geleegd?<span class="unit"><input name="vast" type="number" min="0" max="21" step="0.5" value="${x.store.get('rapport').vast ?? ''}" placeholder="0">keer per week</span><small>Hiermee rekent het rapport uit hoeveel legingen je bespaart. Weet je het niet, laat het dan leeg.</small></label><button class="btn">${icon('down', 18)}Maak pdf</button></form>`);
  }
  async function rapportPdf(maand, vast) {
    const { S, P } = x, r = await x.api('GET', `/maand?project=${P.id}&maand=${maand}`), l = r.bakken.filter(b => b.metingen); if (!l.length) throw new Error('In deze maand zijn geen metingen van bakken');
    const naam = new Date(r.van + 5 * DAG).toLocaleDateString('nl-NL', { month: 'long', year: 'numeric', timeZone: 'Europe/Amsterdam' }), dag = t => new Date(t).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', timeZone: 'Europe/Amsterdam' }), k = leesbaar(S.org.kleur ?? KLEUR), grijs = '#52655a';
    const n = l.reduce((s, b) => s + b.legingen.length, 0), van = l.flatMap(b => b.legingen.map(y => y.van)), over = l.reduce((s, b) => s + b.overvol_uur, 0), weken = (r.tot - r.van) / 7 / DAG, plan = Math.round(vast * weken * l.length);
    const d = pdf(`Maandrapport ${naam}, ${P.name}`); d.vlak(0, 0, 595, 8, k); let y = 44;
    if (S.org.logo) { const i = new Image(); i.src = S.org.logo; await i.decode(); const c = Object.assign(document.createElement('canvas'), { width: i.naturalWidth, height: i.naturalHeight }), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0); const s = Math.min(130 / c.width, 44 / c.height); d.afbeelding(c.toDataURL('image/jpeg', .92), c.width, c.height).plaats(553 - c.width * s, 28, c.width * s, c.height * s); }
    d.tekst(42, y, S.org.name, { maat: 11, kleur: grijs }).tekst(42, y + 28, 'Maandrapport ' + naam, { maat: 24, vet: true }).tekst(42, y + 48, `${kort(P.name, 11, false, 260)}, ${dag(r.van)} tot en met ${dag(r.tot - 1)}`, { maat: 11, kleur: grijs }); y = 122;
    const vakken = [['Legingen', nl(n), `${l.length} ${l.length === 1 ? 'bak' : 'bakken'} met metingen`], ['Gevuld bij legen', van.length ? nl(van.reduce((a, b) => a + b, 0) / van.length) + '%' : '–', 'gemiddeld'], ['Overvol geweest', nl(over) + ' uur', `boven ${nl(r.grens)}%, samen`], vast > 0 ? [plan >= n ? 'Minder legingen' : 'Extra legingen', nl(Math.abs(plan - n)), `dan vast ${nl(vast, vast % 1 ? 1 : 0)} keer per week`] : ['Problemen', nl(r.problemen.eigen + r.problemen.bewoner), `${r.problemen.klaar} opgelost`]];
    vakken.forEach(([a, b, c], i) => { const px = 42 + i * 130; d.vlak(px, y, 121, 74, '#f0f4f1').vlak(px, y, 3, 74, k).tekst(px + 13, y + 20, a, { maat: 9.5, kleur: grijs }).tekst(px + 13, y + 45, b, { maat: 20, vet: true }).tekst(px + 13, y + 62, kort(c, 8, false, 104), { maat: 8, kleur: grijs }); }); y += 104;
    if (vast > 0) { d.tekst(42, y, `Vast legen zou in deze periode neerkomen op ${nl(plan)} legingen: ${nl(vast, vast % 1 ? 1 : 0)} keer per week, ${l.length} bakken. Het werden er ${nl(n)}.`, { maat: 10 }); y += 18; }
    d.tekst(42, y, `Gemelde problemen: ${r.problemen.eigen} door medewerkers en ${r.problemen.bewoner} door bewoners. Daarvan zijn er ${r.problemen.klaar} opgelost.`, { maat: 10 }); y += 32;
    const kol = [[42, 'Bak'], [282, 'Legingen'], [360, 'Gevuld bij legen'], [434, 'Vult per dag'], [553, 'Uren overvol']], tabel = () => { kol.forEach(([px, t], i) => d.tekst(px, y, t, { maat: 8.5, vet: true, kleur: grijs, rechts: i > 0 })); y += 7; d.vlak(42, y, 511, 1, k); y += 15; };
    d.tekst(42, y, 'Per bak', { maat: 14, vet: true }); y += 20; tabel();
    for (const b of [...l].sort((a, c) => c.overvol_uur - a.overvol_uur || a.name.localeCompare(c.name, 'nl'))) {
      if (y > 780) { d.nieuw().vlak(0, 0, 595, 8, k); y = 48; tabel(); }
      [[42, kort(b.name, 10, false, 178)], [282, b.legingen.length], [360, b.bij === null ? '–' : nl(b.bij) + '%'], [434, b.per_dag === null ? '–' : nl(b.per_dag) + '%'], [553, nl(b.overvol_uur)]].forEach(([px, t], i) => d.tekst(px, y, t, { maat: 10, rechts: i > 0 })); y += 6; d.vlak(42, y, 511, .5, '#dfe6e1'); y += 14;
    }
    if (y > 775) { d.nieuw(); y = 48; }
    d.tekst(42, y + 10, 'Berekend uit de metingen van de vulgraadsensoren. Een leging is een daling van minstens 20% tussen twee metingen.', { maat: 8, kleur: grijs });
    download(`bor-iot-${maand}-${P.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`, 'application/pdf', d.maak());
  }

  return {
    sensoren, stijlVak, pushVak, toonPush, naInstellingen() { const f = $('#lfile'); if (f) f.onchange = e => e.target.files[0] && kiesLogo(e.target.files[0]).catch(err => toast(err.message)); toonPush(); },
    act: {
      stickers: e => stickers(e?.dataset.id), sprint: () => print(), sritme: ritmeAlle, maandrapport: rapportVraag,
      logoweg: () => { logo = ''; $('#limg').src = 'icon.svg'; $('#lweg').hidden = true; }, pushuit: async () => { await x.api('DELETE', '/push'); toast('Meldingen staan uit'); toonPush(); },
    },
    form: {
      stijl: async f => { await x.api('PUT', '/stijl', { kleur: f.kleur, logo }); Object.assign(x.S.org, { kleur: f.kleur, logo }); kleed(x.S.org); x.schil(); toast('Huisstijl opgeslagen'); },
      push: async f => { await x.api('POST', '/push', { wat: f.wat }); toast('Meldingen staan aan'); toonPush(); },
      rapport: async f => { x.store.set('rapport', { vast: f.vast }); await rapportPdf(f.maand, +f.vast || 0); dlg.close(); toast('Rapport gemaakt'); },
      allesritme: async f => { const c = { ...x.ritmeOf(f), samples: +f.samples, retry_min: +f.retry_min }, l = eigen().filter(d => d.type === 'bin'); let mis = 0; for (const d of l) await x.api('PATCH', '/devices/' + d.id, { config: c }).catch(() => mis++); dlg.close(); toast(mis ? `Bij ${mis} van ${l.length} sensoren lukte het niet` : `Ingesteld voor ${l.length} ${l.length === 1 ? 'sensor' : 'sensoren'}`); x.refresh(); },
    },
  };
}
