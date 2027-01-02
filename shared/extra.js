// Problemen, uitgezette rondes, QR-stickers, bewonersmeldingen, huisstijl en rapporten. Eén uitwerking voor Firebase, de eigen server en de
// proefversie. Elk daarvan levert een 'kast' met: me, devices(), projects(), id(), NU, open(soort), klaar(soort), tussen(soort, van, tot),
// zet(soort, id, o), wijzig(soort, id, o), weg(soort, id), foto(id), bezoeken(van, tot) en stijl(o).
import { TYPES, heeftCode } from './types.js';
import { heeft, zonderNamen } from './rechten.js';
import { maakCode } from './bord.js';
import { legingRapport } from './schatting.js';
import { maandCijfers, rapportInstel } from './maandrapport.js';
import { keurRoutes } from './keuring.js';
import { resultaatRoutes } from './resultaat.js';
import { nlTijd } from './toets.js';
import { taakVan, heelKlaar } from './beurt.js';
import { BUITEN, magGeven } from './gebied.js';
import { leesSoorten, soortVan } from './kenmerk.js';
import { bestelRoutes } from './bestel.js';
import { veegRoutes } from './veeg.js';
import { kostenRoutes } from './assetkosten.js';
import { voertuigRoutes } from './voertuig.js';
import { isFoto } from './foto.js';
import { dagVan, isDag, planRoutes, tussenDagen } from './plan.js';

