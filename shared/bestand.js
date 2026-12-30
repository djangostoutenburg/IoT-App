// Leest bestanden die gemeentes en aannemers gebruiken: lijsten, kaarten, tekeningen, documenten en foto's. Alles gebeurt op het toestel zelf.
// Elk bestand wordt een of meer lagen { naam, soort, cellen } (een lijst) of { naam, soort, rijen: [{ v: { kolom: waarde }, g: geometrie }] } of { naam, soort, regels: [tekst] }.
import { leesPdf } from './pdflezen.js';

const LATIN = new TextDecoder('windows-1252'), MAXUIT = 400e6;
export class Leesfout extends Error {}
const nee = m => { throw new Leesfout(m); };
const zicht = b => new DataView(b.buffer, b.byteOffset, b.byteLength);
export function tekstVan(b) {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b); if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return LATIN.decode(b); }
}

/* ---------- zip: ook xlsx, docx, ods en kmz zijn een zip ---------- */
export async function pakUit(b, soort = 'deflate-raw') {
  if (typeof DecompressionStream === 'undefined') nee('Dit toestel is te oud om dit bestand te openen. Probeer het op een nieuwere telefoon of computer.');
  const lees = new Blob([b]).stream().pipeThrough(new DecompressionStream(soort)).getReader(), l = []; let n = 0;
  try { for (;;) { const { done, value } = await lees.read(); if (done) break; l.push(value); if ((n += value.length) > MAXUIT) nee('Dit bestand is uitgepakt te groot'); } }
  catch (e) { if (e instanceof Leesfout || !n) throw e; } // een beschadigd eind: neem wat er wel is
  const uit = new Uint8Array(n); let p = 0; for (const d of l) { uit.set(d, p); p += d.length; } return uit;
}
export function zip(b) {
  const d = zicht(b); let e = b.length - 22; while (e >= 0 && e > b.length - 66000 && d.getUint32(e, true) !== 0x06054b50) e--; if (e < 0 || d.getUint32(e, true) !== 0x06054b50) nee('Deze zip is beschadigd');
  const uit = new Map(); let p = d.getUint32(e + 16, true);
  for (let i = d.getUint16(e + 10, true); i > 0 && p + 46 <= b.length && d.getUint32(p, true) === 0x02014b50; i--) {
    const vlag = d.getUint16(p + 8, true), hoe = d.getUint16(p + 10, true), lang = d.getUint32(p + 20, true), a = d.getUint16(p + 28, true), c = d.getUint16(p + 30, true), f = d.getUint16(p + 32, true), plek = d.getUint32(p + 42, true), naam = tekstVan(b.subarray(p + 46, p + 46 + a));
    if (!naam.endsWith('/') && !/(^|\/)(__MACOSX|\.)/.test(naam)) uit.set(naam, async () => { if (vlag & 1) nee('Deze zip heeft een wachtwoord. Pak hem eerst uit.'); const q = plek + 30 + d.getUint16(plek + 26, true) + d.getUint16(plek + 28, true), x = b.subarray(q, q + lang); return hoe === 0 ? x : hoe === 8 ? pakUit(x) : nee('Deze zip is op een manier ingepakt die de app niet kent'); });
    p += 46 + a + c + f;
  }
  return uit;
}

