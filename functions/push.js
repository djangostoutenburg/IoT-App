// Bepaalt welk pushbericht naar wie gaat. Los van Firebase zelf, zodat het te testen is.
import { plaatjes } from './shared/bestel.js';
import { oordeel } from './shared/gebruik.js';
import { WENS } from './shared/interesse.js';
import { METRICS, TAKEN, TYPES, fmt } from './shared/types.js';
import { bekijkBeurt } from './shared/beurt.js';
import { duid, meldStap } from './shared/toets.js';
import { PROBLEEM } from './shared/extra.js';
import { LEER, bekijkBak } from './shared/schatting.js';
export { LEER };

export const regels = eigen => Object.entries(TYPES).flatMap(([type, t]) => t.rules.map(r => ({ type, enabled: 1, ...r, ...eigen?.[`${type}-${r.metric}-${r.severity}`] })));
/** Alleen bekende pushdiensten: het adres komt uit de browser van de gebruiker en mag de server nergens anders heen sturen. */
export const goedAdres = url => { try { const u = new URL(url); return u.protocol === 'https:' && !u.port && !u.username && /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/.test(u.hostname); } catch { return false; } };

/** Een nieuwe meting. Geeft de nieuwe stand en hooguit één bericht. */
export function bijMeting(device, sensor, stand, rules) {
  const { stand: na, nieuw } = meldStap({ ...stand, offline: undefined }, duid(device.type, device.config, sensor.mm, sensor.accu), rules, device);
  delete na.offline; const m = nieuw.sort((a, b) => (b.severity === 'crit') - (a.severity === 'crit') || (b.metric !== 'battery') - (a.metric !== 'battery'))[0];
  return { stand: na, bericht: m && { soort: m.metric === 'fill' ? (m.severity === 'crit' ? 'vol' : 'bijna') : { soil: 'droog', battery: 'accu' }[m.metric] ?? 'meting', ernst: m.severity, titel: device.name, tekst: m.metric === 'fill' ? `De bak is ${m.severity === 'crit' ? 'vol' : 'bijna vol'}: ${fmt('fill', m.value)}` : m.metric === 'soil' ? `De boom heeft water nodig: ${fmt('soil', m.value)}` : `${METRICS[m.metric].label} ${fmt(m.metric, m.value)}`, naar: '#apparaat-' + device.id, tag: `d${device.id}` } };
}
/** Welke bakken nu waarschijnlijk vol zijn, het volst eerst. acties: legingen, gemeld: open meldingen dat een bak vol is. */
export function volleBakken(devices, acties, gemeld, rules, now) {
  const grens = rules.find(r => r.type === 'bin' && r.metric === 'fill' && r.severity === 'crit'); if (!grens?.enabled) return [];
  return devices.filter(d => d.type === 'bin').map(d => ({ d, v: bekijkBak(d, { legingen: acties.filter(a => a.visit === d.id).map(a => ({ ts: a.op ?? a.ts, vol: a.vol ?? null, kijk: a.kijk })), gemeld: gemeld.filter(g => g.device === d.id).map(g => g.ts), rules }, now).d.last.fill }))
    .filter(x => x.v >= grens.value).sort((a, b) => b.v - a.v).map(x => x.d.name);
}
/** Welke andere assets vandaag aan de beurt zijn. Alleen wat er sinds gisteren bij kwam, anders krijg je elke ochtend hetzelfde bericht. */
export const beurtenVandaag = (devices, acties, now) => devices.filter(d => TYPES[d.type]?.taak && !d.config?.public).map(d => ({ d, b: bekijkBeurt(d, { bezoeken: acties.filter(a => a.visit === d.id && !a.kijk).map(a => ({ ts: a.op ?? a.ts, vak: a.vak })) }, now).d }))
  .filter(({ b }) => b.eta && b.eta <= now + 17 * 36e5 && b.eta > now - 7 * 36e5).sort((a, b) => a.b.eta - b.b.eta).map(({ d, b }) => `${d.name} (${TAKEN[b.beurt.taak][0].toLowerCase()})`);
