// Berekent een route over de weg met het Nationaal Wegenbestand (Rijkswaterstaat, via PDOK). Alles gebeurt op het toestel zelf:
// er gaat geen locatie naar een routedienst. Wegen worden per kaartvak opgehaald, alleen waar de zoektocht langskomt.
import { km } from './route.js';

const BRON = 'https://api.pdok.nl/rws/nationaal-wegenbestand-wegen/ogc/v1/collections/wegvakken/items?f=json&limit=1000';
const FIJN = [.02, .0125], GROF = [.1, .0625]; // maat van een vak in graden: alle wegen, of alleen rijks- en provinciale wegen
const LANG = 9, DICHT = [4.5, 9]; // vanaf 9 km gaan we tussendoor over grote wegen; rond begin en eind tellen zoveel km alle wegen mee
export const VERVOER = { auto: 'Auto', fiets: 'Fiets', lopen: 'Lopen' };

const rad = Math.PI / 180;
export const meter = (a, b) => { const x = (b[0] - a[0]) * Math.cos((a[1] + b[1]) / 2 * rad), y = b[1] - a[1]; return Math.hypot(x, y) * 111195; };
const koers = (a, b) => Math.atan2((b[0] - a[0]) * Math.cos(a[1] * rad), b[1] - a[1]) / rad;
const hoek = (van, naar) => ((naar - van + 540) % 360) - 180;
const lengte = pts => { let s = 0; for (let i = 1; i < pts.length; i++) s += meter(pts[i - 1], pts[i]); return s; };
/** Dichtste punt op een lijn: plek, afstand ertoe en hoever langs de lijn. Zoekt tussen de punten van en tot. */
export function opLijn(pts, p, van = 0, tot = pts.length - 1) {
  let best = { ver: Infinity }, langs = 0; const kx = Math.cos(p[1] * rad);
  for (let i = 0; i < tot; i++) {
    const a = pts[i], b = pts[i + 1], stuk = meter(a, b);
    if (i >= van) {
      const dx = (b[0] - a[0]) * kx, dy = b[1] - a[1], q = dx * dx + dy * dy, t = q ? Math.max(0, Math.min(1, ((p[0] - a[0]) * kx * dx + (p[1] - a[1]) * dy) / q)) : 0;
      const plek = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], ver = meter(p, plek);
      if (ver < best.ver) best = { ver, plek, i, langs: langs + stuk * t };
    }
    langs += stuk;
  }
  return best;
}

/* ---------- wegen ---------- */
// Baansoorten waar je niet mag komen: fiets- en voetpad, busbaan, calamiteitendoorgang, ruiterpad, vliegveld en voet- of fietsveer.
const DICHTVOOR = { auto: new Set(['FP', 'VP', 'BUS', 'CADO', 'RP', 'VV', 'VDF', 'VDV']), fiets: new Set(['BUS', 'CADO', 'VV', 'RP']), lopen: new Set(['BUS', 'CADO', 'VV']) };
for (const k of ['maaier', 'maaierweg', 'veeg', 'veeg80', 'veegpad', 'veeg80pad']) { DICHTVOOR[k] = new Set(DICHTVOOR.auto); if (k === 'maaier' || k.endsWith('pad')) DICHTVOOR[k].delete('FP'); }
const isAuto = wat => wat !== 'fiets' && wat !== 'lopen', TRAAG = { maaier: 25, maaierweg: 25, veeg: 45, veeg80: 62, veegpad: 45, veeg80pad: 62 }, PADDICHT = 700;
/** Hoe graag een maaier of veegwagen hier rijdt: 1 is graag, 3 is liever drie keer zo lang omrijden. De echte maximumsnelheid is alleen van rijkswegen openbaar, dus we gaan af op de soort weg.
    maaier: over het fietspad, anders door rustige straten. veeg: alle wegen in de kom, een provinciale weg (vaak 80) alleen als het niet anders kan. veeg80: ook de 80-wegen.
    veegpad en veeg80pad: naar een fietspad dat geveegd moet worden. Alleen vlak bij het begin en het eind (dicht) mag de veegwagen dan over een fietspad. */
