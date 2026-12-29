// Assets aanklikken die al in de BGT staan, de open basiskaart van alle gemeentes. Je tikt aan wat je wilt en voegt het los toe, of samen als één asset.
import { TYPES, GROEPEN } from './shared/types.js';
import { BGT, DELEN, VAK, VLAK, bgtIds, adresVan, adressen, objecten } from './shared/bgt.js';
import { samen } from './shared/vorm.js';
import { html, put, renew, $, icon, toast } from './ui.js';
import { vormLaag } from './map.js';

const L = window.L, VANAF = 17, MAX = 100, vakken = new Map(); // al opgehaalde vakken
const st = { aan: false, soort: 'bin', kies: new Map(), bezig: false }; // blijft staan als de kaart tussendoor opnieuw wordt getekend

async function haal(soort, x, y) {
  const uit = new Map();
  await Promise.all(adressen(soort, x, y).map(async (url, deel) => {
    for (let n = 0; url && n < 6; n++) {
      const r = await fetch(url); if (!r.ok) throw new Error('BGT ' + r.status);
      const j = await r.json(); for (const o of objecten(soort, deel, j)) uit.set(o.id, { ...o, soort });
      url = j.links?.find(l => l.rel === 'next')?.href; if (!url?.startsWith('https://api.pdok.nl/')) url = null;
    }
  }));
  return [...uit.values()];
}
const vak = (soort, x, y) => {
  const k = `${soort}/${x}/${y}`; if (!vakken.has(k)) { const p = haal(soort, x, y); vakken.set(k, p); p.catch(() => vakken.delete(k)); if (vakken.size > 200) vakken.delete(vakken.keys().next().value); }
  return vakken.get(k);
};
const gezocht = new Set();
/** Grasvelden, hagen en andere vlakken die eerder als puntje uit de BGT zijn gekozen, krijgen alsnog hun vorm. */
export async function vormenErbij(x) {
  const l = x.S.devices.filter(d => d.config.bgt && !d.config.vorm && VLAK.includes(d.type) && !gezocht.has(d.id)).slice(0, 50); if (!l.length || !navigator.onLine) return;
  l.forEach(d => gezocht.add(d.id)); let n = 0;
  for (const d of l) try {
    for (const [deel, url] of adresVan(d.type, d.config.bgt).entries()) {
      const r = await fetch(url), o = r.ok && objecten(d.type, deel, await r.json()).find(y => y.id === d.config.bgt && y.vorm); if (!o) continue;
      await x.api('PATCH', '/devices/' + d.id, { config: { vorm: o.vorm } }); n++; break;
    }
  } catch { /* de volgende keer weer */ }
  if (n) { await x.load().catch(() => {}); x.view?.update?.(); }
}
const vlakbij = (a, b) => Math.hypot((a.lat - b.lat) * 111e3, (a.lng - b.lng) * 68e3) < 2;