/** Een losse klus voor iemand anders. */
export const berichtVeeg = r => ({ soort: 'ronde', ernst: 'altijd', titel: 'Nieuwe veegroute voor jou', tekst: `${r.naam}, ${(r.meters / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 1 })} km, vanaf ${new Date(r.dag + 'T12:00:00Z').toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })}. Van ${r.by}.`, naar: '#veegroutes', tag: 'veeg' });
export const berichtKlus = k => ({ soort: 'klus', ernst: 'altijd', titel: 'Nieuwe klus voor jou', tekst: `${k.titel}, ${new Date(k.dag + 'T12:00:00Z').toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })}. Van ${k.by}.`, naar: '#planning', tag: 'klus' });
export function berichtOchtend(bakken, beurten = []) {
  const vol = bakken.length === 1 ? '1 bak is waarschijnlijk vol' : `${bakken.length} bakken zijn waarschijnlijk vol`, werk = `${beurten.length} ${beurten.length === 1 ? 'asset is' : 'assets zijn'} aan de beurt`, l = [...bakken, ...beurten];
  return { soort: beurten.length ? 'ochtendwerk' : 'ochtendvol', ernst: 'altijd', titel: !beurten.length ? vol : !bakken.length ? werk : `${bakken.length} ${bakken.length === 1 ? 'bak' : 'bakken'} vol, ${beurten.length} ${beurten.length === 1 ? 'asset' : 'assets'} aan de beurt`, tekst: l.slice(0, 4).join(', ') + (l.length > 4 ? ` en ${l.length - 4} meer` : ''), naar: beurten.length ? '#planning' : '#rondes', tag: 'ochtend' };
}
/** De iPhone zet zelf al "from MijnBOR" onder elke titel; noem de naam daarom niet nog eens. */
export const berichtTest = (nu, tekst, kop) => ({ ernst: 'altijd', titel: kop || (tekst ? 'Nieuw bericht' : 'Testbericht'), tekst: tekst || 'Gelukt! Meldingen komen aan op dit toestel.', naar: '#kaart', tag: 'test' + nu });
export const berichtRit = r => ({ soort: 'ronde', ernst: 'altijd', titel: 'Nieuwe ronde voor jou', tekst: `${r.naam}, ${r.stops.length} ${r.stops.length === 1 ? 'stop' : 'stops'}. Uitgezet door ${r.by}.`, naar: '#rondes', tag: 'rit' });
export const berichtOfferte = o => ({ soort: o.status === 'akkoord' ? 'offerteja' : 'offertenee', ernst: 'altijd', titel: o.status === 'akkoord' ? 'Akkoord op je offerte' : 'Offerte afgewezen', tekst: `${o.org}, offerte ${o.nr}`, naar: '#aanvragen', tag: 'offerte' });
export const berichtFactuur = f => ({ soort: 'factuur', ernst: 'altijd', titel: 'Nieuwe factuur', tekst: `${f.nr}, te betalen voor ${f.verval.split('-').reverse().join('-')}`, naar: '#abonnement', tag: 'factuur' });
export const berichtInteresse = a => ({ soort: 'aanvraag', ernst: 'altijd', titel: 'Nieuwe aanvraag', tekst: `${WENS[a.soort] ?? 'Vraag'}${a.plek === 'locatie' ? ' op locatie' : ''}: ${a.org}`, naar: '#aanvragen', tag: 'interesse' });
export const berichtTicket = (t, titel, soort) => ({ soort, ernst: 'altijd', titel, tekst: `${titel.startsWith('Ticket van') ? '' : 'Je ticket: '}${t.titel}`, naar: '#tickets', tag: 'ticket' });
export const berichtLaat = f => ({ soort: 'factuurlaat', ernst: 'altijd', titel: 'Factuur te laat', tekst: `${f.nr} van ${f.orgnaam}`, naar: '#facturen', tag: 'laat' + f.nr });
export const berichtBestelling = b => ({ soort: 'bestelling', ernst: 'altijd', titel: 'Nieuwe bestelling', tekst: `${b.orgnaam}: ${plaatjes(b.aantal)}`, naar: '#plaatjes', tag: 'bestelling' });
export const berichtBestelklaar = b => ({ soort: 'bestelklaar', ernst: 'altijd', titel: 'Je plaatjes zijn onderweg', tekst: `${plaatjes(b.aantal)} naar ${b.aan.adres}, ${b.aan.plaats}`, naar: '#plaatjes', tag: 'bestelklaar' });
export const berichtAfhaken = l => ({ soort: 'afhaken', ernst: 'altijd', titel: l.length === 1 ? `${l[0].naam} haakt af` : `${l.length} klanten haken af`, tekst: l.length === 1 ? oordeel(l[0].g).waarom : l.map(y => y.naam).join(', ').slice(0, 150), naar: '#bedrijven', tag: 'afhaken' });
/** Eén keer per dag, zolang het niet lukt. */
export const berichtRapportfout = fout => ({ soort: 'factuurfout', ernst: 'altijd', titel: 'Maandrapport niet gemaild', tekst: fout, naar: '#facturen', tag: 'rapportfout' });
export const berichtMailfout = n => ({ soort: 'factuurfout', ernst: 'altijd', titel: 'Factuur niet gemaild', tekst: `${n} ${n === 1 ? 'factuur kon' : 'facturen konden'} niet worden verstuurd`, naar: '#facturen', tag: 'mailfout' });
export const berichtProbleem = (p, naam) => ({ soort: 'probleem', ernst: 'altijd', titel: 'Probleem gemeld', tekst: `${naam ?? 'Op de kaart geprikt'}: ${(PROBLEEM[p.soort] ?? 'probleem').toLowerCase()}`, naar: '#problemen', tag: `p${p.device ?? p.lat}` });
export const berichtBewoner = (b, naam) => ({ soort: 'bewoner', ernst: 'altijd', titel: 'Melding van een bewoner', tekst: `${naam}: ${(PROBLEEM[b.soort] ?? 'probleem').toLowerCase()}`, naar: '#problemen', tag: `b${b.device}` });
/** Wie krijgt dit? wat: 'dringend' of 'alles', gekozen per toestel. */
export const voor = (bericht, toestel) => bericht.ernst === 'altijd' || bericht.ernst === 'crit' || toestel.wat === 'alles';