function liever(e, wat, dicht) {
  const druk = e.beheer === 'P' || e.klas <= 4;
  if (wat === 'maaier') return e.baan === 'FP' ? 1 : druk ? 5 : e.klas === 5 ? 2.5 : e.klas === 6 ? 1.6 : 1.2;
  if (wat === 'maaierweg') return druk ? 3 : 1;
  if (e.baan === 'FP') return dicht(e) ? 1 : Infinity;
  return !wat.startsWith('veeg80') ? e.beheer === 'P' ? 6 : e.beheer === 'W' && e.klas <= 4 ? 2 : 1 : 1;
}
/** Snelheid in km/u, of 0 als je hier niet mag komen. */
function snelheid(e, wat) {
  const traag = TRAAG[wat]; if (!traag) return basis(e, wat); if (DICHTVOOR[wat].has(e.baan)) return 0;
  if (e.beheer === 'R' && (!wat.startsWith('veeg80') || e.klas <= 1)) return 0; // de snelweg nooit, een andere rijksweg alleen met de 80-versie
  return e.baan === 'FP' ? wat === 'maaier' ? 20 : 15 : Math.min(traag, basis(e, 'auto'));
}
function basis(e, wat) {
  if (DICHTVOOR[wat].has(e.baan)) return 0;
  const groot = e.beheer === 'R' && e.klas <= 2 || e.baan === 'OPR' || e.baan === 'AFR';
  if (wat === 'lopen') return groot ? 0 : e.baan[0] === 'V' && e.baan[1] === 'D' ? 3 : 5;
  if (wat === 'fiets') return groot ? 0 : ['VP', 'VZ'].includes(e.baan) ? 5 : e.baan.startsWith('VD') ? 4 : e.klas <= 4 && e.baan !== 'FP' ? 14 : 16;
  if (e.richting === 'O') return 0;
  if (['VZ', 'VD'].includes(e.baan)) return 5;
  if (['PP', 'ERF', 'OVB'].includes(e.baan) || e.klas === 7) return 12;
  if (e.rotonde) return 25;
  if (e.baan === 'OPR' || e.baan === 'AFR') return 60;
  return e.beheer === 'R' ? (e.klas <= 1 ? 100 : 75) : e.beheer === 'P' ? 70 : e.klas <= 3 ? 55 : e.klas <= 5 ? 42 : 28;
}

/** Wegennet dat zichzelf aanvult. haal(url) geeft de GeoJSON van één pagina. */
export function wegennet(haal = async url => { const r = await fetch(url); if (!r.ok) throw new Error('Het wegenbestand geeft geen antwoord'); return r.json(); }) {
  const wacht = n => new Promise(k => setTimeout(k, n));
  const vakken = new Map(), wegen = new Map(), knopen = new Map();
  const zet = f => {
    const p = f.properties; if (wegen.has(p.wvk_id)) return;
    const pts = f.geometry.coordinates.flatMap((l, i) => i ? l.slice(1) : l); if (pts.length < 2) return;
    const e = { id: p.wvk_id, a: p.jte_id_beg, b: p.jte_id_end, pts, len: lengte(pts), naam: p.wegbehsrt === 'R' && p.wegnr_hmp || (/\b\d{4}\b/.test(p.stt_naam) ? '' : p.stt_naam) || p.wegnr_hmp || '', // brugnummers zijn geen straatnaam
      baan: p.bst_code ?? '', klas: +p.frc, rotonde: p.fow === '4', beheer: p.wegbehsrt, richting: p.rijrichtng };
    wegen.set(e.id, e);
    for (const [k, pt] of [[e.a, pts[0]], [e.b, pts.at(-1)]]) { let n = knopen.get(k); if (!n) knopen.set(k, n = { pt, w: [] }); n.w.push(e); }
  };
  async function pagina(url) { for (let u = url, n = 0; u && n < 12; n++) { const d = await haal(u); if (!d.features) throw new Error('Het wegenbestand geeft geen antwoord'); d.features.forEach(zet); u = d.links?.find(l => l.rel === 'next')?.href; } }
  function vak(maat, x, y) {
    const k = `${maat[0]}/${x}/${y}`; let v = vakken.get(k); if (v) return v.klaar ? null : v.p;
    const g = n => +n.toFixed(5), box = `&bbox=${g(x * maat[0])},${g(y * maat[1])},${g((x + 1) * maat[0])},${g((y + 1) * maat[1])}`;
    v = { klaar: false }; vakken.set(k, v);
    const doe = () => maat === FIJN ? pagina(BRON + box) : Promise.all(['R', 'P'].map(s => pagina(BRON + box + '&wegbehsrt=' + s)));
    return v.p = doe().catch(() => wacht(700).then(doe)).then(() => { v.klaar = true; }, e => { vakken.delete(k); throw e; });
  }
  /** Zorgt dat de wegen rond een punt er zijn. Geeft null als ze er al waren. */
  const rond = (pt, maat) => vak(maat, Math.floor(pt[0] / maat[0]), Math.floor(pt[1] / maat[1]));
  /** Alvast ophalen, zonder erop te wachten. */
  const vooruit = (pt, maat) => { rond(pt, maat)?.catch(() => {}); };
  return { wegen, knopen, rond, vooruit, FIJN, GROF, get vakken() { return vakken.size; } };
}

