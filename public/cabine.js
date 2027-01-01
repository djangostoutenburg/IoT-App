// Het beeld vanuit de cabine van de veegwagen. Alles is open data van het Kadaster: de luchtfoto als grond en daken, de gebouwen in 3D en de bomen en lantaarns op hun echte plek.
// De gevels (stenen en ramen) en de vorm van de bomen zijn nagemaakt: die staan niet in open data.
import { meters } from './gebouwen3d.js';
import { knip } from './shared/spoor.js';

const FOTO = 'https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/', BGT = 'https://api.pdok.nl/lv/bgt/ogc/v1/collections/', N = 8, OOG = 2.75, ZICHT = 330;
const KOP = `#version 300 es
precision highp float; precision highp int;
uniform mat4 M; uniform vec3 oog; uniform sampler2D dicht, ver; uniform vec4 D, V; uniform float tijd;
const vec3 LUCHT = vec3(.80,.87,.93), ZON = normalize(vec3(-.45,-.55,.72));`, FOTOKLEUR = `
float rnd(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*57.3); }
float ruis(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(rnd(i),rnd(i+vec2(1,0)),f.x),mix(rnd(i+vec2(0,1)),rnd(i+1.),f.x),f.y); }
vec3 foto(vec2 p){ vec2 a=vec2(D.x+p.x/D.z,D.y-p.y/D.z), b=vec2(V.x+p.x/V.z,V.y-p.y/V.z); vec4 A=texture(dicht,a/8.), B=texture(ver,b/8.); vec2 w=abs(p-oog.xy)/D.z, v=abs(p-oog.xy)/V.z;
  vec3 c=mix(vec3(.45,.48,.42),B.rgb/max(B.a,.01),B.a*(1.-smoothstep(3.,3.4,max(v.x,v.y)))); return mix(c,A.rgb/max(A.a,.01),smoothstep(.6,1.,A.a)*(1.-smoothstep(2.2,2.9,max(w.x,w.y)))); }
vec3 mist(vec3 c,float d){ return mix(c,LUCHT,smoothstep(90.,330.,d)*.97); }`;
const GROND = [`${KOP} in vec2 p; out vec3 w; void main(){ w=vec3(p*420.+oog.xy,0.); gl_Position=M*vec4(w,1.); }`, `${KOP} ${FOTOKLEUR} in vec3 w; out vec4 k;
void main(){ float d=distance(w,oog); vec3 c=foto(w.xy); float n=ruis(w.xy*38.)*.6+ruis(w.xy*90.)*.4; c*=1.+(n-.5)*.28*(1.-smoothstep(4.,26.,d)); k=vec4(mist(c*1.04,d),1.); }`];
const HUIS = [`${KOP} in vec3 p; in vec2 q; out vec3 w; out vec2 g; void main(){ w=p; g=q; gl_Position=M*vec4(p,1.); }`, `${KOP} ${FOTOKLEUR} in vec3 w; in vec2 g; out vec4 k;
void main(){ float d=distance(w,oog); if(d>340.) discard; vec3 n=normalize(cross(dFdx(w),dFdy(w))); if(dot(n,oog-w)<0.) n=-n; float licht=.62+.5*max(0.,dot(n,ZON)); vec3 c;
  if(abs(n.z)>.25){ c=foto(w.xy)*(.8+.25*licht); }
  else { vec2 t=normalize(vec2(-n.y,n.x)); float u=dot(w.xy,t), v=w.z, s=g.x, h=g.y;
    vec3 steen = s<.3?vec3(.55,.34,.26):s<.5?vec3(.66,.47,.36):s<.68?vec3(.74,.66,.55):s<.84?vec3(.45,.33,.29):vec3(.78,.77,.73);
    float dicht=1.-smoothstep(5.,22.,d), rij=floor(v/.075); vec2 voeg=vec2(fract(u/.22+.5*mod(rij,2.)),fract(v/.075)); float fuga=step(.06,voeg.x)*step(.16,voeg.y); c=steen*(.9+.2*rnd(vec2(rij,floor(u/.22+.5*mod(rij,2.)))))*mix(1.,mix(1.22,1.,fuga),dicht*.8); c=mix(steen,c,1.-smoothstep(12.,45.,d)); c*=.9+.16*ruis(vec2(u,v)*.35);
    if(h>4.2){ float laag=2.85, e=floor(v/laag), bb=2.5+s*1.3, x=(fract(u/bb)-.5)*bb, y=v-e*laag, half_=bb*(.27+.1*fract(s*7.)), top=min(h-.5,1e3); float aa=max(.02,fwidth(u)*.8), by=max(.02,fwidth(v)*.8); float onder=e<.5?.55:.85, boven=2.35; bool deur=e<.5&&fract(floor(u/bb)*.5+.01)>.4; if(deur){ onder=.05; half_=.5; }
      float r=smoothstep(-aa,aa,half_-abs(x))*smoothstep(-by,by,min(y-onder,boven-y))*step((e+1.)*laag-.35,top); float binnen=smoothstep(-aa,aa,half_-.09-abs(x))*smoothstep(-by,by,min(y-onder-.09,boven-.09-y))*(deur?1.:smoothstep(0.,aa+.03,abs(x)-.03)); vec3 glas=mix(vec3(.13,.17,.2),vec3(.55,.66,.74),clamp((y-onder)*.35+.35*ruis(vec2(u*.7+e*9.,v*.6)),0.,1.)); if(deur) glas=s<.5?vec3(.13,.24,.2):vec3(.2,.22,.3); c=mix(c,vec3(.9,.9,.87),r); c=mix(c,glas,r*binnen); }
    c*=licht*(.72+.28*smoothstep(0.,1.6,v)); }
  k=vec4(mist(c,d),1.); }`];
