// Veegroutes: welke wegen er in een gebied liggen (BGT, laag wegdeel), hoe lang het vegen duurt, wie het doet en wat er al schoon is.
// Een route is een licht document (naam, wie, wanneer, voortgang) met de vormen van alle stukken weg in een apart document 'veegkaarten', want dat kan groot zijn.
import { isBgtId, punt } from './bgt.js';
import { BUITEN, inVlak, perkVan } from './gebied.js';
import { dagVan, isDag, plusDag, tussenDagen } from './plan.js';
import { heeft, zonderNamen } from './rechten.js';
import { binnenRing, isVorm, leesVorm, vlakkenUit, vormVan } from './vorm.js';

/** Soorten weg, elk met een vaste letter, de namen in de BGT en een kleur. aan: standaard mee. rij: een rijbaan, met aan twee kanten een goot. */
export const WEGEN = {
  w: { naam: 'Rijbaan', uitleg: 'Straten in de wijk', bgt: ['rijbaan lokale weg'], kleur: '#3b6fd4', aan: true, rij: true },
  g: { naam: 'Doorgaande weg', uitleg: 'Vaak van de provincie', bgt: ['rijbaan regionale weg', 'rijbaan autoweg'], kleur: '#1f3f8f', rij: true },
  f: { naam: 'Fietspad', uitleg: 'Vrijliggende fietspaden', bgt: ['fietspad'], kleur: '#c2452d', aan: true },
  v: { naam: 'Voetpad', uitleg: 'Stoepen en looppaden', bgt: ['voetpad'], kleur: '#8a6a1f' },
  z: { naam: 'Voetgangersgebied', uitleg: 'Pleinen en winkelstraten', bgt: ['voetgangersgebied'], kleur: '#b0388f' },
  e: { naam: 'Woonerf', uitleg: 'Stapvoets, geen stoep', bgt: ['woonerf'], kleur: '#0f8a8a' },
  p: { naam: 'Parkeervak', uitleg: 'Vakken langs de weg en pleinen', bgt: ['parkeervlak'], kleur: '#6d4bc4' },
  i: { naam: 'Inrit', uitleg: 'Opritten over de stoep', bgt: ['inrit'], kleur: '#5d6b73' },
  b: { naam: 'Busbaan', uitleg: 'Eigen baan voor bus of tram', bgt: ['OV-baan'], kleur: '#a15c00', rij: true },
  t: { naam: 'Trap', uitleg: 'Alleen met de hand', bgt: ['voetpad op trap'], kleur: '#44546a' },
};
/** Waarmee je veegt: breedte in meters en snelheid tijdens het vegen in km per uur. Dit zijn schattingen; je past ze zelf aan. */
export const MACHINES = { klein: ['Kleine veegmachine', 1.5, 6], middel: ['Middelgrote veegmachine', 2, 8], groot: ['Grote veegwagen', 2.4, 10], hand: ['Met de hand', 1, 1.5] };
export const HERHAAL = [[0, 'Eén keer'], [7, 'Elke week'], [14, 'Elke 2 weken'], [28, 'Elke 4 weken'], [42, 'Elke 6 weken'], [91, 'Elk kwartaal'], [182, 'Elk half jaar'], [365, 'Elk jaar']];
export const MAX_STUKKEN = 8000, MAX_TEKST = 900000, MAX_VAKKEN = 170, GENOEG = .8, TEHARD = 5.5; // sneller dan 20 km/u is rijden, geen vegen
const M = 111195, rad = Math.PI / 180, need = (ok, msg) => { if (!ok) throw new Error(msg); };

