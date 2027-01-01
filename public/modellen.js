// De losse dingen in het 3D-beeld, zelf gemaakt: de veegwagen, bomen, struiken, lantaarns en klein straatmeubilair.
import * as T from './vendor/three.js';

const PI = Math.PI; let zaad = 7; const t = () => (zaad = zaad * 16807 % 2147483647) / 2147483647;
export const stof = (color, meer = {}) => new T.MeshLambertMaterial({ color, ...meer });
/** Voegt vormen samen tot één, elk met zijn eigen kleur. delen: [[vorm, kleur, matrix]] */
export function samen(delen) {
  const p = [], n = [], c = [], u = [], k = new T.Color(); for (let [g, kleur, m] of delen) { g = g.index ? g.toNonIndexed() : g; if (m) g.applyMatrix4(m); k.set(kleur); const a = g.attributes; p.push(...a.position.array); n.push(...a.normal.array); if (a.uv) u.push(...a.uv.array); else u.push(...new Array(a.position.count * 2).fill(0)); for (let i = 0; i < a.position.count; i++) c.push(k.r, k.g, k.b); }
  const g = new T.BufferGeometry(); for (const [naam, l, m] of [['position', p, 3], ['normal', n, 3], ['color', c, 3], ['uv', u, 2]]) g.setAttribute(naam, new T.BufferAttribute(new Float32Array(l), m)); return g;
}
const op = (x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new T.Matrix4(), q = new T.Quaternion(); const e = new T.Matrix4(); m.makeRotationX(rx); e.makeRotationY(ry); m.premultiply(e); e.makeRotationZ(rz); m.premultiply(e); m.setPosition(x, y, z); return m; };
/** Een doos met ronde hoeken: b breed, h hoog, d diep. */
function rond(b, h, d, r = .06) { const s = new T.Shape(), x = b / 2 - r, y = h / 2 - r; s.moveTo(-x, -y - r + .0001); s.lineTo(x, -y - r); s.quadraticCurveTo(x + r, -y - r, x + r, -y); s.lineTo(x + r, y); s.quadraticCurveTo(x + r, y + r, x, y + r); s.lineTo(-x, y + r); s.quadraticCurveTo(-x - r, y + r, -x - r, y); s.lineTo(-x - r, -y); s.quadraticCurveTo(-x - r, -y - r, -x, -y - r); const g = new T.ExtrudeGeometry(s, { depth: d - r * 2, bevelEnabled: true, bevelSize: r * .5, bevelThickness: r, bevelSegments: 2, curveSegments: 4 }); g.translate(0, 0, -d / 2 + r); return g; }
const doosje = (b, h, d) => new T.BoxGeometry(b, h, d);
/** Een zijaanzicht [[z, y], …] uitgetrokken over de breedte, met een ronde rand. Naar voren is -z. */
function zijkant(l, b, r = .05, rand = 3) { const s = new T.Shape(l.map(([z, y]) => new T.Vector2(-z, y))), g = new T.ExtrudeGeometry(s, { depth: b - r * 2, bevelEnabled: true, bevelSize: r * .6, bevelThickness: r, bevelSegments: rand }); g.translate(0, 0, -b / 2 + r); g.rotateY(PI / 2); return g; }
const wiel = (r, b, n = 22) => { const g = new T.CylinderGeometry(r, r, b, n); g.rotateZ(PI / 2); return g; };

