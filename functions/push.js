// Bepaalt welk pushbericht naar wie gaat. Los van Firebase zelf, zodat het te testen is.
import { METRICS, TYPES, fmt } from './shared/types.js';
import { duid, meldStap } from './shared/toets.js';
import { PROBLEEM } from './shared/extra.js';

export const regels = eigen => Object.entries(TYPES).flatMap(([type, t]) => t.rules.map(r => ({ type, enabled: 1, ...r, ...eigen?.[`${type}-${r.metric}-${r.severity}`] })));
/** Alleen bekende pushdiensten: het adres komt uit de browser van de gebruiker en mag de server nergens anders heen sturen. */
export const goedAdres = url => { try { const u = new URL(url); return u.protocol === 'https:' && !u.port && !u.username && /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/.test(u.hostname); } catch { return false; } };

/** Een nieuwe meting. Geeft de nieuwe stand en hooguit één bericht. */
export function bijMeting(device, sensor, stand, rules) {
  const { stand: na, nieuw } = meldStap({ ...stand, offline: undefined }, duid(device.type, device.config, sensor.mm, sensor.accu), rules, device);
  delete na.offline; const m = nieuw.sort((a, b) => (b.severity === 'crit') - (a.severity === 'crit') || (b.metric !== 'battery') - (a.metric !== 'battery'))[0];
  return { stand: na, bericht: m && { ernst: m.severity, titel: device.name, tekst: m.metric === 'fill' ? `De bak is ${m.severity === 'crit' ? 'vol' : 'bijna vol'}: ${fmt('fill', m.value)}` : m.metric === 'soil' ? `De boom heeft water nodig: ${fmt('soil', m.value)}` : `${METRICS[m.metric].label} ${fmt(m.metric, m.value)}`, naar: '#apparaat-' + device.id, tag: `d${device.id}` } };
}
export const stil = (device, gezien, now) => !!gezien && now > gezien + (device.config.offline_h ?? 6) * 3600e3;
export const berichtStil = d => ({ ernst: 'warn', titel: d.name, tekst: 'Geen signaal meer van deze sensor', naar: '#apparaat-' + d.id, tag: `d${d.id}` });
export const berichtRit = r => ({ ernst: 'altijd', titel: 'Nieuwe ronde voor jou', tekst: `${r.naam}, ${r.stops.length} ${r.stops.length === 1 ? 'stop' : 'stops'}. Uitgezet door ${r.by}.`, naar: '#rondes', tag: 'rit' });
export const berichtBewoner = (b, naam) => ({ ernst: 'altijd', titel: 'Melding van een bewoner', tekst: `${naam}: ${(PROBLEEM[b.soort] ?? 'probleem').toLowerCase()}`, naar: '#problemen', tag: `b${b.device}` });
/** Wie krijgt dit? wat: 'dringend' of 'alles', gekozen per toestel. */
export const voor = (bericht, toestel) => bericht.ernst === 'altijd' || bericht.ernst === 'crit' || toestel.wat === 'alles';
