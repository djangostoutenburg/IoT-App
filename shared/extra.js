// Problemen, uitgezette rondes, QR-stickers, bewonersmeldingen, huisstijl en rapporten. Eén uitwerking voor Firebase, de eigen server en de
// proefversie. Elk daarvan levert een 'kast' met: me, devices(), projects(), id(), NU, open(soort), klaar(soort), tussen(soort, van, tot),
// zet(soort, id, o), wijzig(soort, id, o), weg(soort, id), foto(id), berichten(device, van, tot) en stijl(o).
import { ROLES } from './types.js';
import { maakCode } from './bord.js';
import { gezondheid, nlTijd, rapport } from './toets.js';

export const PROBLEEM = { kapot: 'Bak is kapot', graffiti: 'Graffiti of stickers', naast: 'Afval naast de bak', vol: 'Bak is vol', anders: 'Iets anders' };
export const KLEUR = '#14803a', FOTO_MAX = 480e3, LOGO_MAX = 45e3;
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
/** Begin van een maand in Nederlandse tijd. m telt vanaf 1 en mag 13 zijn. */
export function maandBegin(j, m) { const t = Date.UTC(j, m - 1, 1) - 3600e3; return nlTijd(t).uur === 0 ? t : t - 3600e3; }
/** Hoe ver een uitgezette ronde is. Een stop is klaar als er na het uitzetten is geleegd of water gegeven. */
export const voortgang = (rit, visits) => { const klaar = rit.stops.filter(id => visits.some(v => v.device === id && v.ts >= rit.ts)); return { klaar, over: rit.stops.filter(id => !klaar.includes(id)) }; };

/** Wat er in de toestand bij komt. */
export function extraStand(k, visits) {
  const eigen = k.open('problemen'), bewoner = k.open('bewoners').flatMap(b => { const d = k.devices().find(x => x.id === b.device); return d ? [{ ...b, bewoner: true, project: d.project, lat: d.lat, lng: d.lng }] : []; });
  return { problemen: [...eigen, ...bewoner].sort((a, b) => b.ts - a.ts), ritten: k.open('ritten').sort((a, b) => b.ts - a.ts), visits,
    borden: Object.fromEntries(k.open('borden').map(b => [b.device, b.id])) };
}