const BOOM = [`${KOP} in vec2 p; in vec4 a; out vec2 t; out float d; out float s; void main(){ vec2 r=normalize(vec2(oog.y-a.y,a.x-oog.x)); float soort=floor(a.w), b=soort>2.5?a.z*.25:a.z*.5; vec3 w=vec3(a.xy-r*(p.x-.5)*2.*b,p.y*a.z); d=distance(vec3(a.xy,1.),oog); s=fract(a.w); t=vec2((soort+.01+p.x*.98)/4.,1.-p.y); gl_Position=M*vec4(w,1.); }`, `${KOP} ${FOTOKLEUR} uniform sampler2D boom; in vec2 t; in float d,s; out vec4 k; void main(){ vec4 c=texture(boom,t); float a=clamp((c.a-.45)/max(fwidth(c.a),.001)+.5,0.,1.); a*=smoothstep(2.,5.,d); if(a<.05||d>320.) discard; k=vec4(mist(c.rgb/max(c.a,.01)*(.85+.3*s),d),a); }`];
const BAND = [`${KOP} in vec3 p; in vec4 q; out vec3 w; out vec4 g; void main(){ w=p; g=q; gl_Position=M*vec4(p.xy,.02,1.); }`, `${KOP} ${FOTOKLEUR} in vec3 w; in vec4 g; out vec4 k; void main(){ float d=distance(vec3(w.xy,0.),oog), e=w.z, r=smoothstep(0.,.05,e)*smoothstep(0.,.05,1.-e), rand=smoothstep(.86,.95,e); vec3 c=mix(g.rgb,mix(g.rgb,vec3(1.),.35),rand); k=vec4(c,(g.a*(.75+.25*ruis(w.xy*3.))+rand*.35)*r*(1.-smoothstep(70.,170.,d))); if(k.a<.04) discard; }`];
const LUCHT = [`#version 300 es
in vec2 p; out vec2 s; void main(){ s=p; gl_Position=vec4(p,1.,1.); }`, `${KOP} ${FOTOKLEUR} uniform vec4 R; uniform vec2 H; in vec2 s; out vec4 k; void main(){ vec3 r=normalize(vec3(R.xy,-R.w)+vec3(R.y,-R.x,0.)*s.x*H.x+vec3(R.xy*R.w,1.)*s.y*H.y); float h=max(r.z,0.); vec3 c=mix(LUCHT,vec3(.34,.56,.82),smoothstep(0.,.6,h)); if(h>.02){ vec2 q=r.xy/(h+.12)*1.6; float w=ruis(q)*.55+ruis(q*2.1)*.28+ruis(q*4.3)*.17; c=mix(c,vec3(.97),smoothstep(.5,.78,w)*.8*smoothstep(.02,.2,h)); } k=vec4(c,1.); }`];
const BORSTEL = [`${KOP} uniform vec4 P; in vec2 p; out vec2 s; void main(){ s=p; gl_Position=M*vec4(P.xy+p*P.z,.06+P.w*.24,1.); }`, `${KOP} ${FOTOKLEUR} uniform vec4 P; uniform float draai; in vec2 s; out vec4 k; void main(){ float r=length(s), h=atan(s.y,s.x)+draai; if(r>1.) discard; if(P.w>.5){ float q=smoothstep(.97,.9,r); vec3 c=mix(vec3(.93,.5,.1),vec3(.2,.23,.22),smoothstep(.8,.76,r)); c=mix(c,vec3(.55,.58,.57),smoothstep(.3,.26,r)); float bout=length(vec2(r-.53,(fract(h*.955)-.5)*.55)); c=mix(vec3(.7),c,smoothstep(.05,.09,bout)); c*=.85+.25*s.y; k=vec4(c,q); return; } float b=ruis(vec2(h*26.,r*3.)); float rand=.82+.18*ruis(vec2(h*9.,2.)); vec3 c=mix(vec3(.1,.11,.1),vec3(.42,.36,.2),b*smoothstep(.3,1.,r)); k=vec4(c,(.55+.45*b)*smoothstep(rand,rand-.16,r)); }`];

