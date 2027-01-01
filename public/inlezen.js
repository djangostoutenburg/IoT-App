// Assets uit een bestand halen: kiezen, nakijken en in één keer op de kaart zetten. Het bestand blijft op dit toestel; alleen adressen gaan naar PDOK, om de plek op te zoeken.
import { GROEPEN, LIJST, TYPES } from './shared/types.js';
import { limiet } from './shared/abonnement.js';
import { beheerNaam } from './shared/kenmerk.js';
import { VELDEN, VELDNAAM, adresKlopt, assets, bereid, dubbel, groepen, namen, spreid } from './shared/inlees.js';
import { fit, makeMap } from './map.js';
import { html, put, $, icon, nl, toast } from './ui.js';

const L = window.L, BRON = 'https://api.pdok.nl/bzk/locatieserver/search/v3_1/free?', MAXMB = 80, SOORTEN = [['Lijsten', 'Excel, CSV, LibreOffice', 'bestand'], ['Kaarten', 'GeoPackage, Shapefile, GeoJSON, KML, GPX, GML', 'map'], ['Tekeningen', 'DXF uit AutoCAD, ook met NLCS-lagen', 'layers'], ['Documenten', 'Pdf en Word: inspecties, werkbonnen, brieven', 'print'], ['Foto’s', 'Met de plek erin, van je telefoon', 'foto']];
const KLEUR = { goed: '#14803a', adres: '#1769d2', dubbel: '#8a958e' }, gevonden = new Map(); // adressen die al zijn opgezocht