/* ---------- wegen ophalen ---------- */
const VAK = 16, N = 2 ** VAK, lngVan = x => x / N * 360 - 180, latVan = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / N))) * 180 / Math.PI;
const vakX = lng => Math.floor((lng + 180) / 360 * N), vakY = lat => Math.floor((1 - Math.asinh(Math.tan(lat * rad)) / Math.PI) / 2 * N);
/** De kaartvakken (ongeveer 370 meter) die dit gebied raken: [[x, y], …]. delen: [{ vorm }]. Stopt zodra het er te veel zijn. */
export function vakkenBij(delen, max = MAX_VAKKEN) {
  const uit = new Map();
  for (const d of delen) for (const { ringen } of leesVorm(d.vorm, 4e5) ?? []) {
    const la = ringen[0].map(p => p[0]), ln = ringen[0].map(p => p[1]), x0 = vakX(Math.min(...ln)), x1 = vakX(Math.max(...ln)), y0 = vakY(Math.max(...la)), y1 = vakY(Math.min(...la)); if ((x1 - x0 + 1) * (y1 - y0 + 1) > max * 12) return null;
    const rand = new Set(); ringen[0].forEach(([ay, ax], i) => { const [by, bx] = ringen[0][(i + 1) % ringen[0].length], n = Math.ceil(Math.max(Math.abs(bx - ax) / .0012, Math.abs(by - ay) / .0008, 1)); for (let k = 0; k < n; k++) rand.add(vakX(ax + (bx - ax) * k / n) + '/' + vakY(ay + (by - ay) * k / n)); });
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) if (!uit.has(x + '/' + y) && (rand.has(x + '/' + y) || inVlak(d.vorm, { lat: latVan(y + .5), lng: lngVan(x + .5) }))) uit.set(x + '/' + y, [x, y]);
    if (uit.size > max) return null;
  }
  return [...uit.values()];
}
/** De adressen voor één soort weg in één vak. Alleen wat er nu ligt. */
export const wegAdressen = (soort, x, y, nu = Date.now()) => WEGEN[soort].bgt.map(functie => 'https://api.pdok.nl/lv/bgt/ogc/v1/collections/wegdeel/items?' + new URLSearchParams({ f: 'json', limit: 1000, bbox: [lngVan(x), latVan(y + 1), lngVan(x + 1), latVan(y)].map(v => v.toFixed(6)).join(','), datetime: new Date(Math.floor(nu / 36e5) * 36e5).toISOString().replace('.000', ''), functie }));
/** Een korte vaste code voor een stuk weg, uit het nummer in de BGT. */
export function code(id) { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < id.length; i++) { const c = id.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ a >>> 16, 2246822507) ^ Math.imul(b ^ b >>> 13, 3266489909); b = Math.imul(b ^ b >>> 16, 2246822507) ^ Math.imul(a ^ a >>> 13, 3266489909); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36); }
/** Maakt van het antwoord van PDOK een lijst stukken weg. */
export const wegdelen = (soort, antwoord) => (antwoord.features ?? []).flatMap(f => { const p = f.properties; if (!isBgtId(p.lokaal_id) || p.eind_registratie || !f.geometry?.type.endsWith('Polygon')) return []; const c = punt(f.geometry), vorm = vormVan(f.geometry); return vorm ? [stuk(soort, code(p.lokaal_id), vorm, { lat: c[1], lng: c[0] })] : []; });
/** Eén stuk weg met zijn maten. Lengte en breedte volgen uit oppervlak en omtrek, alsof het een strook is. */
export function stuk(s, k, vorm, plek) {
  const ringen = leesVorm(vorm)[0].ringen, [y0, x0] = ringen[0][0], kx = Math.cos(y0 * rad) * M; let m2 = 0, om = 0;
  ringen.forEach((r, n) => { let a = 0; r.forEach(([y, x], i) => { const [v, u] = r[(i + 1) % r.length], ax = (x - x0) * kx, ay = (y - y0) * M, bx = (u - x0) * kx, by = (v - y0) * M; a += ax * by - bx * ay; om += Math.hypot(bx - ax, by - ay); }); m2 += (n ? -1 : 1) * Math.abs(a) / 2; });
  m2 = Math.max(m2, .1); const h = om / 2, l = (h + Math.sqrt(Math.max(0, h * h - 4 * m2))) / 2; let q = plek;
  if (!q) { const p = punt({ type: 'Polygon', coordinates: ringen.map(r => [...r, r[0]].map(([a, b]) => [b, a])) }); q = { lat: p[1], lng: p[0] }; }
  return { s, k, vorm, ringen, lat: q.lat, lng: q.lng, m2, l, b: m2 / l };
}