const mag = (e, wat, heen) => wat === 'lopen' || e.richting === 'B' || e.richting === 'O' || e.richting === (heen ? 'H' : 'T');

/** Wegen waar je vanaf deze plek op kunt stappen, dichtstbijzijnde eerst. */
async function opstap(net, p, wat) {
  await Promise.all([-.004, 0, .004].flatMap(dx => [-.0025, 0, .0025].map(dy => net.rond([p[0] + dx, p[1] + dy], FIJN))));
  const l = [];
  for (const e of net.wegen.values()) {
    if (Math.min(...e.pts.map(q => Math.abs(q[1] - p[1]))) > .02 || !snelheid(e, wat)) continue;
    const o = opLijn(e.pts, p); if (o.ver < 600) l.push({ e, ...o });
  }
  l.sort((x, y) => x.ver - y.ver);
  return l.filter(x => x.ver < l[0].ver + 60).slice(0, 10);
}
/** De dichtstbijzijnde weg bij een plek: { e, plek, ver }, of undefined als er geen is. */
export const dichtsteWeg = async (net, p, wat) => (await opstap(net, [p.lng, p.lat], wat))[0];
export const bijWeg = async (net, p, wat) => !!await dichtsteWeg(net, p, wat);
const stukWeg = (e, van, tot) => { // deel van een weg tussen twee punten uit opLijn, van klein naar groot
  return [van.plek, ...e.pts.slice(van.i + 1, tot.i + 1), tot.plek];
};

