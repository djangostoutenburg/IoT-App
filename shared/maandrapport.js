// Het maandrapport: de cijfers bij elkaar zoeken en er een pdf van maken. De app maakt hem op verzoek, de server mailt hem elke maand.
import { heelKlaar, taakVan } from './beurt.js';
import { kostenVan } from './assetkosten.js';
import { GRIJS, L, ORANJE, ROOD, heel, rapport } from './rapport.js';
import { kort } from './pdf.js';
import { legingRapport } from './schatting.js';
import { nlTijd } from './toets.js';
import { TAKEN, TYPES } from './types.js';

/** Mag of lukt iets niet, dan gaat het rapport zonder dat deel door. */
const stil = async (f, anders) => { try { return await f(); } catch { return anders; } };
const need = (ok, msg) => { if (!ok) throw new Error(msg); }, DAG = 864e5, TZ = 'Europe/Amsterdam', STUK = ['kapot', 'gevaar', 'graffiti', 'groen', 'anders'];
/** Begin van een maand in Nederlandse tijd. m telt vanaf 1 en mag 13 zijn. */
export function maandBegin(j, m) { const t = Date.UTC(j, m - 1, 1) - 3600e3; return nlTijd(t).uur === 0 ? t : t - 3600e3; }
export const maandNaam = maand => new Date(maand + '-05T12:00Z').toLocaleDateString('nl-NL', { month: 'long', year: 'numeric', timeZone: 'UTC' });
/** De maand voor deze dag (2027-01-01 wordt 2026-12). */
export const vorigeMaand = datum => { const [j, m] = datum.split('-').map(Number); return m === 1 ? `${j - 1}-12` : `${j}-${String(m - 1).padStart(2, '0')}`; };
export const FOTOS = 6;
/** Alles van één project in één maand. zichtbaar: mag deze gebruiker dit probleem zien? kosten: mogen er bedragen in? */
export async function maandCijfers(k, project, maand, { zichtbaar = () => true, kosten = true } = {}) {
  const m = /^(\d{4})-(\d{2})$/.exec(maand ?? ''); need(m && m[2] >= 1 && m[2] <= 12, 'Kies een maand');
  const van = maandBegin(+m[1], +m[2]), tot = maandBegin(+m[1], +m[2] + 1), p = String(project), assets = k.devices().filter(d => String(d.project) === p && !d.config.public), bij = new Map(assets.map(d => [d.id, d])), alle = (await k.bezoeken(van, tot)).filter(v => v.kijk || heelKlaar(v)), per = new Map(); for (const v of alle) if (bij.has(v.device)) per.get(v.device)?.push(v) ?? per.set(v.device, [v]);
  const bakken = assets.filter(d => d.type === 'bin').map(d => ({ id: d.id, name: d.name, ...legingRapport(per.get(d.id) ?? [], van, tot, d.config.vol_dagen) })), hier = y => y.device ? bij.has(y.device) : String(y.project) === p;
  const [eigen, bewoner, keur, klussen, inst] = await Promise.all([k.tussen('problemen', van, tot), k.tussen('bewoners', van, tot), stil(() => k.tussen('keuringen', van, tot), []), stil(() => k.klaar('klussen'), []), kosten ? stil(() => k.instel('kosten'), null) : null]).then(([a, b, ...r]) => [...[a, b].map(l => l.filter(y => hier(y) && zichtbaar(y))), ...r]);
  const in1 = v => !v.kijk && v.ts >= van && v.ts < tot, werk = new Map(); for (const d of assets) { if (d.type === 'bin') continue; const n = (per.get(d.id) ?? []).filter(in1).length; if (!n) continue; const taak = taakVan(d), s = d.type + taak, w = werk.get(s) ?? { type: d.type, taak, aantal: 0, assets: 0 }; w.aantal += n; w.assets++; werk.set(s, w); }
  const klaar = [...eigen, ...bewoner].filter(y => y.status === 'klaar'), mijn = klussen.filter(y => y.titel && hier(y) && y.klaar_ts >= van && y.klaar_ts < tot);
  // Voor en na zegt het meest, dus die eerst.
  const fotos = [...alle.filter(v => in1(v) && v.foto && bij.has(v.device)).map(v => ({ id: v.id, foto: v.foto, ts: v.ts, naam: bij.get(v.device).name, wat: v.device && bij.get(v.device).type === 'bin' ? 'Geleegd' : TAKEN[taakVan(bij.get(v.device))]?.[1] ?? 'Bezocht' })), ...mijn.filter(y => y.foto).map(y => ({ id: String(y.id), foto: y.foto, ts: y.klaar_ts, naam: y.titel, wat: bij.get(y.device)?.name ?? 'Klus' }))].sort((a, b) => b.foto.length - a.foto.length || b.ts - a.ts).slice(0, FOTOS);
  let geld = null; if (inst) { const c = kostenVan(inst); let w = 0, r = 0, uit = false; for (const [id, l] of per) { const o = c.soorten[bij.get(id).type]; if (!o) continue; const e = Math.round((o.min ?? 0) / 60 * (c.uur ?? 0) + (o.mat ?? 0)); if (e) { uit = true; w += e * l.filter(in1).length; } } for (const y of klaar) { const o = bij.has(y.device) && STUK.includes(y.soort) && c.soorten[bij.get(y.device).type]; if (o?.rep) { uit = true; r += o.rep; } } if (uit) geld = { werk: w, rep: r }; }
  const keurs = keur.filter(y => bij.has(y.device));
  return { van, tot: Math.min(tot, Date.now()), maand, bakken, werk: [...werk.values()].sort((a, b) => b.aantal - a.aantal), problemen: { eigen: eigen.length, bewoner: bewoner.length, klaar: klaar.length },
    opgelost: klaar.sort((a, b) => b.klaar_ts - a.klaar_ts).slice(0, 25).map(y => ({ soort: y.soort, tekst: y.tekst ?? '', naam: bij.get(y.device)?.name ?? 'Losse plek', ts: y.klaar_ts, dagen: Math.max(0, Math.round((y.klaar_ts - y.ts) / DAG)) })), klussen: mijn.map(y => ({ titel: y.titel, naam: bij.get(y.device)?.name ?? '', ts: y.klaar_ts })).slice(0, 25), fotos, keuringen: { aantal: keurs.length, gebreken: keurs.reduce((s, y) => s + y.gebreken.length, 0), dicht: keurs.filter(y => y.uitslag === 'dicht').length }, kosten: geld };
}
/** Is er iets te melden over deze maand? */
export const gebeurd = r => r.bakken.some(b => b.legingen.length) || r.werk.length > 0 || r.problemen.eigen + r.problemen.bewoner + r.klussen.length + r.keuringen.aantal > 0;
/** Haalt de foto's op. Ontbreekt er een, dan gaat het rapport zonder die foto door. */
export const maandFotos = (r, haal) => Promise.all(r.fotos.map(async f => { const o = {}; for (const s of f.foto) o[s] = await haal(f.id + s).catch(() => null); return { ...f, ...o }; })).then(l => l.filter(f => f.v || f.n));

