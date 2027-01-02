// Over welke wegen de veegwagen en de maaier mogen: kiezen bij Instellingen, gebruiken tijdens het rijden.
import { MAAIER, VEEGWAGEN, voertuigVan } from './shared/voertuig.js';
import { html, icon } from './ui.js';
const K = 'bor-voertuig', DEMO = !!window.borPreview, lees = () => { if (DEMO) return null; try { return JSON.parse(localStorage.getItem(K)); } catch { return null; } };
let nu = voertuigVan(lees());
export const voertuig = () => nu;
const zet = o => { nu = voertuigVan(o); if (!DEMO) try { localStorage.setItem(K, JSON.stringify(nu)); } catch { /* dan alleen voor nu */ } return nu; };
/** Haalt de keuze van het bedrijf op. Zonder internet geldt wat dit toestel het laatst wist. */
export const haalVoertuig = api => api('GET', '/voertuigen').then(zet, () => nu);
export const zetVoertuig = (api, o) => api('PUT', '/voertuigen', voertuigVan(o)).then(zet);
export function voertuigVak() {
  const keus = (naam, l, nu_) => Object.entries(l).map(([k, [t, u]]) => html`<label class="check"><input type="radio" name="${naam}" value="${k}" ${String(nu_) === k && 'checked'}><span>${t}<br><small>${u}</small></span></label>`);
  return html`<h2>Voertuigen</h2><p>Over welke wegen wijst de app de weg?</p><form data-form="voertuig"><fieldset class="vtkeus"><legend>${icon('veeg', 20)}Veegwagen</legend>${keus('veeg', VEEGWAGEN, nu.veeg)}</fieldset><fieldset class="vtkeus"><legend>${icon('gras', 20)}Grasmaaier</legend>${keus('maai', MAAIER, nu.maai)}</fieldset><p class="note">Niet van elke weg is de maximumsnelheid bekend. Kijk daarom altijd naar de borden.</p><button class="btn">Opslaan</button></form>`;
}