/** Waar een route eindigt, als begin van de volgende. vast: precies hier verder rijden en niet in een straat ernaast beginnen. */
export const einde = r => ({ lat: r.punten.at(-1)[1], lng: r.punten.at(-1)[0], vast: true });
/** Snelste route van a naar b, beide { lat, lng }. Geeft punten [lng, lat], meters, seconden, aanwijzingen en het laatste stukje te voet. */
export async function zoekRoute(net, a, b, wat = 'auto') {
  const van = [a.lng, a.lat], naar = [b.lng, b.lat], ver = km(a, b);
  if (ver > 150) throw new Error('Deze plek is te ver weg voor navigatie in de app');
  const lang = ver > LANG && (wat === 'auto' || wat.startsWith('veeg80'));
  for (const straal of lang ? DICHT : [Infinity]) { const r = await zoek(net, van, naar, wat, straal, ver, a.vast); if (r) return r; }
  if (a.vast) return zoekRoute(net, { ...a, vast: false }, b, wat); // een doodlopende eenrichtingsweg
  throw new Error('Er is geen route gevonden');
}
async function zoek(net, van, naar, wat, straal, ver, vast) {
  const lang = straal < Infinity, fijn = pt => !lang || meter(pt, van) < straal * 1000 || meter(pt, naar) < straal * 1000;
  // Alvast ophalen wat op de rechte lijn ligt.
  const n = Math.ceil(ver / .7) + 1;
  for (let i = 0, f = 0; i <= n; i++) { const pt = [van[0] + (naar[0] - van[0]) * i / n, van[1] + (naar[1] - van[1]) * i / n]; if (!fijn(pt)) net.vooruit(pt, GROF); else if (lang || f++ < 16) net.vooruit(pt, FIJN); }
  if (lang) for (const p of [van, naar]) for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) { net.vooruit([p[0] + dx * FIJN[0], p[1] + dy * FIJN[1]], FIJN); net.vooruit([p[0] + dx * GROF[0] / 2, p[1] + dy * GROF[1] / 2], GROF); }
  const [om, eind] = await Promise.all([opstap(net, van, wat), opstap(net, naar, wat)]), begin = vast ? om.filter(q => q.ver < om[0].ver + 1) : om;
  if (!begin.length || !eind.length) throw new Error(`Er is geen weg gevonden bij ${begin.length ? 'de bestemming' : 'je locatie'}`);
  const dicht = e => [e.pts[0], e.pts.at(-1)].some(p => meter(p, naar) < PADDICHT || meter(p, van) < PADDICHT);
  const loop = m => m / 1.2, sjouw = m => loop(m) * (isAuto(wat) ? 2.5 : 1), tempo = e => snelheid(e, wat) / 3.6 / (TRAAG[wat] ? liever(e, wat, dicht) : 1), top = (wat === 'lopen' ? 5 : wat === 'fiets' ? 16 : TRAAG[wat] ?? (lang ? 80 : 62)) / 3.6;
  const heur = pt => meter(pt, naar) / top;

  const kost = new Map(), via = new Map(), klaar = new Set(), rij = hoop();
  const doel = new Map(); let best = { t: Infinity };
  for (const d of eind) for (const [k, heen, m] of [[d.e.a, true, d.langs], [d.e.b, false, d.e.len - d.langs]]) if (mag(d.e, wat, heen)) (doel.get(k) ?? doel.set(k, []).get(k)).push({ d, heen, t: m / tempo(d.e) + sjouw(d.ver) }); // met de auto stop je liever dichtbij dan dat je ver moet lopen
  const zet = (k, t, v) => { if (t < (kost.get(k) ?? Infinity)) { kost.set(k, t); via.set(k, v); rij.in(t + heur(net.knopen.get(k).pt), k); } };
  for (const s of begin) {
    for (const [k, heen, m] of [[s.e.b, true, s.e.len - s.langs], [s.e.a, false, s.langs]]) if (mag(s.e, wat, heen)) zet(k, m / tempo(s.e) + loop(s.ver), { s, heen });
    for (const d of eind) if (d.e === s.e && (mag(s.e, wat, d.langs >= s.langs))) { const t = Math.abs(d.langs - s.langs) / tempo(s.e) + sjouw(d.ver) + loop(s.ver); if (t < best.t) best = { t, zelfde: [s, d] }; }
  }
  const grens = lang ? 260 : 220, had = net.vakken;
  for (let x; (x = rij.uit());) {
    if (x.p >= best.t) break;
    const k = x.k; if (klaar.has(k)) continue; klaar.add(k);
    const t = kost.get(k), kn = net.knopen.get(k), nodig = net.rond(kn.pt, fijn(kn.pt) ? FIJN : GROF);
    if (nodig) { if (net.vakken - had > grens) throw new Error('Deze plek is te ver weg voor navigatie in de app');
      const maat = fijn(kn.pt) ? FIJN : GROF, dx = Math.sign(naar[0] - kn.pt[0]) * maat[0], dy = Math.sign(naar[1] - kn.pt[1]) * maat[1];
      if (heur(kn.pt) * top > 3000) for (const pt of [[kn.pt[0] + dx, kn.pt[1]], [kn.pt[0], kn.pt[1] + dy]]) net.vooruit(pt, fijn(pt) ? FIJN : GROF);
      await nodig; }
    for (const { d, heen, t: extra } of doel.get(k) ?? []) if (t + extra < best.t) best = { t: t + extra, k, d, heen };
    const druk = isAuto(wat) && kn.w.length > 2 ? 3 : 0;
    for (const e of kn.w) {
      const heen = e.a === k, buur = heen ? e.b : e.a; if (klaar.has(buur) || !mag(e, wat, heen)) continue;
      const v = tempo(e); if (v) zet(buur, t + e.len / v + druk, { k, e, heen });
    }
  }
  if (best.t === Infinity) return null;

  const delen = [], voeg = (e, heen, pts) => delen.push({ e, heen, pts: heen ? pts : [...pts].reverse() }), slot = best.d ?? best.zelfde[1];
  let start;
  if (best.zelfde) { const [s, d] = best.zelfde, heen = d.langs >= s.langs; start = s; voeg(s.e, heen, heen ? stukWeg(s.e, s, d) : stukWeg(s.e, d, s)); }
  else {
    const d = best.d;
    voeg(d.e, best.heen, best.heen ? [...d.e.pts.slice(0, d.i + 1), d.plek] : [d.plek, ...d.e.pts.slice(d.i + 1)]);
    for (let k = best.k; ;) {
      const v = via.get(k);
      if (v.s) { const s = start = v.s; voeg(s.e, v.heen, v.heen ? [s.plek, ...s.e.pts.slice(s.i + 1)] : [...s.e.pts.slice(0, s.i + 1), s.plek]); break; }
      voeg(v.e, v.heen, v.e.pts); k = v.k;
    }
    delen.reverse();
  }
  // Stukjes van niets aan begin of eind geven alleen verwarrende bochten.
  while (delen.length > 1 && lengte(delen[0].pts) < 8) delen.shift();
  while (delen.length > 1 && lengte(delen.at(-1).pts) < 8) delen.pop();
  const punten = [delen[0].pts[0]]; let m = 0;
  for (const d of delen) { d.op = m; for (const p of d.pts.slice(1)) punten.push(p); m += d.len = lengte(d.pts); }
  const rijdt = TRAAG[wat] ? delen.reduce((n, d) => n + d.len / (snelheid(d.e, wat) / 3.6), 0) : best.t - loop(start.ver) - sjouw(slot.ver);
  return { punten, meters: m, hard: Math.round(delen.reduce((n, d) => n + ((wat === 'veeg' || wat === 'veegpad') && d.e.beheer === 'P' ? d.len : 0), 0)), fietspad: Math.round(delen.reduce((n, d) => n + (d.e.baan === 'FP' ? d.len : 0), 0)), sec: rijdt + (slot.ver > 25 ? loop(slot.ver) : 0), voet: slot.ver, stappen: aanwijzingen(net, delen, wat, m), wat };
}
/** Reistijden in seconden tussen alle plekken, over de wegen die al zijn opgehaald. Niet bereikbaar: null. */
export async function tijden(net, plekken, wat = 'auto') {
  const op = [], uit = [], loop = m => m / 1.2, tempo = e => snelheid(e, wat) / 3.6;
  for (const p of plekken) op.push(await opstap(net, [p.lng, p.lat], wat));
  const doel = new Map(), bij = (k, x) => (doel.get(k) ?? doel.set(k, []).get(k)).push(x);
  op.forEach((l, j) => l.forEach(d => { if (mag(d.e, wat, true)) bij(d.e.a, { j, t: d.langs / tempo(d.e) + loop(d.ver) }); if (mag(d.e, wat, false)) bij(d.e.b, { j, t: (d.e.len - d.langs) / tempo(d.e) + loop(d.ver) }); }));
  for (const [i, begin] of op.entries()) {
    const best = plekken.map((_, j) => i === j ? 0 : Infinity), kost = new Map(), klaar = new Set(), rij = hoop();
    const zet = (k, t) => { if (t < (kost.get(k) ?? Infinity)) { kost.set(k, t); rij.in(t, k); } };
    for (const s of begin) {
      if (mag(s.e, wat, true)) zet(s.e.b, (s.e.len - s.langs) / tempo(s.e) + loop(s.ver)); if (mag(s.e, wat, false)) zet(s.e.a, s.langs / tempo(s.e) + loop(s.ver));
      op.forEach((l, j) => l.forEach(d => { if (d.e === s.e && mag(s.e, wat, d.langs >= s.langs)) best[j] = Math.min(best[j], Math.abs(d.langs - s.langs) / tempo(s.e) + loop(d.ver) + loop(s.ver)); }));
    }
    for (let x, ver = Math.max(...best); (x = rij.uit()) && x.p < ver;) {
      if (klaar.has(x.k)) continue; klaar.add(x.k);
      if (doel.has(x.k)) { for (const d of doel.get(x.k)) best[d.j] = Math.min(best[d.j], x.p + d.t); ver = Math.max(...best); }
      const kn = net.knopen.get(x.k), druk = wat === 'auto' && kn.w.length > 2 ? 3 : 0;
      for (const e of kn.w) { const heen = e.a === x.k, v = mag(e, wat, heen) && tempo(e); if (v) zet(heen ? e.b : e.a, x.p + e.len / v + druk); }
    }
    uit.push(best.map(t => t === Infinity ? null : t));
    await new Promise(r => setTimeout(r)); // het scherm blijft bruikbaar
  }
  return uit;
}
function hoop() {
  const h = [];
  return {
    in(p, k) { let i = h.push({ p, k }) - 1; for (let o; i && h[o = (i - 1) >> 1].p > h[i].p; i = o) [h[o], h[i]] = [h[i], h[o]]; },
    uit() {
      if (!h.length) return null; const top = h[0], x = h.pop();
      if (h.length) { h[0] = x; for (let i = 0, c; (c = 2 * i + 1) < h.length; i = c) { if (c + 1 < h.length && h[c + 1].p < h[c].p) c++; if (h[c].p >= h[i].p) break; [h[c], h[i]] = [h[i], h[c]]; } }
      return top;
    },
  };
}

