// De vrije demo van het hoofdaccount: zelf bedienen, met een knop om iets te laten gebeuren terwijl een klant meekijkt.
import { $, html, icon, put, toast } from './ui.js';

export const AAN = 'bor-demo';
export function demobalk(x) {
  const k = document.createElement('button'); k.type = 'button'; k.id = 'demoknop'; k.dataset.act = 'demomenu'; put(k, html`${icon('eye', 19)}Demo`); document.body.append(k);
  const dlg = $('#dialog');
  Object.assign(x.act, {
    demomenu: () => {
      put(dlg, html`<header><h2>Je geeft een demo</h2><button type="button" class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header><p>Alle gegevens zijn verzonnen. Je kunt alles aanklikken en aanpassen, er wordt niets bewaard. Tip: zet bij Instellingen de naam, kleur en het logo van je klant erin.</p>
        <div class="demokeus"><button type="button" class="btn" data-act="demomeld">${icon('bell', 19)}Laat een bewoner iets melden</button><button type="button" class="btn quiet" data-act="demoterug">${icon('refresh', 19)}Begin opnieuw</button><button type="button" class="btn quiet" data-act="demostop">${icon('back', 19)}Stop de demo</button></div>`);
      if (!dlg.open) dlg.showModal();
    },
    demomeld: () => { const naam = x.PRE.melding(); dlg.close(); toast(`Melding van een bewoner: ${naam} is vol`); },
    demoterug: () => location.reload(),
    demostop: () => { sessionStorage.removeItem(AAN); location.assign('./'); },
  });
}