export const PROBLEEM = { kapot: 'Kapot of beschadigd', gevaar: 'Gevaarlijke situatie', groen: 'Dode takken of zieke plant', vol: 'Vol', naast: 'Afval ernaast', vies: 'Vies', graffiti: 'Graffiti of stickers', anders: 'Iets anders' };
/** Wat er aan deze soort asset kan mankeren. Zonder soort: een plek op de kaart. */
export const problemenVan = type => type === 'tree' || type && TYPES[type]?.groep === 'groen' ? ['groen', 'gevaar', 'kapot', 'vies', 'anders'] : TYPES[type]?.groep === 'afval' ? ['vol', 'kapot', 'naast', 'graffiti', 'anders'] : type ? ['kapot', 'gevaar', 'vies', 'graffiti', 'anders'] : ['kapot', 'gevaar', 'groen', 'naast', 'vies', 'graffiti', 'anders'];
export { FOTO_MAX, zetFotos } from './foto.js';
export const KLEUR = '#14803a', LOGO_MAX = 45e3;
const need = (ok, msg) => { if (!ok) throw new Error(msg); };
const tekst = (v, max, wat) => { v = String(v ?? '').trim(); need(v.length <= max, `${wat} is te lang, houd het onder ${max} tekens`); return v; };
export const leesBord = v => /^[0-9A-Z]{16}$/.test(v ?? '') ? v : null;
/** Controleert wat een bewoner instuurt. */
export function bewonerMelding(b) { need(Object.hasOwn(PROBLEEM, b.soort ?? ''), 'Kies wat er aan de hand is'); return { soort: b.soort, tekst: tekst(b.tekst, 300, 'Je toelichting') }; }
export function stijlVan(b) {
  need(/^#[0-9a-f]{6}$/i.test(b.kleur ?? ''), 'Kies een kleur');
  need(!b.logo || (/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(b.logo) && b.logo.length <= LOGO_MAX), 'Dit logo kan niet gebruikt worden, kies een kleiner bestand');
  return { kleur: b.kleur.toLowerCase(), logo: b.logo || '' };
}

const DAG = 864e5;
export { maandBegin } from './maandrapport.js';
/** Hoe ver een uitgezette ronde is. Een stop is klaar als er na het uitzetten is geleegd of water gegeven. */
/** Wanneer er bij deze bak is gemeld dat hij vol is, zolang die melding openstaat. */
export const volGemeld = (k, id) => [...k.open('problemen'), ...k.open('bewoners')].filter(p => p.device === id && p.soort === 'vol').map(p => p.ts ?? Date.now());
/** Een leging lost de open meldingen op dat de bak vol is. */
export async function geleegd(k, id, ts = Date.now()) {
  for (const s of ['problemen', 'bewoners']) for (const p of k.open(s).filter(p => p.device === id && p.soort === 'vol' && (p.ts ?? 0) <= ts + 6e4)) try { await k.wijzig(s, p.id, { status: 'klaar', klaar_by: k.me.name, klaar_ts: k.NU }); } catch { /* een collega was net eerder */ }
}
/** Een sticker met een code die niet te raden is. */
/** De geheime code in de link op een sticker: 75 bits willekeur plus een controleteken. Zegt niets over de asset en is niet te raden. */
export const nieuwBord = () => maakCode([...crypto.getRandomValues(new Uint8Array(15))].map(x => x & 31));
/** Zo lang blijft een opgeloste melding staan. */
export const BEWAAR_MELDING = 365 * 864e5;
export async function opruimen(k) {
  for (const s of ['problemen', 'bewoners']) for (const p of await k.oud(s, Date.now() - BEWAAR_MELDING)) { if (p.foto) await k.weg('fotos', p.id); await k.weg(s, p.id); }
}
/** Is de ronde maar voor een paar soorten gras, dan is een samengevoegd veld klaar als die vakken gemaaid zijn. vind: geeft de asset bij een nummer. */
const deelsKlaar = (rit, d) => { const l = (d?.beurt?.vakken ?? []).filter(v => rit.soorten.includes(soortVan(d, v.k))); return l.length > 0 && l.every(v => v.ts >= rit.ts); };
export const voortgang = (rit, visits, vind) => { const klaar = rit.stops.filter(id => visits.some(v => v.device === id && v.ts >= rit.ts) || rit.soorten && vind && deelsKlaar(rit, vind(id))); return { klaar, over: rit.stops.filter(id => !klaar.includes(id)) }; };

/** Wat iemand ziet die een geblokkeerde QR-code scant. */
export const GEBLOKKEERD = 'Deze code is geblokkeerd en werkt niet meer.';
const ritDatum = d => { need(isDag(d) && Math.abs(tussenDagen(dagVan(Date.now()), d)) <= 3660, 'Kies een datum'); return d; };
/** Wat er in de toestand bij komt. */
export function extraStand(k, visits) {
  const eigen = k.open('problemen'), ids = new Set(k.open('bewoners').map(b => b.device)), plek = new Map(ids.size ? k.devices().filter(d => ids.has(d.id)).map(d => [d.id, d]) : []), bewoner = k.open('bewoners').flatMap(b => { const d = plek.get(b.device); return d ? [{ ...b, bewoner: true, project: d.project, lat: d.lat, lng: d.lng }] : []; });
  return { problemen: [...eigen, ...bewoner].sort((a, b) => b.ts - a.ts), ritten: k.open('ritten').sort((a, b) => b.ts - a.ts), klussen: k.open('klussen'), veegroutes: k.open('veegroutes') ?? [], gebieden: k.open('gebieden') ?? [], visits: visits.filter(heelKlaar),
    borden: Object.fromEntries(k.open('borden').map(b => [b.device, b.id])), geblokkeerd: k.open('borden').filter(b => b.blok).map(b => b.device), nfc: k.open('borden').filter(b => b.nfc).map(b => b.device) };
}

/** Een probleem hoort bij een asset of een plek; wie een gebied heeft, ziet alleen wat daarbinnen ligt. */
const zichtbaar = (k, p) => !k.perk || (p.device ? k.devices().some(d => d.id === p.device) : k.perk(p));
const hier = (k, id, bewoner) => { if (!k.perk) return; const p = k.open(bewoner ? 'bewoners' : 'problemen').find(y => String(y.id) === String(id)); need(p && zichtbaar(k, p), BUITEN); };

/** [methode, pad, rol, afhandeling(kast, id, invoer, vraag)] */
export const extraRoutes = [
  ...planRoutes, ...bestelRoutes, ...kostenRoutes, ...voertuigRoutes, ...keurRoutes, ...resultaatRoutes, ...veegRoutes,
  ['GET', /^\/fotos\/(\w{2,24}[vn])$/, 'zgesch|zplan', async (k, id) => ({ data: await k.foto(id) })], // voor (v) of na (n) het werk
  ['POST', /^\/problemen$/, 'meld', async (k, _, b) => {
    const { soort, tekst: t } = bewonerMelding(b), d = b.device && k.devices().find(x => x.id === b.device), p = d?.project ?? k.projects().find(x => x.id === b.project)?.id;
    need(p, 'Project niet gevonden'); const lat = d?.lat ?? b.lat, lng = d?.lng ?? b.lng;
    need(Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180, 'Kies de plek op de kaart'); need(d || !k.perk || k.perk({ lat, lng }), BUITEN);
    need(soort !== 'anders' || t, 'Vertel kort wat er aan de hand is');
    need(!b.foto || isFoto(b.foto), 'Deze foto kan niet gebruikt worden');
    const id = /^\d{1,17}$/.test(b.id ?? '') ? Number(b.id) : k.id();
    if (b.foto) await k.zet('fotos', id, { data: b.foto, by: k.me.name, ts: k.NU });
    await k.zet('problemen', id, { soort, tekst: t, project: p, device: d?.id ?? null, lat, lng, foto: !!b.foto, by: k.me.name, ts: k.NU, status: 'open' });
    return { id };
  }],
  ['GET', /^\/problemen\/klaar$/, 'zprob', async k => {
    const l = await Promise.all([k.klaar('problemen'), k.klaar('bewoners')]);
    return zonderNamen(k.me, [...l[0].filter(p => zichtbaar(k, p)), ...l[1].flatMap(b => { const d = k.devices().find(x => x.id === b.device); return d ? [{ ...b, bewoner: true, project: d.project }] : []; })].sort((a, b) => b.klaar_ts - a.klaar_ts).slice(0, 60));
  }],
  ['GET', /^\/problemen\/(\d+)\/foto$/, 'zprob', async (k, id) => ({ data: await k.foto(id) })],
  ['POST', /^\/problemen\/(\d+)\/klaar$/, 'oplos', async (k, id, b) => { hier(k, id, b.bewoner); await k.wijzig(b.bewoner ? 'bewoners' : 'problemen', id, { status: 'klaar', klaar_by: k.me.name, klaar_ts: k.NU }); return { ok: true }; }],
  ['DELETE', /^\/problemen\/(\d+)$/, 'weg', async (k, id, _, q) => { const b = q.get('bewoner'); hier(k, id, b); if (!b && await k.foto(id).catch(() => null)) await k.weg('fotos', id); await k.weg(b ? 'bewoners' : 'problemen', id); return { ok: true }; }],

  ['GET', /^\/ritten\/klaar$/, 'zronde', async k => zonderNamen(k.me, (await k.klaar('ritten')).filter(r => heeft(k.me, 'zteam') || String(r.voor) === String(k.me.id)))],
  ['POST', /^\/ritten$/, 'vrij|ronde', async (k, _, b) => {
    const stops = [...new Set(b.stops ?? [])]; need(stops.length > 0 && stops.length <= 100, 'Kies 1 tot 100 stops');
    const l = stops.map(id => k.devices().find(d => d.id === id)); need(l.every(d => d && d.project === l[0].project), 'Deze stops horen niet bij hetzelfde project');
    const naam = tekst(b.naam, 80, 'De naam'); need(naam, 'Geef de ronde een naam');
    need(String(b.voor) === String(k.me.id) || heeft(k.me, 'ronde'), 'Je mag geen ronde aan een ander geven');
    magGeven(k, b.voor, b.voor_naam, l); const id = k.id(), soorten = leesSoorten(b.soorten, need); await k.zet('ritten', id, { naam, project: l[0].project, stops, ...(soorten && { soorten }), dag: ritDatum(b.dag ?? dagVan(Date.now())), voor: b.voor, voor_naam: String(b.voor) === String(k.me.id) ? k.me.name : tekst(b.voor_naam, 120, 'De naam'), by: k.me.name, ts: k.NU, status: 'open' });
    return { id };
  }],
  ['PUT', /^\/ritten\/(\d+)$/, 'ronde', async (k, id, b) => { // naar een andere dag of een andere medewerker
    const naam = tekst(b.naam, 80, 'De naam'); need(naam, 'Geef de ronde een naam'); need(b.voor, 'Kies een medewerker'); const stops = new Set(k.open('ritten').find(y => String(y.id) === id)?.stops); magGeven(k, b.voor, b.voor_naam, k.devices().filter(d => stops.has(d.id)));
    await k.wijzig('ritten', id, { naam, dag: ritDatum(b.dag), voor: b.voor, voor_naam: tekst(b.voor_naam, 120, 'De naam') }); return { ok: true };
  }],
  ['PUT', /^\/ritten\/(\d+)\/stops$/, 'ronde', async (k, id, b) => { // bakken die kunnen wachten eruit; erbij zetten kan niet
    const r = k.open('ritten').find(y => String(y.id) === id); need(r, 'Niet gevonden'); const l = new Set(b.stops ?? []), stops = r.stops.filter(y => l.has(y)); need(stops.length > 0, 'Er moet minstens één stop overblijven'); need(stops.length < r.stops.length, 'Er verandert niets'); await k.wijzig('ritten', id, { stops }); return { ok: true };
  }],
  ['DELETE', /^\/ritten\/(\d+)$/, 'ronde|weg|vrij', async (k, id) => { const r = k.open('ritten').find(y => String(y.id) === id); need(r, 'Niet gevonden'); need(heeft(k.me, 'ronde|weg') || String(r.voor) === String(k.me.id), 'Deze ronde is van een collega'); await k.weg('ritten', id); return { ok: true }; }],
  ['POST', /^\/ritten\/(\d+)\/klaar$/, 'werk|ronde', async (k, id) => { const r = k.open('ritten').find(y => String(y.id) === id); need(r, 'Niet gevonden'); need(String(r.voor) === String(k.me.id) || heeft(k.me, 'ronde|vrij'), 'Deze ronde is van een collega'); await k.wijzig('ritten', id, { status: 'klaar', klaar_by: k.me.name, klaar_ts: k.NU }); return { ok: true }; }],

  ['POST', /^\/borden$/, 'code|plaats', async (k, _, b) => { // maakt een code voor elke asset die er nog geen heeft; de sticker is openbaar, dus de naam van de asset staat er niet in
    const heb = new Set(k.open('borden').map(x => x.device)), nodig = k.devices().filter(d => (b.devices ?? []).includes(d.id) && heeftCode(d.type) && !heb.has(d.id));
    for (const d of nodig) await k.zet('borden', nieuwBord(), { device: d.id, naam: TYPES[d.type].label, soort: d.type });
    return { nieuw: nodig.length };
  }],
  ['POST', /^\/borden\/(\d+)\/blok$/, 'blok', async (k, id, b) => { // een misbruikte of verdwenen sticker: scannen doet niets meer, tot de beheerder hem weer aanzet
    const x = k.open('borden').find(y => y.device === Number(id) && zichtbaar(k, y)); need(x, 'Deze asset heeft nog geen QR-code'); await k.wijzig('borden', x.id, { blok: !!b?.aan }); return { ok: true };
  }],
  ['POST', /^\/borden\/(\d+)\/nfc$/, 'code', async (k, id) => { // op de tag staat de link van deze code; bij een nieuwe code vervalt de koppeling dus vanzelf
    const b = k.open('borden').find(y => y.device === Number(id) && zichtbaar(k, y)); need(b, 'Deze asset heeft nog geen code'); need(!b.blok, GEBLOKKEERD); await k.wijzig('borden', b.id, { nfc: true }); return { ok: true };
  }],
  ['POST', /^\/borden\/(\d+)\/nieuw$/, 'blok', async (k, id) => { // een gekopieerde sticker: de oude link stopt voorgoed. Eerst weg, want gaat het daarna mis, dan maakt /borden er vanzelf een
    const d = k.devices().find(y => y.id === Number(id)); need(d, 'Deze asset bestaat niet meer'); need(heeftCode(d.type), 'Deze soort heeft geen QR-code');
    for (const b of k.open('borden').filter(y => y.device === d.id)) await k.weg('borden', b.id);
    await k.zet('borden', nieuwBord(), { device: d.id, naam: TYPES[d.type].label, soort: d.type }); return { ok: true };
  }],
  ['PUT', /^\/stijl$/, 'stijl', async (k, _, b) => { await k.stijl(stijlVan(b)); return { ok: true }; }],

  // Hoe vaak elke bak is geleegd en hoe vol hij dan was.
  ['GET', /^\/report$/, 'zgesch|zanalyse|zdash', async (k, _, b, q) => {
    const nu = Date.now(), van = nu - ({ '30d': 30, '90d': 90 }[q.get('range')] ?? 7) * DAG, alle = (await k.bezoeken(van, nu)).filter(v => v.kijk || heelKlaar(v));
    return k.devices().filter(d => d.type === 'bin' && !d.config.public && String(d.project) === q.get('project') && (!q.get('device') || String(d.id) === q.get('device')))
      .map(d => ({ id: d.id, ...legingRapport(alle.filter(v => v.device === d.id), van, nu + 1, d.config.vol_dagen) }));
  }],
  ['GET', /^\/maand$/, 'kijker', async (k, _, b, q) => {
    need(!k.me.zonder?.includes('rapport'), 'Het maandrapport zit niet in jullie abonnement'); need(heeft(k.me, 'export'), 'Hiervoor heb je geen rechten');
    const soort = q.get('kosten') === '1' && heeft(k.me, 'zanalyse'); return maandCijfers(k, q.get('project'), q.get('maand'), { zichtbaar: p => zichtbaar(k, p), kosten: soort });
  }],
  // Elke maand vanzelf per mail: aan of uit, met of zonder kosten, en wie er nog meer een krijgt.
  ['GET', /^\/rapportinstel$/, 'beheerder', async k => rapportInstel(await k.instel('rapport'))],
  ['PUT', /^\/rapportinstel$/, 'beheerder', async (k, _, b) => { await k.zetInstel('rapport', rapportInstel(b)); return { ok: true }; }],
];
export async function extraRoute(k, method, pad, body, vraag) {
  for (const [m, re, rol, fn] of extraRoutes) { const x = m === method && re.exec(pad); if (!x) continue;
    need(heeft(k.me, rol), 'Hiervoor heb je geen rechten'); return { uit: await fn(k, x[1], body ?? {}, vraag) }; }
  return null;
}
