// Speeltoestellen keuren: wat je nakijkt, hoe vaak, en wat eruit kwam. Een keuring kan daarna niemand meer wijzigen of verwijderen.
// De lijsten zijn een hulp in gewone taal. Ze vervangen de handleiding van de fabrikant en een erkend keurmeester niet.
import { BUITEN } from './gebied.js';
import { isFoto } from './foto.js';
import { dagVan, isDag, plusDag, tussenDagen } from './plan.js';
import { heeft, zonderNamen } from './rechten.js';
import { TYPES } from './types.js';

const need = (ok, msg) => { if (!ok) throw new Error(msg); }, DAG = 864e5;
const tekst = (v, max, wat) => { v = String(v ?? '').trim(); need(v.length <= max, `${wat} is te lang, houd het onder ${max} tekens`); return v; };
export const keurbaar = type => TYPES[type]?.groep === 'spelen';
/** Van licht naar zwaar. Een zwaardere controle telt ook als de lichtere. */
export const KEURING = { visueel: ['Snelle controle', 'Even rondlopen en kijken', 30], functie: ['Grote controle', 'Alles vastpakken en nakijken', 90], jaar: ['Jaarlijkse keuring', 'Door een keurmeester of door jullie zelf', 365] };
export const UITSLAG = { goed: 'Goedgekeurd', let: 'Gebreken, mag open blijven', dicht: 'Afgesloten' }, ERNST = { let: 'Mag open blijven', dicht: 'Direct afsluiten' };
const ZWAAR = Object.keys(KEURING);
// [punt, vraag, vanaf welke controle]
const PUNT = {
  heel: ['Is alles heel en compleet?', 0], scherp: ['Vrij van scherpe randen, splinters en uitstekende schroeven?', 0], grond: ['Is de ondergrond schoon, vlak en dik genoeg?', 0], vuil: ['Vrij van glas, afval en ander vuil?', 0], vrij: ['Is er genoeg vrije ruimte rondom?', 0],
  vast: ['Staat het stevig en beweegt het niet?', 1], bout: ['Zitten bouten en verbindingen vast?', 1], slijt: ['Zijn kettingen, touwen en draaiende delen nog goed?', 1], rot: ['Vrij van houtrot en roest?', 1], klem: ['Kan een kind nergens met hoofd, vingers of kleding vast blijven zitten?', 1],
  voet: ['Is de fundering onder de grond in orde?', 2], bord: ['Zijn de naam van de maker en de opschriften leesbaar?', 2], papier: ['Zijn de handleiding en het certificaat er?', 2],
  zand: ['Is het zand schoon, zonder poep of scherpe dingen?', 0], rand: ['Is de rand heel en zonder splinters?', 0], diep: ['Ligt er genoeg zand?', 1], ververs: ['Is het zand op tijd ververst?', 2],
  mat: ['Is het veld vlak, zonder kuilen of losse naden?', 0], doel: ['Staan doelen en palen vast, zodat ze niet kunnen omvallen?', 0], net: ['Zijn netten en hekken heel?', 1],
};
const LIJST = { zandbak: ['zand', 'rand', 'vuil', 'diep', 'ververs'], veld: ['mat', 'doel', 'vuil', 'vrij', 'net'], sport: ['heel', 'scherp', 'grond', 'vuil', 'vrij', 'vast', 'bout', 'slijt', 'rot', 'voet', 'papier'] }, GEWOON = ['heel', 'scherp', 'grond', 'vuil', 'vrij', 'vast', 'bout', 'slijt', 'rot', 'klem', 'voet', 'bord', 'papier'];
export const punten = (type, soort) => (LIJST[type] ?? GEWOON).filter(p => PUNT[p][1] <= ZWAAR.indexOf(soort));
export const vraag = p => PUNT[p]?.[0] ?? 'Iets anders';
/** Hoe vaak elke controle moet, in dagen. 0: deze controle doen we niet. */
export function keurInstel(b) { const uit = {}; for (const s of ZWAAR) { const v = b?.[s] ?? KEURING[s][2]; need(Number.isInteger(v) && v >= 0 && v <= 365, 'Kies 0 tot 365 dagen'); uit[s] = v; } return uit; }

