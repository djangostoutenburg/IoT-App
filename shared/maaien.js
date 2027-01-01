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
    b, h, vak, maat, kader: [[n - h * maat / my, w], [n, w + b * maat / mx]], m2: totaal * maat * maat,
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

const MY = 111195, plat = vorm => { const l = leesVorm(vorm).filter(p => p.soort === 'V').map(p => p.ringen), [a, b] = l[0][0][0], mx = MY * Math.cos(a * Math.PI / 180); return { vlakken: l.map(v => v.map(r => r.map(([y, x]) => [(x - b) * mx, (y - a) * MY]))), naar: ([y, x]) => [(x - b) * mx, (y - a) * MY], terug: ([x, y]) => [a + y / MY, b + x / mx] }; };
/** Hoe ver je van een veld af bent, tot de rand: p => { m, punt }. Sta je erop, dan is m 0. Eén keer maken per veld, daarna vlot genoeg voor honderden velden per meting. */
export function afstandTot(vorm) {
  const { vlakken, naar, terug } = plat(vorm);
  return p => {
    const [x, y] = naar(p); let m = Infinity, punt = null;
    for (const ringen of vlakken) {
      let in_ = false;
      for (const r of ringen) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [ax, ay] = r[j], [bx, by] = r[i], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(x - ax - t * dx, y - ay - t * dy);
        if (d < m) { m = d; punt = [ax + t * dx, ay + t * dy]; } if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) in_ = !in_;
      }
      if (in_) return { m: 0, punt: p };
    }
    return { m, punt: punt && terug(punt) };
  };
}
/** Maaibanen heen en weer over een veld, in de richting met de minste keren draaien: [[begin, eind], ...] in volgorde en rijrichting. Alles als [lat, lng]. van: waar je begint. */
export function banen(vorm, breed, van = null) {
  const { vlakken, naar, terug } = plat(vorm), uit = []; let plek = van && naar(van);
  for (const ringen of vlakken) {
    const r = ringen[0], randen = r.map((p, i) => { const q = r[(i + 1) % r.length]; return [Math.hypot(q[0] - p[0], q[1] - p[1]), Math.atan2(q[1] - p[1], q[0] - p[0])]; }).sort((a, b) => b[0] - a[0]).slice(0, 16);
    let hoek = 0, smal = Infinity; for (const [, h] of randen) { const l = r.map(([x, y]) => y * Math.cos(h) - x * Math.sin(h)), m = Math.max(...l) - Math.min(...l); if (m < smal - .5) { smal = m; hoek = h; } }
    const c = Math.cos(hoek), s = Math.sin(hoek), lijnen = ringen.map(q => q.map(([x, y]) => [x * c + y * s, y * c - x * s])), ys = lijnen[0].map(p => p[1]), laag = Math.min(...ys), n = Math.max(1, Math.min(600, Math.round((Math.max(...ys) - laag) / breed))), stap = (Math.max(...ys) - laag) / n, los = [];
    for (let i = 0; i < n; i++) {
      const y = laag + (i + .5) * stap, k = []; for (const q of lijnen) for (let a = 0, b = q.length - 1; a < q.length; b = a++) if (q[a][1] > y !== q[b][1] > y) k.push(q[a][0] + (y - q[a][1]) / (q[b][1] - q[a][1]) * (q[b][0] - q[a][0]));
      k.sort((a, b) => a - b); for (let a = 0; a + 1 < k.length; a += 2) { const rand = Math.min(breed / 2, (k[a + 1] - k[a]) / 3); if (k[a + 1] - k[a] > breed * .5) los.push([[k[a] + rand, y], [k[a + 1] - rand, y]].map(([u, v]) => [u * c - v * s, u * s + v * c])); }
    }
    plek ??= los[0]?.[0];
    while (los.length) { let beste = Infinity, w = 0, om = false; los.forEach((b, i) => b.forEach((p, e) => { const d = Math.hypot(p[0] - plek[0], p[1] - plek[1]); if (d < beste - 1e-6) { beste = d; w = i; om = e === 1; } })); const [b] = los.splice(w, 1); if (om) b.reverse(); plek = b[1]; uit.push(b.map(terug)); }
  }
  return uit;
}
