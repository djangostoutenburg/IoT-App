// Demosensor bedienen: je kiest zelf hoe vol de bak is of hoe vochtig de grond, de rest gaat via dezelfde weg als bij een echte sensor.
import { TYPES } from './shared/types.js';
import { html, put, renew, $, icon, ago, toast } from './ui.js';

const TIK = 25e3; // een sensor mag hooguit elke 20 seconden sturen
const SOORT = {
  bin: { vraag: 'Hoe vol is de bak?', stap: 10, eind: 100, loop: 'Laat vollopen', stop: 'Stop met vollopen', uitleg: 'Laat vollopen stuurt elke 25 seconden een meting met 10% erbij' },
  tree: { vraag: 'Hoe vochtig is de grond?', stap: -5, eind: 0, loop: 'Laat uitdrogen', stop: 'Stop met uitdrogen', uitleg: 'Onder 22% heeft de boom water nodig en onder 15% is het dringend, tenzij je de regels hebt aangepast. Laat uitdrogen stuurt elke 25 seconden een meting met 5% eraf' },
};
export function demosensor(x) {
  const wil = {}, bezig = new Set(), loop = {}, vast = {}; let open = null;
  const vol = d => Math.round(d?.last[TYPES[d.type].primary] ?? 0);

  /** Stuurt een meting. Komt er tijdens het wachten een nieuwe stand bij, dan telt de laatste. */
  async function stuur(id, stand) {
    wil[id] = stand; if (bezig.has(id)) return;
    bezig.add(id); toon();
    try { while (id in wil) { const v = wil[id]; delete wil[id]; await x.api('POST', `/devices/${id}/demo`, { stand: v, nieuwste: () => { const n = wil[id] ?? v; delete wil[id]; return n; } }); } }
    catch (e) { delete wil[id]; stop(id); throw e; } finally { bezig.delete(id); toon(); }
  }
  function stop(id) { clearInterval(loop[id]); delete loop[id]; delete vast[id]; toon(); }
  function start(id) {
    const stap = () => {
      const d = x.byId(id); if (!d) return stop(id);
      const s = SOORT[d.type]; vast[id] = Math.max(0, Math.min(100, (vast[id] ?? vol(d)) + s.stap)); const klaar = vast[id] === s.eind;
      stuur(id, vast[id]).catch(e => toast(e.message)); if (klaar) stop(id);
    };
    loop[id] = setInterval(stap, TIK); stap(); toon();
  }
  function toon() {
    const d = open && x.byId(open), el = $('#dstand'); if (!d || !el) return;
    renew(el, html`${bezig.has(open) ? 'Meting wordt verstuurd. Dat kan 20 seconden duren.' : d.last_seen ? `Laatste meting: ${vol(d)}%, ${ago(d.last_seen)}` : 'Nog geen meting verstuurd'}`);
    renew($('#dloop'), SOORT[d.type][loop[open] ? 'stop' : 'loop']);
  }
  function bedien(id) {
    const d = x.byId(id), s = SOORT[d.type], el = $('#dialog'); open = id;
    put(el, html`<header><h2>${d.name}</h2><button class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>
      <form data-form="demostuur"><label>${s.vraag}<span class="demovol"><input type="range" name="fill" min="0" max="100" step="1" value="${vol(d)}"><output>${vol(d)}%</output></span></label>
        <p class="note" id="dstand" role="status"></p>
        <div class="acts"><button class="btn">Stuur meting</button><button type="button" class="btn quiet" data-act="demoloop" id="dloop"></button></div></form>
      <p class="note">${s.uitleg}, zolang de app open is. Je mag dit venster sluiten.</p>`);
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