/* ---------- aanwijzingen ---------- */
/** Punt op een aantal meter langs een lijn, voor een rustige richting bij een bocht. */
const verder = (pts, m) => { for (let i = 1; i < pts.length; i++) { const s = meter(pts[i - 1], pts[i]); if (s >= m) return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * m / s, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * m / s]; m -= s; } return pts.at(-1); };
const uitkoers = pts => koers(pts[0], verder(pts, 18)), inkoers = pts => { const r = [...pts].reverse(); return koers(verder(r, 18), r[0]); };
const orde = n => n + (n === 1 || n === 8 || n >= 20 ? 'ste' : 'de');
const RANG = { 1: 'eerste', 2: 'tweede', 3: 'derde', 4: 'vierde', 5: 'vijfde' };

function aanwijzingen(net, delen, wat, totaal) {
  const uit = [], naamNa = i => { let m = 0; for (let j = i; j < delen.length && m < 80; m += delen[j++].len) if (delen[j].e.naam) return delen[j].e.naam; return ''; };
  uit.push({ op: 0, soort: 'vertrek', naam: naamNa(0), tekst: naamNa(0) ? `Volg ${naamNa(0)}` : 'Volg de weg' });
  const knoop = d => d.heen ? d.e.b : d.e.a;
  /** Andere wegen die je op dit kruispunt in zou kunnen. */
  const keuzes = i => net.knopen.get(knoop(delen[i])).w.filter(e => e !== delen[i].e && e !== delen[i + 1]?.e && snelheid(e, wat) && mag(e, wat, e.a === knoop(delen[i])));
  for (let i = 0; i < delen.length - 1; i++) {
    const d = delen[i], v = delen[i + 1], op = v.op;
    if (v.e.rotonde && !d.e.rotonde && wat !== 'lopen') {
      let j = i + 1, afslag = 0;
      for (; j < delen.length && delen[j].e.rotonde; j++) if (delen[j + 1] && (!delen[j + 1].e.rotonde || keuzes(j).some(e => !e.rotonde))) afslag++;
      if (j < delen.length) {
        const naam = naamNa(j); let h = hoek(inkoers(d.pts), uitkoers(delen[j].pts));
        uit.push({ op, soort: 'rotonde', afslag, hoek: h, naam, einde: delen[j].op, tekst: `Neem op de rotonde de ${RANG[afslag] ?? orde(afslag)} afslag${naam ? ', ' + naam : ''}` });
      }
      i = j - 1; continue;
    }
    if (d.e.rotonde) continue;
    const h = hoek(inkoers(d.pts), uitkoers(v.pts)), ander = keuzes(i), pad = TRAAG[wat] && v.e.baan === 'FP' && d.e.baan !== 'FP', naam = pad ? 'Fietspad' : naamNa(i + 1), zelfde = naam && naam === (d.e.naam || uit.at(-1).naam), erbij = naam ? `, ${naam}` : '';
    if (isAuto(wat) && v.e.baan !== d.e.baan && (v.e.baan === 'OPR' || v.e.baan === 'AFR' && d.e.baan !== 'OPR')) {
      const later = delen.slice(i + 1).find(x => x.e.baan !== v.e.baan && x.e.naam)?.e.naam;
      uit.push({ op, soort: 'schuin', hoek: h || 20, naam: later ?? naam, tekst: v.e.baan === 'OPR' ? `Neem de oprit${later ? ' naar ' + later : ''}` : `Neem de afrit${later ? ' naar ' + later : ''}` }); continue;
    }
    const a = Math.abs(h);
    if (!ander.length && (zelfde || !naam || a < 50)) continue; // de weg buigt gewoon mee
    if (a < 30) {
      if (pad) { uit.push({ op, soort: 'schuin', hoek: h, naam, tekst: 'Rijd rechtdoor het fietspad op' }); continue; }
      // Rechtdoor hoeft niemand te horen, behalve bij een splitsing.
      const naast = ander.map(e => hoek(inkoers(d.pts), uitkoers(e.a === knoop(d) ? e.pts : [...e.pts].reverse()))).filter(x => Math.abs(x) < 32);
      if (naast.length && isAuto(wat) && !zelfde) { const links = h < naast[0]; uit.push({ op, soort: 'schuin', hoek: links ? -20 : 20, naam, tekst: `Houd ${links ? 'links' : 'rechts'} aan${erbij}` }); }
      continue;
    }
    if (zelfde && a < 50) continue;
    uit.push({ op, soort: 'bocht', hoek: h, naam, tekst: '' });
  }
  // Een brede weg heeft twee rijbanen: twee halve bochten vlak na elkaar zijn er samen één.
  const uit2 = [];
  for (const s of uit) {
    const v = uit2.at(-1);
    if (v?.soort === 'bocht' && s.soort === 'bocht' && s.op - v.op < 22) { v.hoek += s.hoek; v.naam = s.naam; if (Math.abs(v.hoek) < 30) uit2.pop(); } else uit2.push(s);
  }
  for (const s of uit2) if (s.soort === 'bocht') {
    const a = Math.abs(s.hoek), k = s.hoek < 0 ? 'links' : 'rechts', erbij = s.naam ? `, ${s.naam}` : '';
    s.tekst = a > 165 ? `Keer om${erbij}` : a > 125 ? `Ga scherp ${k}af${erbij}` : a < 50 ? `Ga schuin ${k}${erbij}` : `Ga ${k}af${erbij}`;
  }
  uit2.push({ op: totaal, soort: 'doel', naam: '', tekst: 'Je bent er' });
  return uit2;
}

