// De factuur als pdf. Werkt in de browser en op de server, want hij gaat ook als bijlage met de mail mee.
import { breedte, kort, pdf } from './pdf.js';
import { MERK } from './merk.js';
import { mooiIban, totaal } from './factuur.js';

const KL = '#14803a', DIEP = '#0b3d1e', ZACHT = '#eaf6ec', GRIJS = '#52655a', LICHT = '#bfe3c8', L = 40, R = 555, B = R - L;
const geld = c => `${c < 0 ? '- ' : ''}€ ${(Math.abs(c) / 100).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dag = d => new Date(d + 'T12:00:00Z').toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
/** Staat er geen btw op, dan moet erbij staan waarom. */
export const KOR = 'Zonder btw: factuur volgens de kleineondernemersregeling (KOR).';
export function factuurPdf(f, link) {
  const credit = f.soort === 'credit', d = pdf(`${credit ? 'Creditfactuur' : 'Factuur'} ${f.nr}`), v = f.van, t = totaal(f); let y;
  d.vlak(0, 0, 595, 132, DIEP).vlak(0, 132, 595, 5, KL).rond(L, 34, 64, 64, 14, '#ffffff').afbeelding(...MERK).plaats(L + 9, 43, 46, 46);
  d.tekst(L + 80, 62, kort(v.naam, 19, true, 240), { maat: 19, vet: true, kleur: '#ffffff' }).tekst(L + 80, 82, 'Beheer van de buitenruimte', { maat: 10, kleur: LICHT });
  d.tekst(R, 64, credit ? 'Creditfactuur' : 'Factuur', { maat: 24, vet: true, kleur: '#ffffff', rechts: true }).tekst(R, 84, f.nr, { maat: 12, kleur: LICHT, rechts: true });
  // links de klant, rechts jij
  d.tekst(L, 172, 'Aan', { maat: 9, kleur: GRIJS }); [f.aan.naam, f.aan.tav && `T.a.v. ${f.aan.tav}`, f.aan.adres, f.aan.plaats].filter(Boolean).forEach((r, i) => d.tekst(L, 189 + i * 15, kort(r, i ? 10.5 : 12, !i, 280), { maat: i ? 10.5 : 12, vet: !i }));
  d.tekst(348, 172, 'Van', { maat: 9, kleur: GRIJS }); [v.naam, v.adres, v.plaats, v.kvk && `KvK ${v.kvk}`, v.btwnr && `Btw-id ${v.btwnr}`].filter(Boolean).forEach((r, i) => d.tekst(348, 189 + i * 15, kort(r, i ? 10.5 : 12, !i, R - 348), { maat: i ? 10.5 : 12, vet: !i }));
  const feiten = [['Factuurdatum', dag(f.dag)], credit ? ['Hoort bij factuur', f.bij] : ['Betalen voor', dag(f.verval)], ['Periode', `${dag(f.periode.van)} t/m ${dag(f.periode.tot)}`]]; y = 288; d.vlak(L, y - 18, B, .6, '#cfdad2'); feiten.forEach(([a, b], i) => { const x = [L, 168, 296][i]; d.tekst(x, y, a, { maat: 8.5, kleur: GRIJS }).tekst(x, y + 15, kort(b, 10, true, [118, 118, 259][i]), { maat: 10, vet: true }); });
  if (f.kenmerk) { y += 38; d.tekst(L, y, 'Jullie kenmerk', { maat: 8.5, kleur: GRIJS }).tekst(L, y + 15, kort(f.kenmerk, 10, true, B), { maat: 10, vet: true }); }
  y += 48; d.rond(L, y - 15, B, 24, 7, ZACHT).tekst(L + 12, y + 1, 'Omschrijving', { maat: 9.5, vet: true, kleur: DIEP }).tekst(R - 12, y + 1, f.btw ? 'Bedrag zonder btw' : 'Bedrag', { maat: 9.5, vet: true, kleur: DIEP, rechts: true }); y += 28;
  for (const r of f.regels) { d.tekst(L + 12, y, kort(r.tekst, 10.5, false, 370), { maat: 10.5 }).tekst(R - 12, y, geld(r.bedrag), { maat: 10.5, rechts: true }).vlak(L, y + 9, B, .6, '#dfe6e1'); y += 25; }
  y += 6; if (f.btw) for (const [a, b] of [['Totaal zonder btw', t.ex], [`Btw ${f.btw}%`, t.btw]]) { d.tekst(330, y, a, { maat: 10, kleur: GRIJS }).tekst(R - 12, y, geld(b), { maat: 10, rechts: true }); y += 18; }
  y += 4; d.rond(318, y - 12, R - 318, 34, 9, DIEP).tekst(330, y + 9, credit ? 'Totaal terug' : 'Te betalen', { maat: 12, vet: true, kleur: '#ffffff' }).tekst(R - 12, y + 10, geld(credit ? -t.in : t.in), { maat: 14, vet: true, kleur: '#ffffff', rechts: true }); y += 46;
  if (!f.btw) { d.tekst(L, y, KOR, { maat: 9.5, kleur: GRIJS }); y += 20; }
  if (credit) d.tekst(L, y + 4, `Factuur ${f.bij} vervalt hiermee. Heb je hem al betaald, dan krijg je het bedrag terug.`, { maat: 10 });
  else {
    const knop = f.status === 'open' && f.mollie?.url; d.rond(L, y, B, 92, 14, ZACHT).tekst(L + 18, y + 25, f.status === 'betaald' ? 'Deze factuur is betaald' : 'Zo betaal je', { maat: 13, vet: true, kleur: DIEP });
    [['Rekening', mooiIban(v.iban)], ['Op naam van', v.naam], ['Kenmerk', f.nr]].forEach(([a, b], i) => d.tekst(L + 18, y + 46 + i * 16, a, { maat: 10, kleur: GRIJS }).tekst(L + 92, y + 46 + i * 16, kort(b, 10, true, 210), { maat: 10, vet: true }));
    if (knop) d.rond(R - 158, y + 30, 140, 34, 10, KL).tekst(R - 88 - breedte('Betaal online', 11.5, true) / 2, y + 51, 'Betaal online', { maat: 11.5, vet: true, kleur: '#ffffff' }).link(R - 158, y + 30, 140, 34, f.mollie.url); y += 114;
    if (link) { d.tekst(L, y, 'Deze factuur staat ook online. Klik hier om hem te openen.', { maat: 9.5, kleur: KL }).link(L, y - 10, 270, 15, link); }
  }
  const voet = [v.naam, v.email, v.tel].filter(Boolean).join('  |  '); d.vlak(L, 806, B, .6, '#cfdad2').tekst(L, 822, kort(voet, 8.5, false, B), { maat: 8.5, kleur: GRIJS });
  return d.maak();
}
