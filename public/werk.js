// Voor de mensen buiten: problemen met foto, planning, uitgezette rondes en het scannen van een asset.
import { PROBLEEM, FOTO_MAX, leesBord, problemenVan, voortgang } from './shared/extra.js';
import { TAKEN, TYPES, heeftCode } from './shared/types.js';
import { rechtenVan } from './shared/rechten.js';
import { maaibaar } from './shared/maaien.js';
import { gedaan } from './shared/beurt.js';
import { VOL } from './shared/schatting.js';
import { nlTijd } from './shared/toets.js';
import { html, put, renew, $, icon, ago, bak as tekenBak, herkomst, stand, cijfer, taak, toast, nl } from './ui.js';
import { makeMap, pickPoint } from './map.js';
import { kanNfc, luister, uitleg } from './nfc.js';

const DAG = 864e5, L = window.L;
/** Verkleint een foto tot wat in de database past. */
async function klein(bestand) {
  const b = await createImageBitmap(bestand).catch(() => { throw new Error('Deze foto kan niet geopend worden'); });
  for (let max = 1280, kwal = .72; ; max *= .8, kwal -= .05) {
    const s = Math.min(1, max / Math.max(b.width, b.height)), c = Object.assign(document.createElement('canvas'), { width: Math.round(b.width * s), height: Math.round(b.height * s) });
    c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); const uit = c.toDataURL('image/jpeg', kwal);
    if (uit.length <= FOTO_MAX || max < 500) return uit;
  }
}
const kop = t => html`<header><h2>${t}</h2><button class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>`;

