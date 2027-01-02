// Over welke wegen de eigen voertuigen mogen. De beheerder kiest het bij Instellingen, het geldt voor iedereen in het bedrijf.
export const VEEGWAGEN = { 50: ['50 km-versie', 'Alle wegen binnen de kom. Geen rijkswegen, en een provinciale weg alleen als het niet anders kan.'], 80: ['80 km-versie', 'Ook over 80-wegen, maar niet over de snelweg.'] };
export const MAAIER = { fietspad: ['Over het fietspad', 'Waar een fietspad ligt, rijdt de maaier daarover. Anders door rustige straten.'], weg: ['Over de weg', 'De maaier blijft van het fietspad af en mijdt drukke wegen.'] };
/** Alles wat niet klopt, wordt de veilige keuze. */
export const voertuigVan = o => ({ veeg: VEEGWAGEN[o?.veeg] ? Number(o.veeg) : 50, maai: Object.hasOwn(MAAIER, o?.maai ?? '') ? o.maai : 'fietspad' });
/** Zo heet de manier van rijden in weg.js. */
export const veegWat = v => v.veeg === 80 ? 'veeg80' : 'veeg', maaiWat = v => v.maai === 'weg' ? 'maaierweg' : 'maaier';
export const voertuigRoutes = [
  ['GET', /^\/voertuigen$/, 'werk|zronde', async k => voertuigVan(await k.instel('voertuig'))],
  ['PUT', /^\/voertuigen$/, 'beheerder', async (k, _, b) => { const o = voertuigVan(b); await k.zetInstel('voertuig', o); return o; }],
];
