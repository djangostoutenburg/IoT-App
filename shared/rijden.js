// Vloeiend rijden: het toestel geeft ongeveer één keer per seconde een plek, het scherm heeft er zestig nodig.
// Tussen twee metingen in rekenen we door met de snelheid, langs de route of (als je ernaast rijdt) in je rijrichting.
import { meter } from './weg.js';

const rad = Math.PI / 180, draai = (van, naar) => ((naar - van) % 360 + 540) % 360 - 180;
const richting = (a, b) => Math.atan2((b[0] - a[0]) * Math.cos(a[1] * rad), b[1] - a[1]) / rad;
const schuif = (p, k, m) => [p[0] + Math.sin(k * rad) * m / 111195 / Math.cos(p[1] * rad), p[1] + Math.cos(k * rad) * m / 111195];

/** Een route waarop je elke afstand kunt opzoeken. */
export function baan(punten) {
  const op = [0]; for (let i = 1; i < punten.length; i++) op.push(op[i - 1] + meter(punten[i - 1], punten[i]));
  const lang = op.at(-1);
  /** Nummer van het laatste punt op of voor deze afstand. */
  const bij = s => { let a = 0, b = op.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (op[m] <= s) a = m; else b = m - 1; } return Math.min(a, op.length - 2); };
  const plek = s => { s = Math.max(0, Math.min(lang, s)); const i = bij(s), t = (s - op[i]) / ((op[i + 1] - op[i]) || 1), a = punten[i], b = punten[i + 1]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
  /** Richting van de weg, van iets achter je tot een stukje vooruit: zo begint een bocht rustig. */
  const koers = (s, voor = 14) => { const a = plek(s - 5), b = plek(s + voor); return meter(a, b) < 2 ? null : richting(a, b); };
  return { punten, op, lang, bij, plek, koers };
}

export function rijder() {
  let weg = null, fix = null, s = null, v = 0, hoek = null, over = [0, 0], tijd = null, uit = null;
  const doel = t => { const el = Math.max(0, Math.min(4, (t - fix.t) / 1000)); return fix.s !== null && weg ? { s: Math.min(weg.lang, fix.s + fix.v * el) } : { plek: fix.koers === null ? fix.plek : schuif(fix.plek, fix.koers, fix.v * el) }; };
  /** Wisselt van bron zonder sprong: het verschil loopt daarna in een halve seconde weg. */
  const zacht = p => { over = uit && meter(uit, p) < 150 ? [uit[0] - p[0], uit[1] - p[1]] : [0, 0]; };
  return {
    get snelheid() { return v; },
    route(b) { weg = b; s = null; if (fix) fix.s = null; },
    begin(k) { uit = null; s = null; fix = null; v = 0; hoek = k; tijd = null; over = [0, 0]; },
    /** Een meting: s = meters langs de route of null, v en koers mogen ontbreken. t in milliseconden. */
    fix({ s: langs, plek, v: snel, koers, t }) {
      const vorig = fix;
      if (!Number.isFinite(snel) || snel < 0) { // niet elk toestel geeft een snelheid
        const dt = vorig ? (t - vorig.t) / 1000 : 0, m = dt > .2 ? meter(vorig.plek, plek) / dt : null;
        snel = m === null ? vorig?.v ?? 0 : dt > 8 ? 0 : Math.min(60, vorig.v * .4 + m * .6);
      }
      if (snel < .4) snel = 0;
      const m = vorig && meter(vorig.plek, plek);
      fix = { s: langs ?? null, plek, v: snel, koers: Number.isFinite(koers) ? koers : m > 4 ? richting(vorig.plek, plek) : vorig?.koers ?? null, t };
      if (fix.s === null || !weg) { s = null; const d = doel(Math.max(t, tijd ?? t)); if (d.plek) zacht(d.plek); }
      else if (s === null) { s = doel(Math.max(t, tijd ?? t)).s; zacht(weg.plek(s)); }
    },
    /** Waar je nu bent, voor het volgende beeld. */
    stap(t) {
      if (!fix) return null;
      const dt = tijd === null ? 0 : Math.max(0, (t - tijd) / 1000), d = doel(t), weer = dt > 1; tijd = t;
      v += (fix.v - v) * (1 - Math.exp(-dt / .5)); if (weer) v = fix.v;
      let p, k;
      if (d.s !== undefined) {
        const mis = d.s - s;
        if (weer || Math.abs(mis) > Math.max(80, fix.v * 4)) { s = d.s; if (!weer) zacht(weg.plek(s)); }
        else if (mis < -12) s += mis * Math.min(1, dt * 1.2); // je was te ver doorgeschoten
        else if (fix.v || mis > 2) s += Math.max(0, Math.min(fix.v * 1.7 + 8, fix.v + mis * .8)) * dt;
        s = Math.min(weg.lang, s); p = weg.plek(s); k = weg.koers(s, 12 + fix.v * .4);
      } else { p = d.plek; k = fix.v > 1 || hoek === null ? fix.koers : null; }
      const weegt = weer ? 0 : Math.exp(-dt / .3); over = [over[0] * weegt, over[1] * weegt];
      if (k !== null) hoek = hoek === null || weer ? k : hoek + draai(hoek, k) * (1 - Math.exp(-dt / .3));
      uit = [p[0] + over[0], p[1] + over[1]];
      return { plek: uit, koers: hoek, s: d.s === undefined ? null : s, v };
    },
  };
}