/** De veegwagen. Geeft { groep, borstels, wielen, lamp, kap, omlaag(aan) }. Naar voren is -z. */
export function veegwagen() {
  const groep = new T.Group(), lak = stof('#ffffff', { vertexColors: true }), dof = stof('#ffffff', { vertexColors: true }), glas = stof('#2b3f63', {}), kap = new T.Group(), net = (g, m, p = groep) => { const x = new T.Mesh(g, m); x.receiveShadow = true; p.add(x); return x; };
  const WIT = '#f3f4f1', ORANJE = '#ef7d12', GROEN = '#14803a', ZWART = '#1b1f20', GRIJS = '#8d9596';
  // De veegbak achterop, met schuine achterkant, en de motor ertussen.
  net(samen([[zijkant([[-.15, .62], [1.95, .62], [2.15, 1.05], [2.05, 1.98], [-.15, 1.98]], 1.62, .08), ORANJE], [rond(1.66, .09, 2.05, .03), WIT, op(0, 2.02, .95)], [rond(1.655, .16, 2, .03), GROEN, op(0, 1.16, .95)], [rond(1.5, .5, .5, .06), ZWART, op(0, .78, -.35)], [rond(.5, .3, .9, .05), GRIJS, op(.3, 2.14, 1)]]), lak);
  for (const x of [-.835, .835]) for (let i = 0; i < 5; i++) net(rond(.02, .035, .42, .008), stof('#26302c')).position.set(x, 1.55 + i * .065, .25);
  // De cabine: veel glas, rondom stijlen.
  net(samen([[zijkant([[-2.02, .5], [-.3, .5], [-.3, 1.02], [-2.08, 1.02]], 1.56, .09), WIT], [zijkant([[-1.88, 2.06], [-.28, 2.06], [-.28, 2.16], [-1.8, 2.16]], 1.5, .04), WIT], [rond(1.57, .13, 1.5, .03), GROEN, op(0, .82, -1.1)]]), lak, kap); net(zijkant([[-2.06, 1.03], [-.36, 1.03], [-.36, 2.06], [-1.84, 2.06]], 1.44, .05), glas, kap);
  for (const x of [-.74, .74]) { net(samen([[rond(.07, 1.08, .07, .02), ZWART, op(x, 1.55, -1.94, .2)], [rond(.07, 1.06, .09, .02), WIT, op(x, 1.55, -.36)], [rond(.06, .05, .05, .01), ZWART, op(x * 1.13, 1.28, -.86)]]), dof, kap); net(samen([[rond(.05, .3, .17, .02), ZWART, op(x * 1.3, 1.72, -1.98)], [new T.CylinderGeometry(.015, .015, .3, 6), ZWART, op(x * 1.13, 1.86, -1.95, 0, 0, PI / 2)]]), dof, kap); net(new T.SphereGeometry(.09, 14, 10), stof('#fff8e0', { emissive: '#fff2c8', emissiveIntensity: .8 }), kap).position.set(x * .8, .74, -2.06); net(rond(.16, .09, .03, .01), stof('#a01515', { emissive: '#b01010', emissiveIntensity: .7 })).position.set(x * .9, .8, 2.17); }
  groep.add(kap); net(samen([[rond(1.3, .22, 3.7, .05), ZWART, op(0, .48, 0)], [rond(.85, .2, .5, .04), ZWART, op(0, .19, -.55)], [rond(1.5, .1, .1, .03), ZWART, op(0, .58, 2.12)], [rond(.52, .12, .015, .005), '#f2c400', op(0, .74, 2.19)]]), dof);
  const wielen = []; for (const [x, z] of [[-.66, -1.28], [.66, -1.28], [-.66, 1.25], [.66, 1.25]]) { const w = new T.Group(); net(samen([[wiel(.36, .25), ZWART], [wiel(.19, .262), '#d7dbd8'], ...[0, 1, 2, 3, 4].map(i => [new T.BoxGeometry(.268, .05, .1), '#6d7575', op(0, Math.sin(i * 1.2566) * .11, Math.cos(i * 1.2566) * .11)])]), dof, w); w.position.set(x, .36, z); wielen.push(w); groep.add(w); }
  // Achterop: de klep met naden, de strepen die elke werkwagen heeft, en het logo.
  { const c = document.createElement('canvas'); c.width = 512; c.height = 448; const g = c.getContext('2d'); g.fillStyle = ORANJE; g.fillRect(0, 0, 512, 448); g.fillStyle = '#f5f5f1'; g.font = '800 74px Manrope, "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'center'; g.fillText('MijnBOR', 256, 168); g.fillStyle = '#0c6b2e'; g.fillRect(118, 196, 276, 9); g.save(); g.beginPath(); g.rect(0, 292, 512, 104); g.clip(); g.fillStyle = '#f4d21f'; g.fillRect(0, 292, 512, 104); g.fillStyle = '#c8201d'; for (const s of [-1, 1]) for (let i = -1; i < 7; i++) { g.beginPath(); const x = 256 + s * i * 62; g.moveTo(x, 292); g.lineTo(x + s * 31, 292); g.lineTo(x + s * 135, 396); g.lineTo(x + s * 104, 396); g.fill(); } g.restore(); g.strokeStyle = '#7a3a05'; g.lineWidth = 4; g.strokeRect(14, 14, 484, 420); g.strokeStyle = '#ffb56a80'; g.lineWidth = 2; g.strokeRect(19, 19, 484, 420); g.fillStyle = '#1b1f20'; for (const x of [70, 420]) g.fillRect(x, 8, 24, 30); g.fillRect(226, 236, 60, 16);
    const k = new T.CanvasTexture(c); k.colorSpace = T.SRGBColorSpace; k.anisotropy = 8; const achter = net(new T.PlaneGeometry(1.5, .94), new T.MeshLambertMaterial({ map: k })); achter.position.set(0, 1.49, 2.205); achter.rotation.x = -.108; }
  // De schotelborstel aan een arm, voor het rechterwiel: hij veegt de goot rechts.
  const borstels = []; for (const kant of [1]) { const arm = new T.Group(), b = new T.Group(), haar = []; for (let i = 0; i < 120; i++) { const a = i / 120 * 2 * PI + t() * .05, g = new T.CylinderGeometry(.008, .011, .34 + t() * .05, 3); g.translate(0, -.17, 0); haar.push([g, t() > .45 ? '#c9a545' : t() > .4 ? '#3f4a40' : '#2b302c', op(Math.cos(a) * .25, .1, Math.sin(a) * .25, Math.sin(a) * -1.02, 0, Math.cos(a) * 1.02)]); } net(samen(haar), dof, b); net(samen([[new T.CylinderGeometry(.27, .29, .07, 26), ORANJE, op(0, .13, 0)], [new T.CylinderGeometry(.09, .09, .2, 14), ZWART, op(0, .24, 0)], ...[0, 1, 2, 3].map(i => [new T.CylinderGeometry(.022, .022, .02, 6), GRIJS, op(Math.cos(i * PI / 2) * .18, .175, Math.sin(i * PI / 2) * .18)])]), lak, b); b.position.set(kant * .88, 0, -2.3); b.rotation.z = kant * -.07; b.rotation.x = -.06; arm.add(b); net(samen([[rond(.08, .08, .95, .02), ZWART, op(kant * .7, .42, -1.95, .25, kant * -.35)]]), dof, arm); borstels.push(b); groep.add(arm); }
  const lamp = net(new T.CylinderGeometry(.07, .085, .14, 16), stof('#ff9a1f', { emissive: '#ff8a00', emissiveIntensity: 1, transparent: true, opacity: .93 })); lamp.position.set(.5, 2.24, -.75); const lamp2 = net(lamp.geometry, lamp.material); lamp2.position.set(-.5, 2.24, -.75);
  // Een zachte schaduw onder de wagen; zo hoeft de echte schaduw niet elk beeldje opnieuw.
  const d = document.createElement('canvas'); d.width = d.height = 64; const q = d.getContext('2d'); q.filter = 'blur(5px)'; q.fillStyle = '#000'; q.fillRect(16, 10, 32, 44); const plek = new T.Mesh(new T.PlaneGeometry(3.3, 6.6), new T.MeshBasicMaterial({ map: new T.CanvasTexture(d), transparent: true, opacity: .62, depthWrite: false, color: '#000', toneMapped: false })); plek.rotation.x = -PI / 2; plek.position.set(.34, .022, -.25); plek.renderOrder = 2; groep.add(plek);
  return { groep, borstels, wielen, lamp: lamp.material, kap };
}