const euro = c => '€ ' + heel(c / 100, 2);
/** r: uit maandCijfers. fotos: uit maandFotos. vast: hoe vaak elke bak vroeger per week geleegd werd. soorten: de namen van problemen. */
export function maandPdf({ r, org, project, kleur, logo, fotos = [], vast = 0, soorten = {} }) {
  const dag = (t, o = { day: 'numeric', month: 'long' }) => new Date(t).toLocaleDateString('nl-NL', { ...o, timeZone: TZ }), l = r.bakken.filter(b => b.legingen.length), n = l.reduce((s, b) => s + b.legingen.length, 0), van = l.flatMap(b => b.legingen.map(y => y.van)).filter(y => y !== null), over = van.filter(y => y === 100).length, plan = Math.round(vast * (r.tot - r.van) / 7 / DAG * l.length), beurten = r.werk.reduce((s, w) => s + w.aantal, 0), gemeld = r.problemen.eigen + r.problemen.bewoner;
  const b = rapport({ titel: 'Maandrapport ' + maandNaam(r.maand), boven: org, onder: `${project}, ${dag(r.van)} tot en met ${dag(r.tot - 1)}`, kleur, logo, voet: `${org}. Gemaakt met MijnBOR.` }), { d } = b;
  const vakken = l.length ? [['Legingen', heel(n), `${l.length} ${l.length === 1 ? 'bak' : 'bakken'} geleegd`], ['Gevuld bij legen', van.length ? heel(van.reduce((a, c) => a + c, 0) / van.length) + '%' : '–', van.length ? `${over} keer helemaal vol` : 'gemiddeld']] : [['Werk gedaan', heel(beurten), 'keer in deze maand']];
  if (l.length && beurten) vakken.push(['Ander werk', heel(beurten), 'keer gedaan']); vakken.push(['Problemen', heel(gemeld), `${r.problemen.klaar} opgelost`]); if (vast > 0 && l.length) vakken.push([plan >= n ? 'Minder legingen' : 'Extra legingen', heel(Math.abs(plan - n)), `dan vast ${heel(vast, vast % 1 ? 1 : 0)} keer per week`]); else if (r.klussen.length) vakken.push(['Klussen', heel(r.klussen.length), 'afgerond']); b.vakken(vakken);
  if (r.kosten) { b.ruimte(70); d.rond(L, b.y - 12, 511, 58, 10, '#f3f5f4').tekst(L + 16, b.y + 9, 'Kosten deze maand', { maat: 9.5, kleur: GRIJS }).tekst(L + 16, b.y + 32, euro(r.kosten.werk + r.kosten.rep), { maat: 18, vet: true }).tekst(230, b.y + 9, 'Werk en materiaal', { maat: 9.5, kleur: GRIJS }).tekst(230, b.y + 31, euro(r.kosten.werk), { maat: 12 }).tekst(370, b.y + 9, 'Reparaties', { maat: 9.5, kleur: GRIJS }).tekst(370, b.y + 31, euro(r.kosten.rep), { maat: 12 }); b.y += 76; }
  if (fotos.length) {
    b.kop('Voor en na', 210); let kol = 0; for (const f of fotos) {
      if (!kol) b.ruimte(178); const x = L + kol * 262, y = b.y, twee = f.v && f.n, w = twee ? 122 : 249; [['v', 'Voor'], ['n', 'Na']].filter(([s]) => f[s]).forEach(([s, t], i) => { const px = x + i * 127; if (!d.foto(f[s], px, y, w, 122)) d.vlak(px, y, w, 122, '#eef2ef'); d.rond(px + 7, y + 7, t === 'Na' ? 25 : 34, 17, 8.5, '#ffffff').tekst(px + 14, y + 19, t, { maat: 9, vet: true }); });
      d.tekst(x, y + 138, kort(f.naam, 10, true, 245), { maat: 10, vet: true }).tekst(x, y + 151, kort(`${f.wat}, ${dag(f.ts)}`, 9, false, 245), { maat: 9, kleur: GRIJS }); kol = 1 - kol; if (!kol) b.y += 172;
    } if (kol) b.y += 172; b.y += 6;
  }
  if (r.werk.length) b.kop(l.length ? 'Ander werk' : 'Werk per soort').tabel([[L, 'Soort', false, 200], [262, 'Taak', false, 150], [474, 'Assets', true], [553, 'Keer gedaan', true]], r.werk.map(w => [TYPES[w.type]?.plural ?? w.type, TAKEN[w.taak]?.[0] ?? w.taak, heel(w.assets), heel(w.aantal)]));
  if (r.keuringen.aantal) { b.kop('Speeltoestellen', 60); d.tekst(L, b.y, `${r.keuringen.aantal} ${r.keuringen.aantal === 1 ? 'keuring' : 'keuringen'} gedaan, ${r.keuringen.gebreken} ${r.keuringen.gebreken === 1 ? 'gebrek' : 'gebreken'} gevonden${r.keuringen.dicht ? `, ${r.keuringen.dicht} keer een toestel afgesloten` : ''}.`, { maat: 10.5, kleur: r.keuringen.dicht ? ROOD : undefined }); b.y += 34; }
  if (r.klussen.length) b.kop('Klussen').tabel([[L, 'Klus', false, 270], [326, 'Asset', false, 150], [553, 'Klaar op', true]], r.klussen.map(y => [y.titel, y.naam || '–', dag(y.ts)]));
  if (gemeld) { b.kop('Problemen', 90); d.tekst(L, b.y - 2, `${r.problemen.eigen} gemeld door medewerkers en ${r.problemen.bewoner} door bewoners. Daarvan ${r.problemen.klaar === 1 ? 'is er 1' : `zijn er ${r.problemen.klaar}`} opgelost.`, { maat: 10 }); b.y += 22; if (r.opgelost.length) b.tabel([[L, 'Opgelost', false, 270], [326, 'Asset', false, 150], [553, 'Duurde', true]], r.opgelost.map(y => [y.tekst || soorten[y.soort] || 'Probleem', y.naam, y.dagen ? `${y.dagen} ${y.dagen === 1 ? 'dag' : 'dagen'}` : 'zelfde dag'])); else b.y += 8; }
  if (l.length) {
    if (vast > 0) { b.ruimte(30); d.tekst(L, b.y, `Vast legen zou neerkomen op ${heel(plan)} legingen. Het werden er ${heel(n)}.`, { maat: 10 }); b.y += 26; }
    b.kop('Per bak').tabel([[L, 'Bak', false, 200], [316, 'Legingen', true], [404, 'Gevuld bij legen', true], [482, 'Vult per dag', true], [553, 'Keer vol', true]], [...l].sort((a, c) => c.vol - a.vol || a.name.localeCompare(c.name, 'nl')).map(y => [y.name, heel(y.legingen.length), y.bij === null ? '–' : heel(y.bij) + '%', y.per_dag === null ? '–' : heel(y.per_dag) + '%', y.vol ? [heel(y.vol), ORANJE] : '0']));
  }
  b.ruimte(20); d.tekst(L, b.y, 'Gebaseerd op wat medewerkers in de app hebben aangetikt.' + (l.length ? ' Vult per dag is een schatting.' : ''), { maat: 8, kleur: GRIJS }); return b.maak();
}

