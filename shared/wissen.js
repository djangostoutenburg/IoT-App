// Met een getekend gebied assets of losse vakken kiezen om te verwijderen.
import { bgtIds, punt } from './bgt.js';
import { binnenRing, inGebied, leesVorm } from './vorm.js';

const delen = d => d.config?.vorm?.split('!') ?? [''];
/** Wat er in dit gebied ligt: [{ k, d, i, vorm }]. Een asset uit meer delen telt per deel. ring: [[lat, lng], …] */
export function inRing(ring, devices) {
  const a = ring.map(p => p[0]), b = ring.map(p => p[1]), kader = [Math.min(...a), Math.min(...b), Math.max(...a), Math.max(...b)];
  return devices.flatMap(d => { const l = delen(d); return l.length < 2 ? raakt(ring, kader, { lat: d.lat, lng: d.lng, vorm: l[0] }) ? [{ k: `${d.id}.0`, d, i: 0, vorm: l[0] }] : [] : l.flatMap((vorm, i) => raakt(ring, kader, { ...eerste(vorm), vorm }) ? [{ k: `${d.id}.${i}`, d, i, vorm }] : []); });
}
const raakt = (ring, [z, w, n, o], q) => { const l = q.vorm ? leesVorm(q.vorm)?.[0].ringen[0] ?? [] : []; return [[q.lat, q.lng], ...l].some(([y, x]) => y >= z && y <= n && x >= w && x <= o) && inGebied(ring, q); };
/** Een punt in dit deel zelf. */
export function eerste(vorm) {
  const g = leesVorm(vorm)?.[0]; if (!g) return { lat: NaN, lng: NaN }; const om = r => r.map(([a, b]) => [b, a]);
  const [lng, lat] = g.soort === 'V' ? punt({ type: 'Polygon', coordinates: g.ringen.map(r => om([...r, r[0]])) }) : g.soort === 'L' ? punt({ type: 'LineString', coordinates: om(g.ringen[0]) }) : om(g.ringen[0])[0]; return { lat, lng };
}
/** Verdeelt de keuze: welke assets gaan helemaal weg, en van welke alleen een paar delen. */
export function verdeel(keuze) {
  const per = new Map(); for (const o of keuze) (per.get(o.d.id) ?? per.set(o.d.id, { d: o.d, weg: new Set() }).get(o.d.id)).weg.add(o.i);
  const l = [...per.values()]; return { ...splits(l), alles: l };
}
function splits(l) {
  const heel = l.filter(({ d, weg }) => weg.size === delen(d).length).map(y => y.d), deels = l.filter(({ d, weg }) => weg.size < delen(d).length); return { heel, deels, vakken: deels.reduce((n, y) => n + y.weg.size, 0) };
}
/** Wat er van een asset overblijft zonder deze delen, klaar om op te slaan. */
export function rest({ d, weg }) {
  const l = delen(d), over = l.filter((_, i) => !weg.has(i)), vorm = over.join('!'), ids = bgtIds(d), config = { vorm }; if (ids.length === l.length) config.bgt = ids.filter((_, i) => !weg.has(i)).join(' ');
  return leesVorm(vorm).some(v => v.soort === 'V' && binnenRing(v.ringen[0], [d.lat, d.lng])) ? { config } : { ...eerste(over[0]), config }; // stond het midden in een deel dat weggaat, dan schuift het mee
}