export const kan3d = () => { try { const c = document.createElement('canvas').getContext('webgl2'); c?.getExtension('WEBGL_lose_context')?.loseContext(); return !!c; } catch { return false; } };
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

/** Drie bomen en een lantaarn, zelf getekend, naast elkaar in één plaatje. */
function bomenplaat() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const g = c.getContext('2d'); let z = 7; const t = () => (z = z * 16807 % 2147483647) / 2147483647;
  for (let s = 0; s < 3; s++) { const x = s * 256 + 128; g.strokeStyle = '#4b3d30'; g.lineCap = 'round'; g.lineWidth = 9; g.beginPath(); g.moveTo(x, 262); g.lineTo(x + 2, 130); g.stroke(); g.lineWidth = 4; for (const k of [-1, 1, -.5, .6]) { g.beginPath(); g.moveTo(x, 175 - Math.abs(k) * 20); g.lineTo(x + k * 62, 92); g.stroke(); }
    const [b, h, y] = [[92, 78, 92], [72, 92, 100], [104, 66, 84]][s], tint = [[88, 30], [102, 32], [76, 34]][s]; for (let i = 0; i < 1500; i++) { const a = t() * 6.283, r = Math.sqrt(t()), u = Math.cos(a) * r, v = Math.sin(a) * r, bol = .86 + .14 * Math.sin(a * 5 + s), px = x + u * b * bol, py = y + v * h * bol, licht = 17 + i / 1500 * 16 - v * 9 - u * 5 + t() * 7; g.fillStyle = `hsl(${tint[0] + t() * 14} ${tint[1] + t() * 12}% ${licht}%)`; g.beginPath(); g.ellipse(px, py, 2.5 + t() * 5, 2 + t() * 3.5, t() * 3, 0, 7); g.fill(); } }
  g.strokeStyle = '#737a78'; g.lineWidth = 7; g.beginPath(); g.moveTo(896, 258); g.lineTo(896, 22); g.stroke(); g.fillStyle = '#50585a'; g.fillRect(868, 8, 56, 15); g.fillStyle = '#eef0e4'; g.fillRect(874, 21, 44, 5); return c;
}

/**
 * doos: het element waar het beeld in komt. plek(p, koers): waar je bent, zo vaak als je wilt. lijnen: wat er op de kaart staat. Geeft null als dit toestel het niet kan.
 */
