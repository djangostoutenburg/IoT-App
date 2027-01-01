// Begrijpt wat er in een ingelezen bestand staat: welke kolom wat is, welke soort asset het is en waar hij staat. Alleen met vaste regels, zodat je precies kunt nakijken waarom iets gekozen is.
import { beheerUit, niveauUit } from './kenmerk.js';
import { VLAK, punt } from './bgt.js';
import { TAKEN, TYPES } from './types.js';
import { samen, vormVan } from './vorm.js';
import { wkt } from './bestand.js';

const kaal = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), sleutel = s => kaal(s).replace(/[^a-z0-9]/g, ''), schoon = s => String(s ?? '').replace(/\s+/g, ' ').trim();

/* ---------- welke kolom is wat? ---------- */
/** Per gegeven de namen zoals ze voorkomen in beheerpakketten, BGT en IMBOR, inspectielijsten en eigen lijsten. De beste eerst. */
export const VELDEN = {
  soort: ['Soort asset', 'soort asset type objecttype assettype typeobject soortobject objectsoort objectcategorie categorie category hoofdgroep groep object omschrijvingobject typeplus plustype bgttype bgttypeplus functie imborobject discipline toesteltype soorttoestel toestel meubilair blok element elementtype'],
  naam: ['Naam', 'naam name objectnaam assetnaam titel title label benaming omschrijving description locatienaam speelplek'],
  nummer: ['Nummer', 'nummer nr objectnummer objectnr assetnummer assetid assetcode boomnummer boomnr mastnummer mastnr baknummer baknr kolknummer putnummer paalnummer toestelnummer bordnummer inventarisnummer registratienummer objectcode code id identificatie identificatielokaalid lokaalid volgnummer volgnr kenmerk ident'],
  merk: ['Merk of type', 'boomsoort soortnaam nederlandsenaam wetenschappelijkenaam latijnsenaam boomsoortnederlands boomsoortwetenschappelijk plantsoort beplanting beplantingssoort sortiment merk fabrikant leverancier merktype model typeaanduiding producent bordtype rvvcode mastmodel armatuurtype'],
  beheer: ['Soort beheer', 'soortbeheer beheertype beheergroep beheersoort beheervorm maairegime maaitype grastype typegras soortgras fysiekvoorkomenplus fysiekvoorkomen boomtype typeboom'],
  niveau: ['Kwaliteitsniveau', 'onderhoudsniveau crowniveau crow beeldkwaliteitsniveau ambitieniveau'],
  uitvoerder: ['Uitvoerder', 'uitvoerder aannemer uitvoerendepartij opdrachtnemer onderaannemer'],
  bestek: ['Bestek of contract', 'bestek besteknummer bestekpost bestekspostnummer contract contractnummer perceel'],
  jaar: ['Geplaatst in', 'plantjaar jaarvanaanleg jaaraanleg aanlegjaar bouwjaar plaatsingsjaar installatiejaar jaar plantdatum plaatsingsdatum datumplaatsing aanlegdatum datumaanleg installatiedatum datuminstallatie stichtingsjaar kiemjaar'],
  staat: ['Staat', 'staat conditie conditiescore onderhoudstoestand kwaliteit kwaliteitsniveau beeldkwaliteit toestand beoordeling nen2767 conditienen2767 vta vtaoordeel'],
  taak: ['Wat er moet gebeuren', 'taak werkzaamheden werkzaamheid maatregel onderhoudsmaatregel activiteit bewerking onderhoud'],
  dagen: ['Hoe vaak', 'omdedagen frequentie ledigingsfrequentie inspectiefrequentie onderhoudsfrequentie maaifrequentie interval cyclus beurten'],
  laatst: ['Laatste keer gedaan', 'laatstekeer laatste datumlaatste laatsteinspectie inspectiedatum datuminspectie laatstecontrole controledatum datumcontrole laatstelediging laatsteonderhoud datumonderhoud datumsnoei laatstesnoei uitgevoerdop'],
  notitie: ['Notitie', 'notitie opmerking opmerkingen bijzonderheden toelichting memo remark comment gebrek gebreken aantekening'],
  adres: ['Adres', 'adres volledigadres address locatie locatieomschrijving locatieaanduiding standplaats plek ligging'],
  straat: ['Straat', 'straat straatnaam openbareruimte openbareruimtenaam street naamopenbareruimte wegnaam'],
  huisnummer: ['Huisnummer', 'huisnummer huisnr hnr housenumber tegenover nabijhuisnummer thvhuisnummer'],
  postcode: ['Postcode', 'postcode pc zipcode postalcode pc6'],
  plaats: ['Plaats', 'plaats woonplaats plaatsnaam kern stad city dorp gemeente woonplaatsnaam'],
  lat: ['Breedtegraad', 'breedtegraad latitude lat breedte noorderbreedte wgslat wgs84lat gpslat ycoordinaatwgs84'],
  lng: ['Lengtegraad', 'lengtegraad longitude lng lon long oosterlengte wgslon wgs84lon gpslon xcoordinaatwgs84'],
  x: ['X (Rijksdriehoek)', 'x xcoordinaat xcoord xrd rdx xcoordinaatrd coordx coordinaatx xco easting pointx'],
  y: ['Y (Rijksdriehoek)', 'y ycoordinaat ycoord yrd rdy ycoordinaatrd coordy coordinaaty yco northing pointy'],
  plek: ['Coördinaten in één kolom', 'coordinaten coordinaat gps gpscoordinaten gpslocatie latlng latlon wkt geom geometrie geometry shape thegeom geometriewkt wktgeom rdcoordinaten'],
};
export const VELDNAAM = Object.fromEntries(Object.entries(VELDEN).map(([k, [n]]) => [k, n]));
const WOORDEN = Object.fromEntries(Object.entries(VELDEN).map(([k, [, w]]) => [k, w.split(' ')]));
const NIETS = /^(nvt|n\.v\.t\.?|onbekend|geen|null|none|nan|-+|\.+|\?+|0|<null>|<leeg>|niet ingevuld|waardeonbekend|unknown)$/i;
/** Hoe goed een kolomnaam bij een gegeven past: 0 is niet. */
function past(veld, kolom) {
  const k = sleutel(kolom); if (!k) return 0; const i = WOORDEN[veld].indexOf(k); if (i >= 0) return 100 - i;
  let beste = k.length > 5 && WOORDEN[veld].some(w => w.startsWith(k)) ? 26 : 0; for (const [j, w] of WOORDEN[veld].entries()) if (w.length > 4 && (k.startsWith(w) || k.endsWith(w))) beste = Math.max(beste, 45 - j - Math.min(15, k.length - w.length)); return Math.max(0, beste);
}
const bekend = kolom => Math.max(...Object.keys(VELDEN).map(v => past(v, kolom)));
/** Een voorstel: welk gegeven staat in welke kolom. Kijkt naar de naam en of de inhoud klopt. */
export function raadKolommen(kolommen, rijen) {
  const proef = rijen.slice(0, 400), uit = {}, op = new Set(), waarden = Object.fromEntries(kolommen.map(k => [k, proef.map(r => schoon(r.v[k])).filter(v => v && !NIETS.test(v))])), deel = (k, f) => { const l = waarden[k]; return l.length ? l.filter(f).length / l.length : 0; };
  const mag = { lat: k => deel(k, v => graad(v) !== null), lng: k => deel(k, v => graad(v) !== null), x: k => deel(k, v => getal(v) !== null), y: k => deel(k, v => getal(v) !== null), jaar: k => deel(k, v => jaarVan(v) !== null), staat: k => deel(k, v => staatVan(v) !== null), laatst: k => deel(k, v => datumVan(v) !== null), dagen: k => deel(k, v => dagenUit(v, k) !== null), taak: k => deel(k, v => taakUit(v) !== null), postcode: k => deel(k, v => /^\d{4} ?[a-z]{2}$/i.test(v)), huisnummer: k => deel(k, v => /^\d{1,5}\D{0,8}\d*$/.test(v)), plek: k => deel(k, v => plekUit(v) !== null) };
  const l = []; for (const veld of Object.keys(VELDEN)) for (const k of kolommen) { if (!waarden[k].length) continue; let s = past(veld, k); if (!s) continue; if (mag[veld]) { const m = mag[veld](k); if (m < .4) continue; s += m; } if (veld === 'soort') s += deel(k, v => soortVan(v)) * 40; l.push([s, veld, k]); }
  for (const [, veld, k] of l.sort((a, b) => b[0] - a[0])) if (!uit[veld] && !op.has(k)) { uit[veld] = k; op.add(k); }
  // Geen naam herkend? Dan zegt de inhoud genoeg.
  for (const k of kolommen) { if (op.has(k) || !waarden[k].length) continue; const zet = v => { if (!uit[v]) { uit[v] = k; op.add(k); } }; if (!uit.plek && !uit.x && !uit.lat && deel(k, v => plekUit(v) !== null) > .7) zet('plek'); else if (deel(k, v => /^\d{4} ?[A-Z]{2}$/.test(v)) > .7) zet('postcode'); else if (!uit.soort && deel(k, v => soortVan(v)) > .6) zet('soort'); else if (!uit.adres && !uit.straat && !uit.x && !uit.lat && deel(k, v => !!adresUit(v)) > .6) zet('adres'); }
  if (!uit.x && !uit.lat && !uit.plek) { const g = kolommen.filter(k => !op.has(k) && waarden[k].length), x = g.find(k => deel(k, v => { const n = getal(v); return n > 7000 && n < 300000 && n % 1 !== 0 || n > 60000 && n < 289000; }) > .9), y = g.find(k => k !== x && deel(k, v => { const n = getal(v); return n > 289000 && n < 629000; }) > .9); if (x && y) { uit.x = x; uit.y = y; } }
  if (!uit.lat !== !uit.lng) { delete uit.lat; delete uit.lng; } if (!uit.x !== !uit.y) { delete uit.x; delete uit.y; } if (uit.huisnummer && !uit.straat && !uit.postcode && !uit.adres) delete uit.huisnummer; return uit;
}
/** Maakt van losse cellen een tabel. De regel met kolomnamen staat vaak niet bovenaan. */
export function naarTabel(cellen) {
  const kop = cellen.slice(0, 30), breed = Math.max(0, ...cellen.slice(0, 300).map(r => r.length)), vol = r => r.filter(c => schoon(c)).length; let beste = -1, score = 0;
  kop.forEach((r, i) => { const c = r.map(schoon).filter(Boolean); if (c.length < Math.min(2, breed) || new Set(c).size < c.length * .7) return; const ken = c.filter(y => y.length < 45 && bekend(y) >= 25).length, tekst = c.filter(y => /[a-z]/i.test(y) && !/\d{4,}/.test(y)).length, s = ken * 3 + (tekst === c.length ? 1 : 0) + Math.min(c.length, 8) * .1 - i * .05; if ((ken > 0 || (tekst === c.length && i < 5 && kop.length > i + 1)) && s > score) { score = s; beste = i; } });
  const koppen = [], gebruikt = new Set(); for (let i = 0; i < breed; i++) { let n = (beste >= 0 && schoon(cellen[beste][i])) || `Kolom ${i + 1}`; if (gebruikt.has(n)) { let j = 2; while (gebruikt.has(`${n} ${j}`)) j++; n = `${n} ${j}`; } gebruikt.add(n); koppen.push(n); }
  const zelfde = beste >= 0 ? cellen[beste].map(schoon).join('|') : null, rijen = cellen.slice(beste + 1).filter(r => vol(r) && r.map(schoon).join('|') !== zelfde && !/^(totaal|subtotaal|aantal)\b/i.test(schoon(r.find(c => schoon(c))))).map(r => ({ v: Object.fromEntries(koppen.map((k, i) => [k, schoon(r[i])]).filter(([, v]) => v)), g: null }));
  return { rijen, kop: beste >= 0 };
}
/** Een pdf heeft geen echte tabel: de kolommen volgen uit waar de kopjes staan. Geeft alle tabellen en de losse regels. */
export function pdfTabel(paginas) {
  let kop = null, tekst = '', cellen; const tabellen = [], rest = [], los = r => r.c.flatMap(c => c.w?.length > 1 && c.w.filter(y => bekend(y.s) >= 25).length > 1 ? c.w.filter(y => y.s.trim()).map(y => ({ ...y, s: y.s.trim() })) : [c]);
  for (const p of paginas) for (const r of p) {
    const c = los(r), ken = c.filter(y => y.s.length < 40 && bekend(y.s) >= 25).length, t = c.map(y => y.s).join('|'); if (kop && t === tekst) { kop.vorig = null; continue; }
    if (c.length > 1 && ken >= 2 && ken >= c.length / (kop ? 1.5 : 3) && !c.some(y => /^\d+([.,]\d+)?$/.test(y.s))) { kop = c; tekst = t; tabellen.push(cellen = [c.map(y => y.s)]); continue; } if (!kop) { rest.push(r.c.map(y => y.s).join('  ')); continue; }
    const rij = Array(kop.length).fill(''), stuk = r.c.flatMap(y => { const uit = []; for (const w of y.w ?? [y]) { const v = uit.at(-1); if (v && !(w.x > v.x && kop.some(k => Math.abs(k.x - w.x) < 1.5))) { v.s += (w.x - v.e > r.h * .16 && !/\s$/.test(v.s) ? ' ' : '') + w.s; v.e = w.e; } else uit.push({ ...w }); } return uit; });
    for (const y of stuk) { let b = 0, s = -1e9; kop.forEach((k, i) => { const over = Math.min(y.e, k.e) - Math.max(y.x, k.x), w = Math.abs(k.x - y.x) < 1.5 ? 1e6 : y.x > k.x && y.e <= (kop[i + 1]?.x ?? 1e9) + 1 ? 5e5 : over > 0 ? 1000 + over : -Math.min(Math.abs(y.x - k.x), Math.abs(y.e - k.e), Math.abs((y.x + y.e - k.x - k.e) / 2)); if (w > s) { s = w; b = i; } }); rij[b] = schoon(`${rij[b]} ${y.s}`); }
    const vorige = cellen.at(-1); if (cellen.length > 1 && !rij[0] && vorige[0] && kop.vorig - r.y > 0 && kop.vorig - r.y < r.h * 1.5 && rij.filter(Boolean).length < Math.max(2, kop.length / 2)) rij.forEach((y, i) => { if (y) vorige[i] = schoon(`${vorige[i]} ${y}`); }); else cellen.push(rij); kop.vorig = r.y;
  }
  return { tabellen: tabellen.filter(t => t.length > 1), rest };
}

