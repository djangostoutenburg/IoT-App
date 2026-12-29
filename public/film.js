// De film na het inloggen: een karretje rijdt door de getekende stad langs de assets en vinkt ze af. De stad komt uit scripts/tekening.py, het karretje en de
// pinnen worden hier getekend. Wereld in meters: x naar rechtsonder, y naar linksonder, z omhoog.
const S = 14.6, OX = 985, OY = 455, C = .866, VAK = { x: -460, y: 0, b: 2380, h: 1200 }, VOOR = { x: -260, y: 330, b: 760, h: 500 };
const P = (x, y, z = 0) => [OX + (x - y) * C * S, OY + (x + y) * .5 * S - z * S];
const klem = (v, a, b) => Math.max(a, Math.min(b, v)), zacht = t => { t = klem(t, 0, 1); return t * t * (3 - 2 * t); }, veer = t => t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
const brug = y => y < -4 || y > 17 ? 0 : 2.3 * Math.sin(Math.PI * (y + 4) / 21);
const GROEN = '#127a38', I = {
  tree: 'M12 21v-9M12 15l4-3M12 3a5.500 5.500 0 0 1 5 7.500A4 4 0 0 1 15 17H9a4 4 0 0 1-2-6.500A5.500 5.500 0 0 1 12 3z', bin: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  speel: 'M4 21V5M9 21V5M4 8.500h5M4 12.500h5M4 16.500h5M9 8c6 0 5 10.500 12 10.500M9 12c4 0 4 9 12 9', bank: 'M3 14h18M4.500 6.500h15M4.500 10h15M6 6.500V14M18 6.500V14M5.500 14v6M18.500 14v6', klaar: 'm5 12.500 4.500 4.500L19 7.500' };
/** De assets onderweg: waar de pin staat, bij welk punt van de route het karretje stopt en wat er dan is gedaan. */
const STOPS = [
  { p: [3.9, -1.7, 2.1], bij: [13, -2.5], i: 'bin', kleur: '#d92d20', tekst: 'Geleegd' },
  { p: [2, 43.1, 1.9], bij: [3.6, 41], i: 'bin', kleur: '#d92d20', tekst: 'Geleegd' },
  { p: [-4.4, 49.6, 4.8], bij: [-7.6, 38.2], i: 'speel', kleur: '#c46a00', tekst: 'Gecontroleerd' },
  { p: [-18.2, 35, 1.7], bij: [-17, 37.4], i: 'bank', kleur: '#c46a00', tekst: 'Schoongemaakt' },
  { p: [-40, 49, 8.3], bij: [-34, 44.9], i: 'tree', kleur: '#1779e0', tekst: 'Water gegeven' }];