/** x geeft toegang tot de toestand en functies van app.js. */
export function werk(x) {
  const dlg = $('#dialog'), hier = l => (l ?? []).filter(p => p.project === x.P.id); let N = null, camera = null, antwoord = null;
  const los = v => { const k = antwoord; antwoord = null; k?.(v); }, open = h => { los(); stopCamera(); put(dlg, h); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; };
  dlg.addEventListener('close', () => { N?.map?.remove(); N = null; if (!dlg.open || !$('#svid')) stopCamera(); los(); });

  /* ---------- geleegd ---------- */
  const VRAAG = { leeg: ['Hoe vol was de bak toen je hem leegde?', 'Daarna staat de bak weer op leeg. Een schatting is genoeg.'], kijk: ['Hoe vol is de bak nu?', 'De app zet de bak op deze stand en rekent vanaf hier verder.'] };
  let wijze = 'leeg';
  const zetWijze = w => { wijze = w; dlg.querySelectorAll('[data-act=volwijze]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === w)); $('#vvraag').textContent = VRAAG[w][0]; $('#vuitleg').textContent = VRAAG[w][1]; $('#vweet').hidden = w === 'kijk'; };
  /** Bovenaan na het scannen: hoe staat de asset ervoor en wat is er al over gemeld. */
  const standVan = d => html`<div class="sstand"><div class="tstand ${d.status}">${d.type === 'bin' ? tekenBak(d.value, d.status, 'klein') : icon(d.type, 28)}${stand(d) && html`<span><strong class="${d.beurt && 'woord'}">${cijfer(d, true)}</strong></span>`}</div><p>${TYPES[d.type].label}<small>${herkomst(d)}</small></p></div>
    ${(x.S.problemen ?? []).filter(p => p.device === d.id).map(p => html`<div class="smeld">${icon(p.bewoner ? 'mensen' : 'let', 20)}<span><b>${PROBLEEM[p.soort]}</b><small>${p.tekst ? p.tekst + '. ' : ''}${p.bewoner ? 'Bewoner' : p.by}, ${ago(p.ts)}</small></span><button class="btn quiet small" data-act="pklaar" data-id="${p.id}">Opgelost</button></div>`)}`;
  /** Alles wat een medewerker verder kan na het scannen in de app. */
  const meerVan = d => html`<div class="smeer">${[['pnieuw', 'let', 'Probleem'], ['navigeer', maaibaar(d) ? d.type : 'nav', maaibaar(d) ? 'Maaien' : 'Route'], ['opkaart', 'map', 'Kaart'], ['bekijk', 'chart', 'Gegevens'], ['aanpassen', 'gear', 'Aanpassen'], ['stickers', 'qr', 'Sticker'], ['nfc', 'nfc', 'NFC-tag']].filter(([a]) => (heeftCode(d.type) || !['stickers', 'nfc'].includes(a)) && x.can({ pnieuw: 'meld', aanpassen: 'pas', stickers: 'code', nfc: 'code' }[a] ?? 'kijker')).map(([a, i, l]) => html`<button data-act="${a}" data-id="${d.id}">${icon(i, 22)}${l}</button>`)}</div>`;
  dlg.addEventListener('click', e => { if (e.target.closest('.smeer [data-act=navigeer],.smeer [data-act=opkaart]')) dlg.close(); });
  /** Vraagt hoe vol de bak is of was. Geeft { vol, kijk }: vol is 0 tot 100 of null voor 'weet ik niet', kijk betekent niet geleegd. Undefined als iemand het venster sluit. */
  function vraag(id, { gescand, kijk, rijdt } = {}) {
    const d = x.byId(id);
    open(html`${kop(d.name)}<div class="hoevol">${gescand && standVan(d)}
      ${!rijdt && html`<div class="seg"><button data-act="volwijze" data-v="leeg">Geleegd</button><button data-act="volwijze" data-v="kijk">Niet geleegd</button></div>`}<h3 id="vvraag"></h3>
      <div class="volkeus">${Object.entries(VOL).map(([k, l]) => html`<button data-act="vol" data-v="${k}">${tekenBak(+k, k === '100' ? 'crit' : k === '75' ? 'warn' : 'ok')}<b>${l}</b></button>`)}</div>
      <p class="note" id="vuitleg"></p>
      <div class="acts"><button class="btn quiet" id="vweet" data-act="vol" data-v="">Geleegd, weet ik niet meer</button></div>${gescand && meerVan(d)}</div>`);
    zetWijze(kijk ? 'kijk' : 'leeg'); return new Promise(klaar => { antwoord = klaar; });
  }
  /** Een boom, bank of speeltoestel: is het werk gedaan? Geeft true, of undefined als iemand het venster sluit. */
  function vraagKlaar(d) {
    open(html`${kop(d.name)}<div class="klaarvraag">${standVan(d)}<h3>${TAKEN[d.beurt?.taak]?.[2] ?? 'Ben je langs geweest?'}</h3>
      <div class="acts"><button class="btn" data-act="klaarja">${icon('check', 20)}${gedaan(d) ?? 'Bezocht'}</button></div>${meerVan(d)}</div>`);
    return new Promise(klaar => { antwoord = klaar; });
  }
  /** Na het scannen meteen de vraag; wie alleen wil kijken, kiest bekijken. */
  async function gescand(id) { if (!x.can('werk')) { dlg.close(); location.hash = 'apparaat-' + id; return; } const d = x.byId(id); if (d.type !== 'bin') { if (await vraagKlaar(d)) await x.visit({ dataset: { id } }); return; } const r = await vraag(id, { gescand: true }); if (r) await x.visit({ dataset: { id }, ...r }); }

  /* ---------- problemen ---------- */
  const naamVan = p => x.byId(p.device)?.name ?? 'Plek op de kaart';
  const regel = (p, klaar) => html`<li class="prob"><i class="${p.bewoner ? 'vanbew' : ''}">${icon(p.bewoner ? 'mensen' : 'let', 21)}</i><div><b>${PROBLEEM[p.soort]}</b><span>${naamVan(p)}</span>${p.tekst && html`<p>${p.tekst}</p>`}
      <small>${klaar ? `Opgelost door ${p.klaar_by}, ${ago(p.klaar_ts)}` : `${p.bewoner ? 'Gemeld door een bewoner' : 'Gemeld door ' + p.by}, ${ago(p.ts)}`}</small>
      <div class="acts">${p.foto && html`<button class="btn quiet small" data-act="pfoto" data-id="${p.id}">${icon('foto', 17)}Foto</button>`}${!klaar && html`<button class="btn quiet small" data-act="pkaart" data-id="${p.id}">${icon('map', 17)}Kaart</button>`}${!klaar && x.can('meld') && html`<button class="btn small" data-act="pklaar" data-id="${p.id}">${icon('check', 17)}Opgelost</button>`}${klaar && x.can('weg') && html`<button class="btn quiet small" data-act="pweg" data-sure data-id="${p.id}" data-v="${p.bewoner ? 'b' : ''}">Verwijder</button>`}</div></div></li>`;
  function problemen(el) {
    put(el, html`<div class="tools"><p class="note" id="ptel"></p>${x.can('meld') && html`<button class="btn" data-act="pnieuw">${icon('plus', 18)}Probleem melden</button>`}</div>
      <div class="duo"><section class="panel"><h2>Open</h2><ul class="probs" id="popen"></ul></section><section class="panel"><h2>Opgelost</h2><ul class="probs" id="pklaar"></ul></section></div>`);
    let was;
    const oud = () => x.api('GET', '/problemen/klaar').then(l => { l = hier(l); if ($('#pklaar')) renew($('#pklaar'), l.length ? l.map(p => regel(p, true)) : html`<li class="empty">Nog niets opgelost.</li>`); }).catch(e => $('#pklaar') && put($('#pklaar'), html`<li class="empty">${e.message}</li>`));
    const update = () => {
      const l = hier(x.S.problemen), b = l.filter(p => p.bewoner).length;
      $('#ptel').textContent = l.length ? `${l.length} open${b ? `, waarvan ${b} van bewoners` : ''}` : 'Geen open problemen';
      renew($('#popen'), l.length ? l.map(p => regel(p)) : html`<li class="empty">Iets kapot, gevaarlijk of vies? Meld het hier met een foto. Meldingen van bewoners via de QR-sticker komen hier ook.</li>`);
      if (was !== l.map(p => p.id).join()) { was = l.map(p => p.id).join(); oud(); }
    };
    update(); return { update, oud };
  }
  const soorten = type => problemenVan(type).map(k => html`<label><input type="radio" name="soort" value="${k}" required><span>${PROBLEEM[k]}</span></label>`);
  function meld(id) {
    const d = id && x.byId(id); N = { device: d?.id, foto: '', at: d ? null : { ...x.S.at } };
    open(html`${kop('Probleem melden')}<form data-form="probleem">
      <fieldset class="keus"><legend>Wat is er aan de hand?</legend><div id="psoort">${soorten(d?.type)}</div></fieldset>
      ${d ? html`<p class="note">${icon('pin', 17)} ${d.name}</p>` : html`<label>Waar?<select name="device"><option value="">Kies de plek op de kaart</option>${[...x.S.devices].filter(y => !y.config.public).sort((a, b) => a.name.localeCompare(b.name, 'nl')).map(y => html`<option value="${y.id}">${y.name}</option>`)}</select></label><div id="pmap" class="kleinkaart"></div>`}
      <label>Toelichting<textarea name="tekst" rows="3" maxlength="300" placeholder="Bijvoorbeeld: schroef steekt uit"></textarea></label>
      <div class="fotovak"><label class="btn quiet">${icon('foto', 19)}<span id="ptxt">Foto toevoegen</span><input type="file" accept="image/*" id="pfile" hidden></label><img id="pimg" alt="Gekozen foto" hidden></div>
      <button class="btn">Melden</button></form>`);
    $('#pfile').onchange = async e => {
      const f = e.target.files[0]; if (!f || !N) return; $('#ptxt').textContent = 'Foto wordt verkleind';
      try { const v = await klein(f); if (!N) return; N.foto = v; Object.assign($('#pimg'), { src: v, hidden: false }); $('#ptxt').textContent = 'Andere foto'; } catch (err) { toast(err.message); if ($('#ptxt')) $('#ptxt').textContent = 'Foto toevoegen'; }
    };
    if (d) return;
    N.map = makeMap($('#pmap'), x.S); N.map.setView([N.at.lat, N.at.lng], 15); const zet = pickPoint(N.map, N.at, p => { Object.assign(N.at, p); });
    navigator.geolocation?.getCurrentPosition(g => { const p = { lat: g.coords.latitude, lng: g.coords.longitude }; if (N?.map) { Object.assign(N.at, p); zet(p); N.map.setView(p, 17); } }, () => {}, { maximumAge: 6e4, timeout: 8000 });
    $('[name=device]', dlg).onchange = e => { $('#pmap').hidden = !!e.target.value; put($('#psoort'), soorten(x.byId(e.target.value)?.type)); };
  }
  /** Open problemen als driehoekje op de kaart. */
  function opKaart(map) {
    let laag = null, was;
    return () => {
      const l = hier(x.S.problemen).filter(p => p.lat != null), k = JSON.stringify(l.map(p => [p.id, p.lat, p.lng])); if (k === was) return; was = k;
      laag?.remove(); laag = L.layerGroup(l.map(p => L.marker([p.lat, p.lng], { zIndexOffset: 500, title: `${PROBLEEM[p.soort]}, ${naamVan(p)}`, icon: L.divIcon({ className: 'pinwrap', iconSize: [0, 0], html: String(html`<span class="ppin ${p.device && 'bij'}">${icon('let', 17)}</span>`) }) }).on('click', () => { location.hash = 'problemen'; }))).addTo(map);
    };
  }

  /* ---------- planning ---------- */
  const datum = t => nlTijd(t).datum, dagnaam = t => new Date(t).toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'Europe/Amsterdam' });
  const namen = l => l.slice(0, 12).map(d => d.name).join(', ') + (l.length > 12 ? ` en ${l.length - 12} meer` : '');
  function planning(el) {
    const update = () => {
      const grens = x.S.rules.find(r => r.type === 'bin' && r.metric === 'fill' && r.severity === 'crit')?.value ?? 85, bak = x.S.devices.filter(d => !d.config.public && (d.type === 'bin' || d.beurt?.dagen)), iets = x.S.devices.some(d => !d.config.public);
      const nu = bak.filter(d => d.beurt ? d.status === 'crit' : d.value >= grens), rest = bak.filter(d => !nu.includes(d) && d.eta), zonder = bak.filter(d => !nu.includes(d) && !d.eta);
      const dagen = Array.from({ length: 7 }, (_, i) => { const t = Date.now() + i * DAG; return { t, l: rest.filter(d => datum(Math.max(d.eta, Date.now())) === datum(t)).sort((a, b) => a.eta - b.eta) }; }), later = rest.filter(d => !dagen.some(y => y.l.includes(d)));
      let mee = [...nu]; const rij = (d, r) => html`<li><button class="link" data-act="open" data-id="${d.id}">${icon(d.type, 19)}<span><b>${d.name}</b><small>${r}</small></span></button><strong class="${d.beurt && 'woord'}">${d.beurt ? d.status === 'crit' && stand(d) : cijfer(d)}</strong></li>`;
      const vak = (kopje, l, r, extra) => html`<section class="panel plandag ${!l.length && 'leeg'}"><header><h2>${kopje}</h2>${extra}</header>${l.length ? html`<ul>${l.map(d => rij(d, r(d)))}</ul>` : html`<p class="note">Niets te doen</p>`}</section>`;
      const uur = d => d.beurt ? taak(d) : 'Legen, rond ' + new Date(d.eta).toLocaleTimeString('nl-NL', { hour: 'numeric', minute: '2-digit', timeZone: 'Europe/Amsterdam' }).replace(/:\d\d$/, ':00');
      renew(el, !bak.length ? html`<section class="widget start"><h2>${iets ? 'Er staat niets op de planning' : 'Nog geen assets'}</h2><p>${iets ? 'Stel bij een asset in wat er moet gebeuren en hoe vaak.' : 'Zodra je assets hebt geplaatst, zie je hier wat er wanneer moet gebeuren.'}</p></section>` : html`<p class="note">${bak.some(d => d.type === 'bin') && `Wanneer een bak vol raakt, is een schatting: de app leert van elke leging. Een bak telt als vol vanaf ${nl(grens)}%. `}Een ronde neemt ook mee wat er eerder aan de beurt is.</p>
        <div class="plan">${nu.length > 0 && vak('Nu doen', nu, d => herkomst(d), html`<button class="btn small" data-act="planronde" data-v="${nu.map(d => d.id).join()}">${icon('route', 17)}Ronde</button>`)}
        ${dagen.map(({ t, l }, i) => { mee = [...mee, ...l]; return vak(i === 0 ? 'Vandaag' : i === 1 ? 'Morgen' : dagnaam(t), l, uur, l.length > 0 && html`<button class="btn quiet small" data-act="planronde" data-v="${mee.map(d => d.id).join()}">${icon('route', 17)}Ronde met ${mee.length} ${mee.length === 1 ? 'stop' : 'stops'}</button>`); })}</div>
        ${later.length > 0 && html`<p class="note">Later aan de beurt: ${namen([...later].sort((a, b) => a.eta - b.eta))}.</p>`}${zonder.length > 0 && html`<p class="note">Nog geen datum, want hier is nog te weinig aangetikt: ${namen(zonder)}.</p>`}`);
    };
    update(); return { update };
  }

  /* ---------- uitgezette rondes ---------- */
  const mijn = r => String(r.voor) === String(x.S.me.id);
  function ritten(alleenMijn) {
    const l = hier(x.S.ritten).filter(r => !alleenMijn || mijn(r)); if (!l.length) return '';
    return html`<ul class="ritten">${l.map(r => { const { klaar, over } = voortgang(r, x.S.visits ?? []), n = r.stops.length, laatste = (x.S.visits ?? []).filter(v => klaar.includes(v.device) && v.ts >= r.ts).at(-1);
      return html`<li><div><b>${r.naam}</b><small>${mijn(r) ? 'Voor jou' : 'Voor ' + r.voor_naam}, ${klaar.length} van ${n} klaar${laatste ? `, laatste ${ago(laatste.ts)}` : ''}</small><span class="meter"><i style="width:${klaar.length / n * 100}%"></i></span></div>
        ${x.can('werk') && (over.length ? html`<button class="btn small" data-act="ritstart" data-id="${r.id}">${klaar.length ? 'Verder' : 'Start'}</button>` : html`<button class="btn small" data-act="ritklaar" data-id="${r.id}">Afronden</button>`)}${over.length > 0 && !mijn(r) && x.can('ronde') && html`<button class="iconbtn" data-act="ritklaar" data-sure data-id="${r.id}" aria-label="Ronde intrekken">${icon('x', 18)}</button>`}</li>`; })}</ul>`;
  }
  async function geef(ids) {
    if (!ids.length) throw new Error('Er zijn geen stops om te geven');
    const team = x.can('ronde') ? (await x.api('GET', '/users')).filter(u => !u.uit && (rechtenVan(u.role, x.S.org.rollen).includes('werk') || String(u.id) === String(x.S.me.id))) : [x.S.me]; N = { stops: ids };
    open(html`${kop('Ronde uitzetten')}<form data-form="rit"><p>${ids.length} ${ids.length === 1 ? 'stop' : 'stops'} in de volgorde van de route. Iedereen ziet live welke al klaar zijn.</p>
      <label>Naam<input name="naam" maxlength="80" required value="Ronde ${new Date().toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'short' })}"></label>
      <label>Voor wie?<select name="voor">${team.map(u => html`<option value="${u.id}" ${String(u.id) === String(x.S.me.id) && 'selected'}>${u.name}${String(u.id) === String(x.S.me.id) ? ' (jij)' : ''}</option>`)}</select>${!x.can('ronde') && html`<small>Je mag geen ronde aan een ander geven.</small>`}</label>
      <button class="btn">Uitzetten</button></form>`);
    N.team = team;
  }

  /* ---------- een asset scannen ---------- */
  function stopCamera() { if (!camera) return; camera.stop = true; camera.nfc?.abort(); camera.stream?.getTracks().forEach(t => t.stop()); camera = null; }
  const naarBak = code => { const id = Object.entries(x.S.borden ?? {}).find(([, c]) => c === code)?.[0]; if (!id || !x.byId(id)) throw new Error('Deze sticker hoort niet bij een asset van jouw organisatie'); if (x.byId(id).blok) throw new Error(`De code van ${x.byId(id).name} is geblokkeerd`); gescand(+id).catch(e => toast(e.message)); };
  async function scan() {
    open(html`${kop('Scan een asset')}<div class="scan"><video id="svid" playsinline muted></video><i></i></div><p class="note" id="sstand" role="status">Richt de camera op de QR-code</p><div class="snfc" id="snfc"></div>
      <label>Sticker kapot of weg? Kies de asset<select id="skies"><option value="">Kies een asset</option>${[...x.S.devices].filter(d => !d.config.public).sort((a, b) => a.name.localeCompare(b.name, 'nl')).map(d => html`<option value="${d.id}">${d.name}</option>`)}</select></label>`);
    $('#skies').onchange = e => e.target.value && gescand(+e.target.value).catch(err => toast(err.message));
    const c = camera = {}, zeg = t => { if ($('#sstand')) $('#sstand').textContent = t; };
    const rij = (staat, kop, uitleg, weer) => { if (!$('#snfc') || c.stop) return; $('#snfc').className = 'snfc ' + staat; put($('#snfc'), html`<span>${icon('nfc', 26)}</span><p><b>${kop}</b><small>${uitleg}</small></p>${weer && html`<button type="button" class="btn quiet small">Opnieuw</button>`}`); const k = $('#snfc button'); if (k) k.onclick = tags; };
    /** Luistert naar NFC-tags zolang dit venster open is. */
    function tags() {
      c.nfc?.abort(); c.nfc = new AbortController(); rij('', 'NFC', 'Even wachten…');
      luister(c.nfc.signal, code => { if (c.stop) return; try { if (!code) throw new Error('Op deze tag staat geen code van BOR-IoT'); navigator.vibrate?.(80); naarBak(code); } catch (e) { zeg(e.message); } })
        .then(() => rij('aan', 'NFC staat aan', 'Houd de achterkant van je telefoon tegen de tag.'), e => e.name !== 'AbortError' && rij('', 'NFC werkt nog niet', uitleg(e).message, e.name !== 'NotSupportedError'));
    }
    if (kanNfc()) tags(); else if (/iPhone|iPad/.test(navigator.userAgent)) rij('', 'NFC in de app kan niet op een iPhone', 'Scan de QR-code op hetzelfde plaatje. Je komt dan bij dezelfde asset.'); else if (/Android/.test(navigator.userAgent)) rij('', 'NFC werkt alleen in Chrome', 'Open BOR-IoT in Chrome, of scan de QR-code.'); else $('#snfc').remove();
    const { jsQR } = await import('./vendor/qr.js'), video = $('#svid');
    try { c.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } }); }
    catch { zeg('De camera is niet beschikbaar. Geef BOR-IoT toestemming bij de instellingen van je telefoon, of kies de asset hieronder.'); return; }
    if (c.stop || !video.isConnected) return c.stream.getTracks().forEach(t => t.stop());
    video.srcObject = c.stream; await video.play().catch(() => {}); const doek = document.createElement('canvas'), ctx = doek.getContext('2d', { willReadFrequently: true });
    const kijk = () => {
      if (c.stop) return;
      if (video.videoWidth) {
        // Om en om op twee formaten: van dichtbij storen kleine naadjes in een geprinte code op het grote formaat.
        const s = Math.min(1, ((c.beurt = !c.beurt) ? 640 : 400) / video.videoWidth); doek.width = video.videoWidth * s; doek.height = video.videoHeight * s; ctx.drawImage(video, 0, 0, doek.width, doek.height);
        const r = jsQR(ctx.getImageData(0, 0, doek.width, doek.height).data, doek.width, doek.height, { inversionAttempts: 'dontInvert' });
        if (r) { let code; try { code = leesBord(new URL(r.data).searchParams.get('b')); } catch { /* geen adres */ } try { if (!code) throw new Error('Dit is geen sticker van BOR-IoT'); return naarBak(code); } catch (e) { $('#sstand').textContent = e.message; } }
      }
      setTimeout(kijk, 160);
    };
    kijk();
  }

  const vind = id => x.S.problemen.find(p => p.id === Number(id)), rit = id => x.S.ritten.find(r => r.id === Number(id));
  return {
    problemen, planning, ritten, opKaart, naarBak, vraag, gescand, aantal: () => hier(x.S.problemen).length,
    act: {
      pnieuw: e => meld(e?.dataset.id), scan,
      vol: e => { const v = e.dataset.v === '' ? null : +e.dataset.v, k = antwoord; antwoord = null; dlg.close(); k?.({ vol: v, kijk: wijze === 'kijk' }); },
      klaarja: () => { const k = antwoord; antwoord = null; dlg.close(); k?.(true); },
      volwijze: e => zetWijze(e.dataset.v),
      pfoto: async e => { const { data } = await x.api('GET', `/problemen/${e.dataset.id}/foto`); if (!/^data:image\/jpeg;base64,/.test(data)) throw new Error('Deze foto kan niet getoond worden'); open(html`${kop('Foto')}<img class="groot" src="${data}" alt="Foto bij het probleem">`); },
      pkaart: e => { const p = vind(e.dataset.id); if (!p) return; if (p.device) return x.opKaart(p.device); location.hash = 'kaart'; setTimeout(() => x.map?.setView([p.lat, p.lng], 18), 80); },
      pklaar: async e => { const p = vind(e.dataset.id); await x.api('POST', `/problemen/${e.dataset.id}/klaar`, { bewoner: !!p?.bewoner }); x.S.problemen = x.S.problemen.filter(y => y !== p); e.closest('.smeld')?.remove(); toast('Opgelost'); x.view?.update?.(); x.refresh(); },
      pweg: async e => { await x.api('DELETE', `/problemen/${e.dataset.id}${e.dataset.v ? '?bewoner=1' : ''}`); toast('Verwijderd'); x.view.oud?.(); },
      planronde: e => { x.R.keuze = e.dataset.v.split(',').map(Number); x.R.type = x.R.keuze.every(id => x.byId(id)?.type === 'bin') ? 'bin' : 'alles'; location.hash = 'rondes'; },
      ritstart: e => { const r = rit(e.dataset.id), { over } = voortgang(r, x.S.visits ?? []); x.rijd(over.filter(id => x.byId(id))); },
      ritklaar: async e => { await x.api('POST', `/ritten/${e.dataset.id}/klaar`); toast('Ronde afgerond'); x.refresh(); },
      ritgeef: () => geef(x.stops()),
    },
    form: {
      probleem: async f => {
        const id = N.device ?? (f.device ? Number(f.device) : null), r = await x.api('POST', '/problemen', { soort: f.soort, tekst: f.tekst, foto: N.foto, project: x.P.id, ...(id ? { device: id } : N.at) });
        dlg.close(); toast(r.later ? 'Bewaard. Wordt verstuurd zodra er internet is.' : 'Gemeld'); x.refresh();
      },
      rit: async f => { const u = N.team.find(y => String(y.id) === f.voor); await x.api('POST', '/ritten', { naam: f.naam, stops: N.stops, voor: u.id, voor_naam: u.name }); dlg.close(); toast(`Ronde uitgezet voor ${u.name}`); x.refresh(); },
    },
  };
}
