// Het 3D-beeld van het vegen, zoals een navigatie-app: schuin van boven, strakke blokken als huizen, ronde bomen en een helder lint over de weg.
// Blauw is nog vegen, groen is schoon. Alles staat op zijn echte plek (BGT en 3D-gebouwen van het Kadaster, open data).
// Al het zware werk gebeurt in twee werkers (grond.js en gebouwen3d.js). Hier wordt alleen getekend, zo vaak als het scherm kan.
import * as T from './vendor/three.js';
import { meters } from './gebouwen3d.js';
import { wegvorm } from './wegvorm.js';
import { vanVel } from './rijvlak.js';
import { bomen, meubels, stof, struik, veegwagen } from './modellen.js';

const R = Math.PI / 180, LUCHT = '#7f92d6', ZON = new T.Vector3(-.58, .7, .42).normalize(), SCHADUW = 95;
/** De kleuren van de maquette. */
const KLEUR = { asfalt: '#7389cf', klinker: '#7389cf', parkeer: '#6478bb', rood: '#8f83cc', rooieTegel: '#8f83cc', tegel: '#5a66a8', plein: '#626eb0', erf: '#56619f', grind: '#56609c', zand: '#4c7f9c', band: '#b3bfee', aarde: '#1f7378', gras: '#24908c', heg: '#2c9488', muur: '#7477b4', water: '#2f93c4' };
const LINT = { nog: '#3fe3f5', schoon: '#8be04a', route: '#2c6bff', rand: '#173a9c' };

/**
 * doos: het element waar het beeld in komt. plek(p, koers): waar je bent, zo vaak als je wilt. lijnen: wat er op de kaart staat. dichtbij: kijk van vlak achter de wagen. Geeft null als dit toestel het niet kan.
 */
