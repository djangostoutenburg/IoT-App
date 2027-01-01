// De materialen van het 3D-beeld, allemaal zelf getekend: asfalt, klinkers, tegels, gras. Elk een plaatje dat naadloos herhaalt, met reliëf voor het licht.
const N = 512, rest = (a, n) => (a % n + n) % n;
const toeval = (x, y, z = 0) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
/** Ruis die na n vakjes herhaalt. */
const ruis = (x, y, n, z) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); const t = (a, b) => toeval(rest(a, n), rest(b, n), z); return (t(i, j) * (1 - f) + t(i + 1, j) * f) * (1 - g) + (t(i, j + 1) * (1 - f) + t(i + 1, j + 1) * f) * g; };
const wolk = (u, v, n, z) => ruis(u * n, v * n, n, z) * .5 + ruis(u * n * 2, v * n * 2, n * 2, z + 1) * .3 + ruis(u * n * 4, v * n * 4, n * 4, z + 2) * .2, glad = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, meng = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** Keperverband: geeft hoe ver tot de voeg, en welke steen. */
function keper(u, v, n) { const x = u * n, y = v * n; let i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j; const q = rest(i - j, 4); let lx, ly; if (q === 0) { lx = a; ly = b; } else if (q === 1) { lx = a + 1; ly = b; i--; } else if (q === 2) { lx = b + 1; ly = a; j--; } else { lx = b; ly = a; } return [Math.min(lx, 2 - lx), Math.min(ly, 1 - ly), rest(i, n), rest(j, n)]; }
const steen = (kleuren, voegKleur, n = 16) => (u, v) => { const [a, b, i, j] = keper(u, v, n), d = Math.min(a, b), t = toeval(i, j, 5), k = kleuren[Math.floor(toeval(i, j, 9) * kleuren.length)], g = .84 + .26 * t + (ruis(u * 128, v * 128, 128, 3) - .5) * .16, rand = glad(.035, .13, d); return [meng(voegKleur, k.map(c => c * g), rand), glad(.02, .2, d) * (.85 + .15 * t) + .06 * ruis(u * 90, v * 90, 90, 4)]; };
const tegels = (kleur, voeg, n, verspring) => (u, v) => { const y = v * n, j = Math.floor(y), x = u * n + (verspring ? .5 * (j % 2) : 0), i = Math.floor(x), a = Math.abs(x - i - .5), b = Math.abs(y - j - .5), d = .5 - Math.max(a, b), t = toeval(rest(i, n), rest(j, n), 11), vlek = wolk(u, v, 5, 31), g = .88 + .17 * t + (ruis(u * 170, v * 170, 170, 7) - .5) * .13 - .12 * glad(.55, .8, vlek); return [meng(voeg, kleur.map(c => c * g), glad(.012, .035, d)), glad(.005, .05, d) * (.9 + .1 * t) + .05 * ruis(u * 140, v * 140, 140, 8)]; };
const asfalt = (kleur, korrel) => (u, v) => { const a = ruis(u * 200, v * 200, 200, 1), b = ruis(u * 110, v * 110, 110, 2), s = toeval(Math.floor(u * 256), Math.floor(v * 256), 6), w = wolk(u, v, 4, 20), g = .8 + .2 * a + .14 * b + .12 * (w - .5) + (s > .955 ? korrel : 0); return [kleur.map(c => c * g), .55 * a + .45 * b]; };