/** Een bol met een paar deuken, zoals een boomkroon op een maquette. */
function bol(r, x, y, z, plat = .92) { const g = new T.SphereGeometry(r, 11, 8), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const [a, b, c] = [p.getX(i), p.getY(i), p.getZ(i)], k = 1 + .07 * Math.sin(a * 2.3 / r + 1) * Math.cos(c * 2.9 / r) + .05 * Math.sin(b * 3.1 / r); p.setXYZ(i, a * k, b * k * plat, c * k); } g.computeVertexNormals(); g.translate(x, y, z); return g; }
const stam = h => { const g = new T.CylinderGeometry(.13, .2, h, 6, 1, true); g.translate(0, h / 2, 0); return [g, '#4b4a78']; }, W = '#ffffff';
/** Drie soorten bomen van een meter of acht, en een struik: rond en rustig. */
export const bomen = () => [samen([stam(3), [bol(2.1, 0, 4.7, 0), W]]), samen([stam(2.6), [bol(1.6, 0, 4.1, 0), W], [bol(1.15, .1, 5.9, .1), W]]), samen([stam(3), [bol(1.8, .3, 4.5, .2), W], [bol(1.25, -1.3, 4.1, -.5), W]])];
export const struik = () => samen([[bol(.95, 0, .5, 0, .8), W]]);

/** Straatmeubilair, elk als één vorm. De voorkant (naar de weg) is -z. */
export const meubels = () => ({
  lamp: samen([[new T.CylinderGeometry(.045, .075, 6, 10), '#8f9796', op(0, 3, 0)], [new T.CylinderGeometry(.1, .11, .9, 10), '#7d8584', op(0, .45, 0)], [new T.CylinderGeometry(.03, .035, .9, 8), '#8f9796', op(0, 6.05, -.42, PI / 2 - .12)], [doosje(.24, .09, .62), '#3d4546', op(0, 6.1, -1)], [doosje(.18, .02, .46), '#fffbe6', op(0, 6.045, -1)]]),
  bak: samen([[new T.CylinderGeometry(.24, .21, .78, 18), '#2f5a3c', op(0, .53, 0)], [new T.CylinderGeometry(.26, .26, .06, 18), '#22302a', op(0, .95, 0)], [new T.CylinderGeometry(.04, .04, .2, 8), '#333', op(0, .1, 0)], [rond(.28, .1, .02, .005), '#111', op(0, .82, -.235)]]),
  glasbak: samen([[rond(1.3, 1.5, 1.25, .1), '#2b5d46', op(0, .78, 0)], [rond(1.34, .12, 1.3, .04), '#1d3d2f', op(0, 1.52, 0)], [new T.CylinderGeometry(.12, .12, .03, 16), '#0c0f0e', op(0, 1.2, -.64, PI / 2)]]),
  bank: samen([...[0, 1, 2, 3].map(i => [doosje(1.7, .04, .1), '#8a6039', op(0, .45, -.18 + i * .12)]), ...[0, 1, 2].map(i => [doosje(1.7, .1, .035), '#8a6039', op(0, .62 + i * .13, .24 + i * .03)]), ...[-.7, .7].map(x => [doosje(.05, .48, .44), '#2f3536', op(x, .22, 0)])]),
});
