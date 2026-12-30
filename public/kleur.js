// De huisstijlkleur van een organisatie, in de app en op de meldpagina.
import { KLEUR } from './shared/extra.js';
import { leesbaar } from './shared/kleur.js';
export { leesbaar };

/** Zet kleur en logo van de organisatie in de app. De kleuren van meldingen veranderen niet mee. */
export function kleed({ kleur, logo }) {
  const r = document.documentElement, eigen = kleur && kleur !== KLEUR, k = eigen ? leesbaar(kleur) : null;
  r.classList.toggle('eigen', !!eigen); for (const v of ['--btn', '--merk']) k ? r.style.setProperty(v, k) : r.style.removeProperty(v); return logo;
}