/* ---------- bewaren als tekst ---------- */
/** Alle stukken als één tekst: per regel de letter van de soort, de code en de vorm. */
export const pakStukken = l => l.map(q => `${q.s}${q.k}:${q.vorm}`).join('\n');
const REGEL = /^([a-z])([0-9a-z]{1,12}):(V[?-~ ]{2,})$/;
export const leesStukken = t => t.split('\n').map(r => { const m = REGEL.exec(r); need(m && WEGEN[m[1]] && isVorm(m[3]), 'Deze route is niet te lezen'); return stuk(m[1], m[2], m[3]); });
const TEKENS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** Welke stukken klaar zijn, als korte tekst: elk teken zegt het van zes stukken. */
export function pakKlaar(set, n) { let s = ''; for (let i = 0; i < n; i += 6) { let v = 0; for (let j = 0; j < 6; j++) if (set.has(i + j)) v |= 1 << j; s += TEKENS[v]; } return s; }
export function leesKlaar(t, n = Infinity) { const set = new Set(); [...t ?? ''].forEach((c, i) => { const v = TEKENS.indexOf(c); for (let j = 0; j < 6; j++) if (v >> j & 1 && i * 6 + j < n) set.add(i * 6 + j); }); return set; }

/* ---------- rekenen ---------- */
/** Hoe vaak je over een stuk moet. Alleen de goten: een rijbaan aan twee kanten, al het andere over de hele breedte. */
export const keren = (q, { breed, hoe }) => hoe === 'goot' && WEGEN[q.s].rij ? q.b > breed * 1.5 ? 2 : 1 : Math.max(1, Math.ceil(q.b / breed - .25));
const afstand = (a, b) => Math.hypot((b.lng - a.lng) * Math.cos(a.lat * rad), b.lat - a.lat) * M;
/** Zet de stukken in een handige volgorde: steeds het dichtstbijzijnde stuk dat nog niet geweest is. Begint aan de rand, zodat er geen los stuk overblijft. */
export function opVolgorde(l, begin) {
  if (l.length < 2) return [...l]; const kx = Math.cos(l[0].lat * rad) * M, C = 70, vak = new Map(), cel = q => [Math.floor(q.lng * kx / C), Math.floor(q.lat * M / C)], sleutel = (x, y) => x * 1e7 + y;
  for (const q of l) { const s = sleutel(...cel(q)); (vak.get(s) ?? vak.set(s, new Set()).get(s)).add(q); }
  const mid = { lat: l.reduce((s, q) => s + q.lat, 0) / l.length, lng: l.reduce((s, q) => s + q.lng, 0) / l.length }; let nu = begin ? l.reduce((a, b) => afstand(begin, b) < afstand(begin, a) ? b : a) : l.reduce((a, b) => afstand(mid, b) > afstand(mid, a) ? b : a); const uit = [], xs = l.map(q => cel(q)[0]), ys = l.map(q => cel(q)[1]), ver = Math.max(xs.reduce((a, b) => Math.max(a, b)) - xs.reduce((a, b) => Math.min(a, b)), ys.reduce((a, b) => Math.max(a, b)) - ys.reduce((a, b) => Math.min(a, b))) + 1;
  while (nu) {
    uit.push(nu); const [x, y] = cel(nu), s = sleutel(x, y), v = vak.get(s); v.delete(nu); if (!v.size) vak.delete(s); if (uit.length === l.length) break;
    let best = null, d = Infinity;
    for (let r = 0; r <= ver && (r - 1) * C < d; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j += Math.abs(i) === r ? 1 : Math.max(1, 2 * r)) for (const q of vak.get(sleutel(x + i, y + j)) ?? []) { const e = afstand(nu, q) + (q.s === nu.s ? 0 : 12); if (e < d) { d = e; best = q; } }
    nu = best;
  }
  return uit;
}
/** Wat een route inhoudt: meters vegen, meters ertussen, oppervlak, en hoe lang het ongeveer duurt. */
export function rekenen(l, m) {
  let veeg = 0, los = 0, m2 = 0; const per = {}; l.forEach((q, i) => { const e = q.l * keren(q, m); veeg += e; m2 += q.m2; const p = per[q.s] ??= { n: 0, m: 0, m2: 0 }; p.n++; p.m += q.l; p.m2 += q.m2; if (i) los += Math.max(0, afstand(l[i - 1], q) - (l[i - 1].l + q.l) / 2); });
  return { veeg, los, m2, per, min: (veeg / (m.kmu * 1000) + los / 15000) * 60 };
}
/** Een ruwe buitenlijn om alle stukken, voor op het overzicht. */
export function omtrek(l) {
  const p = l.flatMap(q => q.ringen[0].map(([a, b]) => [b, a])).sort((a, b) => a[0] - b[0] || a[1] - b[1]), kruis = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), helft = r => { const h = []; for (const q of r) { while (h.length > 1 && kruis(h.at(-2), h.at(-1), q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
  const h = [...helft(p), ...helft([...p].reverse())]; return vlakkenUit({ type: 'Polygon', coordinates: [[...h, h[0]]] }, 600) ?? '';
}

/* ---------- wanneer ---------- */
/** De volgende keer: vanaf de geplande dag steeds een periode verder, tot na vandaag. Zo blijft een maandagronde op maandag. */
export function volgendeDag(dag, elke, vandaag = dagVan(Date.now())) { if (!elke) return dag; let d = plusDag(dag, elke); while (tussenDagen(vandaag, d) <= 0) d = plusDag(d, elke); return d; }
/** Waar een route staat: bezig, telaat, vandaag, straks of klaar (één keer, en gedaan). over: hoeveel dagen het nog duurt. */
export function standVan(r, vandaag = dagVan(Date.now())) { const over = tussenDagen(vandaag, r.dag); if (r.beurt) return { s: 'bezig', over }; if (!r.elke && r.laatst) return { s: 'klaar', over }; return { s: over < 0 ? 'telaat' : over ? 'straks' : 'vandaag', over }; }
/** Wie deze route mag rijden: wie hem heeft, wie het werk verdeelt, en als hij van niemand is wie zelf rondes mag kiezen. */
export const magVegen = (me, r) => heeft(me, 'werk') && (String(r.voor) === String(me.id) || heeft(me, 'ronde') || !r.voor && heeft(me, 'vrij'));

/* ---------- bijhouden waar je hebt geveegd ---------- */
/** Volgt de gps en zegt welke stukken schoon zijn. Alleen het stuk waar je op rijdt telt, zodat de stoep ernaast niet meedoet. Een brede rijbaan moet twee keer: heen en terug, of later nog eens. */
export function veger(stukken, m, klaar = new Set()) {
  if (!stukken.length) return { rijd: () => [], deel: () => 0, bij: () => -1, klaar }; const [y0, x0] = [stukken[0].lat, stukken[0].lng], kx = Math.cos(y0 * rad) * M, C = 25, vak = new Map(), xy = (lat, lng) => [(lng - x0) * kx, (lat - y0) * M], sl = (x, y) => (x + 5e5) * 1e6 + y + 5e5, info = stukken.map(() => null);
  stukken.forEach((q, i) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [la, ln] of q.ringen[0]) { const [x, y] = xy(la, ln); a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); } for (let x = Math.floor((a - 6) / C); x <= (c + 6) / C; x++) for (let y = Math.floor((b - 6) / C); y <= (d + 6) / C; y++) { const s = sl(x, y); (vak.get(s) ?? vak.set(s, []).get(s)).push(i); } });
  /** Punten langs de rand van een stuk, elke 4 meter. Pas maken als je er rijdt. */
  const van = i => { if (info[i]) return info[i]; const p = [], r = stukken[i].ringen[0]; r.forEach((a, n) => { const [ax, ay] = xy(...a), [bx, by] = xy(...r[(n + 1) % r.length]), k = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 4)); for (let j = 0; j < k; j++) p.push([ax + (bx - ax) * j / k, ay + (by - ay) * j / k]); }); return info[i] = { p, n: new Uint8Array(p.length), t: new Float64Array(p.length), h: new Float32Array(p.length), nodig: Math.min(2, WEGEN[stukken[i].s].rij ? keren(stukken[i], m) : 1) }; };
  const rand = (i, x, y) => { let best = 1e9; const r = stukken[i].ringen[0]; for (let n = 0; n < r.length; n++) { const [ax, ay] = xy(...r[n]), [bx, by] = xy(...r[(n + 1) % r.length]), dx = bx - ax, dy = by - ay, g = dx * dx + dy * dy, t = g ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / g)) : 0; best = Math.min(best, Math.hypot(ax + dx * t - x, ay + dy * t - y)); } return best; };
  /** Het stuk waar deze plek op ligt, of anders het dichtstbijzijnde binnen 6 meter. */
  const op = (x, y) => { let wie = -1, ver = 6; for (const i of vak.get(sl(Math.floor(x / C), Math.floor(y / C))) ?? []) { const la = y0 + y / M, ln = x0 + x / kx; if (binnenRing(stukken[i].ringen[0], [la, ln])) return i; const d = rand(i, x, y); if (d < ver) { ver = d; wie = i; } } return wie; };
  const deel = i => { const f = info[i]; if (klaar.has(i)) return 1; if (!f) return 0; let n = 0; for (const v of f.n) n += Math.min(v, f.nodig); return n / (f.n.length * f.nodig); };
  return {
    klaar, deel, bij: p => op(...xy(...p)),
    /** Van a naar b gereden, beide [lat, lng]; t in milliseconden. Geeft de nummers van de stukken die nu net schoon zijn. */
    rijd(a, b, t) {
      const [ax, ay] = xy(...a), [bx, by] = xy(...b), lang = Math.hypot(bx - ax, by - ay), koers = Math.atan2(bx - ax, by - ay), n = Math.max(1, Math.ceil(lang / 3)), uit = [];
      for (let j = 1; j <= n; j++) {
        const x = ax + (bx - ax) * j / n, y = ay + (by - ay) * j / n, i = op(x, y); if (i < 0 || klaar.has(i)) continue; const f = van(i), R = Math.min(14, Math.max(stukken[i].b, m.breed) + 2);
        f.p.forEach(([u, v], k) => { if (Math.hypot(u - x, v - y) > R) return; if (!f.n[k]) { f.n[k] = 1; f.t[k] = t; f.h[k] = koers; } else if (f.n[k] < f.nodig) { const om = Math.cos(koers - f.h[k]) < -.5; if (t - f.t[k] > (om ? 5000 : 60000)) f.n[k]++; } });
        let g = 0; for (const v of f.n) if (v >= f.nodig) g++; if (g >= f.n.length * GENOEG) { klaar.add(i); uit.push(i); }
      }
      return uit;
    },
  };
}

