// De huisstijlkleur van een organisatie, in de app en op de meldpagina.
import { KLEUR } from './shared/extra.js';

const rgb = k => [1, 3, 5].map(i => parseInt(k.slice(i, i + 2), 16));
const licht = k => { const [r, g, b] = rgb(k).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
/** Donker genoeg voor witte letters, anders zijn knoppen niet te lezen. */
export function leesbaar(k) { while (1.05 / (licht(k) + .05) < 4.6) k = '#' + rgb(k).map(v => Math.floor(v * .94).toString(16).padStart(2, '0')).join(''); return k; }
/** Zet kleur en logo van de organisatie in de app. De kleuren van meldingen veranderen niet mee. */
export function kleed({ kleur, logo }) {
  const r = document.documentElement, eigen = kleur && kleur !== KLEUR, k = eigen ? leesbaar(kleur) : null;
  r.classList.toggle('eigen', !!eigen); for (const v of ['--btn', '--merk']) k ? r.style.setProperty(v, k) : r.style.removeProperty(v); return logo;
}
