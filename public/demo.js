// Demosensor bedienen: je kiest zelf hoe vol de bak is, de rest gaat via dezelfde weg als bij een echte sensor.
import { html, put, renew, $, icon, ago, nl, toast } from './ui.js';

const TIK = 25e3, STAP = 10; // een sensor mag hooguit elke 20 seconden sturen
export function demosensor(x) {
  const wil = {}, bezig = new Set(), loop = {}, vast = {}; let open = null;
  const vol = d => Math.round(d?.last.fill ?? 0);

  /** Stuurt een meting. Komt er tijdens het wachten een nieuwe stand bij, dan telt de laatste. */
  async function stuur(id, fill) {
    wil[id] = fill; if (bezig.has(id)) return;
    bezig.add(id); toon();
    try { while (id in wil) { const v = wil[id]; delete wil[id]; await x.api('POST', `/devices/${id}/demo`, { fill: v, nieuwste: () => { const n = wil[id] ?? v; delete wil[id]; return n; } }); } }
    catch (e) { delete wil[id]; stop(id); throw e; } finally { bezig.delete(id); toon(); }
  }
  function stop(id) { clearInterval(loop[id]); delete loop[id]; delete vast[id]; toon(); }
  function start(id) {
    const stap = () => {
      const d = x.byId(id); if (!d) return stop(id);
      vast[id] = Math.min(100, (vast[id] ?? vol(d)) + STAP); const klaar = vast[id] === 100;
      stuur(id, vast[id]).catch(e => toast(e.message)); if (klaar) stop(id);
    };
    loop[id] = setInterval(stap, TIK); stap(); toon();
  }
  function toon() {
    const d = open && x.byId(open), el = $('#dstand'); if (!d || !el) return;
    renew(el, html`${bezig.has(open) ? 'Meting wordt verstuurd. Dat kan 20 seconden duren.' : d.last_seen ? `Laatste meting: ${nl(d.last.fill, 0)}%, ${ago(d.last_seen)}` : 'Nog geen meting verstuurd'}`);
    renew($('#dloop'), loop[open] ? 'Stop met vollopen' : 'Laat vollopen');
  }
  function bedien(id) {
    const d = x.byId(id), el = $('#dialog'); open = id;
    put(el, html`<header><h2>${d.name}</h2><button class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>
      <form data-form="demostuur"><label>Hoe vol is de bak?<span class="demovol"><input type="range" name="fill" min="0" max="100" step="1" value="${vol(d)}"><output>${vol(d)}%</output></span></label>
        <p class="note" id="dstand" role="status"></p>
        <div class="acts"><button class="btn">Stuur meting</button><button type="button" class="btn quiet" data-act="demoloop" id="dloop"></button></div></form>
      <p class="note">Laat vollopen stuurt elke 25 seconden een meting met ${STAP}% erbij, zolang de app open is. Je mag dit venster sluiten.</p>`);
    $('[name=fill]', el).oninput = e => { $('output', el).textContent = e.target.value + '%'; };
    if (!el.open) el.showModal(); toon();
  }
  /** Houdt demosensoren in leven zolang de app open is, in hetzelfde ritme als een echte sensor. */
  function hartslag() {
    for (const d of x.S?.all ?? []) if (d.demo && x.S.me.demo && d.last_seen && Date.now() - d.last_seen > (d.config.every_h ?? 4) * 3600e3 && !loop[d.id])
      stuur(d.id, vol(d)).catch(e => console.warn('Demosensor:', e.message));
  }
  $('#dialog').addEventListener('close', () => { open = null; });
  return {
    stuur, toon, hartslag,
    act: { demo2: e => bedien(Number(e.dataset.id)), demoloop: () => loop[open] ? stop(open) : start(open) },
    form: { demostuur: async f => { const id = open; stop(id); toast('Meting wordt verstuurd'); await stuur(id, +f.fill); toast('Meting verstuurd'); } },
  };
}
