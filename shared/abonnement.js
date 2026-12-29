// Het abonnement van een organisatie: pakket, eigen limieten, onderdelen en looptijd. Het hoofdaccount stelt het in.
export const PLANS = {
  proef: { label: 'Proef', voor: 'Rustig uitproberen', devices: 50, projects: 2, users: 5 },
  start: { label: 'Start', voor: 'Een wijk, park of klein bedrijf', devices: 200, projects: 5, users: 10 },
  team: { label: 'Team', voor: 'Een buitendienst of groenbedrijf', devices: 500, projects: 25, users: 25 },
  groot: { label: 'Groot', voor: 'Een kleine gemeente of aannemer', devices: 1500, projects: 100, users: 75 },
  stad: { label: 'Stad', voor: 'Een grote gemeente', devices: 5000, projects: 500, users: 250 },
};
/** Onderdelen die per bedrijf uit kunnen. Standaard zit alles erin. */
export const DELEN = {
  bgt: ['Kiezen uit de BGT', 'Assets van de gemeentekaart overnemen'],
  rapport: ['Maandrapport', 'Een pdf met alles wat er is gedaan'],
  stijl: ['Eigen huisstijl', 'Eigen naam, kleur en logo in de app'],
  rollen: ['Rollen aanpassen', 'Eigen rollen maken en rechten kiezen'],
};
export const SOORTEN = { devices: 'assets', projects: 'projecten', users: 'gebruikers' };
const DAG = 864e5, MAX = 100000;
/** De limieten die nu gelden: die van het pakket, tenzij er voor dit bedrijf iets anders is afgesproken. */
export const limiet = org => { const p = PLANS[org.plan] ?? PLANS.proef; return Object.fromEntries(Object.keys(SOORTEN).map(k => [k, org.extra?.[k] ?? p[k]])); };
export const vol = (org, soort) => `Je abonnement gaat tot ${limiet(org)[soort].toLocaleString('nl-NL')} ${SOORTEN[soort]}. De beheerder kan een groter abonnement aanvragen.`;
export const verlopen = (tot, nu = Date.now()) => !!tot && tot < nu;
/** Dagen tot het einde; null zonder einddatum. */
export const dagenOver = (tot, nu = Date.now()) => tot ? Math.ceil((tot - nu) / DAG) : null;

const need = (goed, msg) => { if (!goed) throw new Error(msg); };
/** Controleert wat het hoofdaccount invult. Geeft het hele abonnement terug, met wat er al stond voor wat ontbreekt. */
export function abonnementVan(b, oud = {}) {
  const heel = (v, max, wat) => { if (v === null || v === undefined || v === '') return null; need(Number.isInteger(v) && v >= 1 && v <= max, `${wat} klopt niet`); return v; };
  const plan = b.plan ?? oud.plan; need(Object.hasOwn(PLANS, plan ?? ''), 'Kies een abonnement');
  const extra = b.extra === undefined ? oud.extra ?? {} : Object.fromEntries(Object.keys(SOORTEN).map(k => [k, heel(b.extra?.[k], MAX, `Het aantal ${SOORTEN[k]}`)]).filter(([, v]) => v !== null));
  const dag = (k, wat) => b[k] === undefined ? oud[k] ?? 0 : heel(b[k], 4102444800000, wat) ?? 0, vanaf = dag('vanaf', 'De begindatum'), tot = dag('tot', 'De einddatum'); need(!vanaf || !tot || tot > vanaf, 'De einddatum ligt voor de begindatum');
  return { plan, extra, zonder: b.zonder === undefined ? oud.zonder ?? [] : Object.keys(DELEN).filter(d => Array.isArray(b.zonder) && b.zonder.includes(d)), vanaf, tot };
}
/** Prijs en kenmerk. Alleen de beheerder van het bedrijf en het hoofdaccount zien dit. Prijs in hele centen, zonder btw. */
export function contractVan(b) {
  const prijs = b?.prijs ?? null; need(prijs === null || (Number.isInteger(prijs) && prijs >= 0 && prijs <= 1e8), 'De prijs klopt niet');
  return { prijs, per: b?.per === 'jaar' ? 'jaar' : 'maand', kenmerk: String(b?.kenmerk ?? '').trim().slice(0, 80) };
}
