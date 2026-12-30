// Facturen in de database van deze server. Mailen kan deze versie niet; het hoofdaccount verstuurt ze met de link of de pdf.
import { all, get, run, tx } from './db.js';
import { hoofdMail } from './auth.js';
import { alleGegevens } from '../shared/factuur.js';
import { factuurtaak } from '../shared/factuurwerk.js';

const lees = r => r && { ...JSON.parse(r.data), id: r.id };
export const leesFactuur = id => lees(get('SELECT id, data FROM facturen WHERE id = ?', id)) ?? null;
export const alleFacturen = org => (org === undefined ? all('SELECT id, data FROM facturen') : all('SELECT id, data FROM facturen WHERE org = ?', Number(org))).map(lees);
export const leesInstel = id => { const r = get('SELECT data FROM instel WHERE id = ?', id); return r ? JSON.parse(r.data) : null; };
export const zetInstel = (id, o) => o === null ? run('DELETE FROM instel WHERE id = ?', id) : run('INSERT INTO instel(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data = excluded.data', id, JSON.stringify(o));
export const leesBestelling = id => lees(get('SELECT id, data FROM bestellingen WHERE id = ?', id)) ?? null;
export const alleBestellingen = org => (org === undefined ? all('SELECT id, data FROM bestellingen') : all('SELECT id, data FROM bestellingen WHERE org = ?', Number(org))).map(lees);
export const maakBestelling = ({ id, ...o }) => run('INSERT INTO bestellingen(id,org,data) VALUES(?,?,?)', id, Number(o.org), JSON.stringify(o));
export const wijzigBestelling = (id, o) => { const { id: _, ...oud } = leesBestelling(id); run('UPDATE bestellingen SET data = ? WHERE id = ?', JSON.stringify({ ...oud, ...o }), id); };
const abo = id => { const o = get('SELECT id, name, dicht, abo FROM orgs WHERE id = ?', Number(id)), a = JSON.parse(o?.abo ?? '{}'); return o && { org: { id: o.id, name: o.name, dicht: !!o.dicht, tot: a.tot ?? 0 }, a }; };
const zet = f => { const { id, ...o } = f; run('INSERT INTO facturen(id,org,data) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data = excluded.data', id, Number(o.org), JSON.stringify(o)); };
const k = {
  gegevens: () => { const h = all('SELECT org, email FROM users').find(u => hoofdMail(u.email)); return alleGegevens(h && abo(h.org).a.offerte, leesInstel('factuur')); },
  klanten: () => all('SELECT id FROM orgs').map(o => o.id).filter(id => abo(id).a.contract?.factuur?.aan),
  teVersturen: () => alleFacturen().filter(f => ['wacht', 'bezig', 'fout'].includes(f.mail.status)),
  openstaand: () => alleFacturen().filter(f => f.status === 'open'), bestelling: id => leesBestelling(id),
  tx: async ({ org, factuur, bestelling }, fn) => tx(() => {
    const b = org === undefined ? null : abo(org), c = b?.a.contract ?? null, uit = fn({ org: b?.org, contract: c, nr: leesInstel('factuurnr'), factuur: factuur ? leesFactuur(factuur) : null, bestelling: bestelling ? leesBestelling(bestelling) : null, dubbel: !!c?.factuur && alleFacturen(org).some(f => f.soort === 'factuur' && !f.los && f.status !== 'credit' && f.periode.van === c.factuur.volgende) }); if (!uit) return null;
    if (uit.nr) zetInstel('factuurnr', uit.nr); if (uit.nieuw) zet(uit.nieuw); if (uit.wijzig) zet({ ...leesFactuur(factuur), ...uit.wijzig }); if (uit.wijzigBestelling) wijzigBestelling(bestelling, uit.wijzigBestelling);
    if (uit.contract) run('UPDATE orgs SET abo = ? WHERE id = ?', JSON.stringify({ ...b.a, contract: uit.contract }), Number(org)); return uit;
  }),
  mailer: () => null, link: () => null,
};
let rij = Promise.resolve(); // na elkaar, zodat de klok en een knop elkaar niet in de weg zitten
export const doeTaak = t => { const p = rij.then(() => factuurtaak(k, t)); rij = p.catch(() => {}); return p; };
