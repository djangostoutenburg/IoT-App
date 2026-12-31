// Het keuringsrapport: per toestel wat er is nagekeken, wat er mis was en of het is opgelost. Om te laten zien aan een inspecteur.
import { KEURING, UITSLAG, keurStand, vraag } from './keuring.js';
import { regels } from './pdf.js';
import { GRIJS, GROEN, L, LIJN, ORANJE, ROOD, rapport } from './rapport.js';
import { TYPES } from './types.js';

const KLEUR = { goed: GROEN, let: ORANJE, dicht: ROOD }, dagMaand = dag => new Date(dag + 'T12:00Z').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const STAND = { dicht: ['Afgesloten', ROOD], laat: ['Te laat', ROOD], nieuw: ['Nog niet gekeurd', ORANJE], straks: ['Binnenkort', ORANJE], goed: ['Op tijd', GROEN] };
/** assets: de toestellen. lijst: alle keuringen daarvan. klaar: { probleem: tijdstip }. fotos: { probleem: jpeg }. */
export function keurPdf({ org, project, kleur, logo, assets, lijst, inst, klaar = {}, fotos = {}, nu = Date.now() }) {
  const per = new Map(assets.map(d => [d.id, []])); for (const k of lijst) per.get(k.device)?.push(k); const alles = assets.map(d => ({ d, l: per.get(d.id), s: keurStand(per.get(d.id), inst, nu) })).sort((a, b) => a.d.name.localeCompare(b.d.name, 'nl', { numeric: true })), een = alles.length === 1, tel = f => alles.filter(y => f.includes(y.s.status)).length;
  const datum = new Date(nu).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Amsterdam' }), r = rapport({ titel: een ? alles[0].d.name : 'Keuringen speeltoestellen', boven: org, onder: `${project}, ${datum}`, kleur, logo, voet: `${org}. Gemaakt met MijnBOR op ${datum}. Vervangt geen keuring door een erkend keurmeester.` }), { d } = r;
  if (!een) {
    r.vakken([['Toestellen', String(alles.length), 'in dit project'], ['Op tijd', String(tel(['goed', 'straks'])), 'alle controles gedaan'], ['Nog te doen', String(tel(['laat', 'nieuw'])), 'te laat of nog nooit', tel(['laat', 'nieuw']) ? ORANJE : null], ['Afgesloten', String(tel(['dicht'])), 'niet in gebruik', tel(['dicht']) ? ROOD : null]]);
    r.kop('Overzicht').tabel([[L, 'Toestel', false, 205], [262, 'Laatst gekeurd', false, 88], [358, 'Uitslag', false, 100], [462, 'Stand', false, 92]], alles.map(({ d: a, s }) => [a.name, s.laatst ? dagMaand(s.laatst.dag) : 'nog niet', s.laatst ? [s.laatst.uitslag === 'let' ? 'Gebreken' : UITSLAG[s.laatst.uitslag], KLEUR[s.laatst.uitslag]] : '–', STAND[s.status]]));
  }
  for (const { d: a, l, s } of alles) {
    if (!een && !l.length) continue; const c = a.config ?? {}, [st, stk] = STAND[s.status]; r.ruimte(170);
    if (!een) { d.vlak(L, r.y - 4, 511, 1, r.k); r.y += 20; d.tekst(L, r.y, a.name, { maat: 15, vet: true }); r.y += 18; }
    d.tekst(L, r.y, [TYPES[a.type].label, c.merk, c.nummer && 'nummer ' + c.nummer, c.jaar && 'geplaatst in ' + c.jaar, `plek ${a.lat.toFixed(5)}, ${a.lng.toFixed(5)}`].filter(Boolean).join(', '), { maat: 9.5, kleur: GRIJS }).tekst(553, r.y, st, { maat: 11, vet: true, kleur: stk, rechts: true }); r.y += 24;
    r.tabel([[L, 'Controle', false, 200], [262, 'Laatste keer'], [362, 'Hoe vaak'], [462, 'Volgende keer']], Object.entries(s.soorten).map(([k, v]) => [KEURING[k][0], v.dag ? dagMaand(v.dag) : 'nog niet', `elke ${inst[k]} dagen`, v.volgende ? [dagMaand(v.volgende), v.over < 0 ? ROOD : undefined] : ['nu', ORANJE]]));
    if (l.length) r.kop('Logboek', 90); for (const k of l.slice(0, een ? 60 : 8)) {
      r.ruimte(58 + (k.gebreken.length ? 60 : 0)); const y0 = r.y; d.rond(L, y0 - 9, 9, 9, 4.5, KLEUR[k.uitslag]).tekst(L + 18, y0, dagMaand(k.dag), { maat: 10.5, vet: true }).tekst(150, y0, KEURING[k.soort][0], { maat: 10.5 }).tekst(553, y0, UITSLAG[k.uitslag], { maat: 10, vet: true, kleur: KLEUR[k.uitslag], rechts: true }); r.y += 15;
      const v = Object.values(k.punten ?? {}), goed = v.filter(q => q === 'goed').length, nvt = v.filter(q => q === 'nvt').length; for (const t of regels([`Door ${k.bureau ? `${k.bureau}, ingevoerd door ${k.by}` : k.by}`, v.length && `${goed} van ${v.length - nvt} punten goed${nvt ? `, ${nvt} niet van toepassing` : ''}`].filter(Boolean).join('. ') + `.${k.tekst ? ' ' + k.tekst : ''}`, 9.5, false, 493)) { r.ruimte(16); d.tekst(L + 18, r.y, t, { maat: 9.5, kleur: GRIJS }); r.y += 13; }
      for (const g of k.gebreken) {
        const f = fotos[g.nr], hoog = f ? 78 : 40; r.ruimte(hoog + 12); const y = r.y + 2, x = f ? L + 116 : L + 18, op = klaar[g.nr]; if (f) d.foto(f, L + 18, y, 86, 70);
        const t = regels(g.tekst || vraag(g.punt), 10, true, 553 - x).slice(0, 3); t.forEach((z, i) => d.tekst(x, y + 11 + i * 13, z, { maat: 10, vet: true })); const na = y + 11 + t.length * 13; d.tekst(x, na, vraag(g.punt), { maat: 9, kleur: GRIJS }).tekst(x, na + 13, op ? `Opgelost op ${dagMaand(new Date(op).toLocaleDateString('sv', { timeZone: 'Europe/Amsterdam' }))}` : g.taak ? 'Nog niet opgelost' : 'Genoteerd', { maat: 9, vet: true, kleur: op ? GROEN : ORANJE }); r.y = Math.max(y + (f ? 78 : 0), na + 24);
      }
      r.y += 4; d.vlak(L, r.y, 511, .5, LIJN); r.y += 20;
    }
    if (!een && l.length > 8) { d.tekst(L, r.y, `Nog ${l.length - 8} eerdere controles staan in het rapport van dit toestel.`, { maat: 9, kleur: GRIJS }); r.y += 18; } r.y += 6;
  }
  return r.maak();
}