/* ---------- strakke lijn ---------- */
const RECHT = 2.2, BOCHT = 14; // meters: kleinere knikjes vallen weg, en zo ver voor een hoek begint de ronding
/** Maakt een route strak: kleine knikjes eruit en hoeken rond. Plekken van de aanwijzingen schuiven mee, want de lijn wordt iets korter. */
export function strak(route) {
  const p = route.punten; if (p.length < 3) return route;
  const kx = Math.cos(p[0][1] * rad), xy = p.map(q => [q[0] * kx * 111195, q[1] * 111195]), houd = new Set([0, p.length - 1]), werk = [[0, p.length - 1]];
  while (werk.length) {
    const [a, b] = werk.pop(), [ax, ay] = xy[a], dx = xy[b][0] - ax, dy = xy[b][1] - ay, q = dx * dx + dy * dy; let ver = RECHT, k = 0;
    for (let i = a + 1; i < b; i++) { const x = xy[i][0] - ax, y = xy[i][1] - ay, t = q ? Math.max(0, Math.min(1, (x * dx + y * dy) / q)) : 0, d = Math.hypot(x - dx * t, y - dy * t); if (d > ver) { ver = d; k = i; } }
    if (k) { houd.add(k); werk.push([a, k], [k, b]); }
  }
  const ij = [...houd].sort((a, b) => a - b), oud = [0]; for (let i = 1; i < p.length; i++) oud.push(oud[i - 1] + meter(p[i - 1], p[i]));
  const uit = [p[0]], anker = [[0, 0]]; let lang = 0; const erbij = q => { const m = meter(uit.at(-1), q); if (m > .05) { lang += m; uit.push(q); } };
  for (let n = 1; n < ij.length - 1; n++) {
    const a = p[ij[n - 1]], h = p[ij[n]], b = p[ij[n + 1]], la = meter(a, h), lb = meter(h, b), draai = Math.abs(hoek(koers(a, h), koers(h, b))), r = Math.min(BOCHT, la / 2, lb / 2);
    if (draai < 3 || draai > 150 || r < .3) { erbij(h); anker.push([oud[ij[n]], lang]); continue; } // omkeren blijft een punt
    const van = [h[0] + (a[0] - h[0]) * r / la, h[1] + (a[1] - h[1]) * r / la], naar = [h[0] + (b[0] - h[0]) * r / lb, h[1] + (b[1] - h[1]) * r / lb], stappen = 2 * Math.max(1, Math.ceil(draai / 18));
    for (let i = 0; i <= stappen; i++) { const t = i / stappen, u = 1 - t; erbij([u * u * van[0] + 2 * u * t * h[0] + t * t * naar[0], u * u * van[1] + 2 * u * t * h[1] + t * t * naar[1]]); if (i === stappen / 2) anker.push([oud[ij[n]], lang]); }
  }
  erbij(p.at(-1)); anker.push([oud.at(-1), lang]);
  const om = m => { let i = 1; while (i < anker.length - 1 && anker[i][0] < m) i++; const [a, x] = anker[i - 1], [b, y] = anker[i]; return x + (y - x) * Math.max(0, Math.min(1, (m - a) / ((b - a) || 1))); };
  return { ...route, punten: uit, meters: lang, stappen: route.stappen.map(s => ({ ...s, op: om(s.op) })) };
}
/** Het laatste stuk te voet: over een pad of stoep als die bekend zijn, en alleen een kort stukje recht. Zonder pad geen lijn, want die zou dwars door gebouwen lopen. */
export async function looplijn(net, route, doel) {
  const eind = route.punten.at(-1), naar = [doel.lng, doel.lat], KORT = 25; if (route.voet <= 12) return []; if (route.voet <= KORT) return [eind, naar];
  try {
    const r = strak(await zoekRoute(net, { lat: eind[1], lng: eind[0] }, doel, 'lopen')); if (r.voet > route.voet * .7 || r.meters > route.voet * 4) return [];
    return [eind, ...r.punten, ...(r.voet <= KORT ? [naar] : [])];
  } catch { return []; }
}
