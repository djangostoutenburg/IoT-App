// De demo op /demo: de echte app met verzonnen gegevens. Alles staat alleen in het geheugen. Ververs je de pagina, dan begint hij opnieuw.
import { PLEKKEN } from './demo-plekken.js';
import { SPOOR } from './demo-spoor.js';
import { VEEG } from './demo-veeg.js';
import { demoauto } from './demorit.js';
import { limiet } from './shared/abonnement.js';
import { nieuwBord } from './shared/extra.js';
import { punten as keurpunten } from './shared/keuring.js';
import { dagVan, plusDag } from './shared/plan.js';
import { ALLES } from './shared/rechten.js';
import { TYPES, heeftCode } from './shared/types.js';
import { leesStukken, omtrek, pakKlaar, rekenen } from './shared/veeg.js';
import { vakkenVan, vlakkenUit } from './shared/vorm.js';

const DAG = 864e5, nu = Date.now(); let zaad = 7; const kans = () => { zaad = (zaad * 16807) % 2147483647; return zaad / 2147483647; }, uit = l => l[Math.floor(kans() * l.length)]; // steeds dezelfde "toevallige" keuzes
const TEAM = [{ id: 'd1', name: 'Noor (voorbeeld)', role: 'medewerker' }, { id: 'd2', name: 'Daan (voorbeeld)', role: 'medewerker' }, { id: 'd3', name: 'Mila (voorbeeld)', role: 'medewerker' }].map((u, i) => ({ ...u, email: `collega${i + 1}@voorbeeld.invalid`, org: 0 }));
const STRAAT = ['bij het park', 'bij de school', 'bij het plein', 'langs de singel', 'bij de winkels', 'bij de halte', 'langs het fietspad', 'bij de brug'], BOOM = ['Winterlinde', 'Zomereik', 'Veldesdoorn', 'Haagbeuk', 'Gewone plataan'];
const PLEK = PLEKKEN.reduce((s, p) => [s[0] + p[1] / PLEKKEN.length, s[1] + p[2] / PLEKKEN.length], [0, 0]);

