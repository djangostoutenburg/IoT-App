// Met een getekend gebied veel assets of losse vakken tegelijk veranderen van soort, of verwijderen: teken, kijk na wat erin ligt en kies wat ermee moet gebeuren.
import { LIJST, TYPES } from './shared/types.js';
import { BEHEER, anders, beheerNaam } from './shared/kenmerk.js';
import { niveauKeus, soortKeus } from './kenmerken.js';
import { inRing, rest, verdeel } from './shared/wissen.js';
import { $, html, icon, put, renew, toast } from './ui.js';
import { vormLaag } from './map.js';

const L = window.L, nl = n => n.toLocaleString('nl-NL'), ROOD = '#c8102e', GEEL = '#eb9c00', NAAST = 6; // zoveel wijzigingen gaan er tegelijk naar de opslag

/** dicht(): als het gereedschap sluit. zien(): de assets die nu op de kaart staan. Wat je met de lagen hebt verborgen, blijft dus altijd bewaard. */
export function wisser(map, el, x, zien, dicht = () => {}) {
  const paneel = document.createElement('section'); paneel.className = 'bgt lagen wissen'; paneel.setAttribute('aria-label', 'Kiezen met een gebied'); paneel.hidden = true; el.append(paneel);
  put(paneel, html`<header><h2>Kiezen met een gebied</h2><button type="button" class="iconbtn" data-w="dicht" aria-label="Sluiten">${icon('x', 20)}</button></header><p role="status"></p><div class="lijst"></div><div class="wsoort" hidden></div><div class="acts"></div>`);
  const vlak = map.createPane('wis'); vlak.style.cssText = 'z-index:640;display:none'; map.createPane('wishoek').style.zIndex = 650; const doek = L.canvas({ pane: 'wis', tolerance: x.tel() ? 10 : 4, padding: .2 });
  const rand = L.polygon([], { pane: 'wishoek', interactive: false, color: GEEL, weight: 3, dashArray: '7 7', fillOpacity: .07 }).addTo(map), hoeken = L.layerGroup().addTo(map);
  let aan = false, tekent = null, keuze = new Map(), uit = new Set(), zeker = false, soort = false, bezig = '', weg = false; const nieuw = {}, mag = { pas: x.can('pas'), weg: x.can('beheerder') }; const lagen = new Map(), over = () => [...keuze.values()].filter(o => !uit.has(o.k)), woord = () => x.tel() ? 'Tik' : 'Klik';

  /* ---------- tekenen ---------- */
  function toonHoeken() {
    rand.setLatLngs(tekent ?? []); hoeken.clearLayers();
    tekent?.forEach((p, i) => L.marker(p, { pane: 'wishoek', draggable: true, keyboard: false, icon: L.divIcon({ className: 'pinwrap', html: `<span class="hoek ${i ? '' : 'eerste'}"></span>`, iconSize: [0, 0] }) }).on('drag', e => { const q = e.target.getLatLng(); tekent[i] = [q.lat, q.lng]; rand.setLatLngs(tekent); }).addTo(hoeken));
  }
  function tekenen(ja) { tekent = ja ? [] : null; zeker = soort = false; map.doubleClickZoom[ja ? 'disable' : 'enable'](); el.classList.toggle('tekent', ja); toonHoeken(); toon(); }
  map.getContainer().addEventListener('click', e => {
    if (!tekent || e.target.closest('.leaflet-control')) return; e.stopPropagation(); e.preventDefault(); if (e.target.closest('.leaflet-marker-icon')?.querySelector('.hoek')?.classList.contains('eerste') && tekent.length > 2) return klaar();
    if (e.target.closest('.leaflet-marker-icon')?.querySelector('.hoek') || map.dragging.moved()) return; const p = map.mouseEventToLatLng(e); tekent.push([p.lat, p.lng]); toonHoeken(); toon();
  }, true);
  function klaar() { const l = inRing(tekent, zien()); for (const o of l) { keuze.set(o.k, o); uit.delete(o.k); } tekenen(false); kleur(); if (!l.length) toast('In dit gebied staat niets'); }

  /* ---------- kiezen ---------- */
  const stijl = o => { const nee = uit.has(o.k), K = zeker ? ROOD : GEEL; return s => ({ radius: s ? 9 : 10, weight: s === 'L' ? 8 : 3, color: nee ? '#5d6b63' : s ? K : '#fff', fillColor: nee ? '#aab5ae' : K, fillOpacity: s ? nee ? .15 : .5 : 1 }); };
  function kleur() {
    for (const [k, m] of lagen) if (!keuze.has(k)) { m.remove(); lagen.delete(k); }
    for (const o of keuze.values()) {
      const er = lagen.get(o.k), s = stijl(o); if (er) { er.setStyle(s(o.vorm[0])); continue; }
      const m = o.vorm && vormLaag(o.vorm, s, { renderer: doek }) || L.circleMarker([o.d.lat, o.d.lng], { renderer: doek, bubblingMouseEvents: false, ...s() }); lagen.set(o.k, m.addTo(map).on('click', () => { if (bezig || tekent) return; uit.has(o.k) ? uit.delete(o.k) : uit.add(o.k); zeker = false; kleur(); }));
    }
    toon();
  }
  const aantal = ({ heel, vakken }) => [heel.length && `${nl(heel.length)} ${heel.length === 1 ? 'asset' : 'assets'}`, vakken && `${nl(vakken)} ${vakken === 1 ? 'los vak' : 'losse vakken'}`].filter(Boolean).join(' en ');
  function toon() {
    if (!aan || weg) return; const p = $('p', paneel), l = $('.lijst', paneel), k = $('.acts', paneel), v = verdeel(over()), wat = aantal(v), n = tekent?.length; const ws = $('.wsoort', paneel); l.hidden = !!tekent || !keuze.size || zeker || soort || !!bezig; ws.hidden = !soort || !!bezig;
    const knop = (w, t, c = 'quiet', dicht) => html`<button type="button" class="btn ${c}" data-w="${w}" ${dicht && 'disabled'}>${t}</button>`;
    if (bezig) { p.textContent = bezig; return renew(k, ''); }
    if (tekent) { p.textContent = n < 3 ? `${woord()} op de kaart om de hoeken van het gebied te zetten. ${n ? `Nog ${3 - n}.` : 'Minstens 3.'}` : `${n} hoeken. Zet er meer bij, of versleep een hoek.`; return renew(k, html`${knop('klaar', 'Kies wat erin ligt', '', n < 3)}${n > 0 && knop('terug', 'Hoek terug')}${keuze.size > 0 && knop('stop', 'Stop')}`); }
    if (!keuze.size) { p.textContent = 'Teken een gebied om te kiezen wat je wilt veranderen.'; return renew(k, knop('teken', 'Teken gebied', '')); }
    if (zeker) { p.textContent = `${wat} voorgoed verwijderen? ${v.heel.length ? 'De QR-codes en NFC-tags ervan werken dan niet meer. ' : ''}Dit kan niet terug.`; return renew(k, html`${knop('doen', 'Ja, verwijder', 'danger')}${knop('nee', 'Nee')}`); }
    if (soort) { const t = [...new Set(over().map(o => o.d.type))]; p.textContent = `Wat wil je veranderen bij ${wat}?`; renew(ws, html`${t.map(s => soortKeus(s, nieuw[s]))}${niveauKeus(nieuw.niveau)}${v.heel.some(d => BEHEER[d.type]?.[nieuw[d.type]]?.[2]) && html`<label class="wdagen"><input type="checkbox" name="dagen" ${nieuw.dagen && 'checked'}>Pas ook aan hoe vaak het moet gebeuren</label>`}`); return renew(k, html`${knop('zet', 'Opslaan', '', !wijzigt())}${knop('nee', 'Terug')}`); }
    p.textContent = wat ? `${wat} gekozen. ${woord()} op iets geels om het eruit te laten.` : 'Er is nu niets gekozen.';
    const soorten = [...new Set([...keuze.values()].map(o => o.d.type))]; renew(l, html`${soorten.map(t => { const s = [...keuze.values()].filter(o => o.d.type === t), ja = s.filter(o => !uit.has(o.k)); return html`<label class="laagrij"><i>${icon(t, 20)}</i><span>${TYPES[t].plural}<small>${nl(new Set(ja.map(o => o.d.id)).size)}</small></span><input type="checkbox" role="switch" data-soort="${t}" ${ja.length > 0 && 'checked'}></label>`; })}`);
    renew(k, html`${mag.pas && knop('soort', 'Soort veranderen', '', !wat)}${mag.weg && knop('zeker', 'Verwijderen', 'danger', !wat)}${knop('teken', 'Nog een gebied')}${knop('leeg', 'Wis keuze')}`);
  }

  /* ---------- soort veranderen ---------- */
  const wijzigt = () => nieuw.niveau !== undefined || over().some(o => nieuw[o.d.type] !== undefined);
  async function zet() {
    const werk = verdeel(over()).alles.filter(y => !y.d.config.public).map(y => [y.d, anders(y, { beheer: BEHEER[y.d.type] ? nieuw[y.d.type] : undefined, niveau: nieuw.niveau, dagen: nieuw.dagen })]).filter(y => y[1]), tot = werk.length, namen = [...new Set(werk.map(([d]) => nieuw[d.type] && beheerNaam(d.type, { beheer: nieuw[d.type] })).filter(Boolean))], wat = aantal(verdeel(over())); let n = 0, fout = '';
    const stand = () => { bezig = `Bezig met opslaan… ${nl(n)} van ${nl(tot)}`; toon(); }, rij = werk[Symbol.iterator](); stand();
    await Promise.all(Array.from({ length: NAAST }, async () => { for (const [d, config] of rij) { if (fout) return; try { await x.api('PATCH', '/devices/' + d.id, { config }); n++; stand(); } catch (e) { fout ||= e.message; } } }));
    await x.load().catch(() => {}); bezig = ''; toast(fout ? `${nl(n)} van ${nl(tot)} veranderd. ${fout}` : `${wat} veranderd${namen.length === 1 ? ` in ${namen[0].toLowerCase()}` : ''}`); if (!weg) { if (fout) toon(); else { keuze.clear(); uit.clear(); open(false); } } x.view?.update?.();
  }

  /* ---------- weghalen ---------- */
  async function doen() {
    const { heel, deels } = verdeel(over()), wat = aantal(verdeel(over())), los = d => d.gekoppeld || d.config.public, samen = heel.filter(d => !los(d)).map(d => d.id), werk = []; let n = 0; const tot = heel.length + deels.length;
    // Wat een sensor heeft, gaat een voor een: daar horen metingen bij die ook weg moeten.
    while (samen.length) { const ids = samen.splice(0, LIJST); werk.push([ids.length, () => x.api('POST', '/devices/terug', { ids })]); }
    for (const d of heel.filter(los)) werk.push([1, () => x.api('DELETE', '/devices/' + d.id)]); for (const y of deels) werk.push([1, () => x.api('PATCH', '/devices/' + y.d.id, rest(y))]);
    zeker = false; let fout = ''; const stand = () => { bezig = `Bezig met verwijderen… ${nl(n)} van ${nl(tot)}`; toon(); }; stand();
    for (const [k, f] of werk) { try { await f(); n += k; stand(); } catch (e) { fout = e.message; break; } }
    await x.load().catch(() => {}); bezig = ''; toast(fout ? `${nl(n)} van ${nl(tot)} verwijderd. ${fout}` : `${wat} verwijderd`); if (!weg && !fout) { keuze.clear(); uit.clear(); open(false); } x.view?.update?.();
  }
  function open(ja = !aan) {
    if (ja === aan || bezig) return; aan = ja; paneel.hidden = !ja; vlak.style.display = ja ? '' : 'none'; el.classList.toggle('lagenaan', ja); const b = $('[data-knop=wis]', el); b?.classList.toggle('aan', ja);
    if (ja) return tekenen(true); keuze.clear(); uit.clear(); if (tekent) tekenen(false); kleur(); dicht();
  }
  paneel.onchange = e => {
    const t = e.target.dataset.soort, { name, value, checked } = e.target; if (!t) { if (name === 'dagen') nieuw.dagen = checked; else { const k = name.replace(/^b_/, ''); if (value === '-') delete nieuw[k]; else nieuw[k] = value || null; } toon(); return; }
    for (const o of keuze.values()) if (o.d.type === t) e.target.checked ? uit.delete(o.k) : uit.add(o.k); kleur(); $(`[data-soort="${t}"]`, paneel)?.focus(); };
  const doe = { dicht: () => open(false), klaar, terug: () => { tekent.pop(); toonHoeken(); toon(); }, stop: () => tekenen(false), teken: () => tekenen(true), leeg: () => { keuze.clear(); uit.clear(); kleur(); tekenen(true); }, zeker: () => { zeker = true; kleur(); }, nee: () => { zeker = soort = false; kleur(); }, soort: () => { for (const k of Object.keys(nieuw)) delete nieuw[k]; soort = true; toon(); }, zet, doen };
  paneel.onclick = e => { const w = e.target.closest('[data-w]')?.dataset.w; if (w) doe[w](); }; map.on('unload', () => { weg = true; });
  /** Is er ondertussen iets veranderd, bijvoorbeeld door een collega, dan valt dat uit de keuze. */
  function update() { if (!aan || bezig) return; const nu = new Map(zien().map(d => [d.id, d])); let weggevallen = false; for (const [k, o] of keuze) { const d = nu.get(o.d.id); if (d && (d.config.vorm ?? '') === (o.d.config.vorm ?? '')) o.d = d; else { keuze.delete(k); weggevallen = true; } } if (weggevallen) { zeker = false; kleur(); } }
  return { open, update, aan: () => aan };
}
