// Een kleine pdf-schrijver: tekst, vlakken en één afbeelding op A4. Maten in punten, y vanaf de bovenkant.
const SMAL = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const VET = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
const kaal = c => c.normalize('NFD')[0];
const byte = c => { const n = c.charCodeAt(0); return n < 127 || (n > 160 && n < 256) ? n : { '€': 128, '’': 146, '‘': 145, '“': 147, '”': 148, '–': 150, '…': 133 }[c] ?? (kaal(c).charCodeAt(0) < 127 ? kaal(c).charCodeAt(0) : 63); };
export const breedte = (t, maat, vet) => [...t].reduce((s, c) => s + ((vet ? VET : SMAL)[(kaal(c).charCodeAt(0)) - 32] ?? 556), 0) / 1000 * maat;
export function kort(t, maat, vet, max) { if (breedte(t, maat, vet) <= max) return t; while (t && breedte(t + '…', maat, vet) > max) t = t.slice(0, -1); return t + '…'; }

export function pdf(titel) {
  const bladen = []; let blad, plaat = null; const n = v => Number(v.toFixed(2));
  const rgb = k => [1, 3, 5].map(i => n(parseInt(k.slice(i, i + 2), 16) / 255)).join(' ');
  const zin = t => '(' + [...String(t)].map(c => { const b = byte(c); return b === 40 || b === 41 || b === 92 ? '\\' + String.fromCharCode(b) : b < 32 ? ' ' : String.fromCharCode(b); }).join('') + ')';
  const doc = {
    nieuw() { bladen.push(blad = []); return doc; },
    vlak(x, y, b, h, kleur) { blad.push(`${rgb(kleur)} rg ${n(x)} ${n(842 - y - h)} ${n(b)} ${n(h)} re f`); return doc; },
    tekst(x, y, t, { maat = 10, vet = false, kleur = '#16301f', rechts = false } = {}) { t = String(t); blad.push(`BT /${vet ? 'V' : 'S'} ${maat} Tf ${rgb(kleur)} rg ${n(rechts ? x - breedte(t, maat, vet) : x)} ${n(842 - y)} Td ${zin(t)} Tj ET`); return doc; },
    /** jpeg als data-adres */
    afbeelding(data, px, py) { plaat = { data: atob(data.split(',')[1]), px, py }; return doc; },
    plaats(x, y, b, h) { blad.push(`q ${n(b)} 0 0 ${n(h)} ${n(x)} ${n(842 - y - h)} cm /P Do Q`); return doc; },
    maak() {
      const o = [], stroom = (kop, s) => `<<${kop}/Length ${s.length}>>\nstream\n${s}\nendstream`, eerst = plaat ? 7 : 6;
      o[1] = '<</Type/Catalog/Pages 2 0 R/Lang(nl-NL)>>'; o[2] = `<</Type/Pages/Count ${bladen.length}/Kids[${bladen.map((_, i) => `${eerst + i * 2} 0 R`).join(' ')}]>>`;
      o[3] = '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>'; o[4] = '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>'; o[5] = `<</Title${zin(titel)}/Producer(BOR-IoT)>>`;
      if (plaat) o[6] = stroom(`/Type/XObject/Subtype/Image/Width ${plaat.px}/Height ${plaat.py}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode`, plaat.data);
      bladen.forEach((b, i) => { const k = eerst + i * 2; o[k] = `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</S 3 0 R/V 4 0 R>>${plaat ? '/XObject<</P 6 0 R>>' : ''}>>/Contents ${k + 1} 0 R>>`; o[k + 1] = stroom('', b.join('\n')); });
      let uit = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'; const plek = [];
      for (let i = 1; i < o.length; i++) { plek[i] = uit.length; uit += `${i} 0 obj\n${o[i]}\nendobj\n`; }
      const x = uit.length; uit += `xref\n0 ${o.length}\n0000000000 65535 f \n${plek.slice(1).map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${o.length}/Root 1 0 R/Info 5 0 R>>\nstartxref\n${x}\n%%EOF`;
      return Uint8Array.from(uit, c => c.charCodeAt(0));
    },
  };
  return doc.nieuw();
}