/* ---------- opslaan ---------- */
const getal = (v, van, tot, wat) => { v = Number(v); need(Number.isFinite(v) && v >= van && v <= tot, `${wat}: kies ${van} tot ${tot}`.replaceAll('.', ',')); return v; }, tekst = (v, max, wat) => { v = String(v ?? '').trim(); need(v.length <= max, `${wat} is te lang, houd het onder ${max} tekens`); return v; };
/** Wat er bij een route in te vullen is, gecontroleerd. */
export function routeIn(b) {
  const naam = tekst(b.naam, 80, 'De naam'); need(naam, 'Geef de route een naam'); need(/^#[0-9a-f]{6}$/i.test(b.kleur ?? ''), 'Kies een kleur'); need(isDag(b.dag) && Math.abs(tussenDagen(dagVan(Date.now()), b.dag)) <= 3660, 'Kies een datum'); need(HERHAAL.some(([n]) => n === b.elke), 'Kies hoe vaak'); need(['goot', 'vlak'].includes(b.machine?.hoe), 'Kies wat je veegt');
  return { naam, kleur: b.kleur.toLowerCase(), notitie: tekst(b.notitie, 300, 'De notitie'), dag: b.dag, elke: b.elke, voor: String(b.voor ?? ''), voor_naam: b.voor ? tekst(b.voor_naam, 120, 'De naam') : '', machine: { hoe: b.machine.hoe, breed: getal(b.machine.breed, .5, 6, 'Veegbreedte'), kmu: getal(b.machine.kmu, .5, 25, 'Snelheid') } };
}
/** De kaart van een route: de stukken in volgorde, en het gebied waar ze uit komen. */
function kaartIn(b, wat) {
  need(typeof b.stukken === 'string' && b.stukken.length <= MAX_TEKST, 'Deze route is te groot. Kies een kleiner gebied of minder soorten weg'); need(b.stukken, 'Kies eerst welke wegen je wilt vegen'); const l = leesStukken(b.stukken); need(l.length <= MAX_STUKKEN, 'Deze route is te groot. Kies een kleiner gebied of minder soorten weg');
  need(new Set(l.map(q => q.k)).size === l.length, 'Er staat een stuk weg dubbel in'); need(l.every(q => Math.abs(q.lat) <= 90 && Math.abs(q.lng) <= 180), 'Deze route is niet te lezen');
  const delen = (Array.isArray(b.delen) ? b.delen : []).slice(0, 60).map(d => ({ naam: tekst(d.naam, 80, 'De naam'), code: /^[A-Z]{2}\w{4,10}$/.test(d.code ?? '') ? d.code : '', vorm: d.vorm })); need(delen.every(d => isVorm(d.vorm, 4e5)), 'Dit gebied is niet te lezen'); const gebied = JSON.stringify(delen);
  const m = rekenen(l, wat.machine), mid = { lat: l.reduce((s, q) => s + q.lat, 0) / l.length, lng: l.reduce((s, q) => s + q.lng, 0) / l.length };
  return { l, kaart: { stukken: b.stukken, gebied: gebied.length + b.stukken.length <= MAX_TEKST + 6e4 ? gebied : '[]' }, licht: { n: l.length, meters: Math.round(m.veeg), min: Math.round(m.min), m2: Math.round(m.m2), soorten: Object.keys(m.per).join(''), omtrek: omtrek(l), lat: +mid.lat.toFixed(6), lng: +mid.lng.toFixed(6) } };
}
/** Klopt deze route met het gebied van wie hem maakt en van wie hem krijgt? */
function pasIn(k, voor, naam, l) {
  need(!k.perk || l.every(k.perk), BUITEN); const perk = voor && perkVan(voor, k.open('gebieden') ?? []); if (!perk) return; const n = l.filter(q => !perk(q)).length;
  need(!n, `${naam || 'Deze collega'} werkt alleen in een eigen gebied. ${n === 1 ? '1 stuk weg ligt' : `${n} stukken weg liggen`} daarbuiten.`);
}
const vind = (k, id) => { const r = k.open('veegroutes').find(y => String(y.id) === id); need(r, 'Deze route bestaat niet meer'); return r; };
const mijnRoute = (k, id) => { const r = vind(k, id); need(magVegen(k.me, r), 'Deze route is van een collega'); return r; }, klaarIn = (v, n) => { need(typeof v === 'string' && v.length <= Math.ceil(n / 6) && /^[\w-]*$/.test(v), 'De voortgang is niet te lezen'); return leesKlaar(v, n); };
const inzien = (k, id) => { const r = vind(k, id); need(heeft(k.me, 'zteam|ronde') || !r.voor || String(r.voor) === String(k.me.id), 'Deze route is van een collega'); return r; };

export const veegRoutes = [
  ['GET', /^\/veegroutes\/(\d+)\/kaart$/, 'zronde', async (k, id) => { inzien(k, id); const r = await k.een('veegkaarten', id); need(r, 'De kaart van deze route is er niet meer'); return { stukken: r.stukken, gebied: JSON.parse(r.gebied || '[]') }; }],
  ['GET', /^\/veegroutes\/(\d+)\/log$/, 'zronde', async (k, id) => { inzien(k, id); return zonderNamen(k.me, (await k.van('veeglog', Number(id), 'route')).sort((a, b) => b.ts - a.ts).slice(0, 60)); }],
  ['POST', /^\/veegroutes$/, 'ronde', async (k, _, b) => {
    need(k.projects().some(p => p.id === b.project), 'Project niet gevonden'); need(k.open('veegroutes').length < 300, 'Er zijn al 300 veegroutes. Verwijder er eerst een paar'); const r = routeIn(b), { l, kaart, licht } = kaartIn(b, r); pasIn(k, r.voor, r.voor_naam, l); const id = k.id();
    await k.zet('veegkaarten', id, { ...kaart, by: k.me.name, ts: k.NU }); // eerst de kaart: gaat het daarna mis, dan staat er geen route zonder wegen
    await k.zet('veegroutes', id, { ...r, ...licht, project: b.project, versie: 1, beurt: null, laatst: 0, laatst_by: '', by: k.me.name, ts: k.NU, status: 'open' }); return { id };
  }],
  ['PUT', /^\/veegroutes\/(\d+)$/, 'ronde', async (k, id, b) => {
    const oud = vind(k, id), r = routeIn(b); need(!k.perk || k.perk(oud), BUITEN); let meer = {};
    if (b.stukken !== undefined) { const { l, kaart, licht } = kaartIn(b, r); pasIn(k, r.voor, r.voor_naam, l); await k.wijzig('veegkaarten', id, { ...kaart }); meer = { ...licht, versie: oud.versie + 1, beurt: null }; } // andere stukken: wat al klaar was, klopt niet meer
    else if (r.voor !== oud.voor || r.machine.breed !== oud.machine.breed || r.machine.kmu !== oud.machine.kmu || r.machine.hoe !== oud.machine.hoe) { const l = leesStukken((await k.een('veegkaarten', id)).stukken); pasIn(k, r.voor, r.voor_naam, l); const m = rekenen(l, r.machine); meer = { meters: Math.round(m.veeg), min: Math.round(m.min) }; }
    await k.wijzig('veegroutes', id, { ...r, ...meer, by: k.me.name }); return { ok: true };
  }],
  // Onderweg: hoe ver je bent, zodat de planner live meekijkt en je later verder kunt.
  ['POST', /^\/veegroutes\/(\d+)\/stand$/, 'werk', async (k, id, b) => {
    const r = mijnRoute(k, id), klaar = klaarIn(b.klaar, r.n); need(b.versie === r.versie, 'Deze route is intussen aangepast. Open hem opnieuw.'); await k.wijzig('veegroutes', id, { beurt: klaar.size || b.start ? { klaar: pakKlaar(klaar, r.n), n: klaar.size, begin: Number.isFinite(b.begin) ? Math.min(Date.now(), Math.round(b.begin)) : Date.now(), by: k.me.name } : null }); return { ok: true };
  }],
  ['POST', /^\/veegroutes\/(\d+)\/klaar$/, 'werk', async (k, id, b) => {
    const r = mijnRoute(k, id), klaar = klaarIn(b.klaar, r.n), nu = Math.min(Date.now(), b.op ?? Date.now()), nr = /^\d{1,17}$/.test(b.id ?? '') ? Number(b.id) : k.id(); need(b.versie === r.versie, 'Deze route is intussen aangepast. Open hem opnieuw.'); need(klaar.size, 'Er is nog niets geveegd');
    await k.zet('veeglog', nr, { route: r.id, project: r.project, naam: r.naam, dag: dagVan(nu), begin: Number.isFinite(b.begin) ? Math.min(nu, Math.round(b.begin)) : nu, eind: nu, n: klaar.size, van: r.n, meters: Math.max(0, Math.min(r.meters, Math.round(Number(b.meters) || 0))), notitie: tekst(b.notitie, 300, 'De notitie'), by: k.me.name, ts: k.NU });
    await k.wijzig('veegroutes', id, { beurt: null, laatst: nu, laatst_by: k.me.name, dag: volgendeDag(r.dag, r.elke, dagVan(nu)) }); return { ok: true };
  }],
  ['DELETE', /^\/veegroutes\/(\d+)$/, 'ronde', async (k, id) => { const r = vind(k, id); need(!k.perk || k.perk(r), BUITEN); await k.weg('veegroutes', id); await k.weg('veegkaarten', id); return { ok: true }; }],
];