/* ---------- xml ---------- */
const TEKEN = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', euml: 'ë', eacute: 'é', deg: '°', sup2: '²' };
const ont = s => s.includes('&') ? s.replace(/&(#x?)?(\w+);/g, (m, h, c) => { if (!h) return TEKEN[c] ?? m; const n = parseInt(c, h === '#' ? 10 : 16); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }) : s;
/** Leest xml naar een boom van { n: naam zonder voorvoegsel, a: kenmerken, k: kinderen, t: tekst }. */
export function xml(s) {
  const top = { n: '', a: {}, k: [], t: '' }, stapel = [top], re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<(\/?)([^\s\/>]+)([^>"']*(?:"[^"]*"[^>"']*|'[^']*'[^>"']*)*)>/g; let m, p = 0;
  while ((m = re.exec(s))) {
    const nu = stapel.at(-1); if (m.index > p) nu.t += ont(s.slice(p, m.index)); p = re.lastIndex;
    if (m[1] !== undefined) { nu.t += m[1]; continue; } if (!m[3]) continue; const n = m[3].slice(m[3].indexOf(':') + 1);
    if (m[2]) { for (let i = stapel.length - 1; i > 0; i--) if (stapel[i].n === n) { stapel.length = i; break; } continue; }
    const a = {}; for (const q of m[4].matchAll(/([^\s=\/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) a[q[1].slice(q[1].indexOf(':') + 1)] = ont(q[2] ?? q[3]);
    const k = { n, a, k: [], t: '' }; nu.k.push(k); if (!m[4].endsWith('/')) stapel.push(k);
  }
  return top;
}
export function* alle(k, ...n) { for (const c of k.k) { if (n.includes(c.n)) yield c; else yield* alle(c, ...n); } }
const eerste = (k, ...n) => alle(k, ...n).next().value;
export const platte = k => k.k.length ? [k.t, ...k.k.map(platte)].join(' ').replace(/\s+/g, ' ').trim() : k.t.trim();

/* ---------- lijsten ---------- */
/** Datums in Excel zijn dagen sinds 1900. */
const datum = (n, vanaf1904) => new Date(Math.round((n - 25569 + (vanaf1904 ? 1462 : 0)) * 864e5)).toISOString().slice(0, 10);
const isDatum = f => /[dyj]/i.test(f.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')) && !/^general$|^standaard$/i.test(f), VAST = n => (n >= 14 && n <= 17) || n === 22;
export function csv(s) {
  s = s.replace(/^\ufeff/, ''); let scheiding; const sep = /^sep=(.)\r?\n/i.exec(s); if (sep) { scheiding = sep[1]; s = s.slice(sep[0].length); }
  if (!scheiding) { const kop = s.split(/\r?\n/, 12).filter(Boolean).map(r => r.replace(/"[^"]*"/g, '')); scheiding = [';', '\t', '|', ','].map(t => { const n = kop.map(r => r.split(t).length - 1), vast = Math.max(0, ...n); return [t, vast * n.filter(y => y === vast).length]; }).sort((a, b) => b[1] - a[1])[0][0]; }
  const uit = []; let rij = [], veld = '', in_ = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]; if (in_) { if (c === '"') { if (s[i + 1] === '"') { veld += '"'; i++; } else in_ = false; } else veld += c; continue; }
    if (c === '"' && !veld.trim()) { in_ = true; veld = ''; } else if (c === scheiding) { rij.push(veld.trim()); veld = ''; } else if (c === '\n') { rij.push(veld.trim()); uit.push(rij); rij = []; veld = ''; } else if (c !== '\r') veld += c;
  }
  if (veld || rij.length) { rij.push(veld.trim()); uit.push(rij); } return uit;
}
const kolomNr = r => { let n = 0; for (const c of r) { const k = c.charCodeAt(0) - 64; if (k < 1 || k > 26) break; n = n * 26 + k; } return n - 1; };
async function xlsx(z) {
  const boom = async n => { const f = z.get(n); return f ? xml(tekstVan(await f())) : null; }, wb = await boom('xl/workbook.xml'); if (!wb) nee('Dit Excel-bestand is niet te lezen. Bewaar het opnieuw als .xlsx');
  const rels = Object.fromEntries([...alle(await boom('xl/_rels/workbook.xml.rels') ?? xml(''), 'Relationship')].map(r => [r.a.Id, r.a.Target.replace(/^\/?(xl\/)?/, 'xl/')])), si = await boom('xl/sharedStrings.xml'), woorden = si ? [...alle(si, 'si')].map(s => tekstUit(s)) : [];
  const st = await boom('xl/styles.xml'), fmt = Object.fromEntries(st ? [...alle(st, 'numFmt')].map(f => [f.a.numFmtId, f.a.formatCode ?? '']) : []), xf = st && eerste(st, 'cellXfs'), dag = xf ? xf.k.map(f => { const n = Number(f.a.numFmtId); return VAST(n) || (fmt[n] && isDatum(fmt[n])); }) : [], oud = /^(1|true)$/.test(eerste(wb, 'workbookPr')?.a.date1904 ?? '');
  const uit = [];
  for (const s of alle(wb, 'sheet')) {
    if (s.a.state && s.a.state !== 'visible') continue; const blad = await boom(rels[s.a.id]); if (!blad) continue; const cellen = [];
    for (const r of alle(blad, 'row')) {
      const rij = []; let k = 0; for (const c of r.k) {
        if (c.n !== 'c') continue; k = c.a.r ? kolomNr(c.a.r) : k; const v = c.k.find(y => y.n === 'v')?.t ?? '', t = c.a.t;
        rij[k++] = t === 's' ? woorden[v] ?? '' : t === 'inlineStr' ? tekstUit(c) : t === 'b' ? v === '1' ? 'ja' : 'nee' : t === 'e' ? '' : t === 'str' ? v : v && dag[c.a.s] ? datum(Number(v), oud) : t === 'd' ? v.slice(0, 10) : v;
      }
      cellen.push(Array.from(rij, y => String(y ?? '').trim()));
    }
    uit.push({ naam: s.a.name, soort: 'lijst', cellen });
  }
  return uit;
}
const tekstUit = k => { let s = ''; for (const c of k.k) if (c.n === 't') s += c.t; else if (c.n !== 'rPh') s += tekstUit(c); return s; };
/** LibreOffice en andere opendocument-bestanden, lijst of tekst. */
async function ods(z) {
  const b = xml(tekstVan(await z.get('content.xml')())), uit = [], alinea = k => [...alle(k, 'p', 'h')].map(platte).join(' ').trim();
  for (const t of alle(b, 'table')) {
    const cellen = []; for (const r of alle(t, 'table-row')) {
      const rij = []; for (const c of r.k) { if (!c.n.endsWith('table-cell')) continue; const v = c.a['value-type'] === 'date' ? (c.a['date-value'] ?? '').slice(0, 10) : ['float', 'currency'].includes(c.a['value-type']) ? c.a.value ?? '' : alinea(c); for (let n = Math.min(v ? 200 : 50, Number(c.a['number-columns-repeated'] ?? 1)); n > 0; n--) rij.push(v); }
      while (rij.length && !rij.at(-1)) rij.pop(); for (let n = rij.length ? Math.min(5000, Number(r.a['number-rows-repeated'] ?? 1)) : 1; n > 0; n--) cellen.push(rij);
    }
    uit.push({ naam: t.a.name ?? 'Tabel', soort: 'lijst', cellen });
  }
  const tekst = eerste(b, 'text'); if (tekst) uit.push({ naam: 'Tekst', soort: 'tekst', regels: tekst.k.flatMap(k => k.n === 'table' ? [] : k.n === 'p' || k.n === 'h' ? [platte(k)] : [...alle(k, 'p', 'h')].map(platte)).filter(Boolean) });
  return uit;
}
async function docx(z) {
  const body = eerste(xml(tekstVan(await z.get('word/document.xml')())), 'body'), uit = [], regels = []; if (!body) return uit;
  const tekst = p => { let s = ''; (function loop(k) { for (const c of k.k) if (c.n === 't') s += c.t; else if (c.n === 'tab') s += '\t'; else if (c.n === 'br') s += '\n'; else if (c.n !== 'pPr' && c.n !== 'rPr' && c.n !== 'del') loop(c); })(p); return s; };
  (function loop(k) { for (const c of k.k) if (c.n === 'tbl') uit.push({ naam: `Tabel ${uit.length + 1}`, soort: 'lijst', cellen: [...alle(c, 'tr')].map(r => r.k.filter(y => y.n === 'tc' || y.n === 'sdt').flatMap(t => { const s = [...alle(t, 'p')].map(tekst).join(' ').trim(), breed = Number(eerste(t, 'gridSpan')?.a.val ?? 1); return [s, ...Array(Math.max(0, Math.min(60, breed) - 1)).fill('')]; })) }); else if (c.n === 'p') regels.push(...tekst(c).split('\n')); else loop(c); })(body);
  uit.push({ naam: 'Tekst', soort: 'tekst', regels: regels.map(r => r.trim()).filter(Boolean) }); return uit;
}
function htmlLijst(s) {
  const uit = [], plat = t => ont(t.replace(/<br[^>]*>/gi, ' ').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim(); s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '');
  for (const t of s.split(/<table\b/i).slice(1)) uit.push({ naam: `Tabel ${uit.length + 1}`, soort: 'lijst', cellen: t.split(/<\/table/i)[0].split(/<tr\b[^>]*>/i).slice(1).map(r => r.split(/<t[dh]\b[^>]*>/i).slice(1).map(plat)) });
  if (!uit.length) uit.push({ naam: 'Tekst', soort: 'tekst', regels: s.split(/<\/?(?:p|div|br|li|h\d)\b[^>]*>/i).map(plat).filter(Boolean) }); return uit;
}

/* ---------- het oude Excel (.xls) ---------- */
function ole(b) {
  const d = zicht(b), maat = 1 << d.getUint16(30, true), klein = 1 << d.getUint16(32, true), sec = n => b.subarray((n + 1) * maat, (n + 2) * maat), fat = [], difat = []; for (let i = 0; i < 109; i++) difat.push(d.getInt32(76 + i * 4, true));
  for (let n = d.getInt32(68, true), t = 0; n >= 0 && t++ < 5000;) { const v = zicht(sec(n)); for (let i = 0; i < maat / 4 - 1; i++) difat.push(v.getInt32(i * 4, true)); n = v.getInt32(maat - 4, true); }
  for (const n of difat) if (n >= 0 && (n + 2) * maat <= b.length + maat) { const s = sec(n); for (let i = 0; i + 4 <= s.length; i += 4) fat.push(zicht(s).getInt32(i, true)); }
  const keten = (n, tabel, pak, m) => { const l = []; for (let t = 0; n >= 0 && t++ < 2e6; n = tabel[n] ?? -2) l.push(pak(n)); const u = new Uint8Array(l.length * m); l.forEach((x, i) => u.set(x, i * m)); return u; }, groot = n => keten(n, fat, sec, maat);
  const map = groot(d.getInt32(48, true)), m = zicht(map), wortel = groot(m.getInt32(116, true)), mf = groot(d.getInt32(60, true)), mini = Array.from({ length: mf.length >> 2 }, (_, i) => zicht(mf).getInt32(i * 4, true));
  const uit = new Map(); for (let p = 0; p + 128 <= map.length; p += 128) { if (map[p + 66] !== 2) continue; const naam = new TextDecoder('utf-16le').decode(map.subarray(p, p + Math.max(0, m.getUint16(p + 64, true) - 2))), begin = m.getInt32(p + 116, true), lang = m.getUint32(p + 120, true); uit.set(naam, () => (lang < d.getUint32(56, true) ? keten(begin, mini, n => wortel.subarray(n * klein, (n + 1) * klein), klein) : groot(begin)).subarray(0, lang)); }
  return uit;
}
function xls(b) {
  const o = ole(b), f = o.get('Workbook') ?? o.get('Book'); if (!f) nee(o.has('WordDocument') ? 'Dit is een oud Word-bestand (.doc). Open het in Word en bewaar het als .docx' : 'Dit bestand kan de app niet lezen');
  const s = f(), d = zicht(s), woorden = [], bladen = [], fmt = {}, xf = [], rec = []; let oud = false;
  for (let p = 0; p + 4 <= s.length;) { const t = d.getUint16(p, true), n = d.getUint16(p + 2, true); if (!t && !n) break; rec.push([t, p + 4, n, p]); p += 4 + n; }
  if (rec.some(r => r[0] === 0x2f)) nee('Dit Excel-bestand heeft een wachtwoord. Haal dat er eerst af.');
  /** Een tekst kan over meer stukken verdeeld zijn, dan begint elk stuk weer met een letter die zegt hoe breed de tekens zijn. */
  function tekst(p, lang) { const breed = s[p] & 1; return breed ? new TextDecoder('utf-16le').decode(s.subarray(p + 1, p + 1 + lang * 2)) : LATIN.decode(s.subarray(p + 1, p + 1 + lang)); }
  const rk = v => { const n = v & 2 ? v >> 2 : (() => { const x = new DataView(new ArrayBuffer(8)); x.setInt32(4, v & ~3, true); return x.getFloat64(0, true); })(); return v & 1 ? n / 100 : n; };
  rec.forEach(([t, p, n], i) => {
    if (t === 0x22) oud = d.getUint16(p, true) === 1; if (t === 0x41e) fmt[d.getUint16(p, true)] = tekst(p + 4, d.getUint16(p + 2, true)); if (t === 0xe0) xf.push(d.getUint16(p + 2, true)); if (t === 0x85) bladen.push({ plek: d.getUint32(p, true), naam: tekst(p + 7, s[p + 6]), weg: s[p + 4] & 3 || s[p + 5] });
    if (t !== 0xfc) return; const st = [[p, p + n]]; for (let j = i + 1; rec[j]?.[0] === 0x3c; j++) st.push([rec[j][1], rec[j][1] + rec[j][2]]);
    let k = 0, q = p + 8; const verder = () => { if (q >= st[k][1] && st[k + 1]) q = st[++k][0]; }, sla = m => { while (m > 0) { verder(); const r = Math.min(m, st[k][1] - q); if (r <= 0) return; q += r; m -= r; } };
    for (let w = d.getUint32(p + 4, true); w > 0; w--) {
      verder(); if (q + 3 > st[k][1]) break; let lang = d.getUint16(q, true), vlag = s[q + 2], uit = '', na = 0; q += 3; if (vlag & 8) { na += d.getUint16(q, true) * 4; q += 2; } if (vlag & 4) { na += d.getUint32(q, true); q += 4; }
      while (lang > 0) { if (q >= st[k][1]) { if (!st[k + 1]) break; q = st[++k][0]; vlag = s[q++]; } const br = vlag & 1 ? 2 : 1, m = Math.min(lang, Math.floor((st[k][1] - q) / br)); if (m <= 0) break; uit += br === 2 ? new TextDecoder('utf-16le').decode(s.subarray(q, q + m * 2)) : LATIN.decode(s.subarray(q, q + m)); q += m * br; lang -= m; }
      sla(na); woorden.push(uit);
    }
  });
  return bladen.filter(y => !y.weg).map(blad => {
    const cellen = [], zet = (r, k, v) => { (cellen[r] ??= [])[k] = v; }, getal = (n, x) => { const f = xf[x]; return VAST(f) || (fmt[f] && isDatum(fmt[f])) ? datum(n, oud) : String(Math.round(n * 1e9) / 1e9); }; let na = null, begin = rec.findIndex(r => r[3] === blad.plek);
    for (let i = begin + 1; begin >= 0 && i < rec.length && rec[i][0] !== 0x0a; i++) {
      const [t, p, n] = rec[i], r = n >= 6 ? d.getUint16(p, true) : 0, k = n >= 6 ? d.getUint16(p + 2, true) : 0, x = n >= 6 ? d.getUint16(p + 4, true) : 0;
      if (t === 0xfd) zet(r, k, woorden[d.getUint32(p + 6, true)] ?? ''); else if (t === 0x203) zet(r, k, getal(d.getFloat64(p + 6, true), x)); else if (t === 0x27e) zet(r, k, getal(rk(d.getInt32(p + 6, true)), x)); else if (t === 0x204) zet(r, k, tekst(p + 8, d.getUint16(p + 6, true)));
      else if (t === 0xbd) for (let j = 0; j * 6 + 6 < n; j++) zet(r, k + j, getal(rk(d.getInt32(p + 6 + j * 6, true)), d.getUint16(p + 4 + j * 6, true)));
      else if (t === 6) { if (d.getUint16(p + 12, true) === 0xffff) na = s[p + 6] === 0 ? [r, k] : null; else zet(r, k, getal(d.getFloat64(p + 6, true), x)); } else if (t === 0x207 && na) { zet(...na, tekst(p + 2, d.getUint16(p, true))); na = null; }
    }
    return { naam: blad.naam, soort: 'lijst', cellen: Array.from(cellen, r => Array.from(r ?? [], v => String(v ?? '').trim())) };
  });
}

/* ---------- kaartbestanden ---------- */
const plat1 = (o, voor = '', uit = {}) => { for (const [k, v] of Object.entries(o ?? {})) { if (v == null || k === 'geometry' || k === 'bbox') continue; if (typeof v === 'object' && !Array.isArray(v)) plat1(v, voor + k + ' ', uit); else uit[voor + k] = Array.isArray(v) ? v.filter(y => typeof y !== 'object').join(', ') : typeof v === 'boolean' ? v ? 'ja' : 'nee' : String(v); } return uit; };
function vlakken(ringen) { // grenzen met de klok mee zijn een vlak, de andere een gat erin
  const opp = r => r.reduce((s, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return s + (a - x) * (b + y); }, 0), in_ = ([x, y], r) => { let i = false; for (let a = 0, b = r.length - 1; a < r.length; b = a++) if ((r[a][1] > y) !== (r[b][1] > y) && x < (r[b][0] - r[a][0]) * (y - r[a][1]) / (r[b][1] - r[a][1]) + r[a][0]) i = !i; return i; };
  const buiten = ringen.filter(r => opp(r) > 0).map(r => [r]); if (!buiten.length) return ringen.map(r => [r]); for (const r of ringen) if (opp(r) <= 0) (buiten.find(b => in_(r[0], b[0])) ?? buiten[0]).push(r); return buiten;
}
const veel = (soort, l) => l.length === 1 ? { type: soort, coordinates: l[0] } : l.length ? { type: 'Multi' + soort, coordinates: l } : null;
const eenGeo = g => !g ? null : g.type === 'GeometryCollection' ? eenGeo(g.geometries?.find(y => /Polygon/.test(y.type)) ?? g.geometries?.[0]) : g.type === 'MultiPoint' ? { type: 'Point', coordinates: g.coordinates[0] } : g.coordinates?.length ? g : null;
function esri(g) { return !g ? null : g.x != null ? { type: 'Point', coordinates: [g.x, g.y] } : g.points ? { type: 'Point', coordinates: g.points[0] } : g.paths ? veel('LineString', g.paths) : g.rings ? veel('Polygon', vlakken(g.rings)) : null; }
function json(s, naam) {
  let o; try { o = JSON.parse(s); } catch { try { o = s.trim().split(/\r?\n/).map(r => JSON.parse(r)); } catch { nee('Dit JSON-bestand is beschadigd'); } }
  const rij = f => ({ v: plat1(f.properties ?? f.attributes ?? f), g: eenGeo(f.type === 'Feature' || f.geometry?.type ? f.geometry : esri(f.geometry)) });
  if (o.type === 'Feature') return [{ naam, soort: 'kaart', rijen: [rij(o)] }]; if (Array.isArray(o.features)) return [{ naam: o.name ?? naam, soort: 'kaart', rijen: o.features.map(rij) }]; if (o.type && o.coordinates) return [{ naam, soort: 'kaart', rijen: [{ v: {}, g: eenGeo(o) }] }];
  const uit = []; (function zoek(x, n, diep) { if (Array.isArray(x)) { const l = x.filter(y => y && typeof y === 'object' && !Array.isArray(y)); if (l.length) uit.push({ naam: n, soort: 'kaart', rijen: l.map(rij) }); } else if (x && typeof x === 'object' && diep < 4) for (const [k, v] of Object.entries(x)) zoek(v, k, diep + 1); })(o, naam, 0);
  return uit;
}
/** Een geometrie zoals die in databases en GeoPackage staat. */
export function wkb(b, p0 = 0) {
  const d = zicht(b); let p = p0;
  const lees = () => {
    const le = b[p] === 1; let t = d.getUint32(p + 1, le); p += 5; let z = 0; if (t & 0x20000000) p += 4; if (t & 0x80000000) z++; if (t & 0x40000000) z++; t &= 0xffff; const h = Math.floor(t / 1000); z += h === 3 ? 2 : h ? 1 : 0; t %= 1000;
    const n = () => { const v = d.getUint32(p, le); p += 4; if (v > b.length) nee('Een vorm in dit bestand is beschadigd'); return v; }, pt = () => { const q = [d.getFloat64(p, le), d.getFloat64(p + 8, le)]; p += 16 + z * 8; return q; }, lijst = f => Array.from({ length: n() }, f);
    if (t === 1) return { type: 'Point', coordinates: pt() }; if (t === 2 || t === 8) return { type: 'LineString', coordinates: lijst(pt) }; if (t === 3) return { type: 'Polygon', coordinates: lijst(() => lijst(pt)) };
    const l = lijst(lees).filter(Boolean); if (t === 9) return { type: 'LineString', coordinates: l.flatMap(g => g.coordinates) }; if (t === 10) return { type: 'Polygon', coordinates: l.map(g => g.coordinates) };
    if (t === 4) return l[0] ?? null; if (t === 5 || t === 11) return veel('LineString', l.map(g => g.coordinates)); if (t === 6 || t === 12) return veel('Polygon', l.map(g => g.coordinates)); return eenGeo({ type: 'GeometryCollection', geometries: l });
  };
  return lees();
}
export function wkt(s) {
  const m = /^\s*(?:SRID=\d+;)?\s*(MULTI)?(POINT|LINESTRING|POLYGON)\s*(?:Z|M|ZM)?\s*(\([\s\S]*\))\s*$/i.exec(s ?? ''); if (!m) return null; const soort = { point: 'Point', linestring: 'LineString', polygon: 'Polygon' }[m[2].toLowerCase()];
  try { const c = JSON.parse(m[3].replace(/-?[\d.]+(?:e[-+]?\d+)?(?:\s+-?[\d.]+(?:e[-+]?\d+)?)+/gi, q => `[${q.trim().split(/\s+/).map(Number).slice(0, 2).join(',')}]`).replace(/\(/g, '[').replace(/\)/g, ']')); return eenGeo({ type: (m[1] ? 'Multi' : '') + soort, coordinates: soort === 'Point' && !m[1] ? c[0] : m[1] && soort === 'Point' ? c.flat(c[0]?.[0]?.length ? 1 : 0) : c }); } catch { return null; }
}
function shape(shp, dbf, cpg) {
  const d = zicht(shp), geo = [], pt = p => [d.getFloat64(p, true), d.getFloat64(p + 8, true)]; if (d.getInt32(0) !== 9994) nee('Dit shapebestand is beschadigd');
  for (let p = 100; p + 12 <= shp.length;) {
    const lang = d.getInt32(p + 4) * 2, q = p + 8, t = d.getInt32(q, true) % 10; p = q + lang; if (lang < 4) break;
    if (t === 1) geo.push({ type: 'Point', coordinates: pt(q + 4) }); else if (t === 8) geo.push({ type: 'Point', coordinates: pt(q + 40) });
    else if (t === 3 || t === 5) { const n = d.getInt32(q + 36, true), m = d.getInt32(q + 40, true), begin = Array.from({ length: n }, (_, i) => d.getInt32(q + 44 + i * 4, true)), delen = begin.map((a, i) => Array.from({ length: (begin[i + 1] ?? m) - a }, (_, j) => pt(q + 44 + n * 4 + (a + j) * 16))); geo.push(t === 3 ? veel('LineString', delen) : veel('Polygon', vlakken(delen))); } else geo.push(null);
  }
  const rijen = dbf ? dbase(dbf, cpg) : []; return Array.from({ length: Math.max(geo.length, 0) }, (_, i) => ({ v: rijen[i] ?? {}, g: geo[i] })).filter((_, i) => rijen[i] !== null);
}
function dbase(b, cpg = '') {
  const d = zicht(b), n = d.getUint32(4, true), kop = d.getUint16(8, true), lang = d.getUint16(10, true), velden = [], lees = /utf-?8|65001/i.test(cpg) ? x => new TextDecoder().decode(x) : tekstVan; let plek = 1;
  for (let p = 32; p + 32 <= kop && b[p] !== 13; p += 32) { const e = b.subarray(p, p + 11), nul = e.indexOf(0); velden.push([lees(nul < 0 ? e : e.subarray(0, nul)).trim(), String.fromCharCode(b[p + 11]), plek, b[p + 16]]); plek += b[p + 16]; }
  return Array.from({ length: n }, (_, i) => { const r = b.subarray(kop + i * lang, kop + (i + 1) * lang); if (r[0] === 0x2a || !r.length) return null; return Object.fromEntries(velden.map(([k, t, p, l]) => { const v = lees(r.subarray(p, p + l)).replace(/\0/g, '').trim(); return [k, t === 'D' && v.length === 8 ? `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6)}` : t === 'L' ? /[YTyt]/.test(v) ? 'ja' : /[NFnf]/.test(v) ? 'nee' : '' : v]; })); });
}
/** Een GeoPackage is een SQLite-database. Dit leest alleen wat nodig is: alle rijen van een tabel. */
export function sqlite(b) {
  const d = zicht(b), maat = d.getUint16(16) === 1 ? 65536 : d.getUint16(16), nuttig = maat - b[20], breed = d.getUint32(56), utf = new TextDecoder(breed === 2 ? 'utf-16le' : breed === 3 ? 'utf-16be' : 'utf-8'); let q = 0;
  const varint = () => { let v = 0; for (let i = 0; i < 9; i++) { const c = b[q++]; if (i === 8) return v * 256 + c; v = v * 128 + (c & 127); if (c < 128) return v; } return v; };
  function cel(p) {
    q = p; const lang = varint(), id = varint(), max = nuttig - 35; let l = lang; if (lang > max) { const m = Math.floor((nuttig - 12) * 32 / 255) - 23, k = m + (lang - m) % (nuttig - 4); l = k <= max ? k : m; }
    if (lang > 5e7) nee('Een veld in dit bestand is te groot'); let r = b.subarray(q, q + l); if (l < lang) { const h = new Uint8Array(lang); h.set(r); let a = l, n = d.getUint32(q + l); while (n && a < lang) { const s = (n - 1) * maat, x = b.subarray(s + 4, s + 4 + Math.min(nuttig - 4, lang - a)); h.set(x, a); a += x.length; n = d.getUint32(s); } r = h; } return [id, r];
  }
  function record(r) {
    const v = zicht(r), uit = []; let p = 0; const vi = () => { let n = 0; for (let i = 0; i < 9; i++) { const c = r[p++]; if (i === 8) return n * 256 + c; n = n * 128 + (c & 127); if (c < 128) return n; } return n; };
    const kop = vi(), t = []; while (p < kop) t.push(vi()); p = kop;
    for (const s of t) { if (s === 0) uit.push(null); else if (s <= 6) { const n = [0, 1, 2, 3, 4, 6, 8][s]; let x = v.getInt8(p); for (let i = 1; i < n; i++) x = x * 256 + r[p + i]; uit.push(x); p += n; } else if (s === 7) { uit.push(v.getFloat64(p)); p += 8; } else if (s === 8 || s === 9) uit.push(s - 8); else { const n = s - 12 - s % 2 >> 1, x = r.subarray(p, p + n); uit.push(s % 2 ? utf.decode(x) : x); p += n; } }
    return uit;
  }
  function* rijen(n, diep = 0) {
    const s = (n - 1) * maat, h = n === 1 ? s + 100 : s, t = b[h], k = d.getUint16(h + 3); if (diep > 30) return;
    if (t === 13) for (let i = 0; i < k; i++) { const [id, r] = cel(s + d.getUint16(h + 8 + i * 2)); yield [id, record(r)]; } else if (t === 5) { for (let i = 0; i < k; i++) yield* rijen(d.getUint32(s + d.getUint16(h + 12 + i * 2)), diep + 1); yield* rijen(d.getUint32(h + 8), diep + 1); }
  }
  const tabellen = new Map(); for (const [, [t, naam, , wortel, sql]] of rijen(1)) if (t === 'table' && wortel) tabellen.set(naam, { wortel, sql });
  return { namen: [...tabellen.keys()], *lees(naam) {
    const { wortel, sql } = tabellen.get(naam), in_ = sql.slice(sql.indexOf('(') + 1, sql.lastIndexOf(')')), delen = []; let diep = 0, a = '', aanhaal = ''; for (const c of in_) { if (aanhaal) { if (c === aanhaal) aanhaal = ''; } else if (c === '"' || c === '`' || c === "'") aanhaal = c; else if (c === '(') diep++; else if (c === ')') diep--; if (c === ',' && !diep && !aanhaal) { delen.push(a); a = ''; } else a += c; } delen.push(a);
    const kol = delen.map(y => y.trim()).filter(y => !/^(constraint|primary|foreign|unique|check)\b/i.test(y)).map(y => { const m = /^(?:"([^"]+)"|`([^`]+)`|\[([^\]]+)\]|(\S+))/.exec(y); return [m[1] ?? m[2] ?? m[3] ?? m[4], /integer\s+(?:not null\s+)?primary key/i.test(y)]; });
    for (const [id, r] of rijen(wortel)) yield Object.fromEntries(kol.map(([k, sleutel], i) => [k, sleutel && r[i] == null ? id : r[i] ?? null]));
  } };
}
function gpkg(b) {
  const db = sqlite(b); if (!db.namen.includes('gpkg_geometry_columns')) nee('In deze database staan geen kaartgegevens');
  const uit = []; for (const { table_name: t, column_name: g } of [...db.lees('gpkg_geometry_columns')]) {
    if (!db.namen.includes(t)) continue; const rijen = []; for (const r of db.lees(t)) { const x = r[g]; let geo = null; if (x?.length > 8 && x[0] === 0x47) try { geo = wkb(x, 8 + [0, 32, 48, 48, 64][x[3] >> 1 & 7]); } catch { /* deze ene vorm is stuk */ } delete r[g]; rijen.push({ v: plat1(Object.fromEntries(Object.entries(r).filter(([, v]) => !(v instanceof Uint8Array)))), g: geo }); if (rijen.length > 1e5) break; }
    uit.push({ naam: t, soort: 'kaart', rijen });
  }
  return uit;
}
/* kml, gpx en gml */
const getallen = s => (s.match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi) ?? []).map(Number), perTwee = (l, n = 2) => { const uit = []; for (let i = 0; i + 1 < l.length; i += n) uit.push([l[i], l[i + 1]]); return uit; };
function kml(b) {
  const lagen = new Map(), co = k => (eerste(k, 'coordinates')?.t ?? '').trim().split(/\s+/).map(p => p.split(',').map(Number).slice(0, 2)).filter(p => p.length === 2 && p.every(Number.isFinite));
  const geo = p => { const pg = [...alle(p, 'Polygon')].map(y => [...alle(y, 'LinearRing')].map(co)), ls = [...alle(p, 'LineString')].map(co), pt = eerste(p, 'Point'); return pg.length ? veel('Polygon', pg) : pt ? { type: 'Point', coordinates: co(pt)[0] } : ls.length ? veel('LineString', ls) : null; };
  (function loop(k, laag) {
    const naam = k.n === 'Folder' || k.n === 'Document' ? k.k.find(y => y.n === 'name')?.t.trim() || laag : laag;
    for (const c of k.k) if (c.n !== 'Placemark') loop(c, naam); else {
      const v = {}, kind = n => c.k.find(y => y.n === n)?.t.trim(); if (kind('name')) v.naam = kind('name'); for (const e of alle(c, 'Data')) v[e.a.name] = platte(e); for (const e of alle(c, 'SimpleData')) v[e.a.name] = e.t.trim();
      const o = kind('description'); if (o) { const r = /<t[dh]/i.test(o) ? htmlLijst('<table>' + o).flatMap(t => t.cellen).filter(y => y.length === 2 && y[0]) : []; if (r.length) for (const [a, w] of r) v[a] ??= w; else v.omschrijving ??= ont(o.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(); }
      if (!lagen.has(naam)) lagen.set(naam, []); lagen.get(naam).push({ v, g: eenGeo(geo(c)) });
    }
  })(b, ''); return [...lagen].map(([naam, rijen]) => ({ naam, soort: 'kaart', rijen }));
}
function gpx(b) {
  const pt = k => [Number(k.a.lon), Number(k.a.lat)], blad = k => Object.fromEntries(k.k.filter(c => !c.k.length && c.t.trim()).map(c => [{ name: 'naam', desc: 'omschrijving', cmt: 'opmerking', sym: 'symbool', type: 'soort', time: 'datum' }[c.n] ?? c.n, c.t.trim()]));
  const punten = [...alle(b, 'wpt')].map(k => ({ v: blad(k), g: { type: 'Point', coordinates: pt(k) } })), lijnen = [...alle(b, 'trk', 'rte')].map(k => ({ v: blad(k), g: { type: 'LineString', coordinates: [...alle(k, 'trkpt', 'rtept')].map(pt) } })).filter(r => r.g.coordinates.length > 1);
  return [{ naam: 'Punten', soort: 'kaart', rijen: punten }, { naam: 'Lijnen', soort: 'kaart', rijen: lijnen }].filter(l => l.rijen.length);
}
const VORM = ['Point', 'MultiPoint', 'LineString', 'Curve', 'MultiCurve', 'CompositeCurve', 'OrientableCurve', 'MultiLineString', 'Polygon', 'Surface', 'MultiSurface', 'MultiPolygon', 'CompositeSurface', 'PolygonPatch'];
function gmlVorm(k, dim) {
  dim = Number(k.a.srsDimension ?? dim); const co = y => { const l = []; for (const c of alle(y, 'posList', 'pos', 'coordinates')) { const n = Number(c.a.srsDimension ?? dim), g = getallen(c.n === 'coordinates' ? c.t.replace(/,/g, ' ') : c.t); l.push(...perTwee(g, c.n === 'pos' ? g.length : n || (g.length % 2 ? 3 : 2))); } return l; };
  if (/Point$/.test(k.n)) { const c = co(k); return c.length ? { type: 'Point', coordinates: c[0] } : null; }
  const pg = k.n === 'Polygon' || k.n === 'PolygonPatch' ? [k] : [...alle(k, 'Polygon', 'PolygonPatch')]; if (pg.length) return veel('Polygon', pg.map(y => [...alle(y, 'exterior', 'interior', 'outerBoundaryIs', 'innerBoundaryIs')].map(co).filter(r => r.length > 3)).filter(r => r.length));
  const ls = k.n === 'LineString' || k.n === 'Curve' ? [k] : [...alle(k, 'LineString', 'Curve')]; return veel('LineString', ls.map(co).filter(l => l.length > 1));
}
function gml(b, naam) {
  const lagen = new Map(); let leden = [...alle(b, 'member', 'featureMember', 'cityObjectMember', 'featureMembers')].flatMap(k => k.k);
  if (!leden.length) { const vorige = new Map(); (function loop(k, op) { for (const c of k.k) if (VORM.includes(c.n)) { const f = op.at(-2) ?? op.at(-1); if (f) vorige.set(f, 1); } else loop(c, [...op, c]); })(b, []); leden = [...vorige.keys()]; }
  const dim = Number(eerste(b, 'Envelope')?.a.srsDimension) || undefined;
  for (const f of leden) {
    const v = {}, vormen = []; if (f.a.id) v['gml id'] = f.a.id;
    (function loop(k, diep) { for (const c of k.k) { if (VORM.includes(c.n)) { vormen.push(c); continue; } if (c.n === 'boundedBy' || diep > 6) continue; if (c.k.length) { loop(c, diep + 1); continue; } const w = c.t.trim() || c.a.title || (c.a.href ?? '').split(/[/#]/).at(-1); if (w && !(c.a.nil === 'true')) v[c.n in v ? `${k.n} ${c.n}` : c.n] ??= w; } })(f, 0);
    const g = vormen.map(y => gmlVorm(y, dim)).filter(Boolean); if (!lagen.has(f.n)) lagen.set(f.n, []); lagen.get(f.n).push({ v, g: g.find(y => /Point/.test(y.type)) && g.length === 1 ? g[0] : g.find(y => /Polygon|Line/.test(y.type)) ?? g[0] ?? null });
  }
  if (lagen.size) return [...lagen].map(([n, rijen]) => ({ naam: n || naam, soort: 'kaart', rijen }));
  let beste = []; (function loop(k) { const per = Map.groupBy ? Map.groupBy(k.k, c => c.n) : k.k.reduce((m, c) => m.set(c.n, [...(m.get(c.n) ?? []), c]), new Map()); for (const l of per.values()) if (l.length > beste.length && l[0].k.length + Object.keys(l[0].a).length > 1) beste = l; k.k.forEach(loop); })(b); // gewone xml: het onderdeel dat het vaakst voorkomt
  return beste.length ? [{ naam: beste[0].n, soort: 'kaart', rijen: beste.map(f => { const v = { ...f.a }; (function loop(k) { for (const c of k.k) if (c.k.length) loop(c); else if (c.t.trim()) v[c.n in v ? `${k.n} ${c.n}` : c.n] ??= c.t.trim(); })(f); return { v, g: null }; }) }] : [];
}
function dxf(s) {
  const r = s.split(/\r\n|\n|\r/), uit = []; let i = 0, deel = '', nu = null, hoek = null, poly = null, vorige = null; const af = o => { if (o && !o.papier) uit.push(o); };
  for (; i + 1 < r.length; i += 2) {
    const c = Number(r[i]), w = r[i + 1].trim();
    if (c === 0) {
      if (nu && !['ATTRIB', 'VERTEX', 'SEQEND'].includes(nu.t)) { if (nu.t === 'POLYLINE') poly = nu; else af(nu); } if (nu?.t === 'VERTEX' && poly) poly.p.push(...nu.p); if (nu?.t === 'ATTRIB' && vorige && nu.tag) vorige.v[nu.tag] = nu.tekst ?? '';
      if (w === 'SEQEND' && poly) { af(poly); poly = null; } if (w === 'ENDSEC') deel = ''; nu = deel === 'ENTITIES' && w !== 'SECTION' ? { t: w, p: [], v: {}, laag: '' } : null; if (nu?.t === 'INSERT') vorige = nu; hoek = null; continue;
    }
    if (c === 2 && !nu && r[i - 1]?.trim() === 'SECTION') { deel = w; continue; } if (!nu) continue;
    if (c === 8) nu.laag = w; else if (c === 67 && w === '1') nu.papier = true; else if (c === 2) { if (nu.t === 'INSERT') nu.v.Blok = w; else if (nu.t === 'ATTRIB') nu.tag = w; } else if (c === 1) nu.tekst = w; else if (c === 70 && /POLYLINE/.test(nu.t)) nu.dicht = Number(w) & 1; else if (c === 10 || (c === 11 && nu.t === 'LINE')) hoek = Number(w); else if ((c === 20 || (c === 21 && nu.t === 'LINE')) && hoek !== null) { if (nu.t === 'LWPOLYLINE' || nu.t === 'LINE' || !nu.p.length) nu.p.push([hoek, Number(w)]); hoek = null; }
  }
  const lagen = new Map(); for (const o of uit) {
    const punt = ['INSERT', 'POINT', 'CIRCLE'].includes(o.t); if (!punt && !['LWPOLYLINE', 'POLYLINE', 'LINE'].includes(o.t) || !o.p.length) continue; if (o.t === 'POLYLINE' && o.p.length > 1) o.p.shift();
    const dicht = o.dicht && o.p.length > 2; if (!punt && o.p.length < 2) continue; const naam = o.laag || '0'; if (!lagen.has(naam)) lagen.set(naam, []); lagen.get(naam).push({ v: { Laag: naam, ...o.v }, g: punt ? { type: 'Point', coordinates: o.p[0] } : dicht ? { type: 'Polygon', coordinates: [[...o.p, o.p[0]]] } : { type: 'LineString', coordinates: o.p } });
  }
  return [...lagen].map(([naam, rijen]) => ({ naam, soort: 'tekening', rijen }));
}
/** De plek waar een foto is gemaakt staat in de foto zelf, als dat op de telefoon aan stond. */
export function exif(b) {
  let p = -1; for (let i = 0; i < b.length - 14; i++) if (b[i] === 0x45 && b[i + 1] === 0x78 && b[i + 2] === 0x69 && b[i + 3] === 0x66 && !b[i + 4] && !b[i + 5] && ((b[i + 6] === 0x49 && b[i + 7] === 0x49) || (b[i + 6] === 0x4d && b[i + 7] === 0x4d))) { p = i + 6; break; } if (p < 0) return null;
  const d = zicht(b), le = b[p] === 0x49, u2 = o => d.getUint16(o, le), u4 = o => d.getUint32(o, le); try {
    const map = o => { const uit = {}; for (let i = 0, n = u2(o); i < n; i++) { const e = o + 2 + i * 12; uit[u2(e)] = e; } return uit; }, een = map(p + u4(p + 4)), tekst = e => { const n = u4(e + 4), a = n > 4 ? p + u4(e + 8) : e + 8; return LATIN.decode(b.subarray(a, a + n)).replace(/\0.*$/, ''); };
    const sub = een[0x8769] && map(p + u4(een[0x8769] + 8)), dt = sub?.[0x9003] ? tekst(sub[0x9003]) : een[0x132] ? tekst(een[0x132]) : '', uit = { datum: /^\d{4}:\d\d:\d\d/.test(dt) ? dt.slice(0, 10).replaceAll(':', '-') : '' }; if (!een[0x8825]) return uit;
    const g = map(p + u4(een[0x8825] + 8)), graad = e => { const a = p + u4(e + 8), f = i => u4(a + i * 8) / (u4(a + i * 8 + 4) || 1); return f(0) + f(1) / 60 + f(2) / 3600; }; if (!g[2] || !g[4]) return uit;
    const lat = graad(g[2]) * (g[1] && tekst(g[1]).startsWith('S') ? -1 : 1), lng = graad(g[4]) * (g[3] && tekst(g[3]).startsWith('W') ? -1 : 1); return lat || lng ? { ...uit, lat, lng } : uit;
  } catch { return null; }
}

/* ---------- welk bestand is het? ---------- */
const KAN_NIET = { dwg: 'Een DWG-tekening kan de app niet lezen. Bewaar hem in AutoCAD als DXF, dan lukt het wel.', dgn: 'Een DGN-tekening kan de app niet lezen. Bewaar hem in MicroStation als DXF.', doc: 'Dit is een oud Word-bestand. Bewaar het in Word als .docx', rtf: 'Bewaar dit bestand in Word als .docx', mdb: 'Een Access-database kan de app niet lezen. Zet de tabel over naar Excel.', accdb: 'Een Access-database kan de app niet lezen. Zet de tabel over naar Excel.', msg: 'Bewaar de bijlage uit deze e-mail en kies die.', rar: 'Pak dit bestand eerst uit, of maak er een zip van.', '7z': 'Pak dit bestand eerst uit, of maak er een zip van.', tab: 'Een MapInfo-bestand kan de app niet lezen. Bewaar het als GeoPackage of Shapefile.', qgz: 'Dit is een QGIS-project zonder de gegevens zelf. Bewaar de laag als GeoPackage.', qgs: 'Dit is een QGIS-project zonder de gegevens zelf. Bewaar de laag als GeoPackage.', numbers: 'Bewaar dit in Numbers als Excel-bestand.', pages: 'Bewaar dit in Pages als Word-bestand.' };
const kort = n => n.split('/').at(-1), zonder = n => kort(n).replace(/\.[^.]+$/, ''), eind = n => /\.([^./]+)$/.exec(n)?.[1].toLowerCase() ?? '', begint = (b, ...c) => c.every((x, i) => b[i] === x);
async function een({ naam, data: b }, erbij) {
  const e = eind(naam), n = zonder(naam); if (!b.length) nee('Dit bestand is leeg');
  if (begint(b, 0x50, 0x4b)) {
    const z = zip(b), namen = [...z.keys()]; if (z.has('xl/workbook.xml')) return xlsx(z); if (z.has('word/document.xml')) return docx(z); if (z.has('content.xml')) return ods(z); if (KAN_NIET[e]) nee(KAN_NIET[e]); if (namen.some(y => y.endsWith('.gdbtable'))) nee('Een ArcGIS-geodatabase (.gdb) kan de app niet lezen. Bewaar de laag als GeoPackage of Shapefile.');
    if (namen.some(y => y.startsWith('xl/'))) nee('Dit is een binair Excel-bestand (.xlsb). Bewaar het als .xlsx'); const in_ = []; for (const y of namen.slice(0, 400)) in_.push({ naam: y, data: await z.get(y)() }); const r = await leesBestanden(in_); if (!r.lagen.length) nee(r.meldingen[0]?.tekst ?? 'In deze zip zit niets wat de app kan lezen'); return r.lagen;
  }
  if (begint(b, 0xd0, 0xcf, 0x11, 0xe0)) return e === 'msg' ? nee(KAN_NIET.msg) : xls(b);
  if (begint(b, 0x25, 0x50, 0x44, 0x46) || e === 'pdf') return leesPdf(b, pakUit, nee);
  if (begint(b, 0x53, 0x51, 0x4c, 0x69, 0x74, 0x65)) return gpkg(b); if (e === 'shp') return [{ naam: n, soort: 'kaart', rijen: shape(b, erbij('dbf'), erbij('cpg') && tekstVan(erbij('cpg'))) }]; if (e === 'dbf') return [{ naam: n, soort: 'kaart', rijen: dbase(b).filter(Boolean).map(v => ({ v, g: null })) }];
  if (/^(jpe?g|heic|heif|tiff?|png|webp|dng)$/.test(e) || begint(b, 0xff, 0xd8)) { const x = exif(b); if (x?.lat == null) nee('In deze foto staat geen plek. Zet op je telefoon locatie aan voor de camera, of kies bij het delen dat de locatie mee mag.'); return [{ naam: 'Foto’s', soort: 'foto', rijen: [{ v: { bestand: kort(naam), ...(x.datum && { 'datum foto': x.datum }) }, g: { type: 'Point', coordinates: [x.lng, x.lat] } }] }]; }
  if (KAN_NIET[e]) nee(KAN_NIET[e]); if (LATIN.decode(b.subarray(0, 18)).startsWith('AutoCAD Binary DXF')) nee('Dit is een binaire DXF. Bewaar hem als gewone (ASCII) DXF.');
  const s = tekstVan(b), t = s.slice(0, 3000).replace(/^\ufeff/, '').trimStart(); if (e === 'dxf' || /^0\s+SECTION/.test(t) || /^999\s/.test(t) && s.includes('ENTITIES')) return dxf(s); if (/^[[{]/.test(t)) return json(s.replace(/^\ufeff/, ''), n);
  if (/^</.test(t)) { if (/^<(!doctype html|html|table|meta|div)/i.test(t)) return htmlLijst(s); const x = xml(s), w = x.k.find(k => k.n)?.n; if (w === 'kml') return kml(x); if (w === 'gpx') return gpx(x); if (w === 'Workbook') return [...alle(x, 'Worksheet')].map(k => ({ naam: k.a.Name, soort: 'lijst', cellen: [...alle(k, 'Row')].map(r => { const rij = []; for (const c of r.k) { if (c.a.Index) while (rij.length < c.a.Index - 1) rij.push(''); rij.push(platte(c).replace(/T00:00:00(\.000)?$/, '')); } return rij; }) })); return gml(x, n); }
  if (s.includes('\0')) nee('Dit soort bestand kent de app niet. Bewaar het als Excel, CSV, GeoPackage of PDF.');
  const cellen = csv(s), vol = cellen.filter(r => r.length > 1 && r.filter(Boolean).length > 1).length; if (/^(csv|tsv)$/.test(e) || vol > cellen.length * .6 && !/^(eml|md)$/.test(e)) return [{ naam: n, soort: 'lijst', cellen }];
  return [{ naam: n, soort: 'tekst', regels: s.split(/\r?\n/).map(r => r.trim()).filter(Boolean) }];
}
const BIJ = ['dbf', 'shx', 'prj', 'cpg', 'qpj', 'qmd', 'sbn', 'sbx', 'qml', 'sld', 'lyr', 'lyrx'], STIL = /(^|\/)(\.|thumbs\.db)|\.(xsd|xsl|ini|ds_store)$|\.shp\.xml$/i;
/** Leest een stapel bestanden. Wat bij elkaar hoort, zoals de delen van een shapefile, gaat samen. */
export async function leesBestanden(l, stap = () => {}) {
  const lagen = [], meldingen = [], shp = new Set(l.filter(f => eind(f.naam) === 'shp').map(f => zonder(f.naam).toLowerCase())), foto = []; let n = 0;
  for (const f of l) {
    stap(++n, l.length, kort(f.naam)); await new Promise(r => setTimeout(r)); const e = eind(f.naam), basis = zonder(f.naam).toLowerCase(); if (STIL.test(f.naam) || (BIJ.includes(e) && (shp.has(basis) || e !== 'dbf'))) { if (l.length === 1) meldingen.push({ naam: kort(f.naam), tekst: 'Dit is een los deel van een shapefile. Kies alle delen samen (shp, dbf en prj) of de hele zip.' }); continue; }
    try {
      const uit = await een(f, s => l.find(y => zonder(y.naam).toLowerCase() === basis && eind(y.naam) === s)?.data); let iets = false;
      for (const k of uit) { if (k.soort === 'foto') { foto.push(...k.rijen); iets = true; continue; } if ((k.cellen ?? k.rijen ?? k.regels).length) { lagen.push({ bestand: kort(f.naam), ...k }); iets = true; } } if (!iets) meldingen.push({ naam: kort(f.naam), tekst: 'Hier staat niets in wat de app kan gebruiken' });
    } catch (x) { meldingen.push({ naam: kort(f.naam), tekst: x instanceof Leesfout ? x.message : 'Dit bestand is niet te lezen. Misschien is het beschadigd.', fout: x instanceof Leesfout ? undefined : x }); }
  }
  if (foto.length) lagen.push({ bestand: foto.length === 1 ? foto[0].v.bestand : `${foto.length} foto’s`, naam: 'Foto’s', soort: 'foto', rijen: foto }); return { lagen, meldingen };
}
