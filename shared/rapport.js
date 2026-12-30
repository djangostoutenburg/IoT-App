// Hoe een rapport eruitziet: kop, voet, vakken en tabellen in de kleur van het bedrijf. Voor het maandrapport en het keuringsrapport.
import { donker, leesbaar, zacht } from './kleur.js';
import { breedte, kort, pdf } from './pdf.js';

export const GRIJS = '#52655a', INKT = '#16301f', LIJN = '#dfe6e1', ROOD = '#c9261d', ORANJE = '#b35c00', GROEN = '#14803a', L = 42, B = 511;
export const heel = (v, d = 0) => Number(v).toLocaleString('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d });
/** logo: jpeg als data-adres of { data, px, py }. */
export function rapport({ titel, boven, onder, kleur, logo, voet }) {
  const d = pdf(titel), k = leesbaar(kleur), diep = donker(k); let y = 0, groot = 27; const ruim = logo ? 365 : B; while (groot > 17 && breedte(titel, groot, true) > ruim) groot--;
  d.vlak(0, 0, 595, 148, diep).vlak(0, 148, 595, 5, k);
  if (logo) { d.rond(423, 30, 130, 58, 10, '#ffffff'); if (!d.foto(logo, 433, 37, 110, 44, true)) d.rond(423, 30, 130, 58, 10, diep); }
  d.tekst(L, 48, kort(boven, 11, false, 360), { maat: 11, kleur: '#d5e2d9' }).tekst(L, 86, kort(titel, groot, true, ruim), { maat: groot, vet: true, kleur: '#ffffff' }).tekst(L, 114, kort(onder, 11, false, B), { maat: 11, kleur: '#d5e2d9' }); y = 186;
  const r = {
    d, k, get y() { return y; }, set y(v) { y = v; },
    /** Begint een nieuw blad als er minder dan h punten over zijn. */
    ruimte(h) { if (y + h <= 790) return false; d.nieuw().vlak(0, 0, 595, 8, k); y = 50; return true; },
    kop(t, h = 80) { r.ruimte(h); d.tekst(L, y, t, { maat: 15, vet: true }); y += 22; return r; },
    vakken(l) { const w = (B - (l.length - 1) * 9) / l.length; l.forEach(([a, b, c, kl], i) => { const x = L + i * (w + 9); d.rond(x, y, w, 78, 10, zacht(k)).tekst(x + 13, y + 21, kort(a, 9.5, false, w - 20), { maat: 9.5, kleur: GRIJS }).tekst(x + 13, y + 48, kort(b, 22, true, w - 20), { maat: 22, vet: true, kleur: kl ?? diep }).tekst(x + 13, y + 65, kort(c, 8, false, w - 20), { maat: 8, kleur: GRIJS }); }); y += 106; return r; },
    /** kol: [x, kop, rechts, breedte]. Op elk blad komt de kop terug. */
    tabel(kol, rijen) {
      const top = () => { kol.forEach(([x, t, re]) => d.tekst(x, y, t, { maat: 8.5, vet: true, kleur: GRIJS, rechts: re })); y += 7; d.vlak(L, y, B, 1, k); y += 16; }; r.ruimte(60); top();
      for (const rij of rijen) { if (r.ruimte(24)) top(); kol.forEach(([x, , re, w], i) => { const c = rij[i], [t, kl] = Array.isArray(c) ? c : [c]; d.tekst(x, y, w ? kort(String(t), 10, false, w) : t, { maat: 10, rechts: re, kleur: kl ?? INKT }); }); y += 7; d.vlak(L, y, B, .5, LIJN); y += 15; } y += 14; return r;
    },
    maak() { d.elk((i, n) => d.tekst(L, 818, kort(voet, 8, false, 440), { maat: 8, kleur: GRIJS }).tekst(L + B, 818, `${i} van ${n}`, { maat: 8, kleur: GRIJS, rechts: true })); return d.maak(); },
  };
  return r;
}
