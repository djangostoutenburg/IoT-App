// De huisstijlkleur leesbaar maken: voor de app, de meldpagina en de rapporten.
const rgb = k => [1, 3, 5].map(i => parseInt(k.slice(i, i + 2), 16));
const licht = k => { const [r, g, b] = rgb(k).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
const maal = (k, f) => '#' + rgb(k).map(v => Math.floor(v * f).toString(16).padStart(2, '0')).join('');
/** Donker genoeg voor witte letters, anders zijn knoppen niet te lezen. */
export function leesbaar(k) { while (1.05 / (licht(k) + .05) < 4.6) k = maal(k, .94); return k; }
/** Dezelfde kleur, flink donkerder. */
export const donker = k => maal(k, .5);
/** Dezelfde kleur, bijna wit. */
export const zacht = k => '#' + rgb(k).map(v => Math.round(255 - (255 - v) * .1).toString(16).padStart(2, '0')).join('');