const opDag = (a, b) => b.dag.localeCompare(a.dag) || (b.ts ?? 0) - (a.ts ?? 0);
/** Hoe een toestel ervoor staat. lijst: de keuringen van dit toestel. status: dicht, laat, nieuw (nog nooit gekeurd), straks (binnen twee weken) of goed. */
export function keurStand(lijst, inst, nu = Date.now()) {
  const l = [...lijst].sort(opDag), vandaag = dagVan(nu), soorten = {}, wie = ZWAAR.filter(s => inst[s]);
  for (const s of wie) { const k = l.find(y => ZWAAR.indexOf(y.soort) >= ZWAAR.indexOf(s)); soorten[s] = k ? { dag: k.dag, volgende: plusDag(k.dag, inst[s]), over: tussenDagen(vandaag, plusDag(k.dag, inst[s])) } : { dag: null, volgende: null, over: null }; }
  // Wat nu aan de beurt is: de zwaarste die te laat is, want die telt voor alles. Anders de eerstvolgende.
  const laat = wie.filter(s => soorten[s].over !== null && soorten[s].over <= 0), nooit = wie.filter(s => soorten[s].over === null), eerst = laat.at(-1) ?? nooit.at(-1) ?? wie.reduce((a, s) => a === null || soorten[s].over < soorten[a].over ? s : a, null);
  const status = l[0]?.uitslag === 'dicht' ? 'dicht' : wie.some(s => soorten[s].over !== null && soorten[s].over < 0) ? 'laat' : nooit.length ? 'nieuw' : eerst && soorten[eerst].over <= 14 ? 'straks' : 'goed';
  return { status, laatst: l[0] ?? null, soorten, eerst, over: eerst ? soorten[eerst].over : null };
}
/** Controleert een ingevulde keuring. Een keuring door een bureau heeft een eigen rapport, dus daar hoeft de lijst niet bij. */
export function keuringVan(b, type, nu = Date.now()) {
  need(Object.hasOwn(KEURING, b.soort ?? ''), 'Kies welke controle je doet'); const bureau = b.soort === 'jaar' ? tekst(b.bureau, 80, 'De naam van het bureau') : '', nodig = punten(type, b.soort), p = {};
  const dag = b.soort === 'jaar' && b.dag ? b.dag : dagVan(nu); need(isDag(dag) && dag <= dagVan(nu) && tussenDagen(dag, dagVan(nu)) <= 1830, 'Kies een dag die al geweest is');
  for (const q of nodig) { const v = b.punten?.[q]; if (v === undefined && bureau) continue; need(['goed', 'mis', 'nvt'].includes(v), 'Beantwoord eerst alle vragen'); p[q] = v; }
  need(Array.isArray(b.gebreken ?? []) && (b.gebreken ?? []).length <= 12, 'Hooguit 12 gebreken per keer');
  const gebreken = (b.gebreken ?? []).map(g => { need(g?.punt === 'anders' || nodig.includes(g?.punt), 'Dit punt hoort niet bij deze controle'); need(Object.hasOwn(ERNST, g.ernst ?? ''), 'Kies bij elk gebrek of het toestel open mag blijven'); need(!g.foto || isFoto(g.foto), 'Deze foto kan niet gebruikt worden'); const t = tekst(g.tekst, 200, 'De omschrijving'); need(t || g.foto, 'Schrijf op wat er mis is, of maak een foto'); return { punt: g.punt, ernst: g.ernst, tekst: t, foto: g.foto || '' }; });
  for (const [q, v] of Object.entries(p)) need(v !== 'mis' || gebreken.some(g => g.punt === q), 'Schrijf bij elk gebrek op wat er mis is');
  return { soort: b.soort, dag, punten: p, gebreken, uitslag: gebreken.some(g => g.ernst === 'dicht') ? 'dicht' : gebreken.length ? 'let' : 'goed', tekst: tekst(b.tekst, 500, 'De opmerking'), bureau };
}
const toestel = (k, id) => { const d = k.devices().find(y => String(y.id) === String(id)); need(d, BUITEN); need(keurbaar(d.type), 'Deze soort heeft geen keuring'); return d; };
/** Wanneer de gebreken zijn opgelost: { nummer van het probleem: tijdstip }. */
const opgelost = l => Object.fromEntries(l.filter(p => p.status === 'klaar').map(p => [p.id, p.klaar_ts ?? p.ts]));
export const keurRoutes = [
  // Alles van het laatste jaar, voor het overzicht en het rapport.
  ['GET', /^\/keuringen$/, 'werk|zgesch', async (k, _, b, q) => {
    const nu = Date.now(), van = nu - 400 * DAG, mee = new Set(k.devices().filter(d => keurbaar(d.type) && String(d.project) === q.get('project')).map(d => d.id)), [inst, l, p] = await Promise.all([k.instel('keuring'), mee.size ? k.tussen('keuringen', van, nu + DAG) : [], q.get('rapport') && mee.size ? k.tussen('problemen', van, nu + DAG) : []]);
    return { inst: keurInstel(inst), lijst: zonderNamen(k.me, l.filter(y => mee.has(y.device)).sort(opDag)), klaar: opgelost(p) };
  }],
  ['GET', /^\/keuringen\/(\d+)$/, 'werk|zgesch', async (k, id) => { const d = toestel(k, id), [inst, l, p] = await Promise.all([k.instel('keuring'), k.van('keuringen', d.id), k.van('problemen', d.id)]); return { inst: keurInstel(inst), lijst: zonderNamen(k.me, l.sort(opDag)), klaar: opgelost(p) }; }],
  ['POST', /^\/keuringen\/(\d+)$/, 'werk', async (k, id, b) => {
    const d = toestel(k, id), v = keuringVan(b, d.type, b.op ?? Date.now()), nr = /^\d{1,16}$/.test(b.id ?? '') ? Number(b.id) : k.id(), melden = heeft(k.me, 'meld'), gebreken = [];
    for (const [i, g] of v.gebreken.entries()) { // elk gebrek wordt meteen een probleem, zodat iemand het oppakt
      const pid = b.id ? nr + i + 1 : k.id(); if (g.foto) await k.zet('fotos', pid, { data: g.foto, by: k.me.name, ts: k.NU }); gebreken.push({ punt: g.punt, ernst: g.ernst, tekst: g.tekst, foto: !!g.foto, nr: pid, taak: melden });
      if (melden) await k.zet('problemen', pid, { soort: g.ernst === 'dicht' ? 'gevaar' : 'kapot', tekst: `Keuring: ${g.tekst || vraag(g.punt)}`, project: d.project, device: d.id, lat: d.lat, lng: d.lng, foto: !!g.foto, by: k.me.name, ts: k.NU, status: 'open' });
    }
    await k.zet('keuringen', nr, { ...v, gebreken, device: d.id, project: d.project, by: k.me.name, ts: k.NU }); return { id: nr, uitslag: v.uitslag };
  }],
  ['GET', /^\/keurfoto\/(\d+)$/, 'werk|zgesch', async (k, id) => ({ data: await k.foto(id) })],
  ['PUT', /^\/keurinstel$/, 'beheerder', async (k, _, b) => { await k.zetInstel('keuring', keurInstel(b)); return { ok: true }; }],
];
