// Haalt de tekst uit een pdf, met de plek van elk woord, en maakt er weer rijen en kolommen van.
const WIT = '\0\t\n\f\r ', EINDE = '()<>[]{}/%';
class Naam extends String {}
/** Leest één onderdeel van een pdf: getal, tekst, /Naam, [lijst] of <<boek>>. Een verwijzing wordt { r: nummer }. */
class Lezer {
  constructor(s, p = 0) { this.s = s; this.p = p; }
  wit() { const { s } = this; for (;;) { while (this.p < s.length && WIT.includes(s[this.p])) this.p++; if (s[this.p] !== '%') return; while (this.p < s.length && s[this.p] !== '\n' && s[this.p] !== '\r') this.p++; } }
  woord() { const a = this.p, { s } = this; while (this.p < s.length && !WIT.includes(s[this.p]) && !EINDE.includes(s[this.p])) this.p++; if (this.p === a) this.p++; return s.slice(a, this.p); }
  lees(ref = true) {
    this.wit(); const { s } = this, c = s[this.p]; if (c === undefined) return undefined;
    if (c === '/') { this.p++; const a = this.p; while (this.p < s.length && !WIT.includes(s[this.p]) && !EINDE.includes(s[this.p])) this.p++; return new Naam(s.slice(a, this.p).replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))); }
    if (c === '(') { let d = 1, u = ''; this.p++; while (this.p < s.length) { const k = s[this.p++]; if (k === '\\') { const e = s[this.p++]; if (e >= '0' && e <= '7') { let o = e; while (o.length < 3 && s[this.p] >= '0' && s[this.p] <= '7') o += s[this.p++]; u += String.fromCharCode(parseInt(o, 8) & 255); } else if (e === '\r') { if (s[this.p] === '\n') this.p++; } else if (e !== '\n') u += { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }[e] ?? e; continue; } if (k === '(') d++; if (k === ')' && !--d) break; u += k; } return { t: u }; }
    if (c === '<' && s[this.p + 1] === '<') { this.p += 2; const o = {}; for (;;) { this.wit(); if (s[this.p] === undefined) return o; if (s[this.p] === '>') { this.p += 2; return o; } const k = this.lees(ref); if (!(k instanceof Naam)) continue; o[k] = this.lees(ref); } }
    if (c === '<') { const e = s.indexOf('>', this.p); let h = s.slice(this.p + 1, e < 0 ? s.length : e).replace(/[^0-9a-f]/gi, ''); if (h.length % 2) h += '0'; this.p = e < 0 ? s.length : e + 1; return { t: h.replace(/../g, y => String.fromCharCode(parseInt(y, 16))) }; }
    if (c === '[') { this.p++; const l = []; for (;;) { this.wit(); if (s[this.p] === undefined) return l; if (s[this.p] === ']') { this.p++; return l; } l.push(this.lees(ref)); } }
    const w = this.woord(); if (/^[-+]?(\d+\.?\d*|\.\d+)$/.test(w)) { if (ref && /^\d+$/.test(w)) { const m = /^\s+(\d+)\s+R(?![A-Za-z])/.exec(s.slice(this.p, this.p + 24)); if (m) { this.p += m[0].length; return { r: Number(w) }; } } return Number(w); }
    return w === 'true' ? true : w === 'false' ? false : w === 'null' ? null : { op: w };
  }
}
const bin = b => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return s; };
function a85(s) { const uit = []; let l = []; for (const c of s) { if (c === '~') break; if (c === 'z' && !l.length) { uit.push(0, 0, 0, 0); continue; } const n = c.charCodeAt(0) - 33; if (n < 0 || n > 84) continue; l.push(n); if (l.length === 5) { const v = l.reduce((a, b) => a * 85 + b, 0); uit.push(v >>> 24 & 255, v >>> 16 & 255, v >>> 8 & 255, v & 255); l = []; } } if (l.length > 1) { const n = l.length; while (l.length < 5) l.push(84); const v = l.reduce((a, b) => a * 85 + b, 0); uit.push(...[v >>> 24 & 255, v >>> 16 & 255, v >>> 8 & 255].slice(0, n - 1)); } return Uint8Array.from(uit); }
const uit16 = s => { let u = ''; for (let i = 0; i + 1 < s.length; i += 2) u += String.fromCharCode(s.charCodeAt(i) << 8 | s.charCodeAt(i + 1)); return u; }, code = s => { let n = 0; for (const c of s) n = n * 256 + c.charCodeAt(0); return n; };
const NAMEN = { space: ' ', period: '.', comma: ',', hyphen: '-', minus: '-', endash: '–', emdash: '—', slash: '/', colon: ':', semicolon: ';', parenleft: '(', parenright: ')', zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', quotesingle: "'", quoteright: '’', quoteleft: '‘', ampersand: '&', at: '@', percent: '%', plus: '+', equal: '=', underscore: '_', degree: '°', eacute: 'é', edieresis: 'ë', idieresis: 'ï', odieresis: 'ö', udieresis: 'ü', egrave: 'è', fi: 'fi', fl: 'fl', Euro: '€', bullet: '•', question: '?', exclam: '!', numbersign: '#', asterisk: '*' };
/** Breedtes van Helvetica, voor pdf's die de gewone letters niet meesturen. */
const HELV = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number);
const WIN = new TextDecoder('windows-1252');
function cmap(s) {
  const m = new Map(), l = new Lezer(s), st = []; let breed = 0;
  for (let o; (o = l.lees(false)) !== undefined;) {
    if (o?.op === undefined) { st.push(o); continue; }
    if (o.op === 'endcodespacerange') breed = Math.max(breed, ...st.filter(y => y?.t !== undefined).map(y => y.t.length)); if (o.op === 'endbfchar') { const k = st.filter(y => y?.t !== undefined); for (let i = 0; i + 1 < k.length; i += 2) m.set(code(k[i].t), uit16(k[i + 1].t)); }
    if (o.op === 'endbfrange') { const k = st.filter(y => y?.t !== undefined || Array.isArray(y)); for (let i = 0; i + 2 < k.length; i += 3) { const a = code(k[i].t), z = Math.min(code(k[i + 1].t), a + 65535), d = k[i + 2]; for (let c = a; c <= z; c++) if (Array.isArray(d)) { if (d[c - a]?.t) m.set(c, uit16(d[c - a].t)); } else { const u = uit16(d.t); m.set(c, u.slice(0, -1) + String.fromCharCode(u.charCodeAt(u.length - 1) + c - a)); } } } st.length = 0;
  }
  return { m, breed: breed || 1 };
}
const maal = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];

