// NFC-tags koppelen. Op de tag komt dezelfde link als in de QR-code, dus blokkeren en een nieuwe code maken gelden ook voor de tag.
// Een Android-telefoon beschrijft de tag zelf (Web NFC in Chrome). Een iPhone laat dat aan een webapp niet toe: daar plak je de link in een gratis NFC-app.
import { heeftCode } from './shared/types.js';
import { leesBord } from './shared/extra.js';
import { html, put, $, icon, toast } from './ui.js';

const kop = t => html`<header><h2>${t}</h2><button class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>`;
const FOUT = { NotAllowedError: 'Geef MijnBOR toestemming voor NFC in de instellingen van Chrome.', NotSupportedError: 'Deze telefoon heeft geen NFC.', NotReadableError: 'NFC staat uit. Zet het aan bij de instellingen van je telefoon.',
  NetworkError: 'Dat lukte niet. Houd de telefoon stil tegen de tag. Lukt het steeds niet, dan staat de tag al op slot.' };
export const uitleg = e => new Error(FOUT[e.name] ?? 'De tag werkt niet mee. Probeer het opnieuw.');
export const kanNfc = () => 'NDEFReader' in window;
/** Waar de QR-code en de NFC-tag naartoe wijzen. */
export const adresVan = x => x.CLOUD?.meld || (x.PRE ? 'https://mijn-bor.web.app' : location.origin);
/** De code uit het bericht van een tag, of null. */
export function codeVan(bericht) {
  for (const r of bericht.records) if (r.recordType === 'url' || r.recordType === 'absolute-url') try { const c = leesBord(new URL(new TextDecoder().decode(r.data)).searchParams.get('b')); if (c) return c; } catch { /* geen adres */ }
  return null;
}
/** Luistert naar tags tot signal stopt. Zolang dat loopt, opent de telefoon de link op de tag niet zelf. */
export async function luister(signal, f) { const r = new window.NDEFReader(); r.onreading = e => f(codeVan(e.message)); await r.scan({ signal }); return r; }

export function nfc(x) {
  const dlg = $('#dialog'); let bezig = null; const stop = () => { bezig?.abort(); bezig = null; }; dlg.addEventListener('close', () => { if (!dlg.open || !$('.nfcvak')) stop(); }); // sluiten komt soms pas aan als er al een nieuw venster open is
  const open = h => { put(dlg, h); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }, zeg = t => { const s = $('#nstand'); if (s) s.textContent = t; };
  const link = id => `${adresVan(x)}/?b=${x.S.borden[id]}`, zonder = () => x.S.devices.filter(d => !d.config.public && heeftCode(d.type) && !d.nfc && !d.blok).sort((a, b) => a.name.localeCompare(b.name, 'nl', { numeric: true }));
  const asset = id => { const d = x.byId(id); if (!d) throw new Error('Deze asset bestaat niet meer'); return d; };

  async function koppel(id) {
    stop(); const d = asset(id); if (d.blok) throw new Error('De code van deze asset is geblokkeerd. Zet hem eerst weer aan.');
    if (!x.S.borden[id]) { await x.api('POST', '/borden', { devices: [d.id] }); await x.load(); }
    open(html`${kop('NFC-tag koppelen')}<div class="nfcvak"><span>${icon('nfc', 38)}</span><b>${d.name}</b>${d.nfc && html`<p class="note">Hier is al een tag gekoppeld. Een tweede of nieuwe tag mag ook.</p>`}</div>
      ${kanNfc() ? html`<p class="note" id="nstand" role="status">Tik op de knop en houd daarna de achterkant van je telefoon tegen de tag.</p><div class="acts"><button class="btn" data-act="nfcschrijf" data-id="${id}">Koppel tag</button></div>`
      : html`<p>Op een iPhone kan alleen een aparte app een tag beschrijven. Gebruik de gratis app <b>NFC Tools</b> uit de App Store.</p><ol class="stappen"><li>Kopieer de link van deze asset.<button class="btn quiet" data-act="nfckopie" data-id="${id}">Kopieer link</button></li><li>Open NFC Tools, tik op <b>Write</b>, voeg een <b>URL</b> toe en plak de link.</li><li>Tik op <b>Write</b> en houd de bovenkant van je iPhone tegen de tag.</li><li>Test hem: houd je iPhone tegen de tag. De meldpagina moet openen.</li><li>Zet de tag op slot in NFC Tools, bij <b>Other</b>. Dat kan niet meer terug.</li></ol>
        <div class="acts"><button class="btn" data-act="nfcklaar" data-id="${id}">De tag werkt</button></div><p class="note">Met een Android-telefoon en Chrome gaat het koppelen direct in deze app.</p>`}${x.PRE && html`<p class="note">Voorbeeld: in deze proefversie opent de tag nog niets.</p>`}`);
  }
  async function gekoppeld(id) {
    await x.api('POST', `/borden/${id}/nfc`); await x.load(); x.refresh(); const over = zonder().filter(d => String(d.id) !== String(id)), n = over.find(d => d.type === x.byId(id)?.type) ?? over[0];
    open(html`${kop('Tag gekoppeld')}<div class="nfcvak goed"><span>${icon('check', 38)}</span><b>${asset(id).name}</b></div>${kanNfc() && html`<p class="note" id="nstand" role="status">Zet de tag nog op slot, dan kan niemand er een andere link op zetten. Dat kan niet meer terug.</p>`}
      <div class="acts">${kanNfc() && html`<button class="btn" data-act="nfcslot" data-id="${id}">${icon('lock', 18)}Zet op slot</button>`}${n && html`<button class="btn quiet" data-act="nfc" data-id="${n.id}">Volgende: ${n.name}</button>`}<button class="btn quiet" data-act="wclose">Klaar</button></div>${n && html`<p class="note">Nog ${over.length} ${over.length === 1 ? 'asset' : 'assets'} zonder tag.</p>`}`);
  }
  const begin = () => { stop(); return (bezig = new AbortController()).signal; };
  return {
    nfc: e => koppel(e.dataset.id),
    nfckopie: async e => { try { await navigator.clipboard.writeText(link(e.dataset.id)); toast('Link gekopieerd'); } catch { prompt('Kopieer deze link', link(e.dataset.id)); } },
    nfcklaar: e => gekoppeld(e.dataset.id),
    nfcschrijf: async e => {
      const id = e.dataset.id, signal = begin();
      try { const r = await luister(signal, () => {}); zeg('Houd je telefoon nu tegen de tag…'); await r.write({ records: [{ recordType: 'url', data: link(id) }] }, { signal }); }
      catch (f) { if (signal.aborted) return; stop(); const u = uitleg(f); zeg(u.message); throw u; }
      navigator.vibrate?.(80); await gekoppeld(id); // het luisteren loopt door, anders opent de telefoon meteen de link
    },
    nfcslot: async e => {
      const id = e.dataset.id, code = x.S.borden[id], signal = begin(), knop = e; let al = false;
      try {
        const r = new window.NDEFReader(); await luister(signal, async c => {
          if (al) return; if (c !== code) return zeg('Dit is niet de tag van deze asset. Houd je telefoon tegen de juiste tag.'); al = true;
          try { await r.makeReadOnly({ signal }); if (signal.aborted) return; zeg('De tag staat op slot. Hij is klaar om op te hangen.'); knop.remove(); navigator.vibrate?.(80); } catch (f) { al = false; if (!signal.aborted) zeg(uitleg(f).message); }
        }); zeg('Houd je telefoon nog een keer tegen de tag…');
      } catch (f) { if (signal.aborted) return; stop(); const u = uitleg(f); zeg(u.message); throw u; }
    },
  };
}