export function cabine(doos, { lijnen, kleur, schoon, begin, rustig = false }) {
  const doek = document.createElement('canvas'), gl = doek.getContext('webgl2', { antialias: true, alpha: false, stencil: true, powerPreference: 'high-performance' }); if (!gl) return null; doek.setAttribute('role', 'img'); doek.setAttribute('aria-label', 'Beeld vanuit de veegwagen'); doos.append(doek);
  let dood = false, beeld = 0, vuil = true, vorig = 0, stuk = false; const m2 = p => meters(p[0], p[1], begin), R = Math.PI / 180;
  const prog = ([a, b]) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, a], [gl.FRAGMENT_SHADER, b]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw Error(gl.getShaderInfoLog(h)); } gl.linkProgram(p); const u = {}; return { p, u: n => n in u ? u[n] : u[n] = gl.getUniformLocation(p, n), a: n => gl.getAttribLocation(p, n) }; };
  const P = { grond: prog(GROND), huis: prog(HUIS), boom: prog(BOOM), band: prog(BAND), lucht: prog(LUCHT), borstel: prog(BORSTEL) };
  const maak = (pr, velden, data, rij) => { const v = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); const stap = velden.reduce((s, [, n]) => s + n, 0) * 4; let o = 0; for (const [naam, n] of velden) { const l = pr.a(naam); if (l >= 0) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, stap, o); } o += n * 4; } let i = null; if (rij) { i = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, rij, gl.STATIC_DRAW); } gl.bindVertexArray(null); return { v, n: rij ? rij.length : data.length / (stap / 4), weg() { gl.deleteVertexArray(v); gl.deleteBuffer(b); if (i) gl.deleteBuffer(i); } }; };
  const vlak = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), vGrond = maak(P.grond, [['p', 2]], vlak), vLucht = maak(P.lucht, [['p', 2]], vlak), vBorstel = maak(P.borstel, [['p', 2]], vlak), huizen = []; let bomen = null, banden = null;

  /* ---------- de luchtfoto: twee vellen van 8 bij 8 tegels die met je meeschuiven ---------- */
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const vel = (z, straal) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 12, gl.RGBA8, 2048, 2048); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    const n = 2 ** z, x0 = (begin[1] + 180) / 360 * n, y0 = (1 - Math.asinh(Math.tan(begin[0] * R)) / Math.PI) / 2 * n, maat = 40075016.69 / n * Math.cos(begin[0] * R), bx = Math.floor(x0 / N) * N, by = Math.floor(y0 / N) * N, in_ = new Map(), klaar = [];
    return { t, u: [x0 - bx, y0 - by, maat, 0], klaar,
      bij(px, py) { const cx = x0 + px / maat, cy = y0 - py / maat; for (let x = Math.floor(cx - straal); x <= cx + straal; x++) for (let y = Math.floor(cy - straal); y <= cy + straal; y++) { const s = `${(x % N + N) % N}/${(y % N + N) % N}`, wie = x + '/' + y; if (in_.get(s) === wie) continue; in_.set(s, wie); klaar.push([s, wie, null]); const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => { if (!dood && in_.get(s) === wie) { klaar.push([s, wie, i]); vuil = true; } }; i.onerror = () => { if (in_.get(s) === wie) setTimeout(() => { if (in_.get(s) === wie) in_.delete(s); }, 4000); }; i.src = `${FOTO}${z}/${wie}.jpeg`; } },
      verf() { if (!klaar.length) return; gl.bindTexture(gl.TEXTURE_2D, t); for (const [s, wie, i] of klaar.splice(0, 5)) { if (in_.get(s) !== wie) continue; const [a, b] = s.split('/'); if (i) gl.texSubImage2D(gl.TEXTURE_2D, 0, a * 256, b * 256, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, i); else gl.texSubImage2D(gl.TEXTURE_2D, 0, a * 256, b * 256, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, leeg); } gl.generateMipmap(gl.TEXTURE_2D); vuil = true; } };
  }, leeg = new Uint8Array(256 * 256 * 4), dicht = vel(20, 2.95), ver = vel(18, 3.45);
  const boomT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, boomT); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bomenplaat()); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  /* ---------- gebouwen, bomen en lantaarns rond de plek ---------- */
  const werker = new Worker(new URL('./gebouwen3d.js', import.meta.url), { type: 'module' }); let haaltOp = null, bezig = false; werker.onmessage = ({ data }) => { if (dood) return; if (!data) { bezig = false; return; } huizen.push(maak(P.huis, [['p', 3], ['q', 2]], data.punt, data.rij)); while (huizen.length > 16) huizen.shift().weg(); vuil = true; }; werker.onerror = () => { bezig = false; };
  async function rondom(x, y, p) {
    if (haaltOp && Math.hypot(x - haaltOp[0], y - haaltOp[1]) < 120 || bezig) return; haaltOp = [x, y]; bezig = true; werker.postMessage({ plek: p, begin, r: 260 }); const dy = 220 / 111195, dx = dy / Math.cos(p[0] * R), bbox = [p[1] - dx, p[0] - dy, p[1] + dx, p[0] + dy].map(v => v.toFixed(6)).join(',');
    const haal = (laag, soort) => fetch(`${BGT}${laag}/items?${new URLSearchParams({ f: 'json', limit: 1000, bbox, plus_type: soort })}`).then(r => r.json()).then(d => d.features.filter(f => !f.properties.eind_registratie && f.geometry?.type === 'Point').map(f => f.geometry.coordinates)), hier = haaltOp;
    const [b, l] = await Promise.all([haal('vegetatieobject_punt', 'boom'), haal('paal', 'lichtmast')].map(q => q.catch(() => null))); if (dood || haaltOp !== hier) return; if (!b && !l) { haaltOp = null; return; }
    const uit = []; for (const [i, lijst] of [[0, b ?? []], [3, l ?? []]]) for (const [ln, la] of lijst) { const [x, y] = m2([la, ln]), g = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1; if (i < 3 && lijnen.length && dichtst(x, y, null, 1.2)) continue; uit.push([x, y, i ? 6.2 : 6 + g * 5, i || Math.floor(g * 2.99) + (g * 7 % .98)]); }
    bomen?.weg(); bomen = null; if (uit.length) { const v = gl.createVertexArray(), q = gl.createBuffer(), d = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, q); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); let a = P.boom.a('p'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0); a = P.boom.a('a'); gl.bindBuffer(gl.ARRAY_BUFFER, d); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(a, 1); gl.bindVertexArray(null); bomen = { v, d, uit, n: uit.length, op: null, weg() { gl.deleteVertexArray(v); gl.deleteBuffer(q); gl.deleteBuffer(d); } }; } vuil = true;
  }

  /* ---------- de straat: welke kant is schoon ---------- */
  const stukken = lijnen.flatMap(o => { const p = o.lijn.map(m2); return p.slice(1).map((b, i) => { const a = p[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { a, l, r: [(b[0] - a[0]) / l, (b[1] - a[1]) / l], b: breed(o) }; }); });
  function breed(o) { return Math.max(1.5, Math.min(9, o.q.reduce((s, q) => Math.max(s, q.b), 0)) / 2); }
  function dichtst(x, y, koers, max) { let uit = null, d = max; for (const s of stukken) { const t = Math.max(0, Math.min(s.l, (x - s.a[0]) * s.r[0] + (y - s.a[1]) * s.r[1])), p = [s.a[0] + s.r[0] * t, s.a[1] + s.r[1] * t], e = Math.hypot(p[0] - x, p[1] - y); if (e >= d) continue; let r = s.r; if (koers) { const c = r[0] * koers[0] + r[1] * koers[1]; if (Math.abs(c) < .6) continue; if (c < 0) r = [-r[0], -r[1]]; } d = e; uit = { p, r, b: s.b }; } return uit; }
  const gr = rgb(schoon);
  function strook(uit, lijn, kant, b, kl, alfa) {
    const p = []; for (const q of lijn.map(m2)) { const o = p.at(-1); if (o && Math.hypot(q[0] - o[0], q[1] - o[1]) < .05) continue; p.push(q); } if (p.length < 2) return; let vorige = null;
    p.forEach((q, i) => { const a = p[Math.max(0, i - 1)], c = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, n = [(c[1] - a[1]) / l * kant, -(c[0] - a[0]) / l * kant], hier = [[q[0] + n[0] * .07, q[1] + n[1] * .07, 0], [q[0] + n[0] * b, q[1] + n[1] * b, 1]]; if (vorige) for (const v of [vorige[0], vorige[1], hier[0], hier[0], vorige[1], hier[1]]) uit.push(...v, ...kl, alfa); vorige = hier; });
  }
  let stand = null, bandPlek = null, schaal = 1, traag = 0;
  function legBanden(x, y) {
    if (!stand) return; bandPlek = [x, y]; const uit = [], na = []; for (const o of lijnen) { const [a, b] = [m2(o.lijn[0]), m2(o.lijn.at(-1))]; if (Math.min(Math.hypot(a[0] - x, a[1] - y), Math.hypot(b[0] - x, b[1] - y), Math.abs((a[0] + b[0]) / 2 - x) + Math.abs((a[1] + b[1]) / 2 - y)) > 260) continue; const k = stand.kanten(o), w = breed(o), nog = rgb(kleur(o));
      for (const [kant, l] of [[1, k.twee ? k.R : k.beide], [-1, k.twee ? k.L : k.beide]]) { if (k.vol) { strook(uit, o.lijn, kant, w, gr, .46); continue; } let s = 0; for (const [van, tot] of l) { if (van > s + .1) strook(na, knip(o.lijn, s, van), kant, w, nog, .2); strook(uit, knip(o.lijn, van, tot), kant, w, gr, .46); s = tot; } if (s < k.lang - .1) strook(na, s ? knip(o.lijn, s, k.lang + 1) : o.lijn, kant, w, nog, .2); } }
    for (const q of na) uit.push(q); banden?.weg(); banden = uit.length ? maak(P.band, [['p', 3], ['q', 4]], new Float32Array(uit)) : null; vuil = true;
  }

  /* ---------- rijden en tekenen ---------- */
  let doel = null, cam = null, veegt = false, draai = 0, laatst = 0, koersOud = null;
  function plek(p, koers) {
    const [x, y] = m2(p); let k = koers === null || koers === undefined ? koersOud : [Math.sin(koers * R), Math.cos(koers * R)]; const s = dichtst(x, y, k, 11); k = s ? s.r : k ?? [0, 1]; koersOud = k; // op een straat kijk je langs de straat, en rijd je rechts
    doel = s ? [s.p[0] + k[1] * s.b * .42, s.p[1] - k[0] * s.b * .42, Math.atan2(k[0], k[1])] : [x, y, Math.atan2(k[0], k[1])]; if (!cam || Math.hypot(doel[0] - cam[0], doel[1] - cam[1]) > 60) cam = [...doel]; dicht.bij(cam[0], cam[1]); ver.bij(cam[0], cam[1]); rondom(cam[0], cam[1], p); if (!bandPlek || Math.hypot(x - bandPlek[0], y - bandPlek[1]) > 60) legBanden(x, y); vuil = true;
  }
  const maat = () => { const d = Math.min(devicePixelRatio || 1, 2) * schaal, w = Math.round(doos.clientWidth * d), h = Math.round(doos.clientHeight * d); if (w && h && (doek.width !== w || doek.height !== h)) { doek.width = w; doek.height = h; vuil = true; } }, kijker = new ResizeObserver(maat); kijker.observe(doos); maat();
  function teken(t) {
    beeld = 0; if (dood || stuk) return; beeld = requestAnimationFrame(teken); if (t - vorig < 30) return; const dt = Math.min(.1, (t - vorig) / 1000); traag = Math.max(0, traag + (t - vorig > 55 && t - vorig < 1000 ? 1 : -.5)); vorig = t; if (traag > 20 && schaal > .5) { schaal *= .8; traag = 0; maat(); } // kan dit toestel het niet bijhouden, dan minder scherp maar wel vloeiend
    if (!cam || document.hidden) return;
    const k = rustig ? 1 : 1 - Math.exp(-dt * 3.2); let dh = doel[2] - cam[2]; dh -= Math.round(dh / 6.283185) * 6.283185; const beweegt = Math.abs(doel[0] - cam[0]) + Math.abs(doel[1] - cam[1]) > .01 || Math.abs(dh) > .002; if (!beweegt && !vuil && !(veegt && !rustig) && !dicht.klaar.length && !ver.klaar.length) return; cam[0] += (doel[0] - cam[0]) * k; cam[1] += (doel[1] - cam[1]) * k; cam[2] += dh * k; vuil = false; if (veegt && !rustig) draai = (draai + dt * 9) % 6283; if (t - laatst > 100) { dicht.verf(); ver.verf(); laatst = t; }
    const B = doek.width, H = doek.height, oog = [cam[0], cam[1], OOG], [fx, fy] = [Math.sin(cam[2]), Math.cos(cam[2])], buk = .2, ty = Math.tan((B < H ? 68 : 54) * R / 2), tx = ty * B / H, n = .4, f = 900, c = Math.cos(buk), s = Math.sin(buk), F = [fx * c, fy * c, -s], Re = [fy, -fx, 0], U = [fx * s, fy * s, c];
    const rij = (v, q) => [v[0] * q, v[1] * q, v[2] * q, -(v[0] * oog[0] + v[1] * oog[1] + v[2] * oog[2]) * q], X = rij(Re, 1 / tx), Y = rij(U, 1 / ty), W = rij(F, 1), za = (f + n) / (f - n), zb = -2 * f * n / (f - n), Z = W.map((v, i) => v * za + (i === 3 ? zb : 0)), M = new Float32Array(16); [X, Y, Z, W].forEach((r, i) => r.forEach((v, j) => { M[j * 4 + i] = v; }));
    gl.viewport(0, 0, B, H); gl.clear(gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, dicht.t); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, ver.t); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, boomT); gl.activeTexture(gl.TEXTURE0);
    const met = p => { gl.useProgram(p.p); gl.uniformMatrix4fv(p.u('M'), false, M); gl.uniform3fv(p.u('oog'), oog); gl.uniform1i(p.u('dicht'), 0); gl.uniform1i(p.u('ver'), 1); gl.uniform1i(p.u('boom'), 2); gl.uniform4fv(p.u('D'), dicht.u); gl.uniform4fv(p.u('V'), ver.u); return p; }, doe = (v, soort = gl.TRIANGLES) => { gl.bindVertexArray(v.v); gl.drawArrays(soort, 0, v.n); };
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); let p = met(P.lucht); gl.uniform4f(p.u('R'), fx, fy, 0, Math.tan(buk)); gl.uniform2f(p.u('H'), tx / c, ty); doe(vLucht, gl.TRIANGLE_STRIP); met(P.grond); doe(vGrond, gl.TRIANGLE_STRIP);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); if (banden) { gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR); met(P.band); doe(banden); gl.disable(gl.STENCIL_TEST); } // elk plekje één keer kleuren, ook in een bocht
   
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); if (huizen.length) { met(P.huis); for (const h of huizen) { gl.bindVertexArray(h.v); gl.drawElements(gl.TRIANGLES, h.n, gl.UNSIGNED_INT, 0); } }
    gl.enable(gl.BLEND); if (bomen) { if (!bomen.op || Math.hypot(bomen.op[0] - oog[0], bomen.op[1] - oog[1]) > 2) { bomen.op = oog; const l = bomen.uit.sort((a, b) => Math.hypot(b[0] - oog[0], b[1] - oog[1]) - Math.hypot(a[0] - oog[0], a[1] - oog[1])); gl.bindBuffer(gl.ARRAY_BUFFER, bomen.d); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(l.flat()), gl.DYNAMIC_DRAW); } met(P.boom); gl.bindVertexArray(bomen.v); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, bomen.n); }
    gl.disable(gl.DEPTH_TEST); p = met(P.borstel); gl.uniform1f(p.u('draai'), draai); const voor = 3.5, zij = Math.min(.95, tx * 2.2); for (const [q, hoog] of [[.66, 0], [.3, 1]]) { gl.uniform4f(p.u('P'), oog[0] + fx * voor + fy * zij, oog[1] + fy * voor - fx * zij, q, hoog); doe(vBorstel, gl.TRIANGLE_STRIP); } gl.bindVertexArray(null);
  }
  doek.addEventListener('webglcontextlost', e => { e.preventDefault(); stuk = true; }); beeld = requestAnimationFrame(teken);
  return { plek, kanten(v) { stand = v; if (cam) legBanden(cam[0], cam[1]); }, veeg(aan) { veegt = aan; vuil = true; }, weg() { dood = true; cancelAnimationFrame(beeld); werker.terminate(); kijker.disconnect(); gl.getExtension('WEBGL_lose_context')?.loseContext(); doek.remove(); } };
}