/** Zet het BGT-vak op deze kaart. Geeft { open, update }. */
export function bgt(map, el, x, laatZien = () => {}) {
  const paneel = document.createElement('section'); paneel.className = 'bgt'; paneel.setAttribute('aria-label', 'Assets uit de BGT'); paneel.hidden = true; el.append(paneel);
  const laag = map.createPane('bgt'); laag.style.zIndex = 450; laag.style.display = 'none'; const tekenaar = L.canvas({ pane: 'bgt', tolerance: x.tel() ? 11 : 4, padding: .2 }), stippen = new Map(); let beurt = 0, lijst = [], fout = false, laadt = false, weg = false;
  put(paneel, html`<header><div><h2>Kies uit de BGT</h2><p>De open kaart van alle gemeentes</p></div><button type="button" class="iconbtn" id="bdicht" aria-label="Sluiten">${icon('x', 20)}</button></header>
    <label><span>Wat wil je aanklikken?</span><select id="bsoort">${Object.entries(GROEPEN).map(([g, naam]) => { const l = Object.keys(BGT).filter(k => TYPES[k].groep === g); return l.length > 0 && html`<optgroup label="${naam}">${l.map(k => html`<option value="${k}">${TYPES[k].plural}</option>`)}</optgroup>`; })}</select></label>
    <p id="bstand" role="status"></p><div class="acts" id="bknop"></div>`);
  const stijl = o => { const aan = st.kies.has(o.id), r = map.getZoom() > 18 ? 11 : map.getZoom() > 17 ? 9 : 6.5; return { radius: aan ? r + 3 : r, weight: aan ? 4 : 2, color: aan ? '#0c3d20' : '#fff', fillColor: aan ? '#ffc21a' : '#6d3fd1', fillOpacity: 1 }; };
  const vormStijl = o => s => { const aan = st.kies.has(o.id), lijn = s === 'L'; return { weight: lijn ? aan ? 9 : 6 : aan ? 5 : 2, color: aan ? '#eb9c00' : lijn ? '#6d3fd1' : '#5b2fc0', fillColor: aan ? '#ffc21a' : '#6d3fd1', fillOpacity: aan ? .65 : .3 }; };
  const maak = o => { const s = o.vorm && vormLaag(o.vorm, vormStijl(o), { renderer: tekenaar }); if (s) { s.wissel = () => s.setStyle(vormStijl(o)(o.vorm[0])); o.kader ??= s.getBounds(); return s; } const m = L.circleMarker([o.lat, o.lng], { renderer: tekenaar, bubblingMouseEvents: false, ...stijl(o) }); m.wissel = () => m.setStyle(stijl(o)).setRadius(stijl(o).radius); return m; };
  /** Wat je echt ziet, dus niet wat achter dit vak ligt. */
  const inBeeld = () => { const b = map.getBounds(), k = map.getContainer().getBoundingClientRect(), v = paneel.getBoundingClientRect(); return lijst.filter(o => { const q = o.kader ?? L.latLngBounds([[o.lat, o.lng]]); if (!b.intersects(q)) return false; const p = map.latLngToContainerPoint(q.getNorthWest()), r = map.latLngToContainerPoint(q.getSouthEast()); return !(p.x + k.left > v.left && r.x + k.left < v.right && p.y + k.top > v.top && r.y + k.top < v.bottom); }); };

  function knoppen() {
    if (weg) return; const t = TYPES[st.soort], n = st.kies.size, dichtbij = map.getZoom() >= VANAF, hier = dichtbij ? inBeeld() : [], over = hier.filter(o => !st.kies.has(o.id)).length;
    $('#bstand', paneel).textContent = st.bezig ? 'Bezig met toevoegen…' : !dichtbij ? `Zoom in om de ${t.plural.toLowerCase()} te zien.` : fout ? navigator.onLine ? 'De BGT is nu niet bereikbaar. Probeer het zo opnieuw.' : 'De BGT werkt alleen met internet.'
      : laadt ? 'Laden…' : hier.length ? `${hier.length} in beeld. ${x.tel() ? 'Tik' : 'Klik'} op een ${VLAK.includes(st.soort) ? 'vlak of lijn' : 'puntje'}.` : lijst.toegevoegd ? 'Alles wat hier in de BGT staat, zit al in de app.' : `Geen ${t.plural.toLowerCase()} gevonden in dit gebied. Niet elke gemeente zet deze soort in de BGT.`;
    renew($('#bknop', paneel), !dichtbij ? html`<button type="button" class="btn" data-b="zoom">${icon('search', 18)}Zoom in</button>`
      : fout ? html`<button type="button" class="btn quiet" data-b="weer">Opnieuw</button>`
      : html`${n > 0 && html`<button type="button" class="btn" data-b="toe" ${st.bezig && 'disabled'}>${icon('plus', 18)}Voeg ${n} ${n > 1 ? 'los ' : ''}toe</button>${(n > 1 || bestaand().length > 0) && html`<button type="button" class="btn" data-b="samen" ${st.bezig && 'disabled'}>${icon('koppel', 18)}${n > 1 ? 'Samen als 1' : 'Bij bestaande'}</button>`}<button type="button" class="btn quiet" data-b="niets" ${st.bezig && 'disabled'}>Wis keuze</button>`}${over > 0 && n < MAX && html`<button type="button" class="btn quiet" data-b="alles" ${st.bezig && 'disabled'}>Kies alles in beeld</button>`}`);
  }
  function teken(l) {
    const mijn = x.S.all ?? x.S.devices, ids = new Set(mijn.flatMap(bgtIds)), zelfde = mijn.filter(d => d.type === st.soort && !d.config.bgt);
    lijst = l.filter(o => !ids.has(o.id) && !zelfde.some(d => vlakbij(d, o))); lijst.toegevoegd = l.length > lijst.length;
    for (const id of [...st.kies.keys()]) if (ids.has(id)) st.kies.delete(id);
    const alles = [...new Map([...lijst, ...st.kies.values()].map(o => [o.id, o])).values()], nu = new Set(alles.map(o => o.id)); // wat je van een andere soort koos, blijft ook staan
    for (const [id, m] of stippen) if (!nu.has(id)) { m.remove(); stippen.delete(id); }
    for (const o of alles) { const m = stippen.get(o.id); if (m) m.wissel(); else stippen.set(o.id, maak(o).addTo(map).on('click', () => tik(o))); }
    knoppen();
  }
  let ruw = [];
  async function laad() {
    if (!st.aan || weg) return; const nr = ++beurt; fout = false;
    if (map.getZoom() < VANAF) { laadt = false; ruw = []; return teken([]); }
    const b = map.getBounds(), a = map.project(b.getNorthWest(), VAK).divideBy(256).floor(), c = map.project(b.getSouthEast(), VAK).divideBy(256).floor(), wil = [];
    for (let i = a.x; i <= c.x; i++) for (let j = a.y; j <= c.y; j++) wil.push(vak(st.soort, i, j));
    laadt = true; knoppen();
    try { const l = (await Promise.all(wil)).flat(); if (nr !== beurt || weg) return; laadt = false; ruw = [...new Map(l.map(o => [o.id, o])).values()]; teken(ruw); }
    catch { if (nr !== beurt || weg) return; laadt = false; fout = true; knoppen(); }
  }
  function tik(o) {
    if (st.bezig) return; if (st.kies.has(o.id)) st.kies.delete(o.id); else if (st.kies.size >= MAX) return toast(`Voeg eerst deze ${MAX} toe`); else st.kies.set(o.id, o);
    teken(ruw);
  }
  const nummer = soort => { const label = TYPES[soort].label; return 1 + Math.max(0, ...x.S.devices.filter(d => d.type === soort && d.name.startsWith(label + ' ')).map(d => Number(d.name.slice(label.length + 1))).filter(Number.isInteger)); };
  /** Doet het werk en ververst daarna de kaart, ook als het halverwege misgaat. */
  async function bewaar(f) {
    st.bezig = true; knoppen(); let t; try { t = await f(); } catch (e) { t = e.message; }
    await x.load().catch(() => {}); x.view?.update?.(); st.bezig = false; x.view?.bgt?.update(); toast(t);
  }
  function voegToe() {
    if (st.bezig || !st.kies.size) return; const project = x.P.id, l = [...st.kies.values()], nr = {}, soorten = new Set(l.map(o => o.soort)), t = TYPES[l[0].soort]; let n = 0;
    return bewaar(async () => {
      try { for (const o of l) { nr[o.soort] ??= nummer(o.soort); await x.api('POST', '/devices', { type: o.soort, project, name: `${TYPES[o.soort].label} ${nr[o.soort]++}`, lat: o.lat, lng: o.lng, config: { bgt: o.id, sinds: Date.now(), ...(o.vorm && { vorm: o.vorm }) } }); st.kies.delete(o.id); laatZien({ type: o.soort }); n++; } }
      catch (e) { return `${n} van ${l.length} toegevoegd. ${e.message}`; }
      return `${n} ${soorten.size > 1 ? 'assets' : (n === 1 ? t.label : t.plural).toLowerCase()} toegevoegd`;
    });
  }
  /** Assets waar je dit bij kunt zetten, de dichtstbijzijnde eerst. */
  const bestaand = () => { const o = st.kies.values().next().value; return o ? x.S.devices.filter(d => !d.config.public).map(d => [Math.hypot(d.lat - o.lat, (d.lng - o.lng) * .62), d]).sort((a, b) => a[0] - b[0]).slice(0, 50).map(y => y[1]) : []; };
  /** Alles wat gekozen is wordt één asset, of komt bij een asset die er al is. */
  function koppel() {
    if (st.bezig || !st.kies.size) return; const l = [...st.kies.values()], tel = {}; for (const o of l) tel[o.soort] = (tel[o.soort] ?? 0) + 1;
    const soorten = Object.keys(tel).sort((a, b) => tel[b] - tel[a]), er = bestaand(), los = l.length < 2, dlg = $('#dialog');
    put(dlg, html`<header><h2>${los ? 'Bij een bestaande asset' : 'Samen als 1 asset'}</h2><button class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>
      <form><p>${soorten.map(s => `${tel[s]} ${(tel[s] === 1 ? TYPES[s].label : TYPES[s].plural).toLowerCase()}`).join(' en ')} ${los ? 'komt erbij' : 'worden samen één asset'}, met één naam en één QR-code.</p>
        ${er.length > 0 && html`<label>Waar hoort het bij?<select name="bij">${!los && html`<option value="">Nieuwe asset</option>`}${er.map(d => html`<option value="${d.id}">${d.name}</option>`)}</select></label>`}
        ${!los && html`<div id="bnieuw">${soorten.length > 1 && html`<label>Wat is het samen?<select name="soort">${soorten.map(s => html`<option value="${s}">${TYPES[s].label}</option>`)}</select></label>`}<label>Naam<input name="naam" maxlength="120" required value="${TYPES[soorten[0]].label} ${nummer(soorten[0])}"></label></div>`}
        <div class="acts"><button class="btn">${icon('koppel', 18)}Koppelen</button></div></form>`);
    if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; const f = $('form', dlg), bij = f.elements.bij, soort = f.elements.soort, naam = f.elements.naam; let eigen = false;
    if (naam) naam.oninput = () => { eigen = true; }; if (soort) soort.onchange = () => { if (!eigen) naam.value = `${TYPES[soort.value].label} ${nummer(soort.value)}`; };
    if (bij && naam) bij.onchange = () => { $('#bnieuw', dlg).hidden = !!bij.value; naam.disabled = !!bij.value; };
    f.onsubmit = e => {
      e.preventDefault(); const oud = bij?.value && x.byId(Number(bij.value)), type = soort?.value ?? soorten[0], name = naam?.value.trim(), project = x.P.id; if (!oud && !name) return toast('Vul een naam in');
      const ids = [...new Set([...(oud ? bgtIds(oud) : []), ...l.map(o => o.id)])]; if (ids.length > DELEN) return toast(`Eén asset kan uit ${DELEN} delen bestaan`);
      const vorm = samen(oud ? [{ lat: oud.lat, lng: oud.lng, vorm: oud.config.vorm }, ...l] : l), config = { bgt: ids.join(' '), vorm }; if (!vorm) return toast('Deze vormen zijn te groot om samen te voegen');
      const m = ['lat', 'lng'].map(k => l.reduce((s, o) => s + o[k], 0) / l.length), midden = l.reduce((a, b) => Math.hypot(a.lat - m[0], (a.lng - m[1]) * .62) <= Math.hypot(b.lat - m[0], (b.lng - m[1]) * .62) ? a : b);
      dlg.close(); bewaar(async () => {
        if (oud) await x.api('PATCH', '/devices/' + oud.id, { config }); else await x.api('POST', '/devices', { type, project, name, lat: midden.lat, lng: midden.lng, config: { ...config, sinds: Date.now() } });
        l.forEach(o => st.kies.delete(o.id)); laatZien({ type: oud ? oud.type : type }); return oud ? `Toegevoegd aan ${oud.name}` : `${name} bestaat nu uit ${l.length} delen`;
      });
    };
  }
  function open(aan = !st.aan) {
    st.aan = aan; paneel.hidden = !aan; laag.style.display = aan ? '' : 'none'; // anders vangt dit doek de tikken op de assets eronder el.classList.toggle('bgtaan', aan); if (!aan) { beurt++; st.kies.clear(); ruw = []; teken([]); return; }
    $('#bsoort', paneel).value = st.soort; laad();
  }
  $('#bsoort', paneel).onchange = e => { st.soort = e.target.value; ruw = []; teken([]); laad(); };
  $('#bdicht', paneel).onclick = () => open(false);
  $('#bknop', paneel).onclick = e => {
    const b = e.target.closest('[data-b]')?.dataset.b; if (b === 'zoom') map.setZoom(x.tel() ? 18 : VANAF); if (b === 'weer') laad(); if (b === 'toe') voegToe(); if (b === 'samen') koppel(); if (b === 'niets') { st.kies.clear(); teken(ruw); }
    if (b === 'alles') { for (const o of inBeeld()) if (st.kies.size < MAX) st.kies.set(o.id, o); teken(ruw); if (st.kies.size === MAX) toast(`Je kunt er ${MAX} tegelijk toevoegen`); }
  };
  map.on('moveend', laad); map.on('unload', () => { weg = true; beurt++; if (!st.bezig) { st.aan = false; st.kies.clear(); } else st.plek = [map.getCenter(), map.getZoom()]; });
  /** Na het tekenen van de kaart: verder waar je was als er net assets zijn toegevoegd. */
  const verder = () => { if (!st.aan) return; if (st.plek) { map.setView(...st.plek, { animate: false }); st.plek = null; } open(true); };
  return { open, verder, update: () => st.aan && !weg && teken(ruw), aan: () => st.aan };
}
