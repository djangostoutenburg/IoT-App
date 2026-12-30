// Het grote scherm voor op kantoor: vult een tv zonder menu of scrollen en ververst vanzelf. Alleen kijken.
import { $, html, icon, put, renew, stand, toast } from './ui.js';
import { fit, makeMap, markers } from './map.js';
import { PROBLEEM, voortgang } from './shared/extra.js';
import { dagVan, ritDag } from './shared/plan.js';

const WISSEL = 45e3, nl = n => n.toLocaleString('nl-NL');
export function grootscherm(x) {
  let pid = null, om = true, stop = () => {};
  const projecten = () => x.S.projects.filter(p => x.S.all.some(d => d.project === p.id));
  /** Eén getal in een ring die laat zien welk deel het is. */
  const ring = (deel, getal, naam, cls) => { const o = 2 * Math.PI * 42; return html`<figure class="sring ${cls}"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42"/>${deel > 0 && html`<circle class="deel" cx="50" cy="50" r="42" stroke-dasharray="${(o * Math.min(1, deel)).toFixed(1)} ${o.toFixed(1)}"/>`}</svg><b>${nl(getal)}</b><figcaption>${naam}</figcaption></figure>`; };
  function scherm(el) {
    const l = projecten(); if (!l.some(p => p.id === pid)) pid = l.find(p => p.id === x.P.id)?.id ?? l[0]?.id ?? null; om = om && l.length > 1;
    put(el, html`<div class="groots" id="groots"><div id="skaart"></div><header><img class="slogo" src="${x.S.org.logo || 'icon.svg'}" alt=""><span><b id="snaam"></b><small>${x.S.org.name}</small></span></header><aside><p class="sklok"><time id="stijd"></time><span id="sdag"></span></p><div id="scijfers"></div><div id="slijst"></div></aside>
      <div class="sknop">${l.length > 1 && html`<select id="sproject" aria-label="Kies een project"><option value="om">Alle projecten om de beurt</option>${l.map(p => html`<option value="${p.id}">${p.name}</option>`)}</select>`}<button class="btn quiet" data-act="svol">${icon('monitor', 18)}Volledig scherm</button><a class="btn quiet" href="#kaart">${icon('x', 18)}Sluit</a></div><p id="sstil" hidden></p></div>`);
    const vak = $('#groots'), map = x.map = makeMap($('#skaart'), x.S, { zoom: 'bottomleft' }), punten = markers(map, () => {}); let waker = null, muis, minuut = '';
    const mijn = () => x.S.all.filter(d => d.project === pid), beeld = () => { const p = mijn(); if (p.length) fit(map, p, { paddingTopLeft: [60, 110], paddingBottomRight: [Math.round(vak.clientWidth * .34) + 40, 50] }, 17); };
    const cijfers = () => {
      const d = mijn(), n = s => d.filter(y => y.status === s).length, ids = new Set(d.map(y => y.id)), vandaag = dagVan(Date.now()), mag = x.ziet, klaar = (x.S.visits ?? []).filter(v => ids.has(v.device) && dagVan(v.ts) === vandaag).length, nu = n('crit'), straks = n('warn');
      const prob = mag('problemen') ? (x.S.problemen ?? []).filter(p => p.project === pid || ids.has(p.device)) : [], ritten = mag('rondes') ? (x.S.ritten ?? []).filter(r => ritDag(r) <= vandaag && r.stops.some(s => ids.has(s))) : [];
      $('#snaam').textContent = x.S.projects.find(p => p.id === pid)?.name ?? x.S.org.name;
      renew($('#scijfers'), html`<div class="sringen">${ring(d.length ? nu / d.length : 0, nu, 'Nu doen', 'crit')}${ring(d.length ? straks / d.length : 0, straks, 'Binnenkort', 'warn')}${ring(klaar + nu ? klaar / (klaar + nu) : 0, klaar, 'Klaar vandaag', 'ok')}</div>`);
      // Wat past, past: eerst rondes, dan problemen. Een tv scrolt niet.
      const ruimte = Math.max(2, Math.floor((($('#slijst').clientHeight || 400) - 20) / (parseFloat(getComputedStyle(vak).fontSize) * 3.3))), r = ritten.slice(0, Math.max(1, ruimte - Math.min(prob.length, 2))), p = prob.slice(0, Math.max(0, ruimte - Math.max(1, r.length))), over = ruimte - Math.max(1, r.length) - p.length - (p.length ? 1 : 0), doen = over > 1 ? d.filter(y => y.status === 'crit' || y.status === 'warn').sort((q, w) => (q.status !== 'crit') - (w.status !== 'crit')).slice(0, over - 1) : [];
      renew($('#slijst'), html`${mag('rondes') && html`<h2>Rondes vandaag</h2>${r.length ? html`<ul>${r.map(y => { const v = voortgang(y, x.S.visits ?? []), deel = v.klaar.length / y.stops.length * 100; return html`<li class="sronde"><b>${y.voor_naam}</b><span>${v.klaar.length} van ${y.stops.length}</span><i><u style="width:${deel}%"></u></i></li>`; })}</ul>` : html`<p>Vandaag staan er geen rondes klaar.</p>`}`}
        ${prob.length > 0 && html`<h2>Gemeld <em>${prob.length}</em></h2><ul>${p.map(y => html`<li class="sprob">${icon(y.bewoner ? 'mensen' : 'let', 22)}<b>${PROBLEEM[y.soort] ?? 'Probleem'}</b><span>${x.byId(y.device)?.name ?? ''}</span></li>`)}</ul>`}${doen.length > 0 && html`<h2>Nu aan de beurt</h2><ul>${doen.map(y => html`<li class="sprob doen">${icon(y.type, 22)}<b>${y.name}</b><span>${stand(y)}</span></li>`)}</ul>`}`);
    };
    const teken = () => { punten(mijn()); cijfers(); };
    const klok = () => { const t = new Date(), m = t.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' }); if (m === minuut) return; const eerst = !minuut; minuut = m; $('#stijd').textContent = m; $('#sdag').textContent = t.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' }); if (!eerst) cijfers(); const s = $('#sstil'); s.hidden = navigator.onLine; s.textContent = 'Geen internet. Dit is de laatste stand.'; };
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
