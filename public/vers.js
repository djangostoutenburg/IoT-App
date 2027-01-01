// Staat de app nog open als er een nieuwe versie live gaat, dan ververst hij zichzelf. Anders zoekt een oud scherm naar bestanden die er niet meer zijn.
const BEZIG = /^#(navigeer|mail|inlezen)|rijden|maai|keur/; // hier nooit tussendoor verversen
/** Is er iets ingevuld dat je kwijt zou raken? */
const ingevuld = () => !!document.querySelector('dialog[open]') || [...document.querySelectorAll('input:not([type=hidden]):not([type=search]), textarea')].some(e => e === document.activeElement || (/^(checkbox|radio)$/.test(e.type) ? e.checked !== e.defaultChecked : e.value !== e.defaultValue) && e.getClientRects().length);
export async function versBlijven() {
  const sw = navigator.serviceWorker; if (!sw) return; let nieuw = false, had = !!sw.controller, aangeraakt = false, keek = Date.now();
  const ververs = () => { if (nieuw && navigator.onLine && !BEZIG.test(location.hash) && !ingevuld()) { nieuw = false; location.reload(); } };
  sw.addEventListener('controllerchange', () => { if (!had) { had = true; return; } nieuw = true; if (!aangeraakt) ververs(); });
  addEventListener('pointerdown', () => { aangeraakt = true; }, { capture: true, passive: true });
  addEventListener('hashchange', () => setTimeout(ververs)); // bij het wisselen van scherm merk je er het minst van
  const kijk = async () => { if (document.visibilityState !== 'visible') return; aangeraakt = false; ververs(); if (!navigator.onLine || Date.now() - keek < 6e4) return; keek = Date.now(); (await sw.getRegistration().catch(() => null))?.update().catch(() => {}); };
  document.addEventListener('visibilitychange', kijk); setInterval(() => { if (document.visibilityState === 'visible' && navigator.onLine) { keek = Date.now(); sw.getRegistration().then(r => r?.update()).catch(() => {}); } }, 30 * 6e4);
}