/** Per voertuig: hoe dicht de kaart erop staat, tot welke snelheid (km/u). Stilstaan is dichtbij, hard rijden verder weg. Het gewone werktempo valt binnen één stap, zodat de kaart onder het werk rustig blijft.
    auto: de prullenbakkenauto, hele niveaus omdat de kaart dan het scherpst is. */
const HOOGTE = {
  auto: [[18, 15], [17, 38], [16, 85], [15, Infinity]], fiets: [[18, 9], [17, Infinity]], lopen: [[18, Infinity]],
  veeg: [[19.7, 3], [19.25, 13], [18.6, 24], [18, Infinity]], maai: [[20.7, 2.5], [20.1, 13], [19.4, 19], [18.7, 28], [18, Infinity]],
  maaiweg: [[18.8, 5], [18.3, 20], [17.7, Infinity]], // met de maaier over de weg naar het volgende veld: dan wil je de bocht zien aankomen
};
/** nu: het niveau van dit moment. Dichterbij gaat pas ruim onder de grens, zodat de kaart niet heen en weer springt. bocht: meters tot de volgende bocht, in de auto. */
export function kijkhoogte(wat, v, bocht = Infinity, nu) {
  const l = HOOGTE[wat] ?? HOOGTE.auto, kmu = v * 3.6; let i = l.findIndex(q => q[0] === nu); if (i < 0) i = l.findIndex(q => kmu <= q[1]);
  while (kmu > l[i][1]) i++; while (i && kmu < l[i - 1][1] * .8) i--;
  return l[i][0] === 16 && bocht < (nu >= 17 ? 230 : 160) ? 17 : l[i][0];
}
/** Hetzelfde voor onderweg: een korte hapering in de gps telt niet, en na een stap blijft de kaart even staan. Geeft het niveau voor dit beeld, t in milliseconden. */
export function hoogtemeter() {
  let nu, glad = null, was = 0, sinds = 0;
  return (wat, v, t, bocht) => { const dt = Math.max(0, (t - was) / 1000); was = t; glad = glad === null || dt > 3 ? v : glad + (v - glad) * (1 - Math.exp(-dt / .8)); const z = kijkhoogte(wat, glad, bocht, nu); if (z !== nu && (nu === undefined || t - sinds > 2000)) { nu = z; sinds = t; } return nu; };
}

/* ---------- de nagedane auto in de demo (public/demorit.js) ---------- */
const MAX = { auto: 12.5, fiets: 5, lopen: 1.6, maaien: 3, maaier: 7.5 }, REM = 1.8, OPTREK = 2; // meter per seconde (45 km/u in de auto) en meter per seconde kwadraat
/** Rijdt een lijn af: remt voor bochten en rijdt rustig naar het eind. stap(dt) geeft waar je dan bent. */
export function bestuurder(punten, wat = 'auto') {
  const weg = baan(punten), maait = wat === 'maaien', max = MAX[wat] ?? MAX.auto; let s = 0, v = 0;
  const bocht = op => { const d = maait ? 2.5 : 8, a = weg.koers(Math.max(0, op - d), 6), b = weg.koers(Math.min(weg.lang, op + d), 6); return a === null || b === null ? 0 : Math.abs(((b - a) % 360 + 540) % 360 - 180); };
  const mag = op => Math.max(maait ? 1.3 : Math.min(max, 3.5), max * (1 - Math.min(1, Math.max(0, bocht(op) - 12) / 70) * .72)); // een haakse bocht met zo'n 13 km/u
  function stap(dt) {
    let doel = mag(s); for (let k = 4; k <= 60 && s + k < weg.lang; k += 4) doel = Math.min(doel, Math.sqrt(mag(s + k) ** 2 + 2 * REM * k));
    doel = Math.min(doel, Math.sqrt(4 + 2 * REM * Math.max(0, weg.lang - s)));
    v = v < doel ? Math.min(doel, v + OPTREK * dt) : Math.max(doel, v - 3 * dt); s = Math.min(weg.lang, s + v * dt); return nu();
  }
  const nu = () => ({ plek: weg.plek(s), koers: maait ? weg.koers(s + 3.5, 1) : weg.koers(s), v: s < weg.lang ? v : 0, s, klaar: s >= weg.lang });
  return { stap, nu, lang: weg.lang, /** Vlak voor het eind, voor als het te lang duurt. */ vooruit(m = 130) { s = Math.max(s, weg.lang - m); v = Math.min(max, 8); } };
}
