// Het grote scherm voor op kantoor: vult een tv zonder menu of scrollen en ververst vanzelf. Alleen kijken.
import { $, html, icon, put, renew, stand, toast } from './ui.js';
import { fit, makeMap, markers } from './map.js';
import { PROBLEEM, voortgang } from './shared/extra.js';
import { dagVan, ritDag } from './shared/plan.js';

const WISSEL = 45e3, nl = n => n.toLocaleString('nl-NL');
export function grootscherm(x) {
  let pid = null, om = true, stop = () => {};
  const projecten = () => x.S.projects.filter(p => x.S.all.some(d => d.project === p.id));
  const BUS = html`<svg viewBox="0 0 92 52" aria-hidden="true"><ellipse cx="46" cy="47" rx="42" ry="4" fill="#0b1f14" opacity=".28"/><path d="M4 12a7 7 0 0 1 7-7h45v36H8a4 4 0 0 1-4-4z" fill="#1fae4b"/><path d="M56 12h14c3 0 5.500 1.300 7 3.800l8.500 13.700c1 1.500 1.500 3 1.500 4.700V37a4 4 0 0 1-4 4H56z" fill="#14803a"/><path d="M61 17h8.500c1.400 0 2.700.7 3.400 1.900L79 29H61z" fill="#d8efff"/><path d="M4 30h52v4H4z" fill="#fff" opacity=".9"/><path d="M30 10c-7 3-9 9-7 14 6 0 10-5 7-14zM23.500 24.500 28 17" fill="#fff" stroke="#1fae4b" stroke-width="1.200"/><path d="M83 32h4v4h-4z" fill="#ffd166"/><g fill="#16211b"><circle cx="20" cy="41" r="7.500"/><circle cx="70" cy="41" r="7.500"/></g><g fill="#cfd8d2"><circle cx="20" cy="41" r="3"/><circle cx="70" cy="41" r="3"/></g></svg>`;
  /** Een ronde als weg: elke stop is een paaltje en het busje staat waar iemand gebleven is. */
  function weg(r) {
    const { klaar } = voortgang(r, x.S.visits ?? []), n = r.stops.length, deel = klaar.length / n, af = klaar.length === n;
    return html`<li class="${af && 'af'}"><p><b>${r.voor_naam}</b><span>${af ? 'Klaar' : `${klaar.length} van ${n} stops`}</span></p><div class="sweg"><i class="sgedaan" style="transform:scaleX(${deel.toFixed(3)})"></i>${n <= 24 && r.stops.map((_, i) => html`<i class="spaal ${i < klaar.length && 'ja'}" style="left:${((i + 1) / n * 100).toFixed(2)}%"></i>`)}<em style="left:${(deel * 100).toFixed(2)}%">${BUS}</em></div></li>`;
  }
  const licht = uur => uur < 6 || uur >= 21 ? 'nacht' : uur < 8 || uur >= 18 ? 'schemer' : 'dag';
  function scherm(el) {
    const l = projecten(); if (!l.some(p => p.id === pid)) pid = l.find(p => p.id === x.P.id)?.id ?? l[0]?.id ?? null; om = om && l.length > 1;
    put(el, html`<div class="groots" id="groots"><div id="skaart"></div><header><img class="slogo" src="${x.S.org.logo || 'icon.svg'}" alt=""><span><b id="snaam"></b><small>${x.S.org.name}</small></span></header><ul id="srondes"></ul><aside><div class="sstad" id="sstad"><p class="sklok"><time id="stijd"></time><span id="sdag"></span></p></div><div id="scijfers"></div><div id="slijst"></div></aside>
      <div class="sknop">${l.length > 1 && html`<select id="sproject" aria-label="Kies een project"><option value="om">Alle projecten om de beurt</option>${l.map(p => html`<option value="${p.id}">${p.name}</option>`)}</select>`}<button class="btn quiet" data-act="svol">${icon('monitor', 18)}Volledig scherm</button><a class="btn quiet" href="#kaart">${icon('x', 18)}Sluit</a></div><p id="sstil" hidden></p></div>`);
    const vak = $('#groots'), map = x.map = makeMap($('#skaart'), x.S, { zoom: 'bottomleft' }), punten = markers(map, () => {}); let waker = null, muis, minuut = '';
    const mijn = () => x.S.all.filter(d => d.project === pid), beeld = () => { const p = mijn(); if (p.length) fit(map, p, { paddingTopLeft: [70, 130], paddingBottomRight: [Math.round(vak.clientWidth * .36) + 50, $('#srondes').clientHeight + 70] }, 17); };
    const cijfers = () => {
      const d = mijn(), n = s => d.filter(y => y.status === s).length, ids = new Set(d.map(y => y.id)), vandaag = dagVan(Date.now()), mag = x.ziet, klaar = (x.S.visits ?? []).filter(v => ids.has(v.device) && dagVan(v.ts) === vandaag).length, nu = n('crit'), straks = n('warn');
      const prob = mag('problemen') ? (x.S.problemen ?? []).filter(p => p.project === pid || ids.has(p.device)) : [], ritten = mag('rondes') ? (x.S.ritten ?? []).filter(r => ritDag(r) <= vandaag && r.stops.some(s => ids.has(s))) : [];
      $('#snaam').textContent = x.S.projects.find(p => p.id === pid)?.name ?? x.S.org.name;
      renew($('#scijfers'), html`<div class="stegel groot ${nu ? 'crit' : 'goed'}">${nu ? html`<b>${nl(nu)}</b><span>Nu doen</span>` : html`${icon('check', 60)}<span>Alles is bij</span>`}</div><div class="stegel warn"><b>${nl(straks)}</b><span>Binnenkort</span></div><div class="stegel klaar"><b>${nl(klaar)}</b><span>Vandaag gedaan</span></div>`);
      const past = Math.max(1, Math.min(3, Math.floor(vak.clientHeight / 330))), rest = ritten.length - past; renew($('#srondes'), ritten.length ? html`${ritten.slice(0, rest > 0 ? past : undefined).map(weg)}${rest > 0 && html`<li class="srest">en nog ${rest} ${rest === 1 ? 'ronde' : 'rondes'}</li>`}` : '');
      // Een tv scrolt niet: toon alleen wat past, gemeld gaat voor.
      const em = parseFloat(getComputedStyle(vak).fontSize), ruimte = Math.max(1, Math.floor(($('#slijst').clientHeight - em * 2.4) / (em * 4))), p = prob.slice(0, Math.max(1, ruimte)), doen = d.filter(y => y.status === 'crit' || y.status === 'warn').sort((q, w) => (q.status !== 'crit') - (w.status !== 'crit')).slice(0, Math.max(0, ruimte - p.length - (p.length ? 1 : 0)));
      renew($('#slijst'), html`${p.length > 0 && html`<h2>Gemeld${prob.length > p.length && html` <em>${prob.length}</em>`}</h2><ul>${p.map(y => html`<li><i class="mis">${icon('let', 24)}</i><span><b>${PROBLEEM[y.soort] ?? 'Probleem'}</b><small>${x.byId(y.device)?.name ?? 'Op de kaart geprikt'}${y.bewoner && ', door een bewoner'}</small></span></li>`)}</ul>`}${doen.length > 0 && html`<h2>Aan de beurt</h2><ul>${doen.map(y => html`<li><i class="${y.status}">${icon(y.type, 24)}</i><span><b>${y.name}</b><small>${stand(y)}</small></span></li>`)}</ul>`}${!p.length && !doen.length && html`<p>Er is niets gemeld en er staat niets klaar. Mooi werk.</p>`}`);
    };
    let hoog = 0; const teken = () => { punten(mijn()); cijfers(); const h = $('#srondes').clientHeight; if (h !== hoog) { hoog = h; beeld(); } };
    const klok = () => { const t = new Date(), m = t.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' }); if (m === minuut) return; const eerst = !minuut; minuut = m; $('#stijd').textContent = m; $('#sdag').textContent = t.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' }); $('#sstad').dataset.licht = licht(t.getHours()); if (!eerst) cijfers(); const s = $('#sstil'); s.hidden = navigator.onLine; s.textContent = 'Geen internet. Dit is de laatste stand.'; };
    const wakker = async () => { if (document.visibilityState === 'visible') waker = await navigator.wakeLock?.request('screen').catch(() => null); };
    const toonKnop = () => { vak.classList.add('muis'); clearTimeout(muis); muis = setTimeout(() => { if (!vak.contains(document.activeElement) || document.activeElement === document.body) vak.classList.remove('muis'); else { document.activeElement.blur(); vak.classList.remove('muis'); } }, 4000); };
    const ga = id => { pid = id; teken(); beeld(); }, keus = $('#sproject'); if (keus) { keus.value = om ? 'om' : String(pid); keus.onchange = () => { om = keus.value === 'om'; if (!om) ga(Number(keus.value) || keus.value); }; }
    const t1 = setInterval(klok, 1000), t2 = setInterval(() => { if (!om || document.visibilityState !== 'visible') return; const l2 = projecten(); if (l2.length > 1) ga(l2[(l2.findIndex(p => p.id === pid) + 1) % l2.length].id); }, WISSEL);
    vak.addEventListener('pointermove', toonKnop); vak.addEventListener('pointerdown', toonKnop); vak.addEventListener('focusin', toonKnop); document.addEventListener('visibilitychange', wakker);
    stop(); stop = () => { clearInterval(t1); clearInterval(t2); clearTimeout(muis); waker?.release().catch(() => {}); document.removeEventListener('visibilitychange', wakker); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); stop = () => {}; }; map.on('unload', () => stop());
    klok(); teken(); beeld(); setTimeout(() => { if (vak.isConnected) beeld(); }, 150); wakker(); toonKnop(); return { update: teken };
  }
  return { scherm, act: { svol: () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => toast('Volledig scherm lukt niet in deze browser')) } };
}
