// Wat een klant per maand betaalt. Alle bedragen in hele centen, zonder btw. Alleen het hoofdaccount ziet en wijzigt het tarief.
import { PLANS, limiet } from './abonnement.js';

/**
 * Startbedragen; het hoofdaccount past ze aan bij Prijzen.
 * staffel: de prijs per asset, tot en met `tot` assets. Elke prijs geldt alleen voor de assets in die stap, zodat een klant nooit minder betaalt door er één bij te plaatsen.
 */
export const TARIEF = {
  basis: 2000, staffel: [{ tot: 200, prijs: 50 }, { tot: 1000, prijs: 30 }, { tot: 5000, prijs: 12 }, { tot: null, prijs: 5 }],
  vrij: 5, gebruiker: 150, minimum: 3900, korting: 10, pakket: {}, kostKlant: 0, kostAsset: 0,
  demo: 15000, demoTerug: true, // een demo op locatie, zonder reiskosten; online is altijd gratis
  plaatje: 75, // een geprint 3D-plaatje met QR-code, per stuk en eenmalig; 0 is niet aanbieden
};
const need = (goed, msg) => { if (!goed) throw new Error(msg); };

/** Controleert een ingevuld tarief. */
export function tariefVan(b) {
  const heel = (v, max, wat) => { need(Number.isInteger(v) && v >= 0 && v <= max, `${wat} klopt niet`); return v; }, geld = (v, wat) => heel(v, 1e7, wat);
  need(Array.isArray(b?.staffel) && b.staffel.length >= 1 && b.staffel.length <= 8, 'De prijzen per asset kloppen niet'); let vorige = 0;
  const staffel = b.staffel.map((s, i) => {
    const laatst = i === b.staffel.length - 1, tot = laatst ? null : heel(s?.tot, 1e6, 'Het aantal assets'); need(laatst || tot > vorige, 'Elke stap moet meer assets hebben dan de vorige'); vorige = tot; return { tot, prijs: geld(s?.prijs, 'De prijs per asset') };
  });
  const pakket = {}; for (const k of Object.keys(PLANS)) { const v = b.pakket?.[k]; if (v !== null && v !== undefined) pakket[k] = geld(v, 'De prijs van een pakket'); }
  return { basis: geld(b.basis, 'Het vaste bedrag'), staffel, vrij: heel(b.vrij, 1e5, 'Het aantal gebruikers'), gebruiker: geld(b.gebruiker, 'De prijs per gebruiker'), minimum: geld(b.minimum, 'Het minimum'), korting: heel(b.korting, 100, 'De korting'), pakket, kostKlant: geld(b.kostKlant, 'Je kosten per klant'), kostAsset: geld(b.kostAsset, 'Je kosten per asset'), demo: geld(b.demo ?? TARIEF.demo, 'De prijs van een demo'), demoTerug: (b.demoTerug ?? TARIEF.demoTerug) === true, plaatje: geld(b.plaatje ?? TARIEF.plaatje, 'De prijs van een 3D-plaatje') };
}

/** Wat iedereen op het inlogscherm mag zien: de prijzen, zonder je eigen kosten. */
export const openbaar = ({ kostKlant, kostAsset, contact, ...t }) => t;
/** Maakt van de openbare prijzen weer een tarief om mee te rekenen. */
export const uitOpenbaar = o => tariefVan({ ...TARIEF, ...o, kostKlant: 0, kostAsset: 0 });

const euro = c => Math.round(c / 100) * 100;
const af = (maand, assets, t) => ({ maand, jaar: euro(maand * 12 * (100 - t.korting) / 100), perAsset: assets ? maand / assets : 0, kosten: t.kostKlant + t.kostAsset * assets });
/** De berekening: vast bedrag, elke stap van de staffel en de extra gebruikers. Afgerond op hele euro's. */
export function reken({ assets, users }, t) {
  const regels = [{ soort: 'basis', bedrag: t.basis }]; let van = 0;
  for (const { tot, prijs } of t.staffel) { const n = Math.min(assets, tot ?? Infinity) - van; if (n <= 0) break; regels.push({ soort: 'assets', van: van + 1, tot: van + n, n, prijs, bedrag: n * prijs }); van += n; }
  const extra = Math.max(0, users - t.vrij); if (extra) regels.push({ soort: 'users', n: extra, prijs: t.gebruiker, bedrag: extra * t.gebruiker });
  const som = euro(regels.reduce((s, r) => s + r.bedrag, 0)), maand = Math.max(som, t.minimum);
  return { ...af(maand, assets, t), regels, opMinimum: maand > som };
}
/** De prijs van een pakket: gratis op proef, anders de eigen prijs of anders de formule bij een vol pakket. */
export function pakketPrijs(plan, t) {
  const p = PLANS[plan], r = reken({ assets: p.devices, users: p.users }, t), vast = t.pakket[plan] ?? (plan === 'proef' ? 0 : null);
  return vast === null ? r : { ...af(vast, p.devices, t), regels: null, vast: true };
}
/** De prijs van een abonnement. Met eigen aantallen rekent de formule, anders geldt de prijs van het pakket. */
export function aboPrijs(a, t) { const m = limiet(a); return ['devices', 'users'].some(k => a.extra?.[k]) ? reken({ assets: m.devices, users: m.users }, t) : pakketPrijs(a.plan, t); }
/** Het kleinste pakket waar deze aantallen in passen, of null. */
export const pastIn = ({ assets, users }) => Object.keys(PLANS).find(k => k !== 'proef' && PLANS[k].devices >= assets && PLANS[k].users >= users) ?? null;