/** naam: [kleur en hoogte per punt, meters per herhaling, ruwheid, hoe sterk het reliëf] */
const SOORTEN = {
  asfalt: [asfalt([86, 88, 91], .34), 2.2, .93, 1.1], rood: [asfalt([142, 72, 58], .2), 2.2, .93, 1],
  klinker: [steen([[146, 96, 78], [158, 108, 86], [134, 88, 74], [150, 112, 94], [122, 84, 74]], [88, 80, 70]), 1.68, .88, 2.6],
  parkeer: [steen([[92, 92, 94], [104, 102, 102], [84, 85, 88], [98, 94, 92]], [58, 57, 54]), 1.68, .9, 2.4],
  rooieTegel: [tegels([156, 84, 68], [92, 66, 56], 8, true), 2.4, .9, 2], tegel: [tegels([164, 162, 156], [112, 108, 99], 8, true), 2.4, .9, 2], plein: [tegels([172, 160, 144], [118, 108, 94], 12, false), 2.4, .88, 2],
  erf: [tegels([146, 138, 126], [104, 97, 84], 5, false), 2.5, .93, 1.8], band: [(u, v) => { const g = .88 + .2 * ruis(u * 120, v * 120, 120, 2) + .08 * ruis(u * 30, v * 30, 30, 4); return [[178 * g, 177 * g, 172 * g], g]; }, 1, .9, .8],
  grind: [(u, v) => { const x = u * 64, y = v * 64; let d = 9, t = 0; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const a = Math.floor(x) + i, b = Math.floor(y) + j, [p, q] = [rest(a, 64), rest(b, 64)], w = Math.hypot(a + toeval(p, q, 1) - x, b + toeval(p, q, 2) - y); if (w < d) { d = w; t = toeval(p, q, 3); } } const g = (.62 + .5 * t) * (1.1 - .6 * d); return [[158 * g, 148 * g, 134 * g], 1 - d]; }, 2, .96, 3],
  zand: [(u, v) => { const w = wolk(u, v, 5, 90), a = ruis(u * 130, v * 130, 130, 91), b = ruis(u * 34, v * 34, 34, 92), g = .8 + .22 * a + .18 * b, t = glad(.56, .72, w) * glad(.35, .6, ruis(u * 80, v * 60, 80, 93) * .6 + b * .4); return [meng([166, 146, 112], [96, 112, 58], t * .8).map(c => c * g), a * .4 + b * .6 + t * .3]; }, 3.2, 1, 1.6],
  aarde: [(u, v) => { const w = wolk(u, v, 6, 40), a = ruis(u * 90, v * 90, 90, 41), g = .6 + .5 * a + .4 * (w - .5); return [[86 * g, 68 * g, 48 * g], a * .6 + w * .4]; }, 2, 1, 2.4],
  gras: [(u, v) => { let h = 0; for (let k = 0; k < 3; k++) { const s = [70, 110, 160][k], r = ruis(u * s + 3 * ruis(u * 12, v * 12, 12, 50 + k), v * s * .5, s, 51 + k); h = Math.max(h, r * (.8 + .1 * k)); } const w = wolk(u, v, 5, 60), g = .5 + .78 * h, t = glad(.35, .75, w); return [meng([86, 112, 44], [112, 128, 58], t).map(c => c * g), h]; }, 2.6, 1, 2.6],
  heg: [(u, v) => { const a = ruis(u * 46, v * 46, 46, 70), b = ruis(u * 92, v * 92, 92, 71), g = .35 + .8 * (a * .6 + b * .4); return [[62 * g, 92 * g, 38 * g], a * .6 + b * .4]; }, 1.4, 1, 4],
  muur: [(u, v) => { const r = v * 16, j = Math.floor(r), x = u * 5 + .5 * (j % 2), i = Math.floor(x), d = Math.min(Math.min(x - i, 1 - x + i) * 3, Math.min(r - j, 1 - r + j)), t = toeval(rest(i, 5), j, 80), g = .82 + .3 * t; return [meng([168, 160, 148], [150 * g, 88 * g, 68 * g], glad(.06, .14, d)), glad(.04, .2, d)]; }, 1.1, .92, 2],
};
export const MATEN = Object.fromEntries(Object.entries(SOORTEN).map(([k, [, m, r]]) => [k, { maat: m, ruw: r }]));
/** Maakt ze een voor een: { naam, n, kleur, reliëf }, allebei rgba. klein: half zo scherp, voor een lichter toestel. */
export function* stoffen(klein = false) {
  const n = klein ? N / 2 : N; for (const [naam, [f, , , sterk]] of Object.entries(SOORTEN)) {
    const kleur = new Uint8Array(n * n * 4), reliëf = new Uint8Array(n * n * 4), h = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const [c, z] = f((i + .5) / n, (j + .5) / n), k = j * n + i; h[k] = z; kleur[k * 4] = Math.max(0, Math.min(255, c[0])); kleur[k * 4 + 1] = Math.max(0, Math.min(255, c[1])); kleur[k * 4 + 2] = Math.max(0, Math.min(255, c[2])); kleur[k * 4 + 3] = 255; }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i, x = (h[j * n + rest(i - 1, n)] - h[j * n + rest(i + 1, n)]) * sterk, y = (h[rest(j - 1, n) * n + i] - h[rest(j + 1, n) * n + i]) * sterk, l = Math.hypot(x, y, 1); reliëf[k * 4] = (x / l * .5 + .5) * 255; reliëf[k * 4 + 1] = (y / l * .5 + .5) * 255; reliëf[k * 4 + 2] = (1 / l * .5 + .5) * 255; reliëf[k * 4 + 3] = 255; }
    yield { naam, n, kleur, reliëf };
  }
}