const teller = {}, visits = {}, borden = []; let id = 100;
const devices = PLEKKEN.map(([type, lat, lng, vorm]) => {
  const t = TYPES[type], n = teller[type] = (teller[type] ?? 0) + 1, d = { id: id++, project: 1, type, name: `${t.label} ${n} ${uit(STRAAT)}`, lat, lng, config: { nummer: `${type.slice(0, 2).toUpperCase()}-${String(n).padStart(3, '0')}`, ...(type === 'gras' && { beheer: ['extensief', 'bloemrijk', 'gazon', 'intensief', 'ruw'][n % 5], niveau: 'B', ...(n % 5 < 2 && { kenmerk: ['afvoer'] }) }), jaar: 2012 + Math.floor(kans() * 13), ...(vorm && { vorm }), ...(type === 'tree' && { merk: uit(BOOM) }) } };
  if (heeftCode(type)) borden.push({ id: nieuwBord(), device: d.id, naam: t.label, soort: type });
  const wie = () => uit(TEAM).name;
  if (type === 'bin') { // elke bak heeft een eigen tempo; daaruit leert de app wanneer hij weer vol is
    const tempo = 3 + kans() * 8, deel = .1 + kans() * .95, l = []; let ts = nu - deel * tempo * DAG;
    for (let i = 0; i < 7; i++) { l.push({ by: wie(), ts: Math.round(ts), vol: uit([75, 100, 100]) }); ts -= tempo * DAG * (.85 + kans() * .3); }
    visits[d.id] = l; d.config.vol_dagen = Math.round(tempo);
  } else { // meestal op tijd, een enkele keer te laat
    const om = t.dagen, deel = kans() < .07 ? 1.02 + kans() * .2 : .05 + kans() * .8; d.config.laatst = Math.round(nu - deel * om * DAG); visits[d.id] = [0, 1, 2].map(i => ({ by: wie(), ts: Math.round(d.config.laatst - i * om * DAG) }));
  }
  return d;
});
{ // van het eerste grasveld is een deel van de vakken vanochtend gemaaid
  const g = devices.find(d => d.type === 'gras'); if (g) vakkenVan(g.config.vorm).forEach((v, i, l) => i < l.length * .6 && visits[g.id].unshift({ by: TEAM[1].name, ts: nu - 3 * 36e5, vak: v.k }));
}
// Verder terug in de tijd ging het minder goed: later geleegd, vaker te laat. Zo laat het scherm Resultaat een verschil zien.
const eerder = devices.flatMap(d => { const om = d.type === 'bin' ? d.config.vol_dagen : TYPES[d.type].dagen, l = [], naam = uit(TEAM).name; if (!om) return l; let ts = Math.min(...visits[d.id].map(v => v.ts)); while (ts > nu - 200 * DAG) { const ver = Math.min(1, (nu - ts) / (150 * DAG)); ts -= om * DAG * (.8 + ver * (.3 + kans() * .5)); l.push({ device: d.id, by: naam, ts: Math.round(ts), ...(d.type === 'bin' && { vol: 100 }) }); } return l; });
const wijken = (() => { const la = devices.map(d => d.lat), ln = devices.map(d => d.lng), a = Math.min(...la) - 6e-4, b = Math.max(...la) + 6e-4, c = Math.min(...ln) - 9e-4, e = Math.max(...ln) + 9e-4, m = [PLEK[1] + (e - c) * .04, PLEK[0] - (b - a) * .03], n = [c + (e - c) * .56, b], z = [c + (e - c) * .44, a], w = [c, a + (b - a) * .43], o = [e, a + (b - a) * .56]; return [['Noordwest', [[c, b], n, m, w]], ['Noordoost', [n, [e, b], o, m]], ['Zuidoost', [m, o, [e, a], z]], ['Zuidwest', [w, m, z, [c, a]]]].map(([naam, r]) => ({ naam: naam + ' (voorbeeld)', vorm: vlakkenUit({ type: 'Polygon', coordinates: [[...r, r[0]]] }) })); })();
// De demo vraagt niet waar je bent: je staat zogenaamd in de voorbeeldwijk, zodat rondes en navigatie werken.
const AUTO = demoauto(PLEK); Object.defineProperty(navigator, 'geolocation', { configurable: true, value: AUTO.gps });
const van = (type, n) => devices.filter(d => d.type === type)[n], probleem = (d, soort, tekst, uren, extra) => ({ id: id++, soort, tekst, project: 1, device: d.id, lat: d.lat, lng: d.lng, foto: false, by: uit(TEAM).name, ts: nu - uren * 36e5, status: 'open', ...extra });
const burger = (d, soort, tekst, uren, extra) => ({ id: id++, soort, tekst, device: d.id, bord: borden.find(b => b.device === d.id)?.id, ts: Math.round(nu - uren * 36e5), status: 'open', ...extra });
const klaar = (d, soort, tekst, dagen) => probleem(d, soort, tekst, dagen * 24, { status: 'klaar', klaar_by: uit(TEAM).name, klaar_ts: nu - (dagen - 1) * DAG });
const WIE = sessionStorage.getItem('bor-demo') === 'vrij' ? 'Sam (voorbeeld)' : 'Bezoeker', dag = n => plusDag(dagVan(nu), n), KLUS = (d, titel, wanneer, wie) => ({ id: id++, titel, project: 1, device: d.id, dag: wanneer, notitie: '', voor: wie?.id ?? '', voor_naam: wie?.name ?? '', by: WIE, ts: nu - DAG, status: 'open' });
const VRIJ = sessionStorage.getItem('bor-demo') === 'vrij', me = { id: 0, name: VRIJ ? 'Sam (voorbeeld)' : 'Bezoeker', email: 'demo@voorbeeld.invalid', role: 'beheerder', rechten: ALLES, hoofd: false, tot: 0, zonder: VRIJ ? [] : ['project', 'stijl', 'pas', 'weg', 'code', 'blok', 'regels'], org: 0 }, org = { name: 'Voorbeeldgemeente', plan: 'team', extra: {}, zonder: [], vanaf: 0, tot: 0, demo: false, has_token: false, webhook_url: null };
let regel = 1; const KOSTEN = { uur: 6500, soorten: { bin: { min: 6, mat: 40, rep: 4500, koop: 65000, jaren: 12 }, tree: { min: 12, mat: 150, rep: 9000, koop: 45000, jaren: 60 }, bank: { min: 20, mat: 500, rep: 8500, koop: 90000, jaren: 15 }, speeltoestel: { min: 45, mat: 1000, rep: 28000, koop: 450000, jaren: 15 } } }; // voorbeeldbedragen, het scherm zegt dat erbij
// Veegroutes over echte wegen; wie ze veegt, wanneer en hoe ver is verzonnen.
const veeg = VEEG.map(([naam, gebied, stukken], i) => {
  const l = leesStukken(stukken), machine = [{ hoe: 'goot', breed: 2, kmu: 8 }, { hoe: 'goot', breed: 1.2, kmu: 5 }, { hoe: 'vlak', breed: 1.2, kmu: 5 }][i], m = rekenen(l, machine), u = TEAM[i], lat = l.reduce((s, q) => s + q.lat, 0) / l.length, lng = l.reduce((s, q) => s + q.lng, 0) / l.length;
  return { kaart: { id: 700 + i, stukken, gebied, by: WIE, ts: nu }, route: { id: 700 + i, naam: `${naam} (voorbeeld)`, kleur: ['#14803a', '#1565c0', '#b8175c'][i], notitie: i ? '' : 'Bij de school pas na negen uur', dag: dag([0, 1, 4][i]), elke: [7, 14, 7][i], voor: u.id, voor_naam: u.name, machine, n: l.length, meters: Math.round(m.veeg), min: Math.round(m.min), m2: Math.round(m.m2), soorten: Object.keys(m.per).join(''), omtrek: omtrek(l, JSON.parse(gebied)), lat, lng, project: 1, versie: 1, beurt: i ? null : { klaar: SPOOR.klaar, n: SPOOR.n, deel: SPOOR.deel, begin: nu - 40 * 6e4, op: nu - 2 * 6e4, by: u.name }, laatst: nu - 7 * DAG, laatst_by: u.name, by: WIE, ts: nu - 60 * DAG, status: 'open' },
    log: [7, 14, 21].map((d, k) => ({ id: 710 + i * 10 + k, route: 700 + i, project: 1, naam, dag: dag(-d), begin: nu - d * DAG - (m.min + 20 + k * 9) * 6e4, eind: nu - d * DAG, n: k === 1 ? Math.floor(l.length * .9) : l.length, van: l.length, meters: Math.round(m.veeg), notitie: k === 1 ? 'Een straat was afgesloten' : '', by: u.name, ts: nu - d * DAG })) };
});
window.borDemo = {
  wijken, auto: AUTO, vrij: VRIJ, // het hoofdaccount geeft zelf een demo: alles werkt, zonder rondleiding
  state: { me, org: { ...org, limiet: limiet(org) }, tiles: 'pdok', projects: [], devices: [], alerts: [], problemen: [], ritten: [], klussen: [], visits: [], borden: {}, geblokkeerd: [], nfc: [], rules: Object.entries(TYPES).flatMap(([type, t]) => t.rules.map(r => ({ id: regel++, type, ...r, enabled: 1 }))) },
  keep: {
    next: 5000, kosten: KOSTEN, eerder, instel: { resultaat: { vast: 2, km: null, min: null, liter: null, maanden: {} } }, team: TEAM, devices, visits, projects: [{ id: 1, kind: 'wijk', name: 'Voorbeeldwijk', lat: PLEK[0], lng: PLEK[1], zoom: 15 }],
    zaken: {
      veegroutes: veeg.map(v => v.route), veegkaarten: veeg.map(v => v.kaart), veegsporen: [{ id: 700, route: 700, uid: String(veeg[0].route.voor), spoor: SPOOR.spoor, begin: veeg[0].route.beurt.begin, op: veeg[0].route.beurt.op, by: veeg[0].route.voor_naam, ts: nu }], veeglog: veeg.flatMap(v => v.log),
      momenten: [1, 2, 3, 4, 5, 6, 7, 8].flatMap(n => { const d = new Date(nu); d.setDate(d.getDate() + n); return [0, 6].includes(d.getDay()) ? [] : [600, 630, 840, 870].map(m => ({ ts: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, m).getTime(), uid: '', ticket: '' })); }),
      tickets: [{ id: 't1', uid: '0', soort: 'vraag', titel: 'Kunnen we ook lantaarnpalen toevoegen?', tel: '', toestel: '', orgnaam: org.name, naam: me.name, email: me.email, status: 'antwoord', gelezen: false, ts: nu - DAG, laatst: nu - 2 * 36e5, berichten: [{ van: 'klant', naam: me.name, tekst: 'We willen ook onze lantaarnpalen bijhouden. Kan dat?', ts: nu - DAG }, { van: 'bor', naam: 'Hulp', tekst: 'Ja, kies bij Asset plaatsen voor Lichtmast. Je kunt ze ook in één keer overnemen van de kaart.', ts: nu - 2 * 36e5 }] }],
      keuringen: devices.filter(d => ['speeltoestel', 'zandbak', 'sport'].includes(d.type)).flatMap((d, i) => i % 7 === 6 ? [] : [[i % 5 === 3 ? 41 : 4 + i * 3 % 22, 'visueel'], [30 + i * 5 % 55, 'functie'], [120 + i * 17 % 200, 'jaar']].map(([n, soort], j) => {
        const mis = j === 0 && i === 1 ? [{ punt: 'slijt', ernst: 'dicht', tekst: 'Ketting van de schommel is bijna door', foto: false, nr: 0, taak: false }] : j === 0 && i === 4 ? [{ punt: 'vuil', ernst: 'let', tekst: 'Blad en takjes op de ondergrond', foto: false, nr: 0, taak: false }] : [], p = keurpunten(d.type, soort);
        return { id: id++, device: d.id, project: 1, soort, dag: dag(-n), punten: Object.fromEntries(p.map(q => [q, mis.some(g => g.punt === q) ? 'mis' : 'goed'])), gebreken: mis.filter(g => p.includes(g.punt)), uitslag: mis.some(g => g.ernst === 'dicht') ? 'dicht' : mis.length ? 'let' : 'goed', tekst: '', bureau: soort === 'jaar' ? 'Keuringsbureau (voorbeeld)' : '', by: TEAM[2].name, ts: nu - n * DAG };
      })),
      borden, problemen: [probleem(van('speeltoestel', 2), 'kapot', 'Schommel hangt scheef', 5), probleem(van('bank', 4), 'graffiti', 'Achterkant beklad', 26), probleem(van('bin', 3), 'naast', 'Twee zakken naast de bak', 3), probleem(van('tree', 9), 'groen', 'Tak hangt laag over het pad', 49),
        klaar(van('abri', 1), 'kapot', 'Ruit gebarsten', 6), klaar(van('bin', 8), 'kapot', 'Klep klemt', 9), klaar(van('licht', 2), 'kapot', 'Lamp doet het niet', 12), ...[['bank', 2, 150, 60], ['bin', 5, 140, 50], ['fiets', 0, 130, 45], ['speeltoestel', 3, 120, 30], ['bank', 7, 110, 35], ['bin', 11, 95, 20]].filter(([t, n]) => van(t, n)).map(([t, n, oud, duur]) => probleem(van(t, n), t === 'speeltoestel' ? 'gevaar' : 'kapot', 'Beschadigd', oud * 24, { status: 'klaar', klaar_by: TEAM[0].name, klaar_ts: nu - (oud - duur) * DAG }))],
      // Door bewoners gemeld via de QR-sticker: anoniem, dus zonder naam.
      bewoners: [burger(van('bin', 0), 'vol', 'Er past niets meer bij, het waait eruit', .4), burger(van('bank', 6), 'kapot', 'Er is een plank los', 7), burger(van('speeltoestel', 6), 'gevaar', 'Er steekt een schroef uit', 30, { status: 'klaar', klaar_by: TEAM[1].name, klaar_ts: nu - 25 * 36e5 })],
      ritten: [['Prullenbakken centrum', 0, 0, 'bin', 0, 6], ['Bomen water geven', 1, 0, 'tree', 0, 5], ['Speeltoestellen nalopen', 2, 1, 'speeltoestel', 0, 4], ['Prullenbakken noord', 0, 2, 'bin', 6, 5], ['Bankjes controleren', 2, 3, 'bank', 0, 5]].map(([naam, wie, over, soort, vanaf, n]) => ({ id: id++, naam, project: 1, stops: devices.filter(d => d.type === soort).slice(vanaf, vanaf + n).map(d => d.id), dag: dag(over), voor: TEAM[wie].id, voor_naam: TEAM[wie].name, by: WIE, ts: nu - 6e4, status: 'open' })),
      klussen: [{ id: id++, titel: '', notitie: '', device: null, project: 1, dag: dag(0), voor: '', voor_naam: '', vast: Object.fromEntries([['legen', 0], ['water', 1], ['maaien', 1], ['controle', 2]].map(([t, i]) => [t, { voor: TEAM[i].id, voor_naam: TEAM[i].name }])), by: WIE, ts: nu - DAG, status: 'open' }, KLUS(van('bank', 1), 'Losse plank vastzetten', dag(0), TEAM[0]), KLUS(van('plantvak', 0), 'Nieuwe planten zetten', dag(1), TEAM[1]), KLUS(van('fiets', 2), 'Weesfietsen labelen', dag(3), null)],
    },
  },
};
await import('./preview.js');