export function inlezen(x) {
  const dlg = $('#dialog'); let st = null, map = null, stippen = null, beurt = 0;
  const demo = () => !!x.PRE?.demo, veel = n => `${nl(n)} ${n === 1 ? 'asset' : 'assets'}`, dicht = () => { map?.remove(); map = null; dlg.classList.remove('inlees'); };
  dlg.addEventListener('close', () => { if (!dlg.open && st) { beurt++; dicht(); if (!st.bezig) st = null; } });
  const kop = t => html`<header><h2>${t}</h2><button type="button" class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>`;

  /* ---------- 1. kiezen ---------- */
  function kies(meldingen = []) {
    beurt++; x.sluitKaart(); dicht(); st = { meldingen }; dlg.classList.add('inlees');
    put(dlg, html`${kop('Assets uit een bestand')}
      <label class="inval"><input type="file" multiple id="inbest"><span class="inoog">${icon('bestand', 46)}</span><b>Kies een bestand</b><small class="alleenpc">of sleep het hierheen. Meer tegelijk mag ook.</small></label>
      ${fouten(meldingen)}
      <ul class="insoort">${SOORTEN.map(([n, t, i]) => html`<li>${icon(i, 24)}<b>${n}</b><small>${t}</small></li>`)}</ul>
      <p class="note">Je bestand blijft op dit toestel. Alleen adressen worden opgezocht, bij de adressenkaart van het Kadaster.</p>
      <div class="acts">${demo() ? html`<button type="button" class="btn quiet" data-act="invoorbeeld">${icon('bestand', 18)}Probeer een voorbeeldlijst</button>` : html`<button type="button" class="btn quiet" data-act="inleeg">${icon('print', 18)}Lege lijst om in te vullen</button>`}</div>`);
    if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; const vak = $('.inval', dlg); $('#inbest', dlg).onchange = e => lees([...e.target.files]);
    for (const n of ['dragenter', 'dragover']) vak.addEventListener(n, e => { e.preventDefault(); vak.classList.add('boven'); }); vak.addEventListener('dragleave', () => vak.classList.remove('boven')); vak.addEventListener('drop', e => { e.preventDefault(); vak.classList.remove('boven'); lees([...e.dataTransfer.files]); });
  }
  const fouten = l => l?.length > 0 && html`<div class="inmis" role="alert">${l.slice(0, 5).map(m => html`<p>${icon('let', 18)}<span><b>${m.naam}</b> ${m.tekst}</span></p>`)}${l.length > 5 && html`<p>${icon('let', 18)}<span>En nog ${l.length - 5} andere bestanden</span></p>`}</div>`;

  /* ---------- 2. lezen ---------- */
  async function lees(files) {
    if (!files.length) return; const nr = ++beurt, balk = (t, d) => { if (nr === beurt) { $('#inwat', dlg).textContent = t; $('.inbalk i', dlg).style.width = `${Math.round(d * 100)}%`; } };
    put(dlg, html`${kop('Bestand lezen')}<div class="inlaad" role="status"><span class="inoog">${icon('bestand', 46)}</span><p id="inwat">Even kijken…</p><span class="inbalk"><i></i></span></div>`);
    try {
      const { leesBestanden } = await import('./shared/bestand.js'), groot = files.filter(f => f.size > MAXMB * 1e6), l = [];
      for (const f of files.filter(y => !groot.includes(y)).slice(0, 500)) l.push({ naam: f.name, data: new Uint8Array(await f.arrayBuffer()) });
      const r = await leesBestanden(l, (n, van, naam) => balk(naam, n / (van + 1))); if (nr !== beurt) return; const meldingen = [...r.meldingen, ...groot.map(f => ({ naam: f.name, tekst: `Dit bestand is groter dan ${MAXMB} MB. Haal er een deel uit, bijvoorbeeld één wijk.` }))];
      balk('De gegevens herkennen…', .95); await new Promise(k => setTimeout(k, 30)); toonUit(r.lagen.flatMap(bereid), meldingen, nr);
    } catch (e) { if (nr === beurt) kies([{ naam: files[0].name, tekst: 'Lezen lukte niet. Probeer het opnieuw, of bewaar het bestand als Excel of CSV.' }]); console.warn(e); }
  }
  function toonUit(lagen, meldingen, nr) {
    if (nr !== beurt) return; if (!lagen.length) return kies(meldingen.length ? meldingen : [{ naam: 'Niets gevonden.', tekst: 'Er staan geen plekken of adressen in dit bestand.' }]);
    // Wat geen enkele plek heeft, zoals een voorblad, staat uit zolang er ook lagen zijn die dat wel hebben.
    const P = x.P, plek = l => l.rijen.some(r => r.g) || ['x', 'lat', 'plek', 'adres', 'straat', 'postcode'].some(k => l.veld[k]), goed = lagen.some(plek); st = { lagen: lagen.map(l => ({ ...l, aan: !goed || plek(l) })), meldingen, keuze: {}, eigen: {}, plaats: P.kind === 'gemeente' ? P.name : '', project: P.id, rest: true, deel: 'alles' };
    put(dlg, html`${kop('Klopt dit?')}<div id="inkop"></div>${fouten(meldingen)}<div id="inkaart"></div><p class="inuitleg" id="inuitleg"></p><div id="insoorten"></div><div id="inwaar"></div><div id="inkolom"></div><div id="inlijst"></div><footer class="involg" id="involg"></footer>`);
    dlg.scrollTop = 0; map = makeMap($('#inkaart', dlg), x.S); stippen = L.layerGroup().addTo(map); reken(true); tekenKolommen(); tekenWaar(); zoekAdressen();
  }

  /* ---------- 3. nakijken ---------- */
  const actief = () => st.lagen.filter(l => l.aan);
  function reken(passend) {
    const g = new Map(); for (const l of actief()) for (const y of groepen(l)) { const o = g.get(y.sleutel); if (o) { o.n += y.n; for (const z of y.zoals) if (o.zoals.size < 4) o.zoals.add(z); } else g.set(y.sleutel, { ...y, zoals: new Set(y.zoals) }); }
    st.groepen = [...g.values()].sort((a, b) => !!b.type - !!a.type || b.n - a.n); st.keuze = Object.fromEntries(st.groepen.map(y => [y.sleutel, st.eigen[y.sleutel] ?? y.type ?? '']));
    const l = actief().flatMap(y => assets(y, st.keuze, { plaats: st.plaats, rest: st.rest })), er = (x.S.all ?? x.S.devices).filter(d => !d.config.public);
    for (const a of l) { const p = a.vraag && gevonden.get(a.vraag); if (p) { a.lat = p.lat; a.lng = p.lng; a.bron = 'adres'; a.grof = p.grof; } else if (a.vraag) a.zoekt = p === undefined; }
    const dub = dubbel(l, er); for (const a of l) a.dub = dub.has(a); st.uit = namen(spreid(l), er); teken(passend);
  }
  const klaar = () => st.uit.filter(a => !a.dub && a.lat != null), zonder = () => st.uit.filter(a => !a.dub && a.lat == null), dub = () => st.uit.filter(a => a.dub);
  function teken(passend) {
    const n = klaar(), z = zonder(), d = dub(), adres = n.filter(a => a.bron === 'adres'), over = st.groepen.filter(g => !st.keuze[g.sleutel]);
    put($('#inkop', dlg), html`<p class="ingroot"><b>${nl(n.length)}</b> ${n.length === 1 ? 'asset klaar' : 'assets klaar'} om op de kaart te zetten</p><ul class="intel">${adres.length > 0 && html`<li class="adres">${nl(adres.length)} op adres geplaatst</li>`}${z.length > 0 && html`<li class="mis">${nl(z.length)} zonder plek</li>`}${d.length > 0 && html`<li>${nl(d.length)} staan er al</li>`}${over.length > 0 && html`<li>${nl(over.reduce((s, g) => s + g.n, 0))} overgeslagen</li>`}</ul>`);
    stippen.clearLayers(); const doek = L.canvas({ padding: .3 }), punten = [...n, ...d.filter(a => a.lat != null)]; for (const a of punten.slice(0, 6000)) L.circleMarker([a.lat, a.lng], { renderer: doek, interactive: false, radius: punten.length > 300 ? 4 : 5.5, weight: punten.length > 300 ? 0 : 1.5, color: '#fff', fillOpacity: 1, fillColor: a.dub ? KLEUR.dubbel : a.bron === 'adres' ? KLEUR.adres : KLEUR.goed }).addTo(stippen);
    if (passend && punten.length) fit(map, punten.length > 3000 ? punten.filter((_, i) => i % Math.ceil(punten.length / 3000) === 0) : punten, 26, 18);
    $('#inuitleg', dlg).textContent = adres.length ? 'Blauw staat op het adres uit je bestand. Zet die later op de goede plek, dat kan bij elke asset.' : ''; tekenSoorten(); tekenLijst(); tekenVolg();
  }
  function tekenSoorten() {
    const keus = g => html`<select data-groep="${g.sleutel}" aria-label="Soort voor ${g.naam}"><option value="">Overslaan</option>${Object.entries(GROEPEN).map(([k, n]) => html`<optgroup label="${n}">${Object.entries(TYPES).filter(([, t]) => t.groep === k).map(([s, t]) => html`<option value="${s}" ${st.keuze[g.sleutel] === s && 'selected'}>${t.label}</option>`)}</optgroup>`)}</select>`;
    const rij = g => html`<li class="${!st.keuze[g.sleutel] && 'uit'}"><i>${icon(st.keuze[g.sleutel] || 'overig', 24)}</i><span><b>${g.type ? TYPES[g.type].plural : g.naam}</b><small>${nl(g.n)}${g.zoals.size > 0 && `, zoals ${[...g.zoals].slice(0, 3).join(', ')}`}</small></span>${keus(g)}</li>`, weet = st.groepen.filter(g => g.type), niet = st.groepen.filter(g => !g.type), open = $('#insoorten details', dlg)?.open;
    const lagen = st.lagen.length > 1 && st.lagen.length <= 40 && !st.lagen.every(l => l.soort === 'tekening');
    put($('#insoorten', dlg), html`${lagen && html`<h3>Wat neem je mee?</h3><div class="inlagen">${st.lagen.map((l, i) => html`<label><input type="checkbox" data-laag="${i}" ${l.aan && 'checked'}><span>${l.naam}<small>${nl(l.rijen.length)}</small></span></label>`)}</div>`}
      <h3>Wat is het?</h3>${weet.length > 0 && html`<ul class="ingroep">${weet.map(rij)}</ul>`}${niet.length > 0 && (niet.length <= 3 || !weet.length ? html`<p class="inkies">${icon('let', 18)}Dit herkent de app niet. Kies zelf wat het is, of sla het over.</p><ul class="ingroep">${niet.slice(0, 40).map(rij)}</ul>` : html`<details ${open && 'open'}><summary>${nl(niet.length)} andere ${niet.length === 1 ? 'soort' : 'soorten'} in het bestand, overgeslagen</summary><ul class="ingroep">${niet.slice(0, 100).map(rij)}</ul></details>`)}`);
  }
  function tekenWaar() {
    const vraagt = actief().some(l => !l.veld.plaats && (l.veld.adres || l.veld.straat) && !l.rijen.every(r => r.g)), pr = x.S.projects;
    put($('#inwaar', dlg), (vraagt || pr.length > 1) && html`<div class="two">${vraagt && html`<label>In welke plaats?<input id="inplaats" value="${st.plaats}" maxlength="60" placeholder="Bijvoorbeeld Almere"><small>Er staat geen plaats bij de adressen.</small></label>`}${pr.length > 1 && html`<label>In welk project?<select id="inproject">${pr.map(p => html`<option value="${p.id}" ${p.id === st.project && 'selected'}>${p.name}</option>`)}</select></label>`}</div>`);
  }
  function tekenKolommen() {
    const l = actief().filter(y => y.kolommen.length > 1 && y.soort !== 'tekst').slice(0, 6), vb = (y, k) => y.rijen.find(r => r.v[k])?.v[k] ?? '', open = $('#inkolom details', dlg)?.open;
    put($('#inkolom', dlg), l.length > 0 && html`<details ${open && 'open'}><summary>Wat staat in welke kolom?</summary>${l.map(y => html`<section>${l.length > 1 && html`<h4>${y.naam}</h4>`}<div class="inkol">${Object.keys(VELDEN).filter(k => !y.rijen[0].g || !['lat', 'lng', 'x', 'y', 'plek'].includes(k)).map(k => html`<label class="${y.veld[k] && 'vol'}">${VELDNAAM[k]}<select data-kolom="${k}" data-van="${st.lagen.indexOf(y)}"><option value="">Staat er niet in</option>${y.kolommen.slice(0, 120).map(c => html`<option value="${c}" ${y.veld[k] === c && 'selected'}>${c}</option>`)}</select>${y.veld[k] && html`<small>${String(vb(y, y.veld[k])).slice(0, 40)}</small>`}</label>`)}</div></section>`)}<label class="check"><input type="checkbox" id="inrest" ${st.rest && 'checked'}>Zet wat overblijft in de notitie</label></details>`);
  }
  function tekenLijst() {
    const soorten = { alles: ['Klaar', klaar()], zonder: ['Zonder plek', zonder()], dub: ['Staan er al', dub()] }; if (!soorten[st.deel][1].length) st.deel = 'alles'; const l = soorten[st.deel][1], open = $('#inlijst details', dlg)?.open;
    const waar = a => a.dub ? 'Staat er al' : a.lat == null ? a.zoekt ? 'Zoeken…' : a.vraag ? `Adres niet gevonden: ${a.vraag}` : 'Geen plek in het bestand' : a.bron === 'adres' ? a.grof ? `In de straat: ${a.vraag}` : a.vraag : 'Plek uit het bestand';
    put($('#inlijst', dlg), html`<details ${open && 'open'}><summary>Bekijk de lijst</summary><div class="inchips">${Object.entries(soorten).filter(([, [, y]]) => y.length).map(([k, [n, y]]) => html`<button type="button" data-act="indeel" data-v="${k}" aria-pressed="${k === st.deel}">${n} ${nl(y.length)}</button>`)}</div>
      <ul class="inrijen">${l.slice(0, 60).map(a => html`<li><i>${icon(a.type, 22)}</i><span><b>${a.name}</b><small>${[a.config.merk, a.config.jaar, waar(a)].filter(Boolean).join(', ')}</small></span></li>`)}</ul>${l.length > 60 && html`<p class="note">En nog ${nl(l.length - 60)}.</p>`}
      ${st.deel === 'zonder' && !demo() && html`<div class="acts"><button type="button" class="btn quiet small" data-act="inzonder">Bewaar deze als lijst</button></div>`}</details>`);
  }
  function tekenVolg() {
    const n = klaar().length, max = limiet(x.S.org).devices - (x.S.all ?? x.S.devices).filter(d => !d.config.public).length, teveel = n > max, zoekt = st.zoek && st.zoek.n < st.zoek.van;
    put($('#involg', dlg), html`${zoekt && html`<p role="status">Adressen opzoeken, ${nl(st.zoek.n)} van ${nl(st.zoek.van)}<span class="inbalk"><i style="width:${st.zoek.n / st.zoek.van * 100}%"></i></span></p>`}${st.zoekfout && html`<p class="fout">${st.zoekfout} <button type="button" class="btn quiet small" data-act="inweer">Opnieuw</button></p>`}${teveel && html`<p class="fout">In je abonnement is plek voor nog ${nl(Math.max(0, max))}. Sla een soort over, of vraag een groter abonnement aan.</p>`}
      <div class="acts"><button type="button" class="btn" data-act="inzet" ${(!n || teveel || zoekt) && 'disabled'}>${icon('plus', 19)}Zet ${n === 1 ? '1 asset' : `${nl(n)} assets`} op de kaart</button><button type="button" class="btn quiet" data-act="inlezen">Ander bestand</button></div>`);
  }
  dlg.addEventListener('change', e => {
    if (!st?.lagen || !dlg.classList.contains('inlees')) return; const t = e.target, d = t.dataset;
    if (d.groep !== undefined) { st.eigen[d.groep] = t.value; reken(true); zoekAdressen(); }
    else if (d.laag !== undefined) { st.lagen[d.laag].aan = t.checked; reken(true); tekenKolommen(); tekenWaar(); zoekAdressen(); }
    else if (d.kolom) { const l = st.lagen[d.van]; if (t.value) { for (const k of Object.keys(l.veld)) if (l.veld[k] === t.value) delete l.veld[k]; l.veld[d.kolom] = t.value; } else delete l.veld[d.kolom]; reken(true); tekenKolommen(); tekenWaar(); zoekAdressen(); }
    else if (t.id === 'inplaats') { st.plaats = t.value.trim(); reken(true); zoekAdressen(); } else if (t.id === 'inproject') st.project = Number(t.value); else if (t.id === 'inrest') { st.rest = t.checked; reken(); }
  });

  /* ---------- adressen opzoeken ---------- */
  let zoekbeurt = 0;
  async function zoekAdressen() {
    const nr = beurt, z = ++zoekbeurt, wil = [...new Set(st.uit.filter(a => a.vraag && !gevonden.has(a.vraag)).map(a => a.vraag))]; st.zoekfout = ''; st.zoek = null; if (!wil.length) return tekenVolg();
    if (!navigator.onLine) { st.zoekfout = 'Zonder internet kan de app geen adressen opzoeken.'; return tekenVolg(); } st.zoek = { n: 0, van: wil.length }; tekenVolg(); let i = 0, mis = 0, laatst = Date.now(); const goed = () => nr === beurt && z === zoekbeurt;
    const een = async () => { while (i < wil.length && goed() && mis < 5) { const q = wil[i++]; try { const r = await fetch(BRON + new URLSearchParams({ q, rows: 3, fq: 'type:(adres OR weg OR postcode)', fl: 'type,weergavenaam,gemeentenaam,centroide_ll' })); if (!r.ok) throw Error(r.status); gevonden.set(q, (await r.json()).response.docs.map(d => adresKlopt(q, d)).find(Boolean) ?? null); mis = 0; } catch { mis++; } if (!goed()) return; st.zoek.n++; if (Date.now() - laatst > 400) { laatst = Date.now(); tekenVolg(); } } };
    await Promise.all(Array.from({ length: 6 }, een)); if (!goed()) return; const over = wil.filter(q => !gevonden.has(q)).length; st.zoek = null; if (over) st.zoekfout = `${nl(over)} ${over === 1 ? 'adres' : 'adressen'} opzoeken lukte niet.`; reken(true);
  }

  /* ---------- 4. op de kaart zetten ---------- */
  async function zet() {
    if (st.bezig) return; const l = klaar().map(({ type, name, lat, lng, config }) => ({ type, name, lat, lng, config })), s = st, project = s.project, ids = []; if (!l.length) return; s.bezig = true; beurt++; map?.remove(); map = null; let fout = '';
    put(dlg, html`${kop('Op de kaart zetten')}<div class="inlaad" role="status"><span class="inoog">${icon('pin', 46)}</span><p id="inwat">Even geduld…</p><span class="inbalk"><i></i></span></div>`); const ver = () => { const w = $('#inwat', dlg); if (w) { w.textContent = `${nl(ids.length)} van ${nl(l.length)}`; $('.inbalk i', dlg).style.width = `${ids.length / l.length * 100}%`; } };
    const delen = [[]]; let b = 0; for (const a of l) { const n = JSON.stringify(a).length * 1.2; if (delen.at(-1).length && (delen.at(-1).length >= LIJST || b + n > 45000)) { delen.push([]); b = 0; } delen.at(-1).push(a); b += n; }
    await Promise.all(Array.from({ length: 4 }, async () => { while (delen.length && !fout) { try { const r = await x.api('POST', '/devices/lijst', { project, lijst: delen.shift() }); ids.push(...r.ids); if (r.mis) fout = r.mis; } catch (e) { fout = e.message; } ver(); } }));
    await x.load().catch(() => {}); x.view?.update?.(); s.bezig = false; if (!dlg.open || st !== s) { st = null; return toast(`${veel(ids.length)} toegevoegd${fout ? `. ${fout}` : ''}`); }
    s.ids = ids; s.punten = l; put(dlg, html`${kop(ids.length ? 'Ze staan erop' : 'Dat lukte niet')}<div class="inlaad klaar"><span class="inoog">${icon(ids.length ? 'check' : 'let', 46)}</span><p class="ingroot"><b>${nl(ids.length)}</b> ${ids.length === 1 ? 'asset toegevoegd' : 'assets toegevoegd'}</p>${fout && html`<p class="fout">${nl(l.length - ids.length)} niet: ${fout} Kies hetzelfde bestand nog eens, dan komt alleen de rest erbij.</p>`}${ids.length > 0 && html`<p class="note">Je vindt ze op de kaart en in de planning. QR-stickers druk je af bij de assets zelf.</p>`}</div>
      <div class="acts">${ids.length > 0 && html`<button type="button" class="btn" data-act="inkaart">${icon('map', 19)}Bekijk op de kaart</button>`}<button type="button" class="btn quiet" data-act="inlezen">Nog een bestand</button>${ids.length > 0 && x.can('weg') && !demo() && !x.S.me.hulp && html`<button type="button" class="btn danger" data-act="interug" data-sure>Maak ongedaan</button>`}</div>`); dlg.scrollTop = 0;
  }
  async function terug() {
    const l = [...st.ids], s = st, tot = l.length, delen = []; let n = 0, fout = ''; s.bezig = true; while (l.length) delen.push(l.splice(0, LIJST)); put(dlg, html`${kop('Ongedaan maken')}<div class="inlaad" role="status"><p id="inwat">Even geduld…</p><span class="inbalk"><i></i></span></div>`);
    await Promise.all(Array.from({ length: 4 }, async () => { while (delen.length && !fout) { const ids = delen.shift(); try { await x.api('POST', '/devices/terug', { ids }); n += ids.length; } catch (e) { fout = e.message; } const w = $('#inwat', dlg); if (w) { w.textContent = `${nl(n)} van ${nl(tot)}`; $('.inbalk i', dlg).style.width = `${n / tot * 100}%`; } } }));
    s.bezig = false; await x.load().catch(() => {}); x.view?.update?.(); toast(n === tot ? 'Ongedaan gemaakt' : `${nl(n)} van ${nl(tot)} weggehaald. ${fout}`); if (dlg.open && st === s) kies(); else st = null;
  }
  const KOP = ['Naam', 'Soort', 'Nummer', 'Merk of type', 'Plantjaar of bouwjaar', 'Conditie', 'Straat', 'Huisnummer', 'Postcode', 'Plaats', 'X-coördinaat', 'Y-coördinaat', 'Laatste keer', 'Frequentie', 'Opmerking', 'Soort beheer', 'Kwaliteitsniveau', 'Uitvoerder', 'Bestek'];
  function voorbeeld() {
    const { lat, lng } = x.S.at, r = [['Bank bij de vijver', 'Bank', 'goed'], ['Lindeboom', 'Boom', 'matig'], ['Schommel', 'Speeltoestel', 'goed'], ['Afvalbak ingang', 'Prullenbak', 'goed'], ['Lichtmast', 'Lichtmast', 'slecht'], ['Kolk', 'Straatkolk', 'goed'], ['Fietsnietjes', 'Fietsenrek', 'matig'], ['Bloembak', 'Bloembak', 'goed']].map(([n, s, c], i) => `${n} (voorbeeld);${s};V-${i + 1};${c};${(lat + Math.sin(i * .8) * .0011).toFixed(6)};${(lng + Math.cos(i * .8) * .0018).toFixed(6)}`);
    return new File([['Naam;Soort;Nummer;Conditie;Breedtegraad;Lengtegraad', ...r].join('\n')], 'voorbeeldlijst.csv');
  }
  return { act: {
    inlezen: () => { if (x.P.none) return toast('Maak eerst een project'); kies(); }, invoorbeeld: () => lees([voorbeeld()]), inleeg: () => x.csv('lege-lijst', KOP, []), indeel: e => { st.deel = e.dataset.v; tekenLijst(); }, inweer: zoekAdressen, inzet: zet, interug: terug,
    inzonder: () => x.csv('zonder-plek', KOP, zonder().map(a => [a.name, TYPES[a.type].label, a.config.nummer, a.config.merk, a.config.jaar, a.config.staat, a.vraag, '', '', '', '', '', '', '', a.config.notitie, beheerNaam(a.type, a.config), a.config.niveau, a.config.uitvoerder, a.config.bestek])),
    inkaart: async () => { const l = st.punten, pr = st.project; dlg.close(); x.openProject(pr); await new Promise(r => setTimeout(r, 350)); if (x.map) fit(x.map, l.length > 3000 ? l.filter((_, i) => i % 5 === 0) : l, 60, 18); },
  } };
}
