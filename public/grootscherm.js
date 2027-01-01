// Het grote scherm voor op kantoor: vult een tv zonder menu of scrollen en ververst vanzelf. Alleen kijken.
import { $, html, icon, put, renew, stand, toast } from './ui.js';
import { fit, makeMap, markers } from './map.js';
import { PROBLEEM, voortgang } from './shared/extra.js';
import { dagVan, ritDag } from './shared/plan.js';

const WISSEL = 9e3, nl = n => n.toLocaleString('nl-NL');
export function grootscherm(x) {
  let pid = null, om = true, stop = () => {};
  const projecten = () => x.S.projects.filter(p => x.S.all.some(d => d.project === p.id));
  const licht = uur => uur < 7 || uur >= 21 ? 'nacht' : uur < 9 || uur >= 17 ? 'schemer' : 'dag';
  const speld = (soort, n, naam) => html`<div class="gspeld ${soort}"><svg viewBox="0 0 100 124" aria-hidden="true"><path d="M50 122C44 104 4 86 4 48a46 46 0 0 1 92 0c0 38-40 56-46 74z"/></svg><b class="${typeof n === "string" && n.length > 3 && 'lang'}">${n}</b><span>${naam}</span></div>`;
  function scherm(el) {
    const l = projecten(); if (!l.some(p => p.id === pid)) pid = l.find(p => p.id === x.P.id)?.id ?? l[0]?.id ?? null; om = om && l.length > 1;
    put(el, html`<div class="groots" id="groots"><canvas id="gstad" aria-hidden="true"></canvas><div class="glucht" aria-hidden="true"><i class="gzon"></i></div>
      <p class="gklok"><time id="stijd"></time><span id="sdag"></span></p><header><span><b id="snaam"></b><small>${x.S.org.name}</small></span><img class="slogo" src="${x.S.org.logo || 'icon.svg'}" alt=""></header>
      <div id="gritten"></div><div id="scijfers"></div><section class="gloep"><div class="gglas"><div id="skaart"></div></div><div id="gtekst"></div></section>
      <div class="sknop">${l.length > 1 && html`<select id="sproject" aria-label="Kies een project"><option value="om">Alle projecten om de beurt</option>${l.map(p => html`<option value="${p.id}">${p.name}</option>`)}</select>`}<button class="btn quiet" data-act="svol">${icon('monitor', 18)}Volledig scherm</button><a class="btn quiet" href="#kaart">${icon('x', 18)}Sluit</a></div><p id="sstil" hidden></p></div>`);
    const vak = $('#groots'), glas = $('.gglas'), map = x.map = makeMap($('#skaart'), x.S, { zoom: 'bottomleft' }), punten = markers(map, () => {}); let spaar = new Map(), waker = null, muis, minuut = '', beurt = 0, t3;
    const stadstand = { karren: [], licht: 'dag' }, karren = new Map(); import('./film.js').then(f => f.stad($('#gstad'), stadstand)).catch(() => {}); // lukt het niet, dan staat de stilstaande tekening er
    const mijn = () => x.S.all.filter(d => d.project === pid), problemen = ids => x.ziet('problemen') ? (x.S.problemen ?? []).filter(p => p.project === pid || ids.has(p.device)) : [];
    /** Waar de loep langs gaat: eerst alles, dan wat gemeld is, dan wat nu moet. */
    const tocht = () => {
      const d = mijn(), prob = problemen(new Set(d.map(y => y.id))), doen = d.filter(y => y.status === 'crit');
      return [{ kop: `${nl(d.length)} ${d.length === 1 ? 'asset' : 'assets'} op de kaart`, sub: prob.length ? `${prob.length} ${prob.length === 1 ? 'melding' : 'meldingen'} open` : 'Geen meldingen open', ic: 'pin', cls: 'alles' },
        ...(spaar.get(pid)?.minder > 0 ? [{ kop: `${nl(spaar.get(pid).minder)} legingen bespaard`, sub: `± ${nl(spaar.get(pid).km)} km en ${nl(spaar.get(pid).uur)} uur`, ic: 'ster', cls: 'alles' }] : []),
        ...prob.slice(0, 8).map((p, i) => { const a = x.byId(p.device), op = a ?? p; return { op: Number.isFinite(op.lat) ? op : null, kop: PROBLEEM[p.soort] ?? 'Probleem', sub: a?.name ?? 'Op de kaart geprikt', bij: `Melding ${i + 1} van ${prob.length}${p.bewoner ? ', door een bewoner' : ''}`, ic: 'let', cls: 'mis' }; }),
        ...doen.slice(0, 8).map((y, i) => ({ op: y, kop: y.name, sub: stand(y), bij: `Nu doen, ${i + 1} van ${doen.length}`, ic: y.type, cls: 'crit' }))];
    };
    const beeld = () => { const l2 = tocht(), w = l2[beurt %= l2.length], p = mijn(); glas.classList.toggle('punt', !!w.op); if (w.op) map.setView([w.op.lat, w.op.lng], 18, { animate: false }); else if (p.length) { map.stop(); fit(map, p, Math.round(glas.clientWidth * .16), 17); }
      renew($('#gtekst'), html`<i class="${w.cls}">${icon(w.ic, 30)}</i><span>${w.bij && html`<small>${w.bij}</small>`}<b>${w.kop}</b><em>${w.sub}</em></span>`); };
    /** Even wit, dan de volgende plek: geen zwevende kaart, dus ook geen haperingen. */
    const verder = () => { glas.classList.add('wissel'); clearTimeout(t3); t3 = setTimeout(() => { if (!vak.isConnected) return; beeld(); t3 = setTimeout(() => glas.classList.remove('wissel'), 550); }, 350); };
    const cijfers = () => {
      const d = mijn(), n = s => d.filter(y => y.status === s).length, ids = new Set(d.map(y => y.id)), vandaag = dagVan(Date.now()), klaar = (x.S.visits ?? []).filter(v => ids.has(v.device) && dagVan(v.ts) === vandaag).length, nu = n('crit');
      const ritten = x.ziet('rondes') ? (x.S.ritten ?? []).filter(r => ritDag(r) <= vandaag && r.stops.some(s => ids.has(s))) : [], mee = ritten.slice(0, 4), rest = ritten.length - mee.length;
      $('#snaam').textContent = x.S.projects.find(p => p.id === pid)?.name ?? x.S.org.name;
      renew($('#scijfers'), html`${speld('klaar', nl(klaar), 'Vandaag gedaan')}${speld('warn', nl(n('warn')), 'Binnenkort')}${nu ? speld('crit', nl(nu), 'Nu doen') : speld('goed', html`<svg class="gvink" viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="40"/><path d="M22 41.500 35 54.500 59 28"/></svg>`, 'Alles is bij')}`);
      const gedaan = r => voortgang(r, x.S.visits ?? [], id => x.S.devices.find(d => d.id === id)).klaar.length;
      renew($('#gritten'), html`${mee.map(r => { const k = gedaan(r), m = r.stops.length; return html`<p class="grit" data-rit="${r.id}"><span><b>${r.voor_naam}</b>${k === m ? 'Klaar' : `${k} van ${m}`}<i><u style="width:${(k / m * 100).toFixed(1)}%"></u></i></span></p>`; })}${rest > 0 && html`<p class="grest">en nog ${rest} ${rest === 1 ? 'ronde' : 'rondes'}</p>`}`);
      stadstand.karren = mee.map(r => { const k2 = karren.get(r.id) ?? {}, k = Object.assign(k2, { zet: (a, b) => { k2.plek = [a, b]; const e = $(`.grit[data-rit="${r.id}"]`), t = `translate(${a.toFixed(1)}px,${b.toFixed(1)}px)`; if (e && e.style.transform !== t) e.style.transform = t; } }); karren.set(r.id, k); k.deel = gedaan(r) / r.stops.length; return k; });
    };
    /** Rijden er karretjes dicht bij elkaar, dan komen hun naambordjes boven elkaar te staan. */
    const borden = () => { const bezet = []; for (const e of vak.querySelectorAll('.grit')) { const p = karren.get(Number(e.dataset.rit))?.plek ?? karren.get(e.dataset.rit)?.plek, v = e.firstElementChild; if (!p) continue; const b = v.offsetWidth / 2 + 6, h = v.offsetHeight + 6, em = parseFloat(getComputedStyle(vak).fontSize); let i = 0; const top = () => p[1] - em * (2 + i * 3.3) - h; while (i < 5 && bezet.some(([x0, y0, b0, h0]) => Math.abs(x0 - p[0]) < b + b0 && Math.abs(y0 - top()) < Math.max(h, h0))) i++; bezet.push([p[0], top(), b, h]); if (e.style.getPropertyValue('--i') !== String(i)) e.style.setProperty('--i', i); } };
    const teken = () => { punten(mijn()); cijfers(); };
    /** De besparing, eens per uur. Lukt het niet of is hij niet ingesteld, dan slaat het scherm hem over. */
    const sparen = () => { if (x.ziet('resultaat')) for (const p of projecten()) x.api('GET', `/resultaat?kort=1&project=${p.id}`).then(r => spaar.set(p.id, r.som)).catch(() => {}); }, t4 = setInterval(sparen, 36e5); sparen();
    const klok = () => { borden(); const t = new Date(), m = t.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' }); const s = $('#sstil'); s.hidden = navigator.onLine; s.textContent = 'Geen internet. Dit is de laatste stand.'; if (m === minuut) return; const eerst = !minuut, uur = t.getHours() + t.getMinutes() / 60; minuut = m; $('#stijd').textContent = m; $('#sdag').textContent = t.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' });
      vak.dataset.licht = stadstand.licht = licht(t.getHours()); const baan = uur >= 7 && uur < 21 ? (uur - 7) / 14 : ((uur + 3) % 24) / 10; vak.style.setProperty('--baan', baan.toFixed(3)); vak.style.setProperty('--hoog', Math.sin(baan * Math.PI).toFixed(3)); if (!eerst) cijfers(); };
    const wakker = async () => { if (document.visibilityState === 'visible') waker = await navigator.wakeLock?.request('screen').catch(() => null); };
    const toonKnop = () => { vak.classList.add('muis'); clearTimeout(muis); muis = setTimeout(() => { if (!vak.contains(document.activeElement) || document.activeElement === document.body) vak.classList.remove('muis'); else { document.activeElement.blur(); vak.classList.remove('muis'); } }, 4000); };
    const ga = id => { pid = id; beurt = 0; teken(); verder(); }, keus = $('#sproject'); if (keus) { keus.value = om ? 'om' : String(pid); keus.onchange = () => { om = keus.value === 'om'; if (!om) ga(Number(keus.value) || keus.value); }; }
    const t1 = setInterval(klok, 1000), t2 = setInterval(() => { if (document.visibilityState !== 'visible') return; const l2 = projecten(); if (++beurt >= tocht().length && om && l2.length > 1) return ga(l2[(l2.findIndex(p => p.id === pid) + 1) % l2.length].id); verder(); }, WISSEL);
    vak.addEventListener('pointermove', toonKnop); vak.addEventListener('pointerdown', toonKnop); vak.addEventListener('focusin', toonKnop); document.addEventListener('visibilitychange', wakker);
    stop(); stop = () => { clearInterval(t1); clearInterval(t2); clearInterval(t4); clearTimeout(muis); clearTimeout(t3); waker?.release().catch(() => {}); document.removeEventListener('visibilitychange', wakker); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); stop = () => {}; }; map.on('unload', () => stop());
    klok(); teken(); beeld(); setTimeout(() => { if (vak.isConnected) beeld(); }, 150); wakker(); toonKnop(); return { update: teken };
  }
  return { scherm, act: { svol: () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => toast('Volledig scherm lukt niet in deze browser')) } };
}
