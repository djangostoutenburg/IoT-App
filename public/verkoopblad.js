// Eén pagina om te mailen of af te drukken voor gemeentes en aannemers. De prijzen komen uit je eigen tarief en je gegevens van de offertes.
import { bewaar } from './factuurbrief.js';
import { kopbeeld } from './offertebrief.js';
import { geld } from './prijzen.js';
import { reken } from './shared/prijs.js';
import { breedte, kort, pdf } from './shared/pdf.js';

const DIEP = '#0b3d1e', KL = '#14803a', ZACHT = '#eaf6ec', GRIJS = '#52655a', LICHT = '#bfe3c8', L = 32, R = 563, B = R - L, nl = n => n.toLocaleString('nl-NL');
export const VOORBEELD = [250, 1000, 5000]; // aantallen assets op het blad, met 10 gebruikers
export async function verkoopblad(tarief, g, site = 'https://mijn-bor.web.app') {
  const d = pdf('MijnBOR, beheer van de buitenruimte'), naam = kort(g.naam || 'MijnBOR', 17, true, 300), [beeld, qr] = await Promise.all([kopbeeld(595, 232, breedte(naam, 17, true) + 66).catch(() => null), import('./vendor/qr.js').catch(() => null)]);
  if (beeld) d.afbeelding(...beeld).plaats(0, 0, 595, 232); else d.vlak(0, 0, 595, 232, '#8fcf74');
  d.tekst(82, 56, naam, { maat: 17, vet: true, kleur: DIEP }).rond(L, 164, B, 104, 20, DIEP).tekst(L + 26, 203, 'Alles in de buitenruimte op één kaart', { maat: 25, vet: true, kleur: '#ffffff' });
  d.tekst(L + 26, 228, 'Bakken, bomen, banken, speeltoestellen, gras en meer. Je ziet wat er staat,', { maat: 11.5, kleur: LICHT }).tekst(L + 26, 244, 'wat er moet gebeuren en wie het doet. Op de telefoon en de computer.', { maat: 11.5, kleur: LICHT });
  let y = 304; const vink = (x, yy) => d.rond(x - 9, yy - 9, 18, 18, 9, KL).lijn([[x - 3.8, yy + .2], [x - .9, yy + 3.2], [x + 4.1, yy - 2.9]], 1.8, '#ffffff');
  [['Elke asset een eigen QR-code', ['Scannen en je ziet alles: soort, plek, laatste beurt.', 'Als sticker of als stevig 3D-plaatje met NFC.']], ['Bewoners melden zonder account', ['Ze scannen de code en kiezen wat er mis is.', 'Anoniem, en het staat meteen op de goede plek.']],
    ['Rondes met navigatie', ['De kortste weg langs het werk, van stop naar stop.', 'Je ziet live wat er al klaar is.']], ['Planning per dag en per persoon', ['Van bomen water geven tot speeltoestellen', 'controleren. Iedereen ziet het eigen werk.']],
    ['Gras maaien per vak', ['Rijd eroverheen en het vak kleurt vanzelf.', 'Zo weet je wat er gemaaid is en wanneer.']], ['Snel gevuld', ['Assets uit de BGT kiezen op de kaart, of je eigen', 'lijst inlezen uit Excel, csv of een kaartbestand.']],
    ['Jullie indeling', ['Projecten, gebieden en rollen. Je bepaalt zelf', 'wie wat mag zien en doen.']], ['Cijfers en een groot scherm', ['Een maandrapport, en een live overzicht', 'voor op kantoor.']],
  ].forEach(([a, r], i) => { const x = L + (i % 2) * 272, yy = y + Math.floor(i / 2) * 57; vink(x + 9, yy + 3); d.tekst(x + 28, yy + 1, a, { maat: 11.5, vet: true, kleur: DIEP }); r.forEach((t, j) => d.tekst(x + 28, yy + 16 + j * 13, t, { maat: 9.5, kleur: GRIJS })); });
  y += 4 * 57 + 14; d.rond(L, y, B, 126, 18, ZACHT).tekst(L + 22, y + 28, 'Wat kost het?', { maat: 14, vet: true, kleur: DIEP });
  VOORBEELD.forEach((n, i) => { const u = reken({ assets: n, users: 10 }, tarief), x = L + 22 + i * 168; if (i) d.vlak(x - 16, y + 44, .8, 50, '#c4dfca'); d.tekst(x, y + 64, geld(u.maand), { maat: 23, vet: true, kleur: DIEP }).tekst(x, y + 80, `per maand voor ${nl(n)} assets`, { maat: 9.5 }).tekst(x, y + 93, `${geld(Math.round(u.perAsset))} per asset`, { maat: 9.5, kleur: GRIJS }); });
  d.tekst(L + 22, y + 114, `Met 10 gebruikers en zonder btw.${tarief.korting > 0 ? ` Een jaar vooruit betalen scheelt ${tarief.korting}%.` : ''} Je eigen prijs reken je uit op de site.`, { maat: 9.5, kleur: GRIJS });
  y += 142; d.rond(L, y, B, 104, 18, DIEP).tekst(L + 24, y + 33, 'Kijk zelf in de demo', { maat: 17, vet: true, kleur: '#ffffff' }).tekst(L + 24, y + 52, 'Zonder account en zonder afspraak. Je wordt er stap voor stap doorheen geleid.', { maat: 10, kleur: LICHT });
  const kaal = site.replace(/^https?:\/\//, '') + '/demo'; d.rond(L + 24, y + 64, breedte(kaal, 11.5, true) + 28, 27, 9, '#ffffff').tekst(L + 38, y + 82, kaal, { maat: 11.5, vet: true, kleur: DIEP }).link(L + 24, y + 64, breedte(kaal, 11.5, true) + 28, 27, site + '/demo');
  if (qr) { const q = qr.qrcode(0, 'M'); q.addData(site + '/demo'); q.make(); const n = q.getModuleCount(), z = 70 / n, qx = R - 91, qy = y + 17; d.rond(qx - 7, qy - 7, 84, 84, 9, '#ffffff'); for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) { let e = k; while (e < n && q.isDark(r, e)) e++; if (e > k) { d.vlak(qx + k * z, qy + r * z, (e - k) * z, z + .05, '#000000'); k = e; } } }
  const voet = [g.naam, g.plaats, g.email, g.tel, g.kvk && `KvK ${g.kvk}`].filter(Boolean).join('  |  '); d.tekst(L, 822, kort(voet, 9.5, true, B), { maat: 9.5, vet: true, kleur: DIEP });
  return d.maak();
}
export async function bewaarBlad(api) { const [t, o] = await Promise.all([api('GET', '/tarief'), api('GET', '/offertes')]); bewaar(await verkoopblad(t.tarief, o.gegevens, /^(localhost|127\.)/.test(location.hostname) ? undefined : location.origin), 'MijnBOR-verkoopblad.pdf'); return o; }
