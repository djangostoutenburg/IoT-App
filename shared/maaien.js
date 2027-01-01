// Houdt bij welk deel van een grasveld gemaaid is. Het veld is verdeeld in kleine vakjes; elke strook die je rijdt vinkt de vakjes eronder af.
import { delenVan, leesVorm, vakkenVan } from './vorm.js';
import { dagenVan, opTijd, taakVan } from './beurt.js';
import { TYPES } from './types.js';

/** Vanaf dit deel telt een veld als gemaaid. De rand en de gps zijn nooit precies, dus 100% haal je niet. */
export const GENOEG = .8;
export const BREEDTES = [.5, 1, 1.5, 2, 3];
/** Gras met een vlak op de kaart: daar kunnen we meten wat gemaaid is. */
export const maaibaar = d => taakVan(d) === 'maaien' && !d.config?.public && vakkenVan(d.config?.vorm).length > 0;
/** Net gemaaid: dat vak heeft een paar dagen een eigen kleur en telt mee voor deze maaibeurt. */
export const fris = (d, ts, now = Date.now()) => !!ts && now - ts < Math.min(3, (dagenVan(d) ?? 3) / 2) * 864e5;
/** De vakken van een grasveld met wanneer en door wie ze gemaaid zijn: [{ k, nr, vorm, ts, by, stand }]. stand: 'fris', 'ok', 'warn', 'crit' of null. */
export const maaivakken = (d, now = Date.now()) => taakVan(d) !== 'maaien' ? [] : vakkenVan(d.config?.vorm).map((v, i) => { const { ts = null, by } = (d.beurt?.vakken?.[i]?.k === v.k ? d.beurt.vakken[i] : d.beurt?.vakken?.find(q => q.k === v.k)) ?? {}; return { ...v, nr: i + 1, ts: ts || null, by, stand: fris(d, ts, now) ? 'fris' : opTijd(ts, dagenVan(d), now) }; });
/** Alle delen van een asset die uit meer stukken bestaat, met wat er per deel bekend is: [{ k, i, nr, soort, vorm, label, naam, notitie, ts, by, stand }]. */
export function delenStand(d, now = Date.now()) {
  const l = delenVan(d.config?.vorm); if (l.length < 2) return []; const maai = taakVan(d) === 'maaien', laatst = new Map((d.beurt?.vakken ?? []).map(v => [v.k, v])), eigen = d.config.delen ?? {}, heel = d.config.laatst || null;
  return l.map(v => { const q = laatst.get(v.k), ts = (q ? q.ts : d.beurt ? heel : null) || null, label = `${maai && v.soort === 'V' ? 'Vak' : TYPES[d.type].label} ${v.nr}`; return { ...v, label, naam: eigen[v.k]?.naam, notitie: eigen[v.k]?.notitie, eigen: eigen[v.k] ?? {}, ts, by: q?.by, stand: !d.beurt ? null : fris(d, ts, now) ? 'fris' : opTijd(ts, dagenVan(d), now) }; });
}

export function veld(vorm) {
  const vlakken = leesVorm(vorm).filter(p => p.soort === 'V').map(p => p.ringen), alle = vlakken.flatMap(r => r[0]);
  const z = Math.min(...alle.map(p => p[0])), n = Math.max(...alle.map(p => p[0])), w = Math.min(...alle.map(p => p[1])), o = Math.max(...alle.map(p => p[1]));
  const my = 111195, mx = my * Math.cos((z + n) / 2 * Math.PI / 180), maat = Math.max(.4, Math.sqrt((o - w) * mx * (n - z) * my / 3e5)); // vakjes van 40 cm, bij een groot veld iets grover
  const b = Math.max(1, Math.ceil((o - w) * mx / maat)), h = Math.max(1, Math.ceil((n - z) * my / maat)), vak = new Uint8Array(b * h); // 0 buiten, 1 nog lang, 2 en 3 gemaaid (heen of terug)
  const X = lng => (lng - w) * mx / maat, Y = lat => (n - lat) * my / maat; let totaal = 0, klaar = 0;
  for (const ringen of vlakken) for (let y = 0; y < h; y++) { // per rij de snijpunten met de rand, van links naar rechts
    const s = []; for (const r of ringen) for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length], a = Y(p[0]), c = Y(q[0]), m = y + .5; if (a <= m !== c <= m) s.push(X(p[1]) + (m - a) / (c - a) * (X(q[1]) - X(p[1]))); }
    s.sort((p, q) => p - q); for (let i = 0; i + 1 < s.length; i += 2) for (let x = Math.max(0, Math.ceil(s[i] - .5)); x < b && x + .5 < s[i + 1]; x++) if (!vak[y * b + x]) { vak[y * b + x] = 1; totaal++; }
  }
  return {
    b, h, vak, kader: [[n - h * maat / my, w], [n, w + b * maat / mx]], m2: totaal * maat * maat,
    get deel() { return totaal ? klaar / totaal : 0; },
    binnen(p) { const x = Math.floor(X(p[1])), y = Math.floor(Y(p[0])); return x >= 0 && y >= 0 && x < b && y < h && vak[y * b + x] > 0; },
    /** Een gereden stuk van p naar q ([lat, lng]) met deze breedte in meters. Geeft de nieuw gemaaide vakjes. */
    rijd(p, q, breed) {
      const ax = X(p[1]), ay = Y(p[0]), dx = X(q[1]) - ax, dy = Y(q[0]) - ay, l = dx * dx + dy * dy, r = breed / 2 / maat, kleur = Math.abs(dy) > Math.abs(dx) ? dy < 0 ? 2 : 3 : dx > 0 ? 2 : 3, uit = [];
      for (let y = Math.max(0, Math.floor(Math.min(ay, ay + dy) - r)); y <= Math.min(h - 1, Math.max(ay, ay + dy) + r); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, ax + dx) - r)); x <= Math.min(b - 1, Math.max(ax, ax + dx) + r); x++) {
        if (vak[y * b + x] !== 1) continue; const t = l ? Math.max(0, Math.min(1, ((x + .5 - ax) * dx + (y + .5 - ay) * dy) / l)) : 0;
        if (Math.hypot(x + .5 - ax - t * dx, y + .5 - ay - t * dy) <= r) { vak[y * b + x] = kleur; klaar++; uit.push(y * b + x); }
      }
      return uit;
    },
    /** Korte tekst om te bewaren: om en om hoeveel vakjes nog lang en hoeveel gemaaid zijn. */
    bewaar() { const uit = []; let nu = false, k = 0; for (const v of vak) { if (!v) continue; if (v > 1 !== nu) { uit.push(k.toString(36)); k = 0; nu = !nu; } k++; } return totaal + ':' + [...uit, k.toString(36)].join(' '); },
    laad(t) {
      const [aantal, rest] = String(t).split(':'); if (Number(aantal) !== totaal || !rest) return false; const l = rest.split(' ').map(s => parseInt(s, 36)); let i = 0, over = l[0]; klaar = 0;
      for (let j = 0; j < vak.length; j++) { if (!vak[j]) continue; while (!over && i < l.length - 1) over = l[++i]; vak[j] = i % 2 ? 2 : 1; klaar += i % 2; over--; }
      return true;
    },
    leeg() { klaar = 0; for (let j = 0; j < vak.length; j++) if (vak[j]) vak[j] = 1; },
  };
}