/** De route als punten met de afstand vanaf het begin. */
function route() {
  const l = [], recht = (a, b, n) => { for (let i = 0; i <= n; i++) l.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); };
  const bocht = (a, b, c, d, n = 24) => { for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; l.push([0, 1].map(k => u ** 3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t ** 3 * d[k])); } };
  recht([13, -11], [13, 37], 60); bocht([13, 37], [13, 40], [12, 41], [9, 41], 10); recht([9, 41], [6.6, 41], 3);
  bocht([6.6, 41], [-4, 41], [-6, 36], [-15, 37]); bocht([-15, 37], [-24, 38], [-27, 46], [-38, 45]);
  let s = 0; return l.map((p, i) => { if (i) s += Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]); return [...p, s]; });
}
const WEG = route(), LANG = WEG.at(-1)[2];
const plek = s => { s = klem(s, 0, LANG); let i = 1; while (i < WEG.length - 1 && WEG[i][2] < s) i++; const a = WEG[i - 1], b = WEG[i], t = (s - a[2]) / (b[2] - a[2] || 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
const afstand = ([x, y]) => WEG.reduce((a, p) => Math.hypot(p[0] - x, p[1] - y) < a[0] ? [Math.hypot(p[0] - x, p[1] - y), p[2]] : a, [1e9, 0])[1];
/** Het tijdschema: rijden, stoppen, afvinken, verder. */
const REIS = (() => { let t = .5, s = 0; const l = []; STOPS.forEach((h, i) => { const naar = afstand(h.bij), duur = [1.1, 2.5, 1.15, 1.05, 1.5][i]; l.push({ t0: t, t1: t + duur, a: s, b: naar }); t += duur; h.t = t + .12; t += .62; s = naar; }); return l; })();
const EINDE = REIS.at(-1).t1 + .85, DUUR = EINDE + 1.9;
const gereden = t => { let s = 0; for (const r of REIS) if (t >= r.t0) s = r.a + (r.b - r.a) * zacht((t - r.t0) / (r.t1 - r.t0)); return s; };

let klaargezet;
const laad = src => new Promise((ok, fout) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fout; i.src = src; });
/** Zet de tekening vast als scherpe plaat klaar, in stroken zodat ook een telefoon het aankan. */
export function bereidVoor() {
  return klaargezet ??= (async () => {
    const schaal = klem((devicePixelRatio || 1) * 1.25, 1.4, 2.3), platen = [];
    const [stad, voor] = await Promise.all([laad('film.svg'), laad('film-voor.svg')]);
    const plaat = (img, vak, x, b) => { const c = document.createElement('canvas'); c.width = Math.ceil(b * schaal); c.height = Math.ceil(vak.h * schaal); c.getContext('2d').drawImage(img, -x * schaal, 0, vak.b * schaal, vak.h * schaal); return { c, x: vak.x + x, y: vak.y, b: c.width / schaal, h: c.height / schaal }; };
    for (let x = 0; x < VAK.b; x += 600) { platen.push(plaat(stad, VAK, x, Math.min(602, VAK.b - x))); await new Promise(r => setTimeout(r)); } // tussendoor blijft het scherm reageren
    return { platen, voor: plaat(voor, VOOR, 0, VOOR.b) };
  })().catch(e => { klaargezet = null; throw e; });
}
export const stil = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Laat de rit lopen op een doek. tempo: hoe snel, herhaal: eindeloos, rechts: zoveel van het beeld is daar bedekt. Klaar aan het eind, of als stop() waar is. */
function rit(cv, { platen, voor }, { tempo = 1, herhaal = false, rechts = () => 0, stop }) {
  const x = cv.getContext('2d'); let t = 0, vorige = 0, cam = null, wiel = 0, hoek = Math.PI / 2, sVorig = 0;
  return new Promise(ok => {
    const beeld = nu => {
      if (stop() || !cv.isConnected) return ok();
      const dt = vorige ? Math.min(.04, (nu - vorige) / 1000) * tempo : 0; vorige = nu; t += dt; // hapert het toestel even, dan wacht de film
      if (t >= DUUR) { if (!herhaal) return ok(); t = 0; sVorig = 0; hoek = Math.PI / 2; }
      const b = cv.clientWidth, h = cv.clientHeight, d = Math.min(devicePixelRatio || 1, 2.5); if (!b || !h) return requestAnimationFrame(beeld);
      if (cv.width !== Math.round(b * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(b * d); cv.height = Math.round(h * d); }
      // het karretje
      const s = gereden(t), [wx, wy] = plek(s), a = plek(s - 1.3), v = plek(s + 1.3), wil = Math.atan2(v[1] - a[1], v[0] - a[0]); hoek += Math.atan2(Math.sin(wil - hoek), Math.cos(wil - hoek)) * Math.min(1, dt * 14); wiel += s - sVorig; sVorig = s;
      const wz = brug(wy), helling = (brug(wy + 1.5) - brug(wy - 1.5)) / 3 * Math.sin(hoek);
      // de camera: volgt het karretje, kijkt mee naar de asset en zoomt aan het eind uit
      const laag = h < 420 && b < 800, r = rechts(), ruim = b - r, mid = ruim / 2, heel = Math.max(b / VAK.b, h / VAK.h) * 1.04, dicht = Math.max(heel * 1.15, laag ? klem(h / 340, .6, 1.1) : ruim < 700 ? 1.35 : klem(ruim / 820, 1.2, 2.2)), uit = zacht((t - EINDE) / 1.7), begin = zacht(t / 1.5);
      const z = Math.exp(Math.log(heel) + Math.log(dicht / heel) * begin * (1 - uit)), kar = P(wx, wy, wz + 1.5);
      let gx = 0, gy = 0, som = 0; for (const q of STOPS) { const w = Math.exp(-(((t - q.t - .1) / .75) ** 2)), [px, py] = P(...q.p); gx += w * (px - kar[0]); gy += w * (py - 30 - kar[1]); som += w; }
      const deel = .5 / Math.max(1, som), hh = h / z / 2, binnen = (px, py) => [klem(px, VAK.x + mid / z, VAK.x + VAK.b - (b - mid) / z), klem(py, VAK.y + hh, VAK.y + VAK.h - hh)];
      let cx = kar[0] + gx * deel, cy = kar[1] + gy * deel - (laag ? 22 : 0); cx += (VAK.x + VAK.b * .52 - cx) * uit; cy += (VAK.h * .5 - cy) * uit; [cx, cy] = binnen(cx, cy);
      if (!cam) cam = [cx, cy]; else { const k = 1 - Math.exp(-dt * 6); cam = binnen(cam[0] + (cx - cam[0]) * k, cam[1] + (cy - cam[1]) * k); }
      const beeldvak = [cam[0] - mid / z, cam[1] - hh, cam[0] + (b - mid) / z, cam[1] + hh]; x.setTransform(d * z, 0, 0, d * z, d * (mid - cam[0] * z), d * (h / 2 - cam[1] * z)); x.imageSmoothingQuality = 'high';
      const leg = p => { if (p.x < beeldvak[2] && p.x + p.b > beeldvak[0]) x.drawImage(p.c, p.x, p.y, p.b, p.h); }, er = herhaal ? klem(Math.min(t / .4, (DUUR - t) / .5), 0, 1) : 1; // bij het opnieuw beginnen verdwijnt en verschijnt alles rustig
      platen.forEach(leg); x.save(); x.globalAlpha = er; karretje(x, wx, wy, wz, hoek, helling, wiel, t); x.restore(); leg(voor); meeuwen(x, t, beeldvak);
      x.save(); x.globalAlpha = er; [...STOPS].sort((m, n) => m.p[0] + m.p[1] - n.p[0] - n.p[1]).forEach(q => pin(x, q, t, z, beeldvak[2] - r / z)); x.restore(); requestAnimationFrame(beeld);
    };
    requestAnimationFrame(beeld);
  });
}
/** De rit achter het inlogscherm: begint zodra hij klaar is en blijft rijden tot het scherm weg is. De stilstaande tekening blijft eronder liggen. */
export async function rijAlvast(vak, kaart) {
  if (stil()) return;
  try {
    const p = await bereidVoor(); if (!vak.isConnected) return;
    const cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true'); vak.append(cv); requestAnimationFrame(() => cv.classList.add('aan'));
    await rit(cv, p, { tempo: .85, herhaal: true, stop: () => !vak.isConnected || !!document.querySelector('.film.vol'), rechts: () => innerWidth > 800 && kaart.isConnected ? innerWidth - kaart.offsetLeft : 0 });
  } catch { /* dan blijft de tekening stilstaan */ }
}
/** Speelt de film over het hele scherm. Klaar als hij is afgelopen of iemand hem overslaat. */
export async function speel() {
  if (stil() || document.querySelector('.film')) return;
  const doek = document.createElement('div'); doek.className = 'film'; doek.innerHTML = '<canvas aria-hidden="true"></canvas><button type="button">Overslaan</button>';
  document.body.append(doek); const knop = doek.lastChild; let stop = false; const over = () => { stop = true; }, toets = e => { if (e.key === 'Escape') over(); }; knop.onclick = over; addEventListener('keydown', toets);
  try {
    const p = await Promise.race([bereidVoor(), new Promise((_, n) => setTimeout(() => n(new Error('te traag')), 4000))]);
    knop.focus({ preventScroll: true }); doek.classList.add('aan'); setTimeout(() => doek.classList.add('vol'), 500); await rit(doek.firstChild, p, { tempo: 1.25, stop: () => stop });
  } catch { /* de film is een extraatje: lukt hij niet, dan gewoon door naar de app */ }
  removeEventListener('keydown', toets); knop.remove(); doek.classList.add('weg');
  setTimeout(() => { doek.remove(); if (!document.querySelector('.login')) { klaargezet?.then(p => [...p.platen, p.voor].forEach(q => { q.c.width = 0; }), () => {}); klaargezet = null; } }, 900); // geeft het geheugen terug
}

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
  const v = veerweg, delen = [
    ...[[-1.45, -1], [-1.45, .72], [1.45, -1], [1.45, .72]].map(([l, b]) => ({ m: [l, b + .14], z: 0, f: () => doos(l - .38, l + .38, b, b + .28, 0, .72, '#1b2630', '#10181f', '#26343f') })),
    { m: [0, 0], z: 1, f: () => doos(-2.2, 2.25, -.92, .92, .42 + v, .72 + v, '#25333e', '#18232b') },
    { m: [-.75, 0], z: 2, f: () => { doos(-2.2, .55, -1, 1, .72 + v, 2.2 + v, '#1fae4b', '#127a38', '#5fd07f'); doos(-1.95, .3, -.76, .76, 2.2 + v, 2.34 + v, '#0f5f2c', '#0b4a22', '#0f6b31'); } },
    { m: [1.5, 0], z: 2, f: () => { doos(.7, 2.25, -.95, .95, .72 + v, 1.35 + v, '#fffaf0', '#cfd3cf'); doos(.72, 2.1, -.9, .9, 1.35 + v, 2.15 + v, '#31567f', '#1f3a59'); doos(.68, 2.16, -.95, .95, 2.15 + v, 2.32 + v, '#fffaf0', '#cfd3cf', '#fff'); const aan = t * 2.4 % 1 < .5; doos(1.25, 1.6, -.2, .2, 2.32 + v, 2.58 + v, aan ? '#ffc52e' : '#e08a10', aan ? '#ffab0f' : '#b96c08', aan ? '#ffe07a' : '#f0a020'); } }];
  delen.sort((a, b) => a.z === 2 && b.z === 2 ? a.m[0] * (co + si) - b.m[0] * (co + si) : a.z - b.z).forEach(q => q.f());
  if (t * 2.4 % 1 < .5) { const [a, b] = P(...w(1.4, 0, 2.6 + v)), g = x.createRadialGradient(a, b, 0, a, b, 30); g.addColorStop(0, '#ffd25acc'); g.addColorStop(1, '#ffd25a00'); x.fillStyle = g; x.fillRect(a - 30, b - 30, 60, 60); }
}
/** Een pin: springt omhoog, en wordt groen met een vinkje zodra het werk is gedaan. */
function pin(x, q, t, z, rand) {
  const op = veer((t - .25 - STOPS.indexOf(q) * .13) / .6), k = t - q.t, om = klem(k / .32, 0, 1), sprong = k > 0 && k < .5 ? Math.sin(k / .5 * Math.PI) * 13 : 0, [a, b] = P(...q.p), m = Math.max(1, Math.min(1.5, 1.05 / z)); if (op <= 0) return;
  if (k > 0 && k < .8) { const [ga, gb] = P(q.p[0], q.p[1], 0); x.save(); x.globalAlpha *= (1 - k / .8) * .8; x.strokeStyle = '#fff'; x.lineWidth = 5; x.beginPath(); x.ellipse(ga, gb, 20 + k * 90, 10 + k * 45, 0, 0, 7); x.stroke(); x.restore(); }
  x.save(); x.translate(a, b - sprong); x.scale(op * m, op * m); const draai = Math.abs(Math.cos(om * Math.PI)), klaar = om >= .5, kleur = klaar ? GROEN : q.kleur;
  if (k > .12) { // wat er is gedaan, naast de pin
    const uit = veer((k - .12) / .4) * (1 - zacht((k - 1.7) / .4)); if (uit > .01) { x.save(); x.font = '700 17px "Public Sans",system-ui,sans-serif'; const br = x.measureText(q.tekst).width + 30; const links = a + (40 + br) * m > rand; x.translate(links ? -34 - br * uit : 34, -58); x.scale(uit, uit); x.shadowColor = '#0b2a1a55'; x.shadowBlur = 10; x.shadowOffsetY = 3; x.fillStyle = '#fff'; x.beginPath(); x.roundRect(0, -18, br, 36, 18); x.fill(); x.shadowColor = 'transparent'; x.fillStyle = GROEN; x.textBaseline = 'middle'; x.fillText(q.tekst, 15, 1); x.restore(); }
  }
  x.scale(Math.max(.06, draai), 1);
  const vorm = () => { x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(-9, -13, -33, -27, -33, -54); x.arc(0, -54, 33, Math.PI, 0); x.bezierCurveTo(33, -27, 9, -13, 0, 0); };
  x.save(); x.translate(4, 2); x.globalAlpha *= .35; vorm(); x.fillStyle = '#0b2a1a'; x.fill(); x.restore(); vorm(); x.fillStyle = kleur; x.fill(); x.beginPath(); x.arc(0, -54, 25.5, 0, 7); x.fillStyle = '#fff'; x.fill();
  x.translate(-16.2, -70.2); x.scale(1.35, 1.35); x.strokeStyle = kleur; x.lineWidth = klaar ? 3.4 : 2; x.lineCap = x.lineJoin = 'round'; x.stroke(new Path2D(klaar ? I.klaar : I[q.i])); x.restore();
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