/* ---------- losse waarden ---------- */
/** 1.234,56 en 1234.56 en 1,234.56 zijn allemaal hetzelfde getal. */
export function getal(v) { let s = String(v ?? '').replace(/\s|m$/g, ''); if (!/^[-+]?[\d.,]+(e[-+]?\d+)?$/i.test(s)) return null; const p = s.lastIndexOf('.'), k = s.lastIndexOf(','); if (p >= 0 && k >= 0) s = k > p ? s.replaceAll('.', '').replace(',', '.') : s.replaceAll(',', ''); else if (k >= 0) s = s.split(',').length > 2 ? s.replaceAll(',', '') : s.replace(',', '.'); else if (s.split('.').length > 2) s = s.replaceAll('.', ''); const n = Number(s); return Number.isFinite(n) ? n : null; }
function graad(v) { const s = String(v ?? '').trim(), n = getal(s.replace(/°?\s*[NOE]$/i, '')); if (n !== null) return Math.abs(n) <= 180 ? n : null; const m = /^([NOEZW])?\s*(\d{1,3})\s*[°d:\s]\s*(\d{1,2}(?:[.,]\d+)?)\s*['’′:\s]?\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*(?:"|”|″|'')?)?\s*([NOEZSW])?$/i.exec(s); return m ? Number(m[2]) + Number(m[3].replace(',', '.')) / 60 + Number((m[4] ?? '0').replace(',', '.')) / 3600 : null; }
export function jaarVan(v, nu = new Date()) { const s = String(v ?? ''), m = /(?:^|\D)(1[5-9]\d\d|20\d\d)(?:\D|$)/.exec(s) ?? /^(1[89]\d\d|20\d\d)(?:0[1-9]|1[0-2])\d\d$/.exec(s), j = m && Number(m[1]); return j && j <= nu.getFullYear() + 1 ? j : null; }
export function datumVan(v, nu = Date.now()) { const s = String(v ?? '').trim(); let m = /^(\d{4})[-/.]?(\d\d)[-/.]?(\d\d)(?:\D|$)/.exec(s), d; if (m) d = [m[1], m[2], m[3]]; else if ((m = /^(\d{1,2})[-/. ](\d{1,2}|[a-z]{3,9})\.?[-/. ](\d{4}|\d\d)(?:\D|$)/i.exec(s))) { const mnd = /\D/.test(m[2]) ? ['jan', 'feb', 'maa', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'].indexOf(kaal(m[2]).slice(0, 3).replace('mrt', 'maa').replace('mar', 'maa').replace('may', 'mei').replace('oct', 'okt')) + 1 : m[2]; d = [m[3].length === 2 ? 2000 + Number(m[3]) : m[3], mnd, m[1]]; } else return null; const [j, mn, dg] = d.map(Number), t = Date.UTC(j, mn - 1, dg, 11); return mn >= 1 && mn <= 12 && dg >= 1 && dg <= 31 && j > 1900 && t <= nu + 864e5 ? Math.min(t, nu) : null; }
export function staatVan(v) { const s = kaal(v).trim(); if (/^(conditie(score)? ?)?[1-6]([.,]0)?( ?[-:].*)?$/.test(s)) { const n = Number(/[1-6]/.exec(s)[0]); return n < 3 ? 'goed' : n < 5 ? 'matig' : 'slecht'; } if (/^a\+*$/.test(s)) return 'goed'; if (s === 'b') return 'matig'; if (s === 'c' || s === 'd') return 'slecht'; if (/onvoldoende|slecht|zeer matig|afgekeurd|kapot|defect|dood|stervend|ernstig/.test(s)) return 'slecht'; if (/matig|redelijk|verminderd|attentie|aandacht/.test(s)) return 'matig'; return /goed|voldoende|nieuw|uitstekend|normaal|in orde|\bok\b/.test(s) ? 'goed' : null; }
export function taakUit(v) { const s = kaal(v); for (const [k, r] of [['maaien', /maai/], ['snoeien', /snoei|knott|scher|opkron/], ['legen', /leeg|legen|ledig|lediging/], ['water', /water|bewater|begiet/], ['schoon', /schoon|reinig|zuig|poets|vegen/], ['vullen', /vullen/], ['controle', /controle|inspect|keuring|schouw|vta/], ['onderhoud', /onderhoud|schoffel|wied/]]) if (r.test(s)) return k; return Object.keys(TAKEN).includes(s) ? s : null; }
export function dagenUit(v, kolom = '') {
  const s = kaal(v).trim(), W = { dag: 1, week: 7, maand: 30, kwartaal: 91, jaar: 365 }, mooi = n => n >= 1 && n <= 3650 ? Math.round(n) === 183 ? 182 : Math.max(1, Math.round(n)) : null; let m;
  if (/^(dagelijks|elke dag)$/.test(s)) return 1; if (/^(wekelijks|elke week)$/.test(s)) return 7; if (/^(twee|2)-?wekelijks$/.test(s)) return 14; if (/^(maandelijks|elke maand)$/.test(s)) return 30; if (/kwartaal/.test(s) && !/\d/.test(s)) return 91; if (/half ?jaar/.test(s)) return 182; if (/^(jaarlijks|elk jaar)$/.test(s)) return 365;
  if ((m = /(\d+)\s*(?:x|keer|maal|beurten?)?\s*(?:per|\/|p\.?)\s*(\d+)?\s*(dag|week|weken|maand|kwartaal|jaar|jr)/.exec(s))) return mooi(W[{ weken: 'week', jr: 'jaar' }[m[3]] ?? m[3]] * Number(m[2] ?? 1) / Number(m[1])); if ((m = /(?:elke|om de|iedere|eens per)?\s*(\d+)\s*(dag|week|weken|maand|jaar)/.exec(s))) return mooi(Number(m[1]) * W[m[2] === 'weken' ? 'week' : m[2]]);
  const n = getal(s), k = kaal(kolom); return n > 0 ? /dagen/.test(k) ? mooi(n) : /weken/.test(k) ? mooi(n * 7) : /maanden/.test(k) ? mooi(n * 30) : /per jaar|\/ ?jaar|beurten/.test(k) ? mooi(365 / n) : null : null;
}

/* ---------- waar staat het? ---------- */
/** Rijksdriehoek naar lengte- en breedtegraad (benadering van Schreutelkamp en Strang van Hees, ruim binnen een meter). */
export function rd(x, y) {
  const p = (x - 155000) * 1e-5, q = (y - 463000) * 1e-5, p2 = p * p, q2 = q * q;
  const lat = 3235.65389 * q - 32.58297 * p2 - .2475 * q2 - .84978 * p2 * q - .0655 * q2 * q - .01709 * p2 * q2 - .00738 * p + .0053 * p2 * p2 - .00039 * p2 * q2 * q + .00033 * p2 * p2 * q - .00012 * p * q;
  const lng = 5260.52916 * p + 105.94684 * p * q + 2.45656 * p * q2 - .81885 * p2 * p + .05594 * p * q2 * q - .05607 * p2 * p * q + .01199 * q - .00256 * p2 * p * q2 + .00128 * p * q2 * q2 + .00022 * q2 - .00022 * p2 + .00026 * p2 * p2 * p;
  return [5.38720621 + lng / 3600, 52.1551744 + lat / 3600];
}
const NL = (lng, lat) => lat > 50.6 && lat < 53.8 && lng > 3.1 && lng < 7.4;
/** Twee getallen worden een plek [lengte, breedte]. Welk stelsel het is volgt uit de grootte: in Nederland lijken ze nooit op elkaar. */
export function plekVan(a, b) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null; if (NL(a, b)) return [a, b]; if (NL(b, a)) return [b, a];
  for (const m of [1, 1000]) for (const [x, y] of [[a / m, b / m], [b / m, a / m]]) if (x > 7000 && x < 300000 && y > 289000 && y < 629000) { const p = rd(x, y); return NL(...p) ? p : null; } // ook tekeningen in millimeters
  for (const [x, y] of [[a, b], [b, a]]) if (x > 345000 && x < 825000 && y > 6550000 && y < 7130000) { const p = [x / 111319.49079, Math.atan(Math.sinh(y / 6378137)) * 180 / Math.PI]; return NL(...p) ? p : null; } return null; // webkaarten
}
/** Een plek uit één stuk tekst: 52.1, 5.2 of 155000 463000 of POINT(…). */
export function plekUit(s) {
  s = String(s ?? '').trim(); if (/^(SRID|MULTI|POINT|LINESTRING|POLYGON)/i.test(s)) return geoVan(wkt(s)); const u = /[?&@/](?:q=|ll=|query=)?(5\d\.\d{3,}),\s*(\d\.\d{3,})/.exec(s); if (u) { const p = plekVan(Number(u[1]), Number(u[2])); return p && { type: 'Point', coordinates: p }; }
  const n = (/,\s|;|\s/.test(s) ? s.split(/[;\s]+|,\s+/) : s.split(',').length === 4 ? s.replace(/^([^,]*,[^,]*),/, '$1;').split(';') : s.split(',')).map(y => getal(y.replace(/^[xy]?[:=]|[,;]$/gi, ''))).filter(y => y !== null); if (n.length !== 2 && n.length !== 3) return null; const p = plekVan(n[0], n[1]); return p && { type: 'Point', coordinates: p };
}
/** Een vorm uit een kaartbestand, omgerekend. Geeft null als hij niet in Nederland ligt. */
export function geoVan(g) { if (!g) return null; let mis = false; const om = c => typeof c[0] === 'number' ? plekVan(c[0], c[1]) ?? ((mis = true), [0, 0]) : c.map(om); if (!Array.isArray(g.coordinates) || !g.coordinates.length) return null; const coordinates = om(g.coordinates); return mis ? null : { type: g.type, coordinates }; }
const WEG = '(?:straat|laan|weg|plein|pad|hof|dijk|kade|singel|gracht|park|plantsoen|steeg|dreef|markt|baan|ring|oord|veld|erf|brink|wal|haven|akker|hoek|kamp|drift|allee|boulevard|passage|dam|sluis|burg|bos|berg|gaarde|donk|meent|warande|oever|zoom|waard|str\\.)';
const ADRES = new RegExp(`\\b((?:[A-Z\\d][\\w.'’\\-]*\\s+(?:(?:van|de|der|den|het|ten|ter|op|aan|in|'?t)\\s+){0,3}){0,4}[A-Z][\\w.'’\\-]*?${WEG}|(?:Laan|Plein|Weg|Kade|Hof|Park|Dijk|Markt|Brink) (?:(?:van|der|de|den|het|'t) ){0,3}[A-Z][\\w'’\\-]+)(?:\\s+(\\d{1,5}(?:\\s?[a-zA-Z]\\b|-\\d+)?))?(?![\\w])`), PC = /\b([1-9]\d{3})\s?([A-Z]{2})\b(?:[ ,]+([A-Z][A-Za-z'’\- ]{2,30}))?/;
const PLAATS = /^\s*(?:[,(]\s*|(?:te|in)\s+)([A-Z][\w'’-]+(?:\s(?:aan den|aan de|a\/d|den|de|[A-Z][\w'’-]+)){0,3})/;
/** Vindt een adres in een zin. Staat de soort ervoor (Bank Dorpsstraat 4), dan hoort die er niet bij. */
export function adresUit(s) {
  s = schoon(s); let a = ADRES.exec(s); const p = PC.exec(s); if (!a && !p) return null; for (let w; a && (w = /^(\S+)\s+(?=[A-Z])/.exec(a[1])) && soortVan(w[1]);) { const v = ADRES.exec(s.slice(a.index + w[0].length)); if (!v) break; v.index += a.index + w[0].length; a = v; }
  const na = a && !p?.[3] && PLAATS.exec(s.slice(a.index + a[0].length)), pc = p && `${p[1]}${p[2]}${p[3] ? ' ' + p[3].trim() : ''}`; return [a && `${a[1]}${a[2] ? ' ' + a[2] : ''}`, pc, na && !PC.test(na[1]) && na[1]].filter(Boolean).join(', ');
}

/* ---------- welke soort is het? ---------- */
const LATIJN = 'quercus tilia acer platanus fraxinus betula fagus ulmus populus salix alnus carpinus prunus malus pyrus crataegus robinia aesculus castanea gleditsia liquidambar sorbus pinus picea ginkgo corylus juglans magnolia amelanchier metasequoia larix abies cedrus catalpa styphnolobium sophora zelkova celtis ostrya liriodendron paulownia parrotia koelreuteria morus ailanthus taxodium pterocarya nothofagus davidia cercidiphyllum'.split(' ').join('|');
const BOOMNAAM = '(?:zomer|winter|moeras|amerikaanse? |steen|hollandse? |zilver|kronkel|knot|schiet|trek|zwarte |witte |gewone |noorse |veld|rode |bolle?|krim|tamme |paarden|ruwe |zachte |sier|dak|lei|vleugel|gladde |lijster|meel|haag|honing|treur)?(?:eik|linde|esdoorn|plataan|es|berk|beuk|iep|olm|populier|abeel|ratelpopulier|wilg|els|kastanje|kers|sierkers|sierappel|sierpeer|meidoorn|acacia|walnoot|noot|bes|amberboom|tulpenboom|trompetboom|den|spar|lariks|watercipres|hazelaar|notenboom|appel|peer|pruim|es)';
/** Van precies naar algemeen: de eerste die past telt. */
const SOORTEN = [
  ['aed', /\baed\b|defibrillator/], ['brandkraan', /brandkra|hydrant|bluswater|brandput/], ['laadpaal', /laadpa|laadpunt|laadstation|laadzuil|\bev lader/], ['verkeerslicht', /verkeerslicht|\bvri\b|stoplicht|seinpaal/],
  ['hond', /hond\w*[ -]?(poep|toilet|uitwerp|afval|bak)|hondenbak|poepbak|dog(gy)? ?(bag|station)/], ['strooi', /strooi|zoutbak|zoutkist/], ['zandbak', /zandbak|zandspeel/], ['bloembak', /bloem(en)?bak|plant(en)?bak|hanging ?basket|bloempiramide|bloemenmand/],
  ['container', /ondergronds|verzamelcontainer|\borac\b|wijkcontainer|glasbak|(glas|papier|textiel|rest(afval)?|pmd|gft|kunststof)[ -]?container|milieupark|perscontainer/], ['bin', /prullen?(bak|mand)|prulbak|afval(bak|emmer|korf|container)|vuilnis(bak|emmer)|papier(bak|mand)|vuilbak|blikvanger|zwerfvuil|\bbak(ken)?\b/],
  ['picknick', /picknick|picnic|piknik/], ['sport', /fitness|sport(toestel|apparaat)|calisthenics|tafeltennis|pingpong|(voetbal|voet)?doel(en|tje|tjes)?\b|basket(bal)?(paal|bord|ring)?\b|work ?out|beweegtoestel/], ['veld', /sportveld|voetbal(veld|kooi)|trapveld|kunstgras|speelveld|panna|skate(baan|park)|jeu de boules|tennisbaan|\bhockey/],
  ['speeltoestel', /speel|schommel|wip(kip|wap|toestel)?\b|glijbaan|klim(rek|toestel|net|wand|combi)?|duikel|draaimolen|veer(element|wip|toestel)|kabelbaan|carr?ousel|trampoline|valdemp|evenwicht(s)?(balk)?/], ['toilet', /toilet|urinoir|\bwc\b/], ['fontein', /drinkwater|water ?tap|fontein|water ?punt|tappunt/],
  ['fiets', /fiets\w*(rek|beugel|klem|parkeer|nietje|standaard|stalling)|fietsenrek|aanleunbeugel|\bnietjes?\b/], ['abri', /\babri|bushalte|tramhalte|\bhalte|haltepaal/], ['brug', /\bbrug|bruggen|viaduct|tunnel|duiker|vlonder|steiger|civiel|kunstwerkdeel|overbrugging/],
  ['info', /info(rmatie)?[ -]?(bord|zuil|paneel)|\bmupi|plattegrond|aankondiging|reclame|aanplak|vitrine/], ['verkeersbord', /verkeersbord|bebording|\bborden?\b|\w+bord(en)?\b|straatna(a)?m|\brvv\b|wegwijzer|komgrens|verkeersteken|^[a-l]\d{1,2}[a-z]{0,2}(-\w+)?$/],
  ['licht', /licht(mast|punt|paal|bron|armatuur)?\b|verlicht|lantaarn|armatuur|\bovl\b|(licht|aluminium|stalen)[ -]?mast|\bmast(en)?\b|\bled\b/], ['kunst', /kunst(werk|object)|sculptuur|stand ?beeld|\bbeeld(en)?\b|monument|gedenk/],
  ['tree', new RegExp(`(^|[^a-z])(${LATIJN})([^a-z]|$)|\\bbo(om|men)(?!spiegel|rooster|bank|korf)|\\btrees?\\b|\\w+(boom|bomen)\\b|(^|[^a-z])${BOOMNAAM}([^a-z]|$)|solitair`)], ['haag', /\bha(ag|gen)|\bheg(gen)?\b|\w+haag\b|blokhaag/], ['gras', /gras|gazon|\bberm|ruigte|maaivak|\bhooiland|kruidenrijk/],
  ['plantvak', /plantvak|beplant|heester|struik|struweel|vaste ?plant|bosplantsoen|plantsoen|\bborder|bodembedek|\brozen|sierplant|groenvak|groenvoorziening|geveltuin|boomspiegel|\bbos\b/], ['hek', /\bhek|\w+hek(ken)?\b|leuning|afraster|vangrail|geleiderail|slagboom|schutting/],
  ['paal', /\bpa(al|len|altje|altjes)\b|\w+pa(al|len)\b|poller|diamantkop|bolder|biggenrug|varkensrug|schrikhek/], ['bank', /\w*bank(en|je|jes)?\b|\bbench|zit(element|object|rand|meubel)|\bstoel/], ['put', /kolk|\bput(ten)?\b|\w+put(ten)?\b|riool|lijngoot|molgoot/], ['vijver', /vijver|sloot|watergang|waterdeel|\bwadi|greppel|\bpoel|waterpartij|oppervlaktewater/],
  ['pad', /stoep|trottoir|voetpad|fietspad|voetgang|verhard|bestrating|rijbaan|wegdeel|asfalt|klinker|tegel|parkeervak|inrit|\bpad(en)?\b|elementen ?verharding/], ['climate', /temperatuur|thermometer/], ['air', /luchtkwaliteit|fijnstof/],
];
const PRECIES = new Map(Object.entries(TYPES).filter(([, t]) => t.groep).flatMap(([k, t]) => [t.label, t.plural].map(n => [kaal(n), k])));
const bewaard = new Map();
/** Welke soort asset hoort bij deze woorden? null als het niet duidelijk is. */
export function soortVan(s) {
  const k = kaal(schoon(s)).replaceAll('_', ' ').slice(0, 200); if (!k) return null; if (bewaard.has(k)) return bewaard.get(k); let t = PRECIES.get(k) ?? SOORTEN.find(([, r]) => r.test(k))?.[0] ?? null; if (t && !TYPES[t]?.groep) t = null; if (bewaard.size > 5e4) bewaard.clear(); bewaard.set(k, t); return t;
}
const BOOMLIJST = /boomsoort|boomnummer|boomnr|stamdiameter|kroondiameter|kroonvolume|boomhoogte|plantjaar|vta|takvrij/;

/* ---------- alles bij elkaar ---------- */
/** Een laag uit een bestand wordt een tabel met kolommen en een voorstel. In een pdf kunnen meer tabellen staan. */
export function bereid(laag) {
  if (laag.paginas) { const { tabellen, rest } = pdfTabel(laag.paginas), l = tabellen.map((cellen, i) => ({ ...laag, paginas: undefined, soort: 'lijst', naam: tabellen.length > 1 ? `Tabel ${i + 1}` : laag.naam, cellen })); return (l.length ? [...l, { ...laag, paginas: undefined, naam: 'Tekst', soort: 'tekst', regels: rest }] : [{ ...laag, paginas: undefined, soort: 'tekst' }]).flatMap(bereid); }
  let { rijen } = laag;
  if (laag.cellen) rijen = naarTabel(laag.cellen).rijen;
  if (!rijen) rijen = uitTekst(laag.regels);
  if (!rijen.length) return []; const kolommen = [], zien = new Set(); for (const r of rijen) for (const k of Object.keys(r.v)) if (!zien.has(k)) { zien.add(k); kolommen.push(k); }
  return [{ bestand: laag.bestand, naam: laag.naam, soort: laag.soort, rijen, kolommen, veld: raadKolommen(kolommen, rijen) }];
}
/** Uit een gewone tekst, zoals een brief of werkbon: elke regel met een plek erin wordt een asset. */
export function uitTekst(regels) {
  const uit = []; let kop = ''; for (const r of regels ?? []) {
    const s = schoon(r), c = /(?:^|[^\d.,])(\d{4,6}(?:[.,]\d+)?|5\d[.,]\d{3,}|\d[.,]\d{3,})\s*[°NO]?\s*[,;/ ]\s*(?:y\s*[:=]?\s*)?(\d{6}(?:[.,]\d+)?|5\d[.,]\d{3,}|\d[.,]\d{3,})(?!\d)/i.exec(s), p = c && plekVan(getal(c[1]), getal(c[2])), a = adresUit(s);
    if (!p && !a) { if (s.length < 80 && soortVan(s)) kop = s; continue; } const soort = soortVan(s.replace(a?.split(',')[0] ?? '', '')) ? s : kop, m = /\b(?:nr\.?|nummer|code)\s*:?\s*([A-Z0-9][\w-]{1,20})/i.exec(s.replace(a?.split(',')[0] ?? '', ''));
    uit.push({ v: { ...(soort && { Soort: TYPES[soortVan(soort)].label }), ...(a && { Adres: a }), ...(m && { Nummer: m[1] }), Opmerking: s.slice(0, 480) }, g: p ? { type: 'Point', coordinates: p } : null });
  }
  return uit;
}
/** Alleen bij deze soorten zegt de omtrek iets. Een boom of bak blijft een punt. */
const METVORM = [...VLAK, 'veld', 'zandbak', 'pad', 'speeltoestel', 'overig'];
const TECHNISCH = /^(fid|ogc_?fid|gml.?id|objectid(_\d+)?|globalid|guid|uuid|shape[_ .]?(length|leng|area|len)?|st_(area|length).*|created_.*|last_edited.*|creator|editor|namespace|versie|lv-?publicatiedatum|tijdstip.*|eind_?registratie|relatieve_?hoogteligging|inonderzoek|bronhouder|bestand|handle)$/i;
/** Welke groepen zitten erin, en welke soort hoort daarbij? Wat de app niet herkent, kiest de gebruiker zelf. */
export function groepen(l) {
  const k = l.veld.soort, boom = l.kolommen.some(c => BOOMLIJST.test(sleutel(c))), algemeen = soortVan(l.naam) ?? soortVan(l.bestand.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ')) ?? (boom ? 'tree' : null), uit = new Map();
  l.rijen.forEach((r, i) => {
    const w = schoon(k && r.v[k]), eigen = !NIETS.test(w) && soortVan(w), merk = l.veld.merk && soortVan(r.v[l.veld.merk]) === 'tree' ? 'tree' : null, naam = !eigen && l.veld.naam ? soortVan(r.v[l.veld.naam]) : null; let t = boom && (!eigen || eigen === 'tree' || eigen === 'haag' && LATIJNS(w)) ? 'tree' : eigen || merk || (w && !NIETS.test(w) && k && l.soort !== 'kaart' ? naam : naam ?? algemeen);
    if (!t && algemeen && !(w && l.soort === 'tekening')) t = algemeen; const sl = t ? `+${t}` : `-${w || l.naam}`; if (!uit.has(sl)) uit.set(sl, { sleutel: sl, type: t, naam: t ? TYPES[t].label : w || l.naam, n: 0, zoals: new Set() }); const g = uit.get(sl); g.n++; if (w && g.zoals.size < 4) g.zoals.add(w); r.groep = sl;
  });
  return [...uit.values()].sort((a, b) => b.n - a.n);
}
const LATIJNS = s => new RegExp(`(^|[^a-z])(${LATIJN})`).test(kaal(s));
/** Maakt van elke rij een asset. keuze: { groep: soort of '' voor overslaan }, plaats: als er geen plaats in de lijst staat. */
export function assets(l, keuze, { plaats = '', rest = true, nu = Date.now() } = {}) {
  const v = l.veld, tel = {}, gebruikt = new Set(Object.values(v)), over = rest ? l.kolommen.filter(k => !gebruikt.has(k) && !TECHNISCH.test(k.trim()) && !(l.soort === 'tekening' && /^(Laag|Blok)$/.test(k))) : [], uit = [];
  l.rijen.forEach((r, i) => {
    const type = keuze[r.groep]; if (!type) return; const w = k => { const s = v[k] ? schoon(r.v[v[k]]) : ''; return NIETS.test(s) && k !== 'nummer' ? '' : s; }, t = TYPES[type], config = { sinds: nu };
    let g = r.g ? geoVan(r.g) : null; if (!g && v.plek) g = plekUit(w('plek')); for (const [a, b] of [['lng', 'lat'], ['x', 'y']]) if (!g && v[a]) { const p = plekVan(a === 'lng' ? graad(w(a)) ?? NaN : getal(w(a)) ?? NaN, a === 'lng' ? graad(w(b)) ?? NaN : getal(w(b)) ?? NaN); if (p) g = { type: 'Point', coordinates: p }; }
    const huis = w('huisnummer').replace(/^0+/, ''), straat = w('straat'), adres = straat ? `${straat} ${huis}`.trim() : w('adres') || (huis && w('postcode') ? huis : ''), waar = w('plaats').replace(/^gemeente /i, ''), pc = /^\d{4} ?[a-z]{2}$/i.test(w('postcode')) ? w('postcode').replace(' ', '').toUpperCase() : '', heeftPlaats = !!pc || !!waar || PC.test(adres) || /,\s*[A-Z][a-z]/.test(adres), vraag = !g && (adres || pc) ? [adres, pc, waar || (heeftPlaats ? '' : plaats)].filter(Boolean).join(', ') : null;
    const s = w('soort'), nr = w('nummer'), merk = w('merk') || (s && l.soort !== 'tekening' && kaal(s) !== kaal(t.label) && kaal(s) !== kaal(t.plural) && !PRECIES.has(kaal(s)) ? s.replaceAll('_', ' ') : ''); if (nr) config.nummer = nr.slice(0, 60); if (merk) config.merk = merk.slice(0, 80);
    const jaar = jaarVan(w('jaar'), new Date(nu)), staat = staatVan(w('staat')), taak = taakUit(w('taak')), dagen = dagenUit(w('dagen'), v.dagen), laatst = datumVan(w('laatst'), nu); if (jaar) config.jaar = jaar; if (staat) config.staat = staat; const beheer = beheerUit(type, w('beheer')) ?? beheerUit(type, w('soort')), niveau = niveauUit(w('niveau')) ?? niveauUit(w('staat')); if (beheer) config.beheer = beheer; if (niveau) config.niveau = niveau; for (const k of ['uitvoerder', 'bestek']) if (w(k)) config[k] = w(k).slice(0, 80); if (t.taak && taak) config.taak = taak; if (t.taak && dagen) config.dagen = dagen; if (t.taak && laatst) config.laatst = laatst;
    const extra = over.map(k => [k, schoon(r.v[k])]).filter(([, y]) => y && !NIETS.test(y) && y.length < 200).map(([k, y]) => `${k}: ${y}`); let notitie = w('notitie'); for (const e of extra) { const n = notitie ? `${notitie}\n${e}` : e; if (n.length > 490) break; notitie = n; } if (notitie) config.notitie = notitie.slice(0, 490);
    if (g && g.type !== 'Point' && METVORM.includes(type)) { const delen = g.type.startsWith('Multi') ? g.coordinates.map(c => ({ type: g.type.slice(5), coordinates: c })) : [g], vorm = delen.length > 1 ? samen(delen.map(d => ({ vorm: vormVan(d) })).filter(d => d.vorm)) : vormVan(delen[0]); if (vorm) config.vorm = vorm; }
    const [lng, lat] = g ? punt(g.type.startsWith('Multi') ? { type: g.type.slice(5), coordinates: g.coordinates[0] } : g) : []; tel[type] = (tel[type] ?? 0) + 1;
    const eigen = w('naam'), kortAdres = (straat || w('adres').split(',')[0]) && `${straat || w('adres').split(',')[0]} ${straat ? huis : ''}`.trim(), name = (eigen && eigen.length <= 80 ? /^[\d\W]+$/.test(eigen) ? `${t.label} ${eigen}` : eigen : nr && nr.length <= 24 ? `${t.label} ${nr}` : kortAdres && kortAdres.length < 60 ? `${t.label} ${kortAdres}` : '').slice(0, 120);
    uit.push({ rij: i, type, name, lat, lng, config, vraag, bron: g ? 'kaart' : null });
  });
  return uit;
}
/** Geeft wat nog geen naam heeft een nummer, verder tellend vanaf wat er al is. */
export function namen(l, bestaand) { const hoog = {}; return l.map(a => { if (a.name) return a; const t = TYPES[a.type].label; hoog[a.type] ??= Math.max(0, ...bestaand.filter(d => d.type === a.type && d.name.startsWith(t + ' ')).map(d => Number(d.name.slice(t.length + 1))).filter(Number.isInteger)); return { ...a, name: `${t} ${++hoog[a.type]}` }; }); }
/** Zoekt op wat er al in de app staat, of dubbel in het bestand: zelfde soort en nummer, of zelfde soort op dezelfde plek. */
export function dubbel(l, bestaand) {
  const nrs = new Set(), vak = new Map(), k = (t, a, b) => `${t}/${a}/${b}`, M = 4e4, zet = (t, la, ln, nr) => { if (nr) nrs.add(`${t}/${kaal(nr)}`); if (la == null) return; const a = Math.floor(la * M), b = Math.floor(ln * M), s = k(t, a, b); if (!vak.has(s)) vak.set(s, []); vak.get(s).push([la, ln, nr]); };
  for (const d of bestaand) zet(d.type, d.lat, d.lng, d.config?.nummer); const er = new Set(), opNaam = new Map(); for (const d of bestaand) { const s = `${d.type}/${kaal(d.name)}`; opNaam.set(s, [...(opNaam.get(s) ?? []), d]); }
  for (const a of l) {
    const nr = a.config.nummer; let zelfde = !!nr && nrs.has(`${a.type}/${kaal(nr)}`); if (!zelfde && a.lat != null && a.bron !== 'adres') { const x = Math.floor(a.lat * M), y = Math.floor(a.lng * M); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const [la, ln, n] of vak.get(k(a.type, x + i, y + j)) ?? []) if (Math.hypot((la - a.lat) * 111e3, (ln - a.lng) * 68e3) < 1 && !(n && nr && kaal(n) !== kaal(nr))) zelfde = true; }
    // Op adres geplaatst: dezelfde naam in dezelfde straat. Twee banken op één adres blijven er twee.
    if (!zelfde && !nr && a.bron === 'adres' && a.name) { const s = opNaam.get(`${a.type}/${kaal(a.name)}`), i = s?.findIndex(d => Math.hypot((d.lat - a.lat) * 111e3, (d.lng - a.lng) * 68e3) < 40) ?? -1; if (i >= 0) { s.splice(i, 1); zelfde = true; } }
    if (zelfde) er.add(a); else zet(a.type, a.lat, a.lng, nr);
  }
  return er;
}
/** Staan er meer op hetzelfde adres, dan komen ze in een kringetje van een paar meter, zodat je ze los kunt aantikken. */
export function spreid(l) { const op = new Map(); for (const a of l) { if (a.bron !== 'adres') continue; const s = `${a.lat.toFixed(6)},${a.lng.toFixed(6)}`, n = op.get(s) ?? 0; op.set(s, n + 1); if (n) { const h = n * 2.4, r = 2.5 + Math.sqrt(n) * 1.4; a.lat += Math.cos(h) * r / 111e3; a.lng += Math.sin(h) * r / 68e3; } } return l; }
/** Het antwoord van de adressendienst telt alleen als straat en plaats kloppen. Zo komt een tikfout niet in een andere stad terecht. */
export function adresKlopt(vraag, d) {
  if (!d || !['adres', 'weg', 'postcode'].includes(d.type)) return null; const w = kaal(`${d.weergavenaam} ${d.gemeentenaam ?? ''}`).replace(/[^a-z0-9]+/g, ' '), v = vraag.split(',').map(schoon), pc = PC.exec(vraag), straat = PC.test(v[0]) || /^\d/.test(v[0]) ? '' : kaal(v[0]).replace(/\s+\d.*$/, '').replace(/[^a-z0-9]+/g, ' ').replace(/\b(dr|prof|mr|ds|burg|burgemeester|st|sint)\b/g, '').trim();
  if (pc && !kaal(d.weergavenaam).replaceAll(' ', '').includes(kaal(pc[1] + pc[2])) && !straat) return null; const laatste = straat.split(' ').at(-1); if (laatste && !w.includes(laatste.slice(0, Math.max(4, laatste.length - 3)))) return null; const plaats = v.length > 1 ? kaal(v.at(-1)).replace(/^\d{4} ?[a-z]{2} ?/, '').replace(/[^a-z0-9]+/g, ' ').trim() : ''; if (plaats && !w.includes(plaats)) return null;
  const [lng, lat] = (d.centroide_ll?.match(/-?[\d.]+/g) ?? []).map(Number); return NL(lng, lat) ? { lat, lng, grof: d.type !== 'adres' } : null;
}
