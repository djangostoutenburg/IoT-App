// Assets aanklikken die al in de BGT staan, de open basiskaart van alle gemeentes. Je kiest een soort, tikt op de puntjes en voegt ze samen toe.
import { TYPES, GROEPEN } from './shared/types.js';
import { BGT, VAK, VLAK, adresVan, adressen, objecten } from './shared/bgt.js';
import { html, put, renew, $, icon, toast } from './ui.js';
import { vormLaag } from './map.js';

const L = window.L, VANAF = 17, MAX = 100, vakken = new Map(); // al opgehaalde vakken
const st = { aan: false, soort: 'bin', kies: new Map(), bezig: false }; // blijft staan als de kaart tussendoor opnieuw wordt getekend

async function haal(soort, x, y) {
  const uit = new Map();
  await Promise.all(adressen(soort, x, y).map(async (url, deel) => {
    for (let n = 0; url && n < 6; n++) {
      const r = await fetch(url); if (!r.ok) throw new Error('BGT ' + r.status);
      const j = await r.json(); for (const o of objecten(soort, deel, j)) uit.set(o.id, o);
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
export function bgt(map, el, x) {
  const paneel = document.createElement('section'); paneel.className = 'bgt'; paneel.setAttribute('aria-label', 'Assets uit de BGT'); paneel.hidden = true; el.append(paneel);
  const laag = map.createPane('bgt'); laag.style.zIndex = 450; laag.style.display = 'none'; const tekenaar = L.canvas({ pane: 'bgt', tolerance: x.tel() ? 11 : 4, padding: .2 }), stippen = new Map(); let beurt = 0, lijst = [], fout = false, laadt = false, weg = false;
  put(paneel, html`<header><div><h2>Kies uit de BGT</h2><p>De open kaart van alle gemeentes</p></div><button type="button" class="iconbtn" id="bdicht" aria-label="Sluiten">${icon('x', 20)}</button></header>
    <label><span>Wat wil je aanklikken?</span><select id="bsoort">${Object.entries(GROEPEN).map(([g, naam]) => { const l = Object.keys(BGT).filter(k => TYPES[k].groep === g); return l.length > 0 && html`<optgroup label="${naam}">${l.map(k => html`<option value="${k}">${TYPES[k].plural}</option>`)}</optgroup>`; })}</select></label>
    <p id="bstand" role="status"></p><div class="acts" id="bknop"></div>`);
  const stijl = o => { const aan = st.kies.has(o.id), r = map.getZoom() > 18 ? 11 : map.getZoom() > 17 ? 9 : 6.5; return { radius: aan ? r + 3 : r, weight: aan ? 4 : 2, color: aan ? '#0c3d20' : '#fff', fillColor: aan ? '#ffc21a' : '#6d3fd1', fillOpacity: 1 }; };
  const vormStijl = o => { const aan = st.kies.has(o.id), lijn = o.vorm[0] === 'L'; return { weight: lijn ? aan ? 9 : 6 : aan ? 5 : 2, color: aan ? '#eb9c00' : lijn ? '#6d3fd1' : '#5b2fc0', fillColor: aan ? '#ffc21a' : '#6d3fd1', fillOpacity: aan ? .65 : .3 }; };
  const maak = o => { const s = o.vorm && vormLaag(o.vorm, { renderer: tekenaar, ...vormStijl(o) }); if (s) { s.wissel = () => s.setStyle(vormStijl(o)); o.kader ??= s.getBounds(); return s; } const m = L.circleMarker([o.lat, o.lng], { renderer: tekenaar, bubblingMouseEvents: false, ...stijl(o) }); m.wissel = () => m.setStyle(stijl(o)).setRadius(stijl(o).radius); return m; };
  /** Wat je echt ziet, dus niet wat achter dit vak ligt. */
  const inBeeld = () => { const b = map.getBounds(), k = map.getContainer().getBoundingClientRect(), v = paneel.getBoundingClientRect(); return lijst.filter(o => { const q = o.kader ?? L.latLngBounds([[o.lat, o.lng]]); if (!b.intersects(q)) return false; const p = map.latLngToContainerPoint(q.getNorthWest()), r = map.latLngToContainerPoint(q.getSouthEast()); return !(p.x + k.left > v.left && r.x + k.left < v.right && p.y + k.top > v.top && r.y + k.top < v.bottom); }); };

  function knoppen() {
    if (weg) return; const t = TYPES[st.soort], n = st.kies.size, dichtbij = map.getZoom() >= VANAF, hier = dichtbij ? inBeeld() : [], over = hier.filter(o => !st.kies.has(o.id)).length;
    $('#bstand', paneel).textContent = st.bezig ? 'Bezig met toevoegen…' : !dichtbij ? `Zoom in om de ${t.plural.toLowerCase()} te zien.` : fout ? navigator.onLine ? 'De BGT is nu niet bereikbaar. Probeer het zo opnieuw.' : 'De BGT werkt alleen met internet.'
      : laadt ? 'Laden…' : hier.length ? `${hier.length} in beeld. ${x.tel() ? 'Tik' : 'Klik'} op een ${VLAK.includes(st.soort) ? 'vlak of lijn' : 'puntje'}.` : lijst.toegevoegd ? 'Alles wat hier in de BGT staat, zit al in de app.' : `Geen ${t.plural.toLowerCase()} gevonden in dit gebied. Niet elke gemeente zet deze soort in de BGT.`;
    renew($('#bknop', paneel), !dichtbij ? html`<button type="button" class="btn" data-b="zoom">${icon('search', 18)}Zoom in</button>`
      : fout ? html`<button type="button" class="btn quiet" data-b="weer">Opnieuw</button>`
      : html`${n > 0 && html`<button type="button" class="btn" data-b="toe" ${st.bezig && 'disabled'}>${icon('plus', 18)}Voeg ${n} toe</button><button type="button" class="btn quiet" data-b="niets" ${st.bezig && 'disabled'}>Wis keuze</button>`}${over > 0 && n < MAX && html`<button type="button" class="btn quiet" data-b="alles" ${st.bezig && 'disabled'}>Kies alles in beeld</button>`}`);
  }
  function teken(l) {
    const mijn = x.S.all ?? x.S.devices, ids = new Set(mijn.map(d => d.config.bgt).filter(Boolean)), zelfde = mijn.filter(d => d.type === st.soort && !d.config.bgt);
    lijst = l.filter(o => !ids.has(o.id) && !zelfde.some(d => vlakbij(d, o))); lijst.toegevoegd = l.length > lijst.length;
    const nu = new Set(lijst.map(o => o.id)); for (const [id, m] of stippen) if (!nu.has(id)) { m.remove(); stippen.delete(id); }
    for (const id of [...st.kies.keys()]) if (ids.has(id)) st.kies.delete(id);
    for (const o of lijst) { const m = stippen.get(o.id); if (m) m.wissel(); else stippen.set(o.id, maak(o).addTo(map).on('click', () => tik(o))); }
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
  async function voegToe() {
    if (st.bezig || !st.kies.size) return; const soort = st.soort, project = x.P.id, label = TYPES[soort].label, l = [...st.kies.values()]; let n = 0, mis = null;
    let nr = Math.max(0, ...x.S.devices.filter(d => d.type === soort && d.name.startsWith(label + ' ')).map(d => Number(d.name.slice(label.length + 1))).filter(Number.isInteger));
    st.bezig = true; knoppen();
    try { for (const o of l) { await x.api('POST', '/devices', { type: soort, project, name: `${label} ${++nr}`, lat: o.lat, lng: o.lng, config: { bgt: o.id, sinds: Date.now(), ...(o.vorm && { vorm: o.vorm }) } }); st.kies.delete(o.id); n++; } } catch (e) { mis = e; }
    await x.load().catch(() => {}); x.view?.update?.(); st.bezig = false; x.view?.bgt?.update();
    toast(mis ? `${n} van ${l.length} toegevoegd. ${mis.message}` : `${n} ${(n === 1 ? label : TYPES[soort].plural).toLowerCase()} toegevoegd`);
  }
  function open(aan = !st.aan) {
    st.aan = aan; paneel.hidden = !aan; laag.style.display = aan ? '' : 'none'; // anders vangt dit doek de tikken op de assets eronder el.classList.toggle('bgtaan', aan); if (!aan) { beurt++; st.kies.clear(); ruw = []; teken([]); return; }
    $('#bsoort', paneel).value = st.soort; laad();
  }
  $('#bsoort', paneel).onchange = e => { st.soort = e.target.value; st.kies.clear(); ruw = []; teken([]); laad(); };
  $('#bdicht', paneel).onclick = () => open(false);
  $('#bknop', paneel).onclick = e => {
    const b = e.target.closest('[data-b]')?.dataset.b; if (b === 'zoom') map.setZoom(x.tel() ? 18 : VANAF); if (b === 'weer') laad(); if (b === 'toe') voegToe(); if (b === 'niets') { st.kies.clear(); teken(ruw); }
    if (b === 'alles') { for (const o of inBeeld()) if (st.kies.size < MAX) st.kies.set(o.id, o); teken(ruw); if (st.kies.size === MAX) toast(`Je kunt er ${MAX} tegelijk toevoegen`); }
  };
  map.on('moveend', laad); map.on('unload', () => { weg = true; beurt++; if (!st.bezig) { st.aan = false; st.kies.clear(); } else st.plek = [map.getCenter(), map.getZoom()]; });
  /** Na het tekenen van de kaart: verder waar je was als er net assets zijn toegevoegd. */
  const verder = () => { if (!st.aan) return; if (st.plek) { map.setView(...st.plek, { animate: false }); st.plek = null; } open(true); };
  return { open, verder, update: () => st.aan && !weg && teken(ruw), aan: () => st.aan };
}
