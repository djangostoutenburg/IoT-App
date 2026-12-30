// De film na het inloggen: een karretje rijdt door de getekende stad langs de assets en vinkt ze af. De stad komt uit scripts/tekening.py, het karretje en de
// pinnen worden hier getekend. Vóór het inloggen speelt het eerste deel één keer, daarna gaat dezelfde rit verder. Wereld in meters: x naar rechtsonder, y naar linksonder, z omhoog.
import { BOMEN, DELEN, VEL } from './film-delen.js';

const S = 14.6, OX = 985, OY = 455, C = .866, VAK = { x: -1500, y: 0, b: 3420, h: 1200 };
const P = (x, y, z = 0) => [OX + (x - y) * C * S, OY + (x + y) * .5 * S - z * S];
const klem = (v, a, b) => Math.max(a, Math.min(b, v)), zacht = t => { t = klem(t, 0, 1); return t * t * (3 - 2 * t); }, veer = t => t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
const brug = y => y < -4 || y > 17 ? 0 : 2.3 * Math.sin(Math.PI * (y + 4) / 21);
const GROEN = '#127a38', I = {
  tree: 'M12 21v-9M12 15l4-3M12 3a5.500 5.500 0 0 1 5 7.500A4 4 0 0 1 15 17H9a4 4 0 0 1-2-6.500A5.500 5.500 0 0 1 12 3z', bin: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  speel: 'M4 21V5M9 21V5M4 8.500h5M4 12.500h5M4 16.500h5M9 8c6 0 5 10.500 12 10.500M9 12c4 0 4 9 12 9', bank: 'M3 14h18M4.500 6.500h15M4.500 10h15M6 6.500V14M18 6.500V14M5.500 14v6M18.500 14v6', klaar: 'm5 12.500 4.500 4.500L19 7.500',
  gras: 'M2.500 20h19M6 20c0-5-1-8-3-10M6 20c0-4 .500-6 2-8M12 20c0-7-1-11-3-14M12 20c0-6 .700-9 3-12M18 20c0-4-.500-7-2-9M18 20c0-4 1-7 3-9',
  sport: 'M4 21V4M20 21V4M4 6h16M9 6v5M15 6v5M7.500 11h3M13.500 11h3',
  container: 'M8 13V5.500A1.500 1.500 0 0 1 9.500 4h5A1.500 1.500 0 0 1 16 5.500V13M10.500 7.500h3M3 13h18M5 13v7h14v-7M9 16.500h6',
  licht: 'M7 21V6a3 3 0 0 1 3-3h5M4.500 21h5M13 3h6l1 4h-8zM14 10l-1 2.500M18 10l1 2.500M16 10v3' };
/** De assets onderweg: waar de pin staat, bij welk punt van de route het karretje stopt, hoelang de rit erheen duurt en wat er dan gebeurt. */
const STOPS = [
  { p: [3.9, -1.7, 2.1], bij: [11.3, -2.5], duur: 1.1, i: 'bin', kleur: '#d92d20', tekst: 'Geleegd', doe: 'zak' },
  { p: [2, 43.1, 1.9], bij: [3.6, 41], duur: 2.6, i: 'bin', kleur: '#d92d20', tekst: 'Geleegd', doe: 'zak' },
  { p: [-4.4, 49.6, 4.8], bij: [-7.6, 38.2], duur: 1.2, i: 'speel', kleur: '#c46a00', tekst: 'Gecontroleerd', doe: 'glans' },
  { p: [-18.2, 35, 1.7], bij: [-17, 37.4], duur: 1.1, i: 'bank', kleur: '#c46a00', tekst: 'Schoongemaakt', doe: 'glans' },
  { p: [-40, 49, 8.3], bij: [-34, 44.9], duur: 1.6, i: 'tree', kleur: '#1779e0', tekst: 'Water gegeven', doe: 'water' },
  { p: [-46.5, 62, 2.4], bij: [-53.4, 52], duur: 1.8, i: 'gras', kleur: '#c46a00', tekst: 'Gemaaid', doe: 'glans' },
  { p: [-70, 61, 1.2], bij: [-58, 62.5], duur: 1.1, i: 'sport', kleur: '#c46a00', tekst: 'Gecontroleerd', doe: 'glans' },
  { p: [-62.4, 75.2, 2.2], bij: [-58, 73.5], duur: 1.1, i: 'container', kleur: '#d92d20', tekst: 'Geleegd', doe: 'zak' },
  { p: [-67, 92, 6.2], bij: [-58, 84.5], duur: 1.3, i: 'licht', kleur: '#7a3fc4', tekst: 'Licht hersteld', doe: 'licht' }];
/** Zoveel stops zitten er in het deel vóór het inloggen. De rest komt pas daarna. */
const EERST = 5;