/* ---------- elke maand vanzelf per mail ---------- */
const ADRES = /^[^\s@?&,;<>"]+@[^\s@?&,;<>"]+\.[^\s@?&,;<>"]+$/;
/** Wat de beheerder instelt. Zonder keuze gaat het rapport naar alle beheerders. */
export function rapportInstel(b) { const mee = (Array.isArray(b?.mee) ? b.mee : []).map(v => String(v).trim().toLowerCase()).filter(Boolean); need(mee.length <= 5, 'Hooguit 5 extra adressen'); for (const v of mee) need(v.length <= 200 && ADRES.test(v), `${v.slice(0, 60)} is geen goed e-mailadres`); return { aan: b?.aan !== false, kosten: b?.kosten !== false, mee: [...new Set(mee)] }; }
const veilig = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** rijen: [{ project, r }]. */
export function maandMail({ org, maand, rijen, link, van }) {
  const naam = maandNaam(maand), zin = ({ project, r }) => { const n = r.bakken.reduce((s, b) => s + b.legingen.length, 0) + r.werk.reduce((s, w) => s + w.aantal, 0); return [project, `${heel(n)} keer werk gedaan, ${r.problemen.klaar} van ${r.problemen.eigen + r.problemen.bewoner} problemen opgelost`]; }, l = rijen.map(zin), erbij = `${rijen.length === 1 ? 'Het rapport zit' : 'De rapporten zitten'} als pdf bij deze mail.`, stop = 'Wil je dit rapport niet meer krijgen? Een beheerder zet het uit bij Instellingen, Maandrapport.';
  return { onderwerp: `Maandrapport ${naam} van ${org}`, tekst: [`Dit is er in ${naam} gedaan bij ${org}.`, l.map(([a, b]) => `${a}: ${b}`).join('\n'), erbij, `Bekijk alles in de app: ${link}`, van, stop].join('\n\n'),
    html: `<div style="font:16px/1.55 Arial,sans-serif;color:#16301f;max-width:560px"><p style="font-size:21px;font-weight:bold;color:#0b3d1e;border-bottom:3px solid #14803a;padding-bottom:12px">Maandrapport ${veilig(naam)}</p><p>Dit is er gedaan bij ${veilig(org)}.</p>${l.map(([a, b]) => `<p style="background:#eaf6ec;border-radius:10px;padding:14px 16px;margin:10px 0"><b>${veilig(a)}</b><br>${veilig(b)}</p>`).join('')}<p>${erbij}</p><p style="margin:24px 0"><a href="${veilig(link)}" style="background:#14803a;color:#fff;text-decoration:none;font-weight:bold;padding:13px 22px;border-radius:10px;display:inline-block">Bekijk alles in de app</a></p><p>${veilig(van)}</p><p style="font-size:13px;color:#52655a">${stop}</p></div>` };
}