/** Geeft per pagina de woorden { x, y, b: breedte, h: hoogte, s }. */
async function woorden(b, pakUit, nee) {
  const s = bin(b), plek = new Map(), vast = new Map(); for (const m of s.matchAll(/(?:^|[\s>])(\d{1,8})\s+\d{1,5}\s+obj\b/g)) plek.set(Number(m[1]), m.index + m[0].length); if (/\/Encrypt\s+\d+\s+\d+\s+R/.test(s)) nee('Deze pdf is beveiligd. Druk hem opnieuw af naar pdf zonder beveiliging, of vraag het oorspronkelijke bestand.');
  const los = o => { for (let i = 0; o?.r !== undefined && i < 20; i++) o = haal(o.r)?.o; return o; };
  function haal(n) { if (vast.has(n)) return vast.get(n); if (!plek.has(n)) return null; const l = new Lezer(s, plek.get(n)), o = l.lees(), e = { o }; vast.set(n, e); l.wit(); if (s.startsWith('stream', l.p)) { let a = l.p + 6; if (s[a] === '\r') a++; if (s[a] === '\n') a++; const lang = los(o.Length); let z = typeof lang === 'number' && s.slice(a + lang, a + lang + 12).includes('endstream') ? a + lang : s.indexOf('endstream', a); if (z < 0) z = s.length; e.st = [a, z]; } return e; }
  async function stroom(r) { const e = r?.r !== undefined ? haal(r.r) : null; if (!e?.st) return ''; if (e.uit !== undefined) return e.uit; let d = b.subarray(...e.st); for (const f of [los(e.o.Filter)].flat().filter(Boolean).map(y => String(los(y)))) { if (f === 'FlateDecode' || f === 'Fl') d = await pakUit(d, 'deflate').catch(() => new Uint8Array()); else if (f === 'ASCII85Decode' || f === 'A85') d = a85(bin(d)); else if (f === 'ASCIIHexDecode') d = Uint8Array.from((bin(d).match(/[0-9a-f]{2}/gi) ?? []).map(y => parseInt(y, 16))); else return e.uit = ''; } return e.uit = bin(d); }
  for (const n of [...plek.keys()]) { const kop = s.slice(plek.get(n), plek.get(n) + 300); if (!/\/ObjStm\b/.test(kop)) continue; const { o } = haal(n), t = await stroom({ r: n }), l = new Lezer(t), k = []; for (let i = 0; i < los(o.N); i++) k.push([l.lees(false), l.lees(false)]); for (const [nr, a] of k) if (!plek.has(nr) && typeof a === 'number') vast.set(nr, { o: new Lezer(t, los(o.First) + a).lees() }); }
  const alles = [...new Set([...plek.keys(), ...vast.keys()])], bladen = [], gezien = new Set(), cat = alles.map(n => haal(n)?.o).findLast(o => String(o?.Type) === 'Catalog');
  (function loop(r, bron) { const o = los(r); if (!o || gezien.has(r?.r) || bladen.length > 400) return; gezien.add(r?.r); const res = o.Resources ?? bron; if (o.Kids) for (const k of los(o.Kids) ?? []) loop(k, res); else bladen.push({ o, res }); })(cat?.Pages); if (!bladen.length) for (const n of alles) { const o = haal(n)?.o; if (String(o?.Type) === 'Page') bladen.push({ o, res: o.Resources }); }
  const letters = new Map();
  async function letter(r) {
    const k = r?.r ?? r; if (letters.has(k)) return letters.get(k); const f = los(r) ?? {}, kind = los(los(f.DescendantFonts)?.[0]), uni = f.ToUnicode ? cmap(await stroom(f.ToUnicode)) : null, w = new Map(), enc = los(f.Encoding), anders = {}; let c = 0;
    for (const d of los(enc?.Differences) ?? []) if (typeof d === 'number') c = d; else { const n = String(d); anders[c++] = NAMEN[n] ?? (n.length === 1 ? n : /^uni[0-9A-F]{4}$/i.test(n) ? String.fromCharCode(parseInt(n.slice(3), 16)) : ''); }
    if (kind) { const l = los(kind.W) ?? []; for (let i = 0; i < l.length;) { const a = los(l[i]), z = los(l[i + 1]); if (Array.isArray(z)) { z.forEach((v, j) => w.set(a + j, los(v))); i += 2; } else { for (let q = a; q <= Math.min(z, a + 65535); q++) w.set(q, los(l[i + 2])); i += 3; } } } else (los(f.Widths) ?? []).forEach((v, i) => w.set((los(f.FirstChar) ?? 0) + i, los(v)));
    const twee = !!kind, std = kind ? los(kind.DW) ?? 1000 : 520, uit = { lees: t => { const r = []; for (let i = 0; i < t.length; i += twee ? 2 : 1) { const n = twee ? code(t.slice(i, i + 2)) : t.charCodeAt(i); r.push([uni?.m.get(n) ?? anders[n] ?? (twee ? '' : WIN.decode(Uint8Array.of(n))), (w.get(n) || (!twee && !w.size && HELV[n - 32]) || std) / 1000, !twee && n === 32]); } return r; } }; letters.set(k, uit); return uit;
  }
  const pag = []; for (const { o, res } of bladen) {
    const uit = []; const c = los(o.Contents), t = (await Promise.all((Array.isArray(c) ? c : [o.Contents]).map(stroom))).join('\n'); await teken(t, los(res), [1, 0, 0, 1, 0, 0], uit, 0); const draai = los(o.Rotate) ?? 0; if (draai % 360) for (const w of uit) { const { x, y } = w; if (draai === 90) { w.x = y; w.y = -x; } else if (draai === 270 || draai === -90) { w.x = -y; w.y = x; } } pag.push(uit);
  }
  async function teken(t, res, ctm, uit, diep) {
    const l = new Lezer(t), st = [], stapel = [], fonts = los(res?.Font) ?? {}, xo = los(res?.XObject) ?? {}; let f = null, h = 1, tc = 0, tw = 0, tz = 1, tl = 0, rise = 0, tm = [1, 0, 0, 1, 0, 0], lm = tm, n = 0;
    const schrijf = tk => { if (!f) return; let s = '', br = 0; const m = maal([h * tz, 0, 0, h, 0, rise], maal(tm, ctm)); for (const [c, w, sp] of f.lees(tk)) { s += c; br += w * h * tz + tc * tz + (sp ? tw * tz : 0); } const schaal = Math.hypot(tm[0], tm[1]) * Math.hypot(ctm[0], ctm[1]) || 1, dx = Math.abs(m[0]) >= Math.abs(m[1]); if (s) uit.push(dx ? { x: m[4], y: m[5], b: br * schaal, h: Math.hypot(m[2], m[3]) || 1, s } : { x: m[5] * Math.sign(m[1]), y: -m[4] * Math.sign(m[1]), b: br * schaal, h: Math.hypot(m[2], m[3]) || 1, s }); tm = maal([1, 0, 0, 1, br, 0], tm); }, ga = (x, y) => { lm = maal([1, 0, 0, 1, x, y], lm); tm = lm; };
    for (let o; (o = l.lees(false)) !== undefined;) {
      if (o?.op === undefined) { st.push(o); if (st.length > 400) st.shift(); continue; } const a = st.splice(0);
      switch (o.op) {
        case 'q': stapel.push([ctm, f, h, tc, tw, tz, tl, rise]); break; case 'Q': if (stapel.length) [ctm, f, h, tc, tw, tz, tl, rise] = stapel.pop(); break; case 'cm': if (a.length > 5) ctm = maal(a.slice(-6), ctm); break;
        case 'BT': tm = lm = [1, 0, 0, 1, 0, 0]; break; case 'Tf': f = fonts[a[0]] ? await letter(fonts[a[0]]) : f; h = a[1] ?? 1; break; case 'Tc': tc = a[0]; break; case 'Tw': tw = a[0]; break; case 'Tz': tz = a[0] / 100; break; case 'TL': tl = a[0]; break; case 'Ts': rise = a[0]; break;
        case 'Td': ga(a[0], a[1]); break; case 'TD': tl = -a[1]; ga(a[0], a[1]); break; case 'Tm': if (a.length > 5) tm = lm = a.slice(-6); break; case 'T*': ga(0, -tl); break;
        case 'Tj': schrijf(a.at(-1)?.t ?? ''); break; case "'": ga(0, -tl); schrijf(a.at(-1)?.t ?? ''); break; case '"': tw = a[0]; tc = a[1]; ga(0, -tl); schrijf(a[2]?.t ?? ''); break; case 'TJ': for (const y of a.at(-1) ?? []) if (typeof y === 'number') tm = maal([1, 0, 0, 1, -y / 1000 * h * tz, 0], tm); else schrijf(y?.t ?? ''); break;
        case 'Do': { const x = xo[a[0]], d = los(x); if (diep < 6 && String(d?.Subtype) === 'Form') await teken(await stroom(x), los(d.Resources) ?? res, maal(los(d.Matrix) ?? [1, 0, 0, 1, 0, 0], ctm), uit, diep + 1); break; }
        case 'BI': { const e = t.slice(l.p).search(/\sEI\s/); l.p = e < 0 ? t.length : l.p + e + 4; }
      }
      if (++n % 20000 === 0) await new Promise(r => setTimeout(r));
    }
  }
  return pag;
}
/** Woorden op dezelfde hoogte worden een regel. Een flink gat ertussen is een nieuwe kolom. */
function regelsVan(l) {
  const rij = []; for (const w of l.filter(y => y.s.trim() || y.b > 0).sort((a, b) => b.y - a.y || a.x - b.x)) { const r = rij.findLast(y => Math.abs(y.y - w.y) < Math.min(y.h, w.h) * .45); if (r) r.l.push(w); else rij.push({ y: w.y, h: w.h, l: [w] }); }
  return rij.map(r => { const c = []; for (const w of r.l.sort((a, b) => a.x - b.x)) { const v = c.at(-1), gat = v ? w.x - v.e : 0; if (!w.s.trim()) { if (v && gat < w.h) v.sp = true; continue; } if (!v || gat > w.h * .95) c.push({ x: w.x, e: w.x + w.b, s: w.s, w: [{ x: w.x, e: w.x + w.b, s: w.s }] }); else { v.w.push({ x: w.x, e: w.x + w.b, s: w.s }); v.s += (gat > w.h * .16 || v.sp) && !v.s.endsWith(' ') ? ' ' + w.s : w.s; v.e = Math.max(v.e, w.x + w.b); v.sp = false; } } return { y: r.y, h: r.h, c: c.map(y => ({ ...y, s: y.s.replace(/\s+/g, ' ').trim() })).filter(y => y.s) }; }).filter(r => r.c.length);
}
/** w: de losse stukjes van een cel, want in een volle tabel raken de kolommen elkaar. */
export async function leesPdf(b, pakUit, nee) {
  const pag = (await woorden(b, pakUit, nee)).map(regelsVan); if (!pag.some(p => p.length)) nee('Deze pdf is een scan of plaatje, daar zit geen tekst in. Vraag het oorspronkelijke bestand, bijvoorbeeld de Excel.');
  return [{ naam: 'Document', soort: 'pdf', paginas: pag, regels: pag.flatMap(p => p.map(r => r.c.map(c => c.s).join('  '))) }];
}