export function cabine(doos, { lijnen, begin, rustig = false, dichtbij = false }) {
  const klein = Math.min(screen.width, screen.height) < 600, doek = document.createElement('canvas'); let maker; try { maker = new T.WebGLRenderer({ canvas: doek, antialias: true, powerPreference: 'high-performance' }); } catch { return null; }
  doek.setAttribute('role', 'img'); doek.setAttribute('aria-label', 'Je veegwagen in de straat'); doos.append(doek); maker.shadowMap.enabled = true; maker.shadowMap.type = T.PCFSoftShadowMap; maker.shadowMap.autoUpdate = false;
  const wereld = new T.Scene(), oog = new T.PerspectiveCamera(40, 1, 1, 700), m2 = p => meters(p[0], p[1], begin); let dood = false, stuk = false, beeld = 0; wereld.fog = new T.Fog(LUCHT, 75, 330); wereld.background = new T.Color(LUCHT);
  const zon = new T.DirectionalLight('#fff1e0', 2.1), maatS = klein ? 2048 : 3072; zon.castShadow = true; zon.shadow.mapSize.set(maatS, maatS); Object.assign(zon.shadow.camera, { left: -SCHADUW, right: SCHADUW, top: SCHADUW, bottom: -SCHADUW, near: 10, far: 330 }); zon.shadow.normalBias = .1; zon.shadow.bias = -.0005; zon.shadow.radius = 3; wereld.add(zon, zon.target, new T.HemisphereLight('#dfe6ff', '#9a97dd', 2));
  // De schaduw verspringt alleen per heel puntje, dan blijft de rand stil liggen.
  const KORREL = 2 * SCHADUW / maatS, AS = new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), ZON).normalize(), ASSEN = [AS, new T.Vector3().crossVectors(ZON, AS)];

  /* ---------- materialen: effen kleuren ---------- */
  // Wat tussen jou en de wagen staat lost op, zodat een huis of boom nooit voor de wagen zit.
  const mik = { value: new T.Vector3() }, OPLOS = `{ vec3 V=mik-cameraPosition; float l=dot(V,V), t=dot(vW-cameraPosition,V)/l; if(t<.985&&vW.y>.4){ float d=distance(vW,cameraPosition+V*max(t,0.)); if(smoothstep(5.,6.6,d)<fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))) discard; } }`;
  const metW = (m, huis, extra = '') => { m.onBeforeCompile = s => { s.uniforms.mik = mik; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vW;${huis ? '\nattribute vec2 q; varying vec2 vG;' : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvec4 w_=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nw_=instanceMatrix*w_;\n#endif\nvW=(modelMatrix*w_).xyz;${huis ? 'vG=q;' : ''}`); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform vec3 mik;${huis ? 'varying vec2 vG;' : ''}`).replace('#include <map_fragment>', OPLOS + extra); }; m.customProgramCacheKey = () => 'w' + extra; return m; };
  const effen = Object.fromEntries(Object.entries(KLEUR).map(([k, c]) => [k, new T.MeshLambertMaterial({ color: c })])), BLOK = `vec3 nn=normalize(cross(dFdx(vW),dFdy(vW))); float s=vG.x, dak=step(.35,abs(nn.y)); vec3 c=1.28*(s<.36?vec3(.19,.23,.5):s<.7?vec3(.26,.2,.45):vec3(.17,.27,.48)); c*=.9+.28*fract(s*7.3); c*=mix(.72+.36*smoothstep(0.,13.,vW.y),1.42,dak); c=mix(c,vec3(.42,.46,.72),(1.-dak)*.35*smoothstep(vG.y-.5,vG.y-.35,vW.y)*step(2.5,vG.y)); diffuseColor.rgb=c;`;
  const gevel = metW(new T.MeshLambertMaterial({ side: T.DoubleSide, flatShading: true }), true, BLOK), gewoon = metW(stof('#ffffff', { vertexColors: true }), false), onder = new T.Mesh(new T.PlaneGeometry(1800, 1800), new T.MeshLambertMaterial({ color: KLEUR.erf })); onder.rotation.x = -Math.PI / 2; wereld.add(onder);

  /* ---------- de wereld: per kaartvak erbij en weer weg ---------- */
  const vakken = new Map(), M = new T.Matrix4(), Q = new T.Quaternion(), S = new T.Vector3(), W = new T.Vector3(), OM = new T.Vector3(0, 1, 0), K = new T.Color(); let schaduw = true, baan = null;
  // Losse dingen staan per soort in één lijst op de videokaart, met alleen wat in de buurt is.
  const soorten = {}, soort = (naam, ver, vorm) => { soorten[naam] = { ver, vorm, o: null, kan: 0 }; }; bomen().forEach((b, i) => soort('boom' + i, 280, b)); soort('struik', 190, struik()); for (const [naam, v] of Object.entries(meubels())) soort(naam, naam === 'lamp' ? 170 : 120, v);
  /** Zet klaar wat er binnen bereik staat. */
  function vul() {
    const [X, Y] = nu; for (const [naam, g] of Object.entries(soorten)) {
      const l = []; for (const { los } of vakken.values()) { const d = los[naam]; if (d) for (let i = 0, n = d.m.length / 16; i < n; i++) if (Math.hypot(d.m[i * 16 + 12] - X, d.m[i * 16 + 14] + Y) < g.ver) l.push(d, i); } const n = l.length / 2;
      if (n > g.kan) { if (g.o) { wereld.remove(g.o); g.o.dispose(); } g.kan = Math.ceil(n * 1.4) + 8; const o = g.o = new T.InstancedMesh(g.vorm, gewoon, g.kan); o.setColorAt(0, K.set('#fff')); o.frustumCulled = false; o.castShadow = o.receiveShadow = true; wereld.add(o); } if (!g.o) continue;
      const o = g.o, m = o.instanceMatrix.array, c = o.instanceColor.array; for (let k = 0; k < n; k++) { const d = l[k * 2], i = l[k * 2 + 1]; for (let j = 0; j < 16; j++) m[k * 16 + j] = d.m[i * 16 + j]; for (let j = 0; j < 3; j++) c[k * 3 + j] = d.c[i * 3 + j]; } o.count = n; o.visible = n > 0; for (const [a, z] of [[o.instanceMatrix, 16], [o.instanceColor, 3]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * z); a.needsUpdate = true; }
    }
  }
  /** Veel keer hetzelfde ding. f(i) geeft [x, hoogte, y, hoek, schaal, schaal in de hoogte, kleur]. */
  const reeks = (n, f) => { const m = new Float32Array(n * 16), c = new Float32Array(n * 3).fill(1); for (let i = 0; i < n; i++) { const [x, z, y, h, s = 1, sz = s, kl] = f(i); M.compose(W.set(x, z, -y), Q.setFromAxisAngle(OM, -h), S.set(s, sz, s)).toArray(m, i * 16); if (kl) K.set(kl).toArray(c, i * 3); } return { m, c }; };
  const BLAD = [...Array(8).keys()].map(i => new T.Color(`hsl(${168 + i * 2.2}, ${46 + i * 5 % 8}%, ${30 + i * 3 % 8 * 1.3}%)`));
  function vakErbij({ vak, delen, zet }) {
    const g = new T.Group(), los = {}; g.visible = false; g.los = {}; weg_(vak);
    for (const [naam, d] of Object.entries(delen)) rij.push(() => { const v = new T.BufferGeometry(); for (const [k, l] of [['position', d.p], ['normal', d.n]]) v.setAttribute(k, new T.BufferAttribute(l, 3)); v.setIndex(new T.BufferAttribute(d.i, 1)); v.computeBoundingSphere(); const o = new T.Mesh(v, effen[naam]); o.receiveShadow = true; o.castShadow = naam === 'muur' || naam === 'heg'; g.add(o); });
    rij.push(() => { const B = zet.boom ?? [], per = [[], [], []], U = zet.struik ?? []; for (let i = 0; i < B.length; i += 5) per[Math.floor(B[i + 4] * 2.999)].push(i); per.forEach((l, s) => { los['boom' + s] = reeks(l.length, k => { const i = l[k], t = B[i + 4] * 7 % 1, h = .8 + t * .5; return [B[i], B[i + 2], B[i + 1], B[i + 3], h * (.9 + .2 * (t * 5 % 1)), h, BLAD[t * 7.99 | 0]]; }); });
      los.struik = reeks(U.length / 4, i => { const a = U[i * 4 + 2], b = U[i * 4 + 3]; return [U[i * 4], .05, U[i * 4 + 1], a * 6.28, .75 + b * .7, .7 + a * .7, BLAD[b * 7.99 | 0]]; }); for (const naam in soorten) if (zet[naam] && naam !== 'struik') { const l = zet[naam]; los[naam] = reeks(l.length / 5, i => [l[i * 5], l[i * 5 + 2], l[i * 5 + 1], l[i * 5 + 3]]); } });
    rij.push(() => { g.los = los; wacht.push(g); }); vakken.set(vak, g); wereld.add(g);
  }
  const wacht = [], weg_ = s => { const g = vakken.get(s); if (!g) return; wereld.remove(g); for (const o of g.children) o.geometry.dispose(); vakken.delete(s); };
  const grond = new Worker(new URL('./grond.js', import.meta.url), { type: 'module' }); grond.onmessage = ({ data: d }) => { if (dood) return; if (d.vak) vakErbij(d); else if (d.weg) rij.push(() => weg_(d.weg)); else if (d.vel) baan = vanVel(d.vel); }; grond.postMessage({ begin });
  const huizen = [], metselaar = new Worker(new URL('./gebouwen3d.js', import.meta.url), { type: 'module' }); let haaltOp = null, bezig = false, grondOp = null; metselaar.onmessage = ({ data: d }) => { if (dood) return; if (!d) { bezig = false; return; } rij.push(() => { const v = new T.BufferGeometry(), n = d.punt.length / 5, p = new Float32Array(n * 3), q = new Float32Array(n * 2); for (let i = 0; i < n; i++) { p[i * 3] = d.punt[i * 5]; p[i * 3 + 1] = d.punt[i * 5 + 2]; p[i * 3 + 2] = -d.punt[i * 5 + 1]; q[i * 2] = d.punt[i * 5 + 3]; q[i * 2 + 1] = d.punt[i * 5 + 4]; } v.setAttribute('position', new T.BufferAttribute(p, 3)); v.setAttribute('q', new T.BufferAttribute(q, 2)); v.setAttribute('normal', new T.BufferAttribute(new Float32Array(n * 3).fill(.577), 3)); v.setIndex(new T.BufferAttribute(d.rij, 1)); const o = new T.Mesh(v, gevel); o.castShadow = o.receiveShadow = true; wereld.add(o); huizen.push(o); while (huizen.length > 16) { const h = huizen.shift(); wereld.remove(h); h.geometry.dispose(); } schaduw = true; }); }; metselaar.onerror = () => { bezig = false; };
  const open = () => doos.querySelector('.claadt')?.remove(); setTimeout(open, 12000); // zonder verbinding blijft hij niet wachten
  const rij = []; // wat erbij komt gaat stukje voor stukje, één per beeldje
  function rondom(x, y, p) { if (!bezig && !(haaltOp && Math.hypot(x - haaltOp[0], y - haaltOp[1]) < 110)) { haaltOp = [x, y]; bezig = true; metselaar.postMessage({ plek: p, begin, r: 260 }); } if (!grondOp || Math.hypot(x - grondOp[0], y - grondOp[1]) > 38) { grondOp = [x, y]; if (baan?.ruimte(x, y) < -900) baan = null; grond.postMessage({ p, x, y, eigen: weg.nabij(x, y, 150).map(v => v.ringen) }); } }

  /* ---------- het lint: welke kant is schoon ---------- */
  const weg = wegvorm(lijnen, m2), stukken = lijnen.flatMap(o => { const p = o.lijn.map(m2); let s = 0; return p.slice(1).map((b, i) => { const a = p[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, uit = { o, a, l, s, r: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }; s += l; return uit; }); }), dozen = new Map(lijnen.map(o => { const p = o.lijn.map(m2); return [o, [Math.min(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[0])), Math.max(...p.map(q => q[1]))]]; })); let nogHart = [...lijnen];
  function dichtst(x, y, koers, max, oud) { let uit = null, d = max; for (const s of stukken) { const t = Math.max(0, Math.min(s.l, (x - s.a[0]) * s.r[0] + (y - s.a[1]) * s.r[1])), e = Math.hypot(s.a[0] + s.r[0] * t - x, s.a[1] + s.r[1] * t - y) - (s.o === oud ? 1.5 : 0); if (e >= d) continue; const c = koers ? s.r[0] * koers[0] + s.r[1] * koers[1] : 1; if (Math.abs(c) < .6) continue; d = e; uit = { o: s.o, s: s.s + t, mee: c > 0 }; } return uit; }
  const lint = (kleur, z, laag) => { const o = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ color: kleur, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -laag, polygonOffsetUnits: -laag * 4 })); o.frustumCulled = false; o.visible = false; o.position.y = z; wereld.add(o); return o; }, linten = { nog: lint(LINT.nog, .05, 1), schoon: lint(LINT.schoon, .06, 2), rand: lint(LINT.rand, .07, 3), route: lint(LINT.route, .08, 4), vers: lint(LINT.schoon, .09, 5) };
  const leg = (o, P) => { o.geometry.dispose(); const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(P), 3)); o.geometry = g; o.visible = P.length > 0; };
  /** Een lint van b breed langs punten [x, y]. */
  const langs = (p, b) => { const P = [], n = p.map((q, i) => { const a = p[Math.max(0, i - 1)], c = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return [(c[1] - a[1]) / l * b / 2, -(c[0] - a[0]) / l * b / 2]; }); for (let i = 1; i < p.length; i++) { const [a, c, u, v] = [p[i - 1], p[i], n[i - 1], n[i]], h = [[a[0] + u[0], a[1] + u[1]], [c[0] + v[0], c[1] + v[1]], [a[0] - u[0], a[1] - u[1]], [c[0] - v[0], c[1] - v[1]]]; for (const j of [0, 1, 2, 2, 1, 3]) P.push(h[j][0], 0, -h[j][1]); } return P; };
  let stand = null, lintVuil = true, lintOp = [1e9, 1e9], vegen = [];
  /** Het midden van de straat, zonder de slingers die parkeervakken erin maken. */
  const hartBak = new Map(), hart = o => { let u = hartBak.get(o); if (u) return u; const h = weg.hart(o); if (h.length < 3) { hartBak.set(o, h); return h; } const ds = h.at(-1).s / (h.length - 1) || 1, n = Math.max(1, Math.round(9 / ds)), een = l => l.map((p, i) => { const k = Math.min(n, i, l.length - 1 - i); let x = 0, y = 0; for (let j = i - k; j <= i + k; j++) { x += l[j].x; y += l[j].y; } return { ...p, x: x / (2 * k + 1), y: y / (2 * k + 1) }; }); u = een(een(h)); u = u.map((p, i) => { const a = u[Math.max(0, i - 1)], b = u[Math.min(u.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y); return l < .01 ? p : { ...p, dx: (b.x - a.x) / l, dy: (b.y - a.y) / l }; }); hartBak.set(o, u); return u; };
  /** Hoe ver het lint uit het midden ligt: rustig, ook als de weg bij een parkeervak even breder wordt. */
  const zijBak = new Map(), zijden = (o, h) => { let z = zijBak.get(o); if (z) return z; const w = h.map(p => Math.max(.95, Math.min(5, p.h - 1.35))), ds = (h.at(-1).s / (h.length - 1)) || 1, glad = (l, f, m) => { const n = Math.max(1, Math.round(m / ds)); return l.map((_, i) => f(l.slice(Math.max(0, i - n), i + n + 1))); }; z = glad(glad(w, a => [...a].sort((x, y) => x - y)[a.length * .35 | 0], 14), a => a.reduce((x, y) => x + y, 0) / a.length, 9); zijBak.set(o, z); return z; };
  function legLint(x, y) {
    lintVuil = false; lintOp = [x, y]; const uit = { nog: [], schoon: [] }, r0 = 210; for (const o of lijnen) {
      const d = dozen.get(o); if (d[0] > x + r0 || d[2] < x - r0 || d[1] > y + r0 || d[3] < y - r0) continue; const k = stand.kanten(o), h = hart(o), zij = zijden(o, h), in_ = (l, s) => k.vol || l.some(([a, b]) => s >= a - 1 && s <= b + 1);
      for (let i = 0; i < h.length - 1; i++) { const a = h[i], b = h[i + 1], s = (a.s + b.s) / 2; for (const kant of k.twee ? [1, -1] : [0]) {
        const P = uit[in_(k.twee ? kant > 0 ? k.R : k.L : k.beide, s) ? 'schoon' : 'nog'], hoek = (p, j) => { const m = kant * zij[j], b2 = Math.min(.72, Math.max(.4, p.h * .6)); return [m - b2, m + b2].map(w => [p.x + p.dy * w, 0, -(p.y - p.dx * w)]); }, [p, q] = hoek(a, i), [u, v] = hoek(b, i + 1); P.push(...p, ...u, ...q, ...q, ...u, ...v); } }
    } leg(linten.nog, uit.nog); leg(linten.schoon, uit.schoon);
  }
  /** De lijn naar de volgende straat. p: [[lat, lng], …] of null. */
  function route(p) { const l = []; for (const q of p ?? []) { const a = m2(q), b = l.at(-1); if (!b || Math.hypot(a[0] - b[0], a[1] - b[1]) > .8) l.push(a); } leg(linten.route, l.length > 1 ? langs(l, 1.5) : []); leg(linten.rand, l.length > 1 ? langs(l, 2.3) : []); }

  /* ---------- rijden en tekenen ---------- */
  const wagen = veegwagen(), bord = document.createElement('p'); bord.className = 'cstraat'; bord.hidden = true; doos.append(bord); wereld.add(wagen.groep); let doel = null, nu = null, veegt = false, koersOud = null, straat = null, vorig = 0, traag = 0, schaal = 1, zakt = 0, kijk = null, nabij = dichtbij ? 1 : 0, schaduwOp = null, maatKlok = 0;
  function plek(p, koers, ruimte = 11) {
    const [x, y] = m2(p); let k = koers === null || koers === undefined ? koersOud : [Math.sin(koers * R), Math.cos(koers * R)]; const d = ruimte ? dichtst(x, y, k, ruimte, straat) : null; straat = d?.o ?? null;
    if (d && hart(d.o).length > 1) { // op een straat rijd je rechts, met de borstel langs de stoeprand
      const h = hart(d.o), op = s => { s = Math.max(0, Math.min(h.at(-1).s, s)); const i = Math.min(h.length - 2, Math.floor(s / (h.at(-1).s || 1) * (h.length - 1))), a = h[i], b = h[i + 1], f = (s - a.s) / ((b.s - a.s) || 1), m = d.mee ? 1 : -1, dx = (a.dx + (b.dx - a.dx) * f) * m, dy = (a.dy + (b.dy - a.dy) * f) * m, z = zijden(d.o, h), zij = a.h < 1.9 ? 0 : z[i] + (z[i + 1] - z[i]) * f; return [a.x + (b.x - a.x) * f + dy * zij, a.y + (b.y - a.y) * f - dx * zij, dx, dy]; }, hier = op(d.s), voor = op(d.s + (d.mee ? 5 : -5)), e = Math.hypot(voor[0] - hier[0], voor[1] - hier[1]); k = e > 2.5 ? [(voor[0] - hier[0]) / e, (voor[1] - hier[1]) / e] : [hier[2], hier[3]]; doel = [hier[0], hier[1], Math.atan2(k[0], k[1])];
    } else { k ??= [0, 1]; doel = [x, y, Math.atan2(k[0], k[1])]; }
    // Nooit over gras of stoep of door een huis: de gps zit er vaak een paar meter naast, dan is de dichtstbijzijnde plek op de weg de goede.
    const op_ = baan?.duw(doel[0], doel[1], 1.2, 15); if (op_) { doel[0] = op_[0]; doel[1] = op_[1]; }
    koersOud = k; if (!nu || Math.hypot(doel[0] - nu[0], doel[1] - nu[1]) > 60) { nu = [...doel]; kijk = null; vegen = []; lintVuil = true; } rondom(nu[0], nu[1], p);
  }
  const maat = () => { const b = doos.clientWidth, h = doos.clientHeight; if (!b || !h) return; maker.setPixelRatio(Math.min(devicePixelRatio || 1, 2) * schaal); maker.setSize(b, h, false); oog.aspect = b / h; oog.fov = b < h ? 50 : 38; oog.updateProjectionMatrix(); }, kijker = new ResizeObserver(maat); kijker.observe(doos); maat();
  function teken(t) {
    beeld = 0; if (dood || stuk) return; beeld = requestAnimationFrame(teken); const ms = t - vorig, dt = Math.min(.1, ms / 1000); vorig = t; if (!nu || document.hidden) return;
    // Houdt het toestel het niet bij, dan iets minder scherp maar wel vloeiend.
    if (ms < 400) { traag += ms > 24 ? 1 : -.6; traag = Math.max(0, traag); if (traag > 45 && schaal > .55) { schaal *= .85; traag = 0; maat(); } }
    if (rij.length) rij.shift()(); else if (!wacht.length && nogHart.length) hart(nogHart.pop()); else if (wacht.length) { wacht.shift().visible = true; if (!wacht.length) { schaduw = true; open(); } }
    const k = rustig ? 1 : 1 - Math.exp(-dt * 9), kh = rustig ? 1 : 1 - Math.exp(-dt * 6), oud = [nu[0], nu[1]]; nu[0] += (doel[0] - nu[0]) * k; nu[1] += (doel[1] - nu[1]) * k; let dh = doel[2] - nu[2]; dh -= Math.round(dh / 6.283185) * 6.283185; nu[2] += dh * kh;
    if (baan && baan.ruimte(nu[0], nu[1]) < .7) { const u = baan.duw(nu[0], nu[1], .7, 8); if (u) { const g = Math.min(1, dt * 14); nu[0] += (u[0] - nu[0]) * g; nu[1] += (u[1] - nu[1]) * g; } }
    const [fx, fy] = [Math.sin(nu[2]), Math.cos(nu[2])], stap = (nu[0] - oud[0]) * fx + (nu[1] - oud[1]) * fy; wagen.groep.position.set(nu[0], .1, -nu[1]); wagen.groep.rotation.y = -nu[2]; for (const w of wagen.wielen) w.rotation.x -= stap / .36; wagen.wielen[0].rotation.y = wagen.wielen[1].rotation.y = Math.max(-.5, Math.min(.5, -dh * 1.6));
    zakt += ((veegt ? 0 : 1) - zakt) * (1 - Math.exp(-dt * 4)); wagen.borstels.forEach((b, i) => { b.position.y = .1 + .28 * zakt; if (!rustig) b.rotation.y += (i ? -1 : 1) * dt * 9 * (1 - zakt); }); wagen.lamp.emissiveIntensity = rustig ? .6 : .2 + 1.2 * Math.max(0, Math.sin(t / 130)) ** 6;
    // Het lint: opnieuw als de stand verandert of je te ver rijdt. Achter de borstel wordt het meteen groen.
    if (stand && (lintVuil || Math.hypot(nu[0] - lintOp[0], nu[1] - lintOp[1]) > 50)) legLint(nu[0], nu[1]); if (veegt) { const b = [nu[0] + fx * 1.6, nu[1] + fy * 1.6], l = vegen.at(-1); if (!l || Math.hypot(b[0] - l[0], b[1] - l[1]) > .5) { vegen.push(b); while (vegen.length > 44) vegen.shift(); leg(linten.vers, langs(vegen, 1.5)); } } else if (vegen.length) { vegen = []; linten.vers.visible = false; }
    if (schaduw || !schaduwOp || Math.hypot(nu[0] - schaduwOp[0], nu[1] - schaduwOp[1]) > 20) { schaduw = false; schaduwOp = [nu[0], nu[1]]; zon.target.position.set(nu[0] + fx * 45, 0, -(nu[1] + fy * 45)); for (const as of ASSEN) { const d = zon.target.position.dot(as); zon.target.position.addScaledVector(as, Math.round(d / KORREL) * KORREL - d); } zon.position.copy(zon.target.position).addScaledVector(ZON, 170); maker.shadowMap.needsUpdate = true; vul(); }
    // De camera hangt schuin achter de wagen en draait rustig mee. nabij gaat van 0 (boven de straat) naar 1 (vlak achter de wagen).
    nabij += ((dichtbij ? 1 : 0) - nabij) * (rustig ? 1 : 1 - Math.exp(-dt * 3.5)); if (kijk === null || rustig) kijk = nu[2]; let dk = nu[2] - kijk; dk -= Math.round(dk / 6.283185) * 6.283185; kijk += dk * (1 - Math.exp(-dt * 1.9)); const mix = (a, b) => a + (b - a) * nabij * nabij * (3 - 2 * nabij), [cx, cy] = [Math.sin(kijk), Math.cos(kijk)], ach = mix(31, 11.5), voor = oog.aspect < 1 ? mix(11, 2.5) : mix(15, 4.5); oog.position.set(nu[0] - cx * ach, mix(21, 6.2), -(nu[1] - cy * ach)); oog.lookAt(nu[0] + cx * voor, mix(0, .8), -(nu[1] + cy * voor)); const gr = mix(1.55, 1); wagen.groep.scale.setScalar(gr); mik.value.set(nu[0], 1, -nu[1]);
    onder.position.set(nu[0], -.55, -nu[1]); maker.render(wereld, oog); const naam = straat?.naam || ''; if (bord.textContent !== naam) { bord.textContent = naam; bord.hidden = !naam; } if (naam) { W.set(nu[0] - cx * 3.4 * gr, 0, -(nu[1] - cy * 3.4 * gr)).project(oog); bord.style.transform = `translate(-50%,0) translate(${((W.x + 1) / 2 * doos.clientWidth).toFixed(1)}px,${((1 - W.y) / 2 * doos.clientHeight + 6).toFixed(1)}px)`; }
    if (t - maatKlok > 100) { maatKlok = t; if (baan) doek.dataset.rand = baan.ruimte(nu[0], nu[1]).toFixed(1); doek.dataset.vakken = vakken.size; doek.dataset.huizen = huizen.length; }
  }
  doek.addEventListener('webglcontextlost', e => { e.preventDefault(); stuk = true; }); beeld = requestAnimationFrame(teken);
  return { plek, route, kanten(v) { stand = v; lintVuil = true; }, veeg(aan) { veegt = aan; }, zicht(wil = !dichtbij) { dichtbij = wil; return wil; }, weg() { dood = true; cancelAnimationFrame(beeld); grond.terminate(); metselaar.terminate(); kijker.disconnect(); for (const s of [...vakken.keys()]) weg_(s); for (const g of Object.values(soorten)) g.o?.dispose(); maker.dispose(); maker.forceContextLoss(); doek.remove(); bord.remove(); } };
}
