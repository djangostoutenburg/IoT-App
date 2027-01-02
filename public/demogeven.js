// De vrije demo van het hoofdaccount: zelf bedienen, met knoppen om iets te laten gebeuren terwijl een klant meekijkt.
import { besparing } from './besparing.js';
import { $, html, icon, put, renew, toast } from './ui.js';
import { km, volgorde } from './shared/route.js';

export const AAN = 'bor-demo';
const STOPS = 4;
export function demobalk(x) {
  const balk = document.createElement('div'), dlg = $('#dialog'), auto = x.PRE.auto; balk.id = 'demobalk'; document.body.append(balk);
  let vanzelf = false, sinds = 0, stand = ''; // vanzelf: de ronde uit het menu rijdt zelf door, met een tik op Geleegd bij elke bak
  const fase = () => document.body.dataset.scherm === 'navigeer' ? $('#view').dataset.fase : null, zet = () => {
    const rijdt = fase() === 'rijden' || !!document.querySelector('.nbord'); balk.classList.toggle('rit', !!fase());
    renew(balk, html`<button type="button" id="demoknop" data-act="demomenu">${icon('eye', 19)}Demo</button>${rijdt && html`<button type="button" data-act="demopauze" aria-label="${auto.pauze ? 'Rijd verder' : 'Pauze'}">${icon(auto.pauze ? 'speel' : 'pauze', 21)}</button><button type="button" data-act="demovooruit" aria-label="Spoel door tot vlak voor de stop" title="Spoel door tot vlak voor de stop">${icon('vooruit', 21)}</button>`}`);
  };
  zet();
  setInterval(() => {
    zet(); const f = fase(), nu = `${location.hash} ${f} ${dlg.open}`; if (!f) vanzelf = false; if (nu !== stand) { stand = nu; sinds = Date.now(); } if (!vanzelf || auto.pauze) return;
    const al = Date.now() - sinds, tik = s => { stand = ''; $(s)?.click(); }; // even wachten, zodat je kunt zien wat er gebeurt
    if (dlg.open) { if (al > 1600 && f === 'er') tik('#dialog .volkeus [data-v="100"]'); }
    else if (f === 'kijk' && al > 2200) tik('#nonder [data-act=nstart]'); else if (f === 'er' && al > 2200) tik('#nonder [data-act=nleeg]'); else if (f === 'af' || f === 'fout') vanzelf = false;
  }, 250);
  /** De volste bakken in de buurt, in een handige volgorde vanaf waar de auto staat. */
  function stops() {
    const [lat, lng] = auto.plek, ik = { lat, lng }, vol = x.S.devices.filter(d => d.type === 'bin' && !d.blok && d.value >= x.R.bin).sort((a, b) => km(ik, a) - km(ik, b)).slice(0, STOPS);
    if (!vol.length) throw new Error('Er zijn geen volle bakken meer. Kies Begin opnieuw.'); const l = [ik, ...vol]; return volgorde(l.map(a => l.map(b => km(a, b)))).map(k => l[k].id).filter(i => i !== undefined);
  }
  Object.assign(x.act, {
    demomenu: () => {
      put(dlg, html`<header><h2>Je geeft een demo</h2><button type="button" class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header><p>Alle gegevens zijn verzonnen. Je kunt alles aanklikken en aanpassen, er wordt niets bewaard. Tip: zet bij Instellingen de naam, kleur en het logo van je klant erin.</p>
        <div class="demokeus"><button type="button" class="btn" data-act="demoronde">${icon('nav', 19)}Rijd een ronde langs volle bakken</button><button type="button" class="btn" data-act="demomeld">${icon('bell', 19)}Laat een bewoner iets melden</button><button type="button" class="btn" data-act="demospaar">${icon('chart', 19)}Bereken de besparing</button><button type="button" class="btn quiet" data-act="demoterug">${icon('refresh', 19)}Begin opnieuw</button><button type="button" class="btn quiet" data-act="demostop">${icon('back', 19)}Stop de demo</button></div>`);
      if (!dlg.open) dlg.showModal();
    },
    demospaar: () => { put(dlg, html`<header><h2>Wat scheelt het?</h2><button type="button" class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header><div id="dspaar"></div>`); dlg.scrollTop = 0; besparing($('#dspaar')); if (!dlg.open) dlg.showModal(); },
    demoronde: () => { const l = stops(); dlg.close(); if (fase()) location.hash = 'kaart'; setTimeout(() => { x.ronde(l); vanzelf = true; stand = ''; }, 60); },
    demopauze: () => { auto.wissel(); zet(); }, demovooruit: () => { auto.vooruit(); zet(); },
    demomeld: () => { const naam = x.PRE.melding(); dlg.close(); toast(`Melding van een bewoner: ${naam} is vol`); },
    demoterug: () => location.reload(),
    demostop: () => { sessionStorage.removeItem(AAN); location.assign('./'); },
  });
}