/** De route als punten met de afstand vanaf het begin. */
function route() {
  const l = [], recht = (a, b, n) => { for (let i = 0; i <= n; i++) l.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); };
  const bocht = (a, b, c, d, n = 24) => { for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; l.push([0, 1].map(k => u ** 3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t ** 3 * d[k])); } };
  recht([11.3, -11], [11.3, 38], 60); bocht([11.3, 38], [11.3, 40.4], [10.6, 41], [8.6, 41], 10); recht([8.6, 41], [6.6, 41], 3);
  bocht([6.6, 41], [-4, 41], [-6, 36], [-15, 37]); bocht([-15, 37], [-24, 38], [-27, 46], [-38, 45]); bocht([-38, 45], [-49, 44], [-58, 52], [-58, 66]); recht([-58, 66], [-58, 85.5], 24);
  let s = 0; return l.map((p, i) => { if (i) s += Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]); return [...p, s]; });
}
const WEG = route(), LANG = WEG.at(-1)[2];
const plek = s => { s = klem(s, 0, LANG); let i = 1; while (i < WEG.length - 1 && WEG[i][2] < s) i++; const a = WEG[i - 1], b = WEG[i], t = (s - a[2]) / (b[2] - a[2] || 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
const afstand = ([x, y]) => WEG.reduce((a, p) => Math.hypot(p[0] - x, p[1] - y) < a[0] ? [Math.hypot(p[0] - x, p[1] - y), p[2]] : a, [1e9, 0])[1];
/** Het tijdschema: rijden, stoppen, afvinken, verder. */
const REIS = (() => { let t = .5, s = 0; const l = []; for (const h of STOPS) { const naar = afstand(h.bij); l.push({ t0: t, t1: t + h.duur, a: s, b: naar }); t += h.duur; h.t = t + .12; t += .66; s = naar; if (h === STOPS[EERST - 1]) t += 1.65; } l.push({ t0: t, t1: t + .5, a: s, b: LANG }); return l; })();
const PAUZE = STOPS[EERST - 1].t + 2.15, EINDE = REIS.at(-1).t1 + .1, DUUR = EINDE + 2.1;
const gereden = t => { let s = 0; for (const r of REIS) if (t >= r.t0) s = r.a + (r.b - r.a) * zacht((t - r.t0) / (r.t1 - r.t0)); return s; };

/** De tekening staat als kant-en-klare plaatjes op de server: het toestel hoeft dan niets meer uit te rekenen. Twee beeldpunten per eenheid. */
const SCHAAL = 2, STROOK = 570;
let klaargezet;
const laad = async src => { const i = new Image(); i.src = src; await i.decode(); return i; };
export function bereidVoor() {
  return klaargezet ??= (async () => {
    const [vel, ...stroken] = await Promise.all([laad('film-delen.webp'), ...Array.from({ length: VAK.b / STROOK }, (_, i) => laad(`film-${i}.webp`))]);
    // één keer overzetten op een doek, zodat het niet midden in de rit nog uitgepakt hoeft te worden
    const doek = async img => { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0); await new Promise(r => setTimeout(r)); return c; };
    const platen = []; for (const [i, img] of stroken.entries()) { const c = await doek(img); platen.push({ c, x: VAK.x + i * STROOK, b: c.width / SCHAAL, h: c.height / SCHAAL }); }
    const wolk = document.createElement('canvas'); wolk.width = wolk.height = 128; { const w = wolk.getContext('2d'), g = w.createRadialGradient(64, 64, 16, 64, 64, 64); g.addColorStop(0, 'rgba(16,40,70,.17)'); g.addColorStop(1, 'rgba(16,40,70,0)'); w.fillStyle = g; w.fillRect(0, 0, 128, 128); }
    return { platen, vel: await doek(vel), wolk };
  })().catch(e => { klaargezet = null; throw e; });
}
/** Geeft het geheugen terug, behalve als het grote scherm de stad nog gebruikt. */
let inGebruik = 0;
const ruimOp = () => { if (inGebruik) return; klaargezet?.then(p => [...p.platen.map(y => y.c), p.vel].forEach(c => { c.width = 0; }), () => {}); klaargezet = null; };
export const stil = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Waar de rit is gebleven. Het inlogscherm en de film delen dit, zodat de film verdergaat waar het inlogscherm was. */
let stand = null;
const nieuw = () => ({ t: 0, T: 0, cam: null, wiel: 0, hoek: Math.PI / 2, s: 0, r: null, rust: 0 });

/** Laat de rit lopen op een doek. tot: hier wacht het karretje, rechts: zoveel van het beeld is daar bedekt. Klaar aan het eind, of als stop() waar is. */
function rit(cv, { platen, vel, wolk }, q, { tempo = 1, tot = DUUR, rechts = () => 0, stop }) {
  const x = cv.getContext('2d', { alpha: false }); let vorige = 0, stap = 1 / 60, fijn = 2, traag = 0, vlot = 0, gehad = 0;
  return new Promise(ok => {
    const beeld = nu => {
      if (stop() || !cv.isConnected) return ok();
      const wacht = q.t >= tot && tot < DUUR; if (wacht && vorige && nu - vorige < 30) return requestAnimationFrame(beeld); // in rust is de helft van de beelden genoeg
      const echt = vorige ? (nu - vorige) / 1000 : 0; vorige = nu;
      stap += (klem(echt, 0, .05) - stap) * .2; const dt = echt ? stap * (wacht ? 1 : tempo) : 0; // een uitschieter wordt over een paar beelden verdeeld
      // houdt het toestel het niet bij, dan wordt het beeld een stapje minder fijn: soepel gaat voor scherp
      if (!wacht && ++gehad > 8) { echt > .024 ? traag++ : vlot++; if (traag + vlot >= 24) { if (traag > 8 && fijn > 1) fijn = Math.max(1, fijn - .35); traag = vlot = 0; } }
      q.T += dt; q.t = Math.min(tot, q.t + dt); if (q.t >= DUUR) return ok(); // hapert het toestel even, dan wacht de film
      const t = q.t, b = cv.clientWidth, h = cv.clientHeight, d = Math.min(devicePixelRatio || 1, fijn); if (!b || !h) return requestAnimationFrame(beeld);
      if (cv.width !== Math.round(b * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(b * d); cv.height = Math.round(h * d); }
      // het karretje
      const s = gereden(t), [wx, wy] = plek(s), a = plek(s - 1.3), v = plek(s + 1.3), wil = Math.atan2(v[1] - a[1], v[0] - a[0]); q.hoek += Math.atan2(Math.sin(wil - q.hoek), Math.cos(wil - q.hoek)) * Math.min(1, dt * 14); q.wiel += s - q.s; q.s = s;
      const wz = brug(wy), helling = (brug(wy + 1.5) - brug(wy - 1.5)) / 3 * Math.sin(q.hoek);
      // de camera: volgt het karretje, kijkt mee naar de asset, neemt afstand als het karretje wacht en zoomt aan het eind uit
      q.r = q.r === null ? rechts() : q.r + (rechts() - q.r) * (1 - Math.exp(-dt * 3)); q.rust += ((wacht ? 1 : 0) - q.rust) * (1 - Math.exp(-dt * (wacht ? .7 : 2)));
      const laag = h < 420 && b < 800, r = q.r, ruim = b - r, mid = ruim / 2, heel = Math.max(b / VAK.b, h / VAK.h) * 1.02, dicht = Math.max(heel * 1.15, laag ? klem(h / 340, .6, 1.1) : ruim < 700 ? 1.35 : klem(ruim / 820, 1.2, 2.1)), uit = zacht((t - EINDE) / 1.9), begin = zacht(t / 1.5);
      const z = Math.max(heel, Math.exp(Math.log(heel) + Math.log(dicht / heel) * begin * (1 - uit)) * (1 - .22 * q.rust)), kar = P(wx, wy, wz + 1.5);
      let gx = 0, gy = 0, som = 0; for (const o of STOPS) { const w = Math.exp(-(((t - o.t - .1) / .75) ** 2)), [px, py] = P(...o.p); gx += w * (px - kar[0]); gy += w * (py - 30 - kar[1]); som += w; }
      const deel = .5 / Math.max(1, som), hh = h / z / 2, binnen = (px, py) => [klem(px, VAK.x + mid / z, VAK.x + VAK.b - (b - mid) / z), klem(py, hh, VAK.h - hh)];
      let cx = kar[0] + gx * deel + q.rust * 60, cy = kar[1] + gy * deel - (laag ? 46 : 0) + q.rust * 20; cx += ((b < 700 ? -800 : -90) - cx) * uit; cy += (600 - cy) * uit; [cx, cy] = binnen(cx, cy);
      if (!q.cam) q.cam = [cx, cy]; else { const k = 1 - Math.exp(-dt * 6); q.cam = binnen(q.cam[0] + (cx - q.cam[0]) * k, q.cam[1] + (cy - q.cam[1]) * k); }
      const cam = q.cam, beeldvak = [cam[0] - mid / z, cam[1] - hh, cam[0] + (b - mid) / z, cam[1] + hh]; x.setTransform(d * z, 0, 0, d * z, d * (mid - cam[0] * z), d * (h / 2 - cam[1] * z)); x.imageSmoothingQuality = 'low';
      for (const p of platen) if (p.x < beeldvak[2] && p.x + p.b > beeldvak[0]) x.drawImage(p.c, p.x, 0, p.b, p.h);
      leven(x, vel, q.T, beeldvak, [[wx + wy, () => { karretje(x, wx, wy, wz, q.hoek, helling, q.wiel, q.T); }]]);
      for (const o of STOPS) werk(x, o, t - o.t); meeuwen(x, t, beeldvak); wolken(x, wolk, q.T, beeldvak);
      OPVOLG.forEach(o => pin(x, o, t, z, beeldvak[2] - r / z, beeldvak[0])); requestAnimationFrame(beeld);
    };
    requestAnimationFrame(beeld);
  });
}
/** Het eerste deel van de rit, achter het inlogscherm. Speelt één keer, daarna staat het karretje te wachten. De stilstaande tekening blijft eronder liggen. */
export async function rijAlvast(vak, kaart) {
  if (stil()) return;
  try {
    const p = await bereidVoor(); if (!vak.isConnected || document.querySelector('.film')) return;
    const cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true'); const zon = document.createElement('i'); zon.className = 'filmlicht'; vak.append(cv, zon); requestAnimationFrame(() => { cv.classList.add('aan'); zon.classList.add('aan'); }); stand = nieuw();
    await rit(cv, p, stand, { tempo: .85, tot: PAUZE, stop: () => !vak.isConnected || !!document.querySelector('.film.aan'), rechts: () => innerWidth > 800 && kaart.isConnected ? innerWidth - kaart.offsetLeft : 0 });
  } catch { /* dan blijft de tekening stilstaan */ }
}
/** Speelt de rest van de film over het hele scherm. Het laatste beeld blijft staan terwijl daarna() de app opbouwt: samen zou het haperen. */
export async function speel(daarna) {
  const doek = document.createElement('div'); doek.className = 'film'; doek.innerHTML = '<canvas aria-hidden="true"></canvas><i class="filmlicht"></i><button type="button">Overslaan</button>';
  document.body.append(doek); const knop = doek.lastChild; let stop = false; const over = () => { stop = true; }, toets = e => { if (e.key === 'Escape') over(); }; knop.onclick = over; addEventListener('keydown', toets);
  try {
    const p = await Promise.race([bereidVoor(), new Promise((_, n) => setTimeout(() => n(new Error('te traag')), 4000))]), q = stand || nieuw(); stand = null;
    knop.focus({ preventScroll: true }); doek.classList.add('aan'); await rit(doek.firstChild, p, q, { tempo: klem((DUUR - q.t) / 11, 1, 1.7), stop: () => stop }); // wie snel inlogt, ziet de rest van de rit wat vlotter
  } catch { /* de film is een extraatje: lukt hij niet, dan gewoon door naar de app */ }
  removeEventListener('keydown', toets); knop.remove();
  try { await daarna(); } finally {
    await new Promise(r => setTimeout(r, 200)); doek.classList.add('weg');
    setTimeout(() => { doek.remove(); ruimOp(); }, 900);
  }
}

/** De stad die blijft leven, voor het grote scherm. De camera staat stil. q.karren: per ronde { deel, zet(x, y) }, het karretje rijdt naar dat deel van de weg door het park.
 *  q.licht: 'dag', 'schemer' of 'nacht'. Stopt vanzelf als het doek van de pagina is. */
const BEGIN = WEG.find(p => p[0] < -2)[2], TUSSEN = 9;
export async function stad(cv, q) {
  inGebruik++;
  try {
    const { platen, vel, wolk } = await bereidVoor(), x = cv.getContext('2d', { alpha: false }), rustig = stil(), gloed = document.createElement('canvas'); gloed.width = gloed.height = 128;
    { const w = gloed.getContext('2d'), g = w.createRadialGradient(64, 64, 2, 64, 64, 64); g.addColorStop(0, 'rgba(255,214,120,.85)'); g.addColorStop(.3, 'rgba(255,190,90,.32)'); g.addColorStop(1, 'rgba(255,180,80,0)'); w.fillStyle = g; w.fillRect(0, 0, 128, 128); }
    let vorige = 0, T = 20, fijn = 1.5, traag = 0, teller = 0;
    await new Promise(ok => {
      const beeld = nu => {
        if (!cv.isConnected) return ok(); requestAnimationFrame(beeld); if (vorige && nu - vorige < (rustig ? 1000 : 31)) return; // dertig beelden per seconde is genoeg en spaart de computer achter de tv
        const echt = vorige ? (nu - vorige) / 1000 : 0, dt = Math.min(.1, echt); vorige = nu; if (!rustig) T += dt;
        if (echt > .05 && echt < 1) traag++; if (++teller >= 60) { if (traag > 20 && fijn > .7) fijn = Math.max(.7, fijn - .3); traag = teller = 0; }
        const b = cv.clientWidth, h = cv.clientHeight, d = Math.min(devicePixelRatio || 1, fijn); if (!b || !h) return; if (cv.width !== Math.round(b * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(b * d); cv.height = Math.round(h * d); }
        const boven = h * .1, z = Math.max((h - boven) / VAK.h, b / VAK.b), links = klem(350 - .53 * b / z, VAK.x, VAK.x + VAK.b - b / z), vak = [links, 0, links + b / z, VAK.h]; x.setTransform(d * z, 0, 0, d * z, -links * z * d, boven * d); x.imageSmoothingQuality = 'low';
        for (const p of platen) if (p.x < vak[2] && p.x + p.b > vak[0]) x.drawImage(p.c, p.x, 0, p.b, p.h);
        const n = q.karren.length, ruim = LANG - 2 - BEGIN - Math.max(0, n - 1) * TUSSEN;
        const karren = q.karren.map((k, i) => { // wie evenver is, rijdt achter elkaar
          const doel = BEGIN + ruim * k.deel + (n - 1 - i) * TUSSEN, st = k.s ??= doel; k.s += rustig ? doel - st : klem(doel - st, -dt * 9, dt * 5); const [wx, wy] = plek(k.s), a = plek(k.s - 1.3), v = plek(k.s + 1.3); k.zet(...((p => [(p[0] - links) * z, p[1] * z + boven])(P(wx, wy, 3))));
          return [wx + wy, () => karretje(x, wx, wy, 0, Math.atan2(v[1] - a[1], v[0] - a[0]), 0, k.s, T)]; });
        leven(x, vel, T, vak, karren); if (q.licht === 'dag') return wolken(x, wolk, T, vak);
        x.save(); x.globalCompositeOperation = 'multiply'; x.fillStyle = q.licht === 'nacht' ? '#4a5f9c' : '#f0b391'; x.fillRect(vak[0], 0, vak[2] - vak[0], VAK.h); x.globalCompositeOperation = 'lighter'; x.globalAlpha = q.licht === 'nacht' ? 1 : .55;
        for (const [naam, a, c] of DELEN) if (naam === 'lamp') { const [px, py] = P(a, c, 5.6); if (px > vak[0] - 90 && px < vak[2] + 90) x.drawImage(gloed, px - 85, py - 85, 170, 170); } x.restore();
      };
      requestAnimationFrame(beeld);
    });
  } finally { inGebruik--; setTimeout(() => { if (!document.querySelector('.poster canvas,.film')) ruimOp(); }, 1500); }
}

/* ---------- wat er beweegt ---------- */
const rond = (v, a, b) => a + ((v - a) % (b - a) + (b - a)) % (b - a), heenWeer = (T, d) => { const u = T / d % 2; return u < 1 ? [u, 1] : [2 - u, -1]; };
/** [baan, vaste plek, begin, snelheid, kleur]. In baan x rijdt een auto langs de gracht, in baan y over de brug. */
export const AUTOS = [['x', 21.9, -62, 7.5, 'fffaf0'], ['x', 21.9, -118, 7.5, '1779e0'], ['x', 19.2, 74, -7.5, 'ffb21a'], ['x', 19.2, 112, -7.5, 'c4281c'], ['y', 14.5, 97, -7, 'd2602a']];
/** Langs de gracht blijft het verkeer komen. Over de brug rijdt alles één keer, anders zou het ooit op de kruising botsen. */
export const autoPlek = ([baan, vast, begin, v], T) => baan === 'x' ? [rond(begin + v * T, -150, 130), vast] : [vast, begin + v * T];
export const karretjeOp = t => plek(gereden(t)), SPEELDUUR = DUUR;
export const FIETSERS = [['x', 18.25, -44, 4.2, '#d2602a'], ['x', 18.25, -47, 4.2, '#ffb21a'], ['x', 17.45, 60, -4.6, '#127a38'], ['y', 17.2, 34, -4.4, '#1779e0'], ['y', 8.8, -60, 4.2, '#b9567c']];
const LOPERS = [[[-31, -4.6], [-3, -4.6], 15, '#ffb21a'], [[-3, -5.2], [-26, -5.2], 17, '#1779e0'], [[24, -4.6], [44, -4.6], 14, '#d2602a'], [[-14.2, 43], [-13, 62], 13, '#1779e0'], [[-52, 38.4], [-72, 39.2], 14, '#d2602a'], [[-66, 91], [-51, 92], 9, '#127a38'], [[-65, 104], [-50, 106], 11, '#ffb21a'], [[-77, 59], [-70, 64.5], 3.1, '#d92d20'], [[-70, 59.5], [-76, 65], 2.700, '#fffaf0'], [[1.4, 52.4], [2, 53.6], 1.7, '#d2602a']];
const BOTEN = [[0, -50, 2.2, 22], [1, -27, 8, 14], [2, 26, 7, 18]], ruis = n => { const v = Math.sin(n * 127.1) * 43758.5; return v - Math.floor(v); };
const GLANS = Array.from({ length: 110 }, (_, i) => { const x = -105 + ruis(i) * 190; return { x: x > -2 && x < 24 ? x + 30 : x, y: 1 + ruis(i + 200) * 10.5, l: .8 + ruis(i + 400) * 3.4, f: ruis(i + 600) * 6.3 }; });
/** Tekent alles wat los staat of beweegt van achter naar voren, met het karretje er op zijn plek tussen. */
function leven(x, vel, T, [x0, y0, x1, y1], karren) {
  const l = [...karren], ziet = ([a, b]) => a > x0 - 130 && a < x1 + 130 && b > y0 - 60 && b < y1 + 150;
  const deel = (naam, a, b) => { const [vx, vy, br, ho, l0, b0] = VEL[naam]; x.drawImage(vel, vx * SCHAAL, vy * SCHAAL, br * SCHAAL, ho * SCHAAL, a - l0, b - b0, br, ho); };
  x.lineCap = 'round'; x.strokeStyle = '#fff'; x.lineWidth = 1.5; // licht op het water
  for (const g of GLANS) { const [a, b] = P(g.x, g.y, -1.6); if (!ziet([a, b])) continue; const op = Math.sin(T * 1.7 + g.f); if (op <= 0) continue; x.globalAlpha = op * .6; x.beginPath(); x.moveTo(a, b); x.lineTo(...P(g.x + g.l * (.6 + op * .4), g.y, -1.6)); x.stroke(); }
  x.globalAlpha = 1;
  for (const [n, bx, by, ver] of BOTEN) { const px = bx + ver * (1 - Math.exp(-T / 16)), dein = Math.sin(T * 1.3 + n * 2) * .06, p = P(px, by, dein); if (ziet(p)) { x.globalAlpha = .4; x.lineWidth = 2; for (const k of [0, 1, 2]) { x.beginPath(); x.moveTo(...P(px - 1 - k * 1.6, by - .2 - k * .25, -1.6)); x.lineTo(...P(px - 1.8 - k * 1.6, by + 1.1, -1.6)); x.lineTo(...P(px - 1 - k * 1.6, by + 2.4 + k * .25, -1.6)); x.stroke(); } x.globalAlpha = 1; l.push([px + by, () => deel('boot' + n, ...p)]); } }
  for (const o of [0, 1]) { const h = T * .35 + o * 1.1, p = P(-30.5 + Math.cos(h) * (2.6 + o), 32 + Math.sin(h) * 1.3); if (ziet(p)) eend(x, ...p, Math.cos(h) + Math.sin(h) < 0 ? 1 : -1); }
  for (const [naam, a, b] of DELEN) { const p = P(a, b); if (ziet(p)) l.push([a + b + (naam === 'speel' ? 4 : naam.startsWith('container') ? 3 : .5), () => deel(naam, ...p)]); }
  for (const [a, b, h, r, i] of BOMEN) {
    const p = P(a, b); if (!ziet(p)) continue;
    l.push([a + b, () => { const k = r * S / 40, u = h * S, wind = Math.sin(T * 1.15 + a * .21 + b * .13) * .013 + Math.sin(T * 2.3 + a) * .004; x.save(); x.translate(...p); x.rotate(wind * (r > 1.5 ? 1 : 2)); if (r > 1.5) { x.strokeStyle = '#5b3a28'; x.lineWidth = Math.max(3.5, r * 2.9); x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -u); x.stroke(); } x.translate(0, -u); x.scale(k, k); deel('boom' + i, 0, 0); x.restore(); }]);
  }
  for (const o of AUTOS) { const [a, b] = autoPlek(o, T), z = o[0] === 'y' ? brug(b + 2) : 0, p = P(a, b, z); if (ziet(p) && b > -9) { schaduw(x, a + (o[0] === 'x' ? 2.4 : 1.2), b + (o[0] === 'x' ? .9 : 2), z, o[0] === 'x' ? 2.5 : 1.3, o[0] === 'x' ? 1.1 : 2.4); l.push([a + b + 1, () => deel(`auto_${o[4]}_${o[0] === 'x' ? 1 : 0}`, ...p)]); } }
  for (const [baan, vast, begin, v, kleur] of FIETSERS) { const u = baan === 'x' ? rond(begin + v * T, -105, 110) : begin + v * T, [a, b] = baan === 'x' ? [u, vast] : [vast, u], z = baan === 'y' ? brug(b) : 0, p = P(a, b, z); if (ziet(p) && b > -9) l.push([a + b, () => fietser(x, ...p, baan, Math.sign(v), kleur, u)]); }
  LOPERS.forEach(([a, b, d, kleur], i) => { const [u, r] = heenWeer(T + i * 2.3, d), px = a[0] + (b[0] - a[0]) * u, py = a[1] + (b[1] - a[1]) * u, p = P(px, py); if (ziet(p)) { schaduw(x, px + .25, py, 0, .5, .3); l.push([px + py, () => loper(x, ...p, kleur, T * 7 + i, r * ((b[0] - a[0]) - (b[1] - a[1])) > 0 ? 1 : -1, i)]); } });
  { const [u] = heenWeer(T + 3, 12), a = -47.6, b = 55 + u * 11.5, p = P(a, b); if (ziet(p)) l.push([a + b + 2, () => deel('maaier', ...p)]); const c = P(-20.5, 60); if (ziet(c)) l.push([42, () => deel('maaier', ...c)]); }
  { const p = P(-58, 98, 2.6); if (ziet(p)) l.push([48, () => fontein(x, ...p, T)]); }
  l.sort((a, b) => a[0] - b[0]).forEach(o => o[1]());
}
const schaduw = (x, a, b, z, ra, rb) => { x.save(); x.globalAlpha *= .24; vlak(x, Array.from({ length: 14 }, (_, i) => [a + Math.cos(i * Math.PI / 7) * ra, b + Math.sin(i * Math.PI / 7) * rb, z]), '#12324a'); x.restore(); };
const lijn = (x, kleur, dik, ...p) => { x.strokeStyle = kleur; x.lineWidth = dik; x.beginPath(); p.forEach((q, i) => i ? x.lineTo(...q) : x.moveTo(...q)); x.stroke(); };
const stip = (x, a, b, r, kleur, r2 = r) => { x.fillStyle = kleur; x.beginPath(); x.ellipse(a, b, r, r2, 0, 0, 7); x.fill(); };
function loper(x, a, b, kleur, stap, kant, i) {
  x.save(); x.translate(a, b - Math.abs(Math.sin(stap)) * 1.2); x.scale(kant, 1); const z = Math.sin(stap) * 4; lijn(x, '#26384c', 3.6, [0, -13], [z, -.5]); lijn(x, '#20303f', 3.6, [0, -13], [-z, -.5]); lijn(x, kleur, 9.5, [0, -15], [0, -22]); lijn(x, '#0b2a1a33', 2.4, [-z * .2, -22], [-z * .9, -14]);
  stip(x, .4, -31.5, 4.7, i % 3 ? '#f0c39b' : '#9c6644'); x.fillStyle = ['#3a2a22', '#1f1a18', '#a8672e'][i % 3]; x.beginPath(); x.arc(0, -32.5, 5, Math.PI * .95, Math.PI * 1.98); x.fill(); x.restore();
}
function fietser(x, a, b, baan, richting, kleur, u) {
  // langs x loopt de weg op het scherm omlaag naar rechts, langs y omlaag naar links
  const rechts = (baan === 'x') === (richting > 0), h = richting > 0 ? 5.5 : -5.5, tr = u * 2.2; x.save(); x.translate(a, b); x.scale(rechts ? 1 : -1, 1); stip(x, 5, 1, 15, '#12324a33', 5);
  for (const k of [-1, 1]) { x.strokeStyle = '#1d2a35'; x.lineWidth = 2; x.beginPath(); x.ellipse(10 * k, -8 + h * k, 6.2, 7.8, 0, 0, 7); x.stroke(); }
  lijn(x, '#1d2a35', 2, [-10, -8 - h], [-3, -20], [8, -20 + h * .6], [10, -8 + h]); lijn(x, '#1d2a35', 2, [-3, -20], [1, -9], [8, -20 + h * .6]); lijn(x, '#1d2a35', 2, [7, -24 + h * .6], [11, -25 + h * .6]);
  for (const k of [0, Math.PI]) { const vx = 1 + Math.cos(tr + k) * 3.4, vy = -8 + Math.sin(tr + k) * 3.4; lijn(x, k ? '#26384c' : '#20303f', 3.8, [-3, -24], [4, -17 + Math.sin(tr + k) * 2], [vx, vy]); }
  lijn(x, kleur, 9, [-3, -26], [1, -34]); lijn(x, kleur, 3.4, [2, -33], [9, -26 + h * .6]); stip(x, 3, -44, 4.700, '#f0c39b'); x.fillStyle = '#4a3020'; x.beginPath(); x.arc(2.600, -45, 5, Math.PI * .9, Math.PI * 1.95); x.fill(); x.restore();
}
function eend(x, a, b, kant) { x.save(); x.translate(a, b); x.scale(kant, 1); x.globalAlpha = .35; stip(x, -5, 1, 9, '#fff', 2.200); x.globalAlpha = 1; stip(x, 0, -2.5, 6, '#fffaf0', 3.600); stip(x, 5, -7.5, 2.900, '#fffaf0'); lijn(x, '#f08a1c', 2, [7.5, -7.200], [10, -6.800]); stip(x, 5.800, -8.300, .7, '#1b2630'); x.restore(); }
function fontein(x, a, b, T) {
  x.save(); for (let k = 0; k < 9; k++) for (let n = 0; n < 7; n++) { const u = (T * .9 + n / 7 + k * .13) % 1, h = k * Math.PI * 2 / 9, r = u * 2.700; x.globalAlpha = .9 - u * .6; const [px, py] = P(-58 + Math.cos(h) * r, 98 + Math.sin(h) * r, 2.6 + u * 6.4 - u * u * 8.200); stip(x, px, py, 2.500 - u, '#eaf6ff'); }
  x.globalAlpha = .8; for (let n = 0; n < 6; n++) { const u = (T * 1.4 + n / 6) % 1; stip(x, a + Math.sin(n * 9 + T) * 1.500, b - Math.sin(u * Math.PI) * 38, 2.200, '#fff'); } x.restore();
}
/** Wat het karretje bij een asset doet: een zak ophalen, water geven, glans of licht. */
function werk(x, q, k) {
  const [a, b, z] = q.p, [kx, ky] = plek(afstand(q.bij)); if (q.doe === 'licht' && k > 0) { const [px, py] = P(a, b, 5.3), g = x.createRadialGradient(px, py, 0, px, py, 95), aan = klem(k * 3, 0, 1) * (k < .5 && Math.sin(k * 60) < -.2 ? .3 : 1); g.addColorStop(0, `rgba(255,226,140,${.95 * aan})`); g.addColorStop(1, 'rgba(255,226,140,0)'); x.fillStyle = g; x.fillRect(px - 95, py - 95, 190, 190); }
  if (k < -.35 || k > 1.1) return;
  if (q.doe === 'zak') { const u = (k + .3) / .5; if (u > 0 && u < 1) { const [px, py] = P(a + (kx - a) * u, b + (ky - b) * u, 1.6 + (2.2 - 1.6) * u + Math.sin(u * Math.PI) * 3.2); x.save(); x.translate(px, py); x.rotate(u * 5); stip(x, 0, 0, 8, '#26333d', 9); stip(x, -2.5, -3, 2.800, '#ffffff2e', 3.500); lijn(x, '#ffd257', 3, [-3, -8.500], [3, -8.500]); x.restore(); } }
  if (q.doe === 'water') { x.save(); for (let n = 0; n < 26; n++) { const u = (k * 1.7 + n / 26 + 1) % 1; if (k - u * .45 < -.35 || k - u * .45 > .6) continue; const [px, py] = P(kx + (a - kx) * u, ky + (b - ky) * u, 2.6 + (1 - 2.6) * u + Math.sin(u * Math.PI) * 4.500); x.globalAlpha = .9; stip(x, px + Math.sin(n * 7) * 2, py + Math.cos(n * 5) * 2, 2.700, n % 3 ? '#8fd0ff' : '#fff', 3.400); } x.restore(); }
  if (q.doe === 'glans' && k > 0 && k < 1) { x.save(); for (let n = 0; n < 7; n++) { const h = n * .9 + .3, r = 26 + k * 40, [px, py] = P(a, b, 0), m = Math.sin(klem(k * 1.6 - n * .06, 0, 1) * Math.PI) * 9; if (m <= 0) continue; const cx = px + Math.cos(h) * r * 1.3, cy = py - 14 + Math.sin(h) * r * .7; x.fillStyle = '#fff6c9'; x.beginPath(); for (let j = 0; j < 8; j++) { const e = j % 2 ? m * .28 : m, w = j * Math.PI / 4; x.lineTo(cx + Math.cos(w) * e, cy + Math.sin(w) * e); } x.fill(); } x.restore(); }
}
/** Schaduwen van wolken die overdrijven. Het zonlicht en de donkere randen liggen er als vaste laag overheen (.filmlicht). */
function wolken(x, wolk, T, [x0, y0, x1, y1]) {
  for (const [a, b, r] of [[0, 260, 430], [1500, 760, 520], [2700, 380, 380]]) { const cx = rond(a + T * 26, -2100, 2500), cy = b + Math.sin(T * .05 + a) * 60; if (cx + r > x0 && cx - r < x1 && cy + r > y0 && cy - r < y1) x.drawImage(wolk, cx - r, cy - r, 2 * r, 2 * r); }
}

/* ---------- het karretje en de pinnen ---------- */
const vlak = (x, l, kleur) => { x.beginPath(); l.forEach((p, i) => { const [a, b] = P(...p); i ? x.lineTo(a, b) : x.moveTo(a, b); }); x.closePath(); x.fillStyle = kleur; x.fill(); x.strokeStyle = kleur; x.lineWidth = .4; x.stroke(); };
/** Een elektrisch karretje, opgebouwd uit dozen die met de weg meedraaien. */
function karretje(x, wx, wy, wz, hoek, helling, wiel, t) {
  const co = Math.cos(hoek), si = Math.sin(hoek), veerweg = Math.sin(wiel * 5) * .025, w = (l, b, z) => [wx + l * co - b * si, wy + l * si + b * co, wz + z + l * helling];
  x.save(); x.globalAlpha *= .3; vlak(x, [w(-2.3, -1.05, 0), w(2.4, -1.05, 0), w(2.4, 1.05, 0), w(-2.3, 1.05, 0)].map(p => [p[0] + .55, p[1] - .05, p[2]]), '#12324a'); x.restore();
  const doos = (l0, l1, b0, b1, z0, z1, licht, donker, dak) => {
    const h = [[l0, b0], [l1, b0], [l1, b1], [l0, b1]];
    for (let i = 0; i < 4; i++) { const p = h[i], q = h[(i + 1) % 4], nl = (q[1] - p[1]) / (Math.hypot(q[0] - p[0], q[1] - p[1])), nb = -(q[0] - p[0]) / Math.hypot(q[0] - p[0], q[1] - p[1]), nx = nl * co - nb * si, ny = nl * si + nb * co; if (nx + ny > .001) vlak(x, [w(...p, z0), w(...q, z0), w(...q, z1), w(...p, z1)], ny > nx ? licht : donker); }
    vlak(x, h.map(p => w(...p, z1)), dak ?? licht);
  };
  const v = veerweg, kant = co - si > 0 ? 1 : -1, neus = co + si > 0 ? 1 : -1; // welke zijkant en welke kop je ziet
  const zij = (l0, l1, z0, z1, kleur, uit = 1.005) => vlak(x, [w(l0, kant * uit, z0), w(l1, kant * uit, z0), w(l1, kant * uit, z1), w(l0, kant * uit, z1)], kleur), kop = (b0, b1, z0, z1, kleur) => vlak(x, [w(neus * 2.260, b0, z0), w(neus * 2.260, b1, z0), w(neus * 2.260, b1, z1), w(neus * 2.260, b0, z1)], kleur);
  const wielen = () => { for (const l of [-1.4, 1.45]) { const cirkel = (r, k, uit) => vlak(x, Array.from({ length: 16 }, (_, i) => w(l + Math.cos(i * Math.PI / 8) * r, kant * uit, .44 + Math.sin(i * Math.PI / 8) * r)), k); cirkel(.5, '#141d25', .98); cirkel(.44, '#26343f', 1.02); cirkel(.24, '#d8dee2', 1.03); x.save(); x.globalAlpha *= .8; const [a, b] = w(l, kant * 1.04, .44) && P(...w(l, kant * 1.04, .44)), [c, d] = P(...w(l + Math.cos(wiel * 2) * .22, kant * 1.04, .44 - Math.sin(wiel * 2) * .22)); lijn(x, '#5d6b75', 1.4, [a, b], [c, d]); x.restore(); } };
  doos(-2.2, 2.25, -.92, .92, .3 + v, .72 + v, '#25333e', '#18232b');
  const bak = () => { doos(-2.2, .55, -1, 1, .72 + v, 2.25 + v, '#22b04f', '#148a3e', '#5fd07f'); zij(-2.2, .55, 1.02 + v, 1.22 + v, '#ffd257'); zij(-2.05, .4, 2.02 + v, 2.12 + v, '#8fe3a8'); { const m = (l, z) => w(l - .8, kant * 1.01, z + 1.62 + v); vlak(x, [m(-.42, -.1), m(-.2, .26), m(.4, .3), m(.24, -.12), m(-.1, -.26)], '#fff'); } doos(-1.95, .3, -.76, .76, 2.25 + v, 2.36 + v, '#0f5f2c', '#0b4a22', '#0f6b31'); if (neus < 0) { kop(-.8, .8, .95 + v, 1.900 + v, '#0f6b31'); kop(-.95, -.7, .78 + v, .95 + v, '#ff4a3d'); kop(.7, .95, .78 + v, .95 + v, '#ff4a3d'); } };
  const cabine = () => { doos(.7, 2.25, -.95, .95, .72 + v, 1.35 + v, '#fffaf0', '#d6dad6'); doos(.72, 2.12, -.9, .9, 1.35 + v, 2.15 + v, '#3b659a', '#244468'); zij(.95, 1.85, 1.42 + v, 2.06 + v, '#8fc0e8', .91); zij(.7, 2.25, 1.02 + v, 1.22 + v, '#ffd257', .955); doos(.68, 2.18, -.95, .95, 2.15 + v, 2.32 + v, '#fffaf0', '#d6dad6', '#fff'); if (neus > 0) { kop(-.85, -.5, .86 + v, 1.120 + v, '#fff3b8'); kop(.5, .85, .86 + v, 1.120 + v, '#fff3b8'); kop(-.4, .4, .84 + v, 1.080 + v, '#39464f'); } const aan = t * 2.4 % 1 < .5; doos(1.25, 1.6, -.2, .2, 2.32 + v, 2.58 + v, aan ? '#ffc52e' : '#e08a10', aan ? '#ffab0f' : '#b96c08', aan ? '#ffe07a' : '#f0a020'); };
  if (neus > 0) { bak(); cabine(); } else { cabine(); bak(); } wielen();
  if (t * 2.4 % 1 < .5) { const [a, b] = P(...w(1.4, 0, 2.6 + v)), g = x.createRadialGradient(a, b, 0, a, b, 30); g.addColorStop(0, '#ffd25acc'); g.addColorStop(1, '#ffd25a00'); x.fillStyle = g; x.fillRect(a - 30, b - 30, 60, 60); }
}
/** Een pin: springt omhoog, en wordt groen met een vinkje zodra het werk is gedaan. */
const OPVOLG = [...STOPS].sort((m, n) => m.p[0] + m.p[1] - n.p[0] - n.p[1]), paden = {}, lijnen = n => paden[n] ??= new Path2D(I[n]);
function pin(x, q, t, z, rand, begin) {
  const n = STOPS.indexOf(q), op = veer((t - (n < EERST ? .25 + n * .13 : PAUZE + .35 + (n - EERST) * .16)) / .6), k = t - q.t, om = klem(k / .32, 0, 1), sprong = k > 0 && k < .5 ? Math.sin(k / .5 * Math.PI) * 13 : 0, [a, b] = P(...q.p), m = Math.max(1, Math.min(1.5, 1.05 / z)); if (op <= 0) return;
  if (k > 0 && k < .8) { const [ga, gb] = P(q.p[0], q.p[1], 0); x.save(); x.globalAlpha *= (1 - k / .8) * .8; x.strokeStyle = '#fff'; x.lineWidth = 5; x.beginPath(); x.ellipse(ga, gb, 20 + k * 90, 10 + k * 45, 0, 0, 7); x.stroke(); x.restore(); }
  x.save(); x.translate(a, b - sprong); x.scale(op * m, op * m); const draai = Math.abs(Math.cos(om * Math.PI)), klaar = om >= .5, kleur = klaar ? GROEN : q.kleur;
  if (k > .12) { // wat er is gedaan, naast de pin
    const uit = veer((k - .12) / .4) * (1 - zacht((k - 1.35) / .35)); if (uit > .01) { x.save(); x.font = '700 17px "Public Sans",system-ui,sans-serif'; const br = x.measureText(q.tekst).width + 30; if (!q.plek || k < .2) q.plek = a + (44 + br) * m < rand ? 'r' : a - (44 + br) * m > begin ? 'l' : 'b'; // naast de pin, of erboven als daar geen plaats is
      const boven = klem(a - br * m / 2, begin + 8, rand - br * m - 8); x.translate(...(q.plek === 'r' ? [34, -58] : q.plek === 'l' ? [-34 - br * uit, -58] : [(boven - a) / m + br * (1 - uit) / 2, -112])); x.scale(uit, uit); x.fillStyle = '#0b2a1a38'; x.beginPath(); x.roundRect(1, -14, br, 36, 18); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.roundRect(0, -18, br, 36, 18); x.fill(); x.fillStyle = GROEN; x.textBaseline = 'middle'; x.fillText(q.tekst, 15, 1); x.restore(); }
  }
  x.scale(Math.max(.06, draai), 1);
  const vorm = () => { x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(-9, -13, -33, -27, -33, -54); x.arc(0, -54, 33, Math.PI, 0); x.bezierCurveTo(33, -27, 9, -13, 0, 0); };
  x.save(); x.translate(4, 2); x.globalAlpha *= .35; vorm(); x.fillStyle = '#0b2a1a'; x.fill(); x.restore(); vorm(); x.fillStyle = kleur; x.fill(); x.beginPath(); x.arc(0, -54, 25.5, 0, 7); x.fillStyle = '#fff'; x.fill();
  x.translate(-16.2, -70.2); x.scale(1.35, 1.35); x.strokeStyle = kleur; x.lineWidth = klaar ? 3.4 : 2; x.lineCap = x.lineJoin = 'round'; x.stroke(lijnen(klaar ? 'klaar' : q.i)); x.restore();
}
/** Drie meeuwen die hoog over de stad vliegen, met hun schaduw op de grond. */
function meeuwen(x, t, [x0, y0, x1, y1]) {
  x.save(); x.lineCap = x.lineJoin = 'round';
  for (const [i, dx, dy] of [[0, 0, 0], [1, -52, 26], [2, -34, -34]]) {
    const u = (t - 2.1) / 4.2, a = -560 + u * 2300 + dx, b = 900 - u * 620 + dy, f = Math.sin(t * 9 + i * 1.7) * 7; if (u < -.1 || u > 1.2 || a < x0 - 80 || a > x1 + 80 || b < y0 - 200 || b > y1 + 200) continue;
    const vogel = (px, py, c, w) => { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); x.moveTo(px - 17, py - f); x.quadraticCurveTo(px - 8, py - 6 - f * .4, px, py); x.quadraticCurveTo(px + 9, py - 8 - f * .4, px + 18, py - 3 - f); x.stroke(); };
    vogel(a + 46, b + 120, '#0b2a1a2e', 5); vogel(a, b, '#fff', 4.5);
  }
  x.restore();
}