/** [methode, pad, rol, afhandeling(kast, id, invoer, vraag)] */
export const extraRoutes = [
  ['POST', /^\/problemen$/, 'medewerker', async (k, _, b) => {
    const { soort, tekst: t } = bewonerMelding(b), d = b.device && k.devices().find(x => x.id === b.device), p = d?.project ?? k.projects().find(x => x.id === b.project)?.id;
    need(p, 'Project niet gevonden'); const lat = d?.lat ?? b.lat, lng = d?.lng ?? b.lng;
    need(Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180, 'Kies de plek op de kaart');
    need(soort !== 'anders' || t, 'Vertel kort wat er aan de hand is');
    need(!b.foto || (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(b.foto) && b.foto.length <= FOTO_MAX), 'Deze foto kan niet gebruikt worden');
    const id = /^\d{1,17}$/.test(b.id ?? '') ? Number(b.id) : k.id();
    if (b.foto) await k.zet('fotos', id, { data: b.foto, by: k.me.name, ts: k.NU });
    await k.zet('problemen', id, { soort, tekst: t, project: p, device: d?.id ?? null, lat, lng, foto: !!b.foto, by: k.me.name, ts: k.NU, status: 'open' });
    return { id };
  }],
  ['GET', /^\/problemen\/klaar$/, 'kijker', async k => {
    const l = await Promise.all([k.klaar('problemen'), k.klaar('bewoners')]);
    return [...l[0], ...l[1].flatMap(b => { const d = k.devices().find(x => x.id === b.device); return d ? [{ ...b, bewoner: true, project: d.project }] : []; })].sort((a, b) => b.klaar_ts - a.klaar_ts).slice(0, 60);
  }],
  ['GET', /^\/problemen\/(\d+)\/foto$/, 'kijker', async (k, id) => ({ data: await k.foto(id) })],
  ['POST', /^\/problemen\/(\d+)\/klaar$/, 'medewerker', async (k, id, b) => { await k.wijzig(b.bewoner ? 'bewoners' : 'problemen', id, { status: 'klaar', klaar_by: k.me.name, klaar_ts: k.NU }); return { ok: true }; }],
  ['DELETE', /^\/problemen\/(\d+)$/, 'beheerder', async (k, id, _, q) => { const b = q.get('bewoner'); if (!b && await k.foto(id).catch(() => null)) await k.weg('fotos', id); await k.weg(b ? 'bewoners' : 'problemen', id); return { ok: true }; }],

  ['POST', /^\/ritten$/, 'medewerker', async (k, _, b) => {
    const stops = [...new Set(b.stops ?? [])]; need(stops.length > 0 && stops.length <= 100, 'Kies 1 tot 100 stops');
    const l = stops.map(id => k.devices().find(d => d.id === id)); need(l.every(d => d && d.project === l[0].project), 'Deze stops horen niet bij hetzelfde project');
    const naam = tekst(b.naam, 80, 'De naam'); need(naam, 'Geef de ronde een naam');
    need(String(b.voor) === String(k.me.id) || k.me.role === 'beheerder', 'Alleen een beheerder kan een ronde aan een ander geven');
    const id = k.id(); await k.zet('ritten', id, { naam, project: l[0].project, stops, voor: b.voor, voor_naam: String(b.voor) === String(k.me.id) ? k.me.name : tekst(b.voor_naam, 120, 'De naam'), by: k.me.name, ts: k.NU, status: 'open' });
    return { id };
  }],
  ['POST', /^\/ritten\/(\d+)\/klaar$/, 'medewerker', async (k, id) => { await k.wijzig('ritten', id, { status: 'klaar', klaar_by: k.me.name, klaar_ts: k.NU }); return { ok: true }; }],

  ['POST', /^\/borden$/, 'medewerker', async (k, _, b) => { // maakt een code voor elke bak die er nog geen heeft
    const heb = new Set(k.open('borden').map(x => x.device)), nodig = k.devices().filter(d => (b.devices ?? []).includes(d.id) && !heb.has(d.id));
    for (const d of nodig) await k.zet('borden', maakCode([...crypto.getRandomValues(new Uint8Array(15))].map(x => x & 31)), { device: d.id, naam: d.name });
    return { nieuw: nodig.length };
  }],
  ['PUT', /^\/stijl$/, 'beheerder', async (k, _, b) => { await k.stijl(stijlVan(b)); return { ok: true }; }],

  ['GET', /^\/gezondheid$/, 'kijker', async (k, _, b, q) => {
    const l = k.devices().filter(d => String(d.project) === q.get('project') && !d.config.public), nu = Date.now();
    return Promise.all(l.map(async d => ({ id: d.id, ...gezondheid(d, await k.berichten(d, nu - 30 * DAG, nu), nu) })));
  }],
  ['GET', /^\/maand$/, 'kijker', async (k, _, b, q) => {
    const m = /^(\d{4})-(\d{2})$/.exec(q.get('maand') ?? ''); need(m && m[2] >= 1 && m[2] <= 12, 'Kies een maand');
    const van = maandBegin(+m[1], +m[2]), tot = maandBegin(+m[1], +m[2] + 1), p = q.get('project'), grens = k.grens(), hier = x => String(k.devices().find(d => d.id === x.device)?.project ?? x.project) === p;
    const bakken = await Promise.all(k.devices().filter(d => String(d.project) === p && d.type === 'bin' && !d.config.public).map(async d => {
      const r = rapport((await k.berichten(d, van, tot)).filter(x => x.fill !== undefined).map(x => ({ ts: x.t, value: x.fill })), grens);
      return { id: d.id, name: d.name, ...r, druk: undefined }; }));
    const [eigen, bewoner] = await Promise.all(['problemen', 'bewoners'].map(async s => (await k.tussen(s, van, tot)).filter(hier)));
    return { van, tot: Math.min(tot, Date.now()), grens, bakken, problemen: { eigen: eigen.length, bewoner: bewoner.length, klaar: [...eigen, ...bewoner].filter(x => x.status === 'klaar').length } };
  }],
];
export async function extraRoute(k, method, pad, body, vraag) {
  for (const [m, re, rol, fn] of extraRoutes) { const x = m === method && re.exec(pad); if (!x) continue;
    need(ROLES[k.me.role] >= ROLES[rol], 'Hiervoor heb je geen rechten'); return { uit: await fn(k, x[1], body ?? {}, vraag) }; }
  return null;
}
