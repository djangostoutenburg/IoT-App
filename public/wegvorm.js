// De echte vorm van de weg voor het 3D-beeld: de vlakken uit de BGT in meters, het midden van de rijbaan, hoe ver de stoeprand is en waar die loopt.
import earcut from './vendor/earcut.js';

const CEL = 25, STAP = 3, VER = 12, BAND = .16;
/** lijnen: wat er op de kaart staat ({ lijn, q }). m2: van [lat, lng] naar meters. */
export function wegvorm(lijnen, m2) {
  const vlakken = [...new Set(lijnen.flatMap(o => o.q))].map(q => { const ringen = q.ringen.map(r => { const p = r.map(m2), a = p[0], b = p.at(-1); if (p.length > 3 && Math.hypot(a[0] - b[0], a[1] - b[1]) < .01) p.pop(); return p; }).filter(r => r.length > 2), xs = ringen[0].map(p => p[0]), ys = ringen[0].map(p => p[1]); return { q, s: q.s, ringen, doos: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], drie: null, rand: null }; }), vak = new Map(), sl = (x, y) => Math.floor(x / CEL) + '/' + Math.floor(y / CEL);
  for (const v of vlakken) for (let x = Math.floor(v.doos[0] / CEL); x <= v.doos[2] / CEL; x++) for (let y = Math.floor(v.doos[1] / CEL); y <= v.doos[3] / CEL; y++) { const k = x + '/' + y; vak.has(k) ? vak.get(k).push(v) : vak.set(k, [v]); }
  const in_ = (v, x, y) => { if (x < v.doos[0] || x > v.doos[2] || y < v.doos[1] || y > v.doos[3]) return false; let uit = false; for (const r of v.ringen) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) uit = !uit; return uit; };
  /** Ligt deze plek op een weg van deze soort (of op welke weg van de route dan ook)? */
  const binnen = (x, y, s) => (vak.get(sl(x, y)) ?? []).some(v => (!s || v.s === s) && in_(v, x, y));
  const alles = lijnen.flatMap(o => { const p = o.lijn.map(m2); return p.slice(1).map((b, i) => ({ o, a: p[i], b })); }), harten = new Map();
  /**
   * Het echte midden van de weg, elke drie meter: { x, y, s: meters langs de lijn, dx, dy: de richting, h: meters van het midden tot de rand }.
   * De lijn van de navigatie ligt vaak een meter of wat naast het midden. Op een kruising is er geen rand: daar gaat het midden door zoals ervoor en erna.
   */
  function hart(o) {
    if (harten.has(o)) return harten.get(o); const p = []; for (const q of o.lijn.map(m2)) if (!p.length || Math.hypot(q[0] - p.at(-1)[0], q[1] - p.at(-1)[1]) > .01) p.push(q); const l = [], soort = o.q[0].s, breed = Math.max(...o.q.map(q => q.b)); if (p.length < 2) { harten.set(o, l); return l; }
    const lang = p.slice(1).map((b, i) => Math.hypot(b[0] - p[i][0], b[1] - p[i][1])), totaal = lang.reduce((a, b) => a + b, 0), n = Math.max(1, Math.round(totaal / STAP)); let k = 0, voor = 0; for (let i = 0; i <= n; i++) { const s = totaal * i / n; while (k < lang.length - 1 && voor + lang[k] < s) voor += lang[k++]; const f = Math.min(1, (s - voor) / lang[k]); l.push({ x: p[k][0] + (p[k + 1][0] - p[k][0]) * f, y: p[k][1] + (p[k + 1][1] - p[k][1]) * f, s }); }
    const richt = () => l.forEach((q, i) => { const a = l[Math.max(0, i - 1)], b = l[Math.min(n, i + 1)], d = Math.hypot(b.x - a.x, b.y - a.y) || 1; q.dx = (b.x - a.x) / d; q.dy = (b.y - a.y) / d; }); richt();
    const buren = alles.filter(z => z.o !== o && z.o.q[0].s === soort && !z.o.q.every(q => o.q.includes(q) && o.q.length > 9) && Math.min(z.a[0], z.b[0]) < Math.max(...p.map(v => v[0])) + 15 && Math.max(z.a[0], z.b[0]) > Math.min(...p.map(v => v[0])) - 15 && Math.min(z.a[1], z.b[1]) < Math.max(...p.map(v => v[1])) + 15 && Math.max(z.a[1], z.b[1]) > Math.min(...p.map(v => v[1])) - 15);
    for (const q of l) {
      const nx = q.dy, ny = -q.dx, op = t => binnen(q.x + nx * t, q.y + ny * t, soort); let begin = null; for (let t = 0; t <= 6 && begin === null; t += .4) begin = op(t) ? t : op(-t) ? -t : null; q.zeker = false; if (begin === null) continue;
      let r = begin, li = begin; while (r < VER && op(r + .3)) r += .3; while (li > -VER && op(li - .3)) li -= .3;
      // Loopt er een tweede lijn naast, zoals bij twee rijbanen, dan houdt elke lijn zijn eigen helft.
      for (const z of buren) { const ex = z.b[0] - z.a[0], ey = z.b[1] - z.a[1], e = Math.hypot(ex, ey) || 1; if (Math.abs(ex * q.dx + ey * q.dy) / e < .9) continue; const ligt = ((z.a[0] - q.x) * ey - (z.a[1] - q.y) * ex) / (nx * ey - ny * ex), u = ((q.x + nx * ligt - z.a[0]) * ex + (q.y + ny * ligt - z.a[1]) * ey) / e / e; if (u < 0 || u > 1 || Math.abs(ligt) < 1.5) continue; if (ligt > 0 && ligt < r + 1) r = Math.min(r, ligt / 2); if (ligt < 0 && ligt > li - 1) li = Math.max(li, ligt / 2); }
      if (r - li < .8 || r >= VER - .3 || li <= .3 - VER || r - li > breed * 1.5 + 3) continue; q.zeker = true; q.c = (r + li) / 2; q.h = (r - li) / 2;
    }
    const zeker = l.map((q, i) => i).filter(i => l[i].zeker); let z = 0; l.forEach((q, i) => { while (z < zeker.length && zeker[z] < i) z++; const a = l[zeker[z - 1]], b = l[zeker[z]]; if (q.zeker) return; if (!a && !b) { q.c = 0; q.h = breed / 2; } else if (!a || !b) { q.c = (a ?? b).c; q.h = (a ?? b).h; } else { const f = (q.s - a.s) / (b.s - a.s); q.c = a.c + (b.c - a.c) * f; q.h = a.h + (b.h - a.h) * f; } });
    const glad = l.map((_, i) => { let c = 0, h = 0, w = 0; for (let j = Math.max(0, i - 3); j <= Math.min(n, i + 3); j++) { const g = 4 - Math.abs(i - j); c += l[j].c * g; h += l[j].h * g; w += g; } return [c / w, h / w]; }); l.forEach((q, i) => { const [c, h] = glad[i]; q.x += q.dy * c; q.y -= q.dx * c; q.h = h; }); richt(); harten.set(o, l); return l;
  }
  /** Het vlak in driehoeken: [x, y, x, y, …] */
  const drie = v => v.drie ??= (() => { const plat = v.ringen.flat(), los = []; let n = 0; for (const r of v.ringen.slice(0, -1)) los.push(n += r.length); return earcut(plat.flat(), los.length ? los : undefined).flatMap(i => plat[i]); })();
  /** De stoeprand: alleen waar de weg ophoudt, niet waar twee stukken op elkaar aansluiten. [[ax, ay, bx, by, nx, ny], …], n wijst van de weg af. */
  const rand = v => v.rand ??= v.ringen.flatMap(r => r.flatMap((a, i) => { const b = r[(i + 1) % r.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d < .05) return []; let nx = (b[1] - a[1]) / d, ny = -(b[0] - a[0]) / d; const n = Math.max(1, Math.ceil(d / 4)), uit = []; if (in_(v, (a[0] + b[0]) / 2 + nx * .08, (a[1] + b[1]) / 2 + ny * .08)) { nx = -nx; ny = -ny; } for (let k = 0; k < n; k++) { const p = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n], q = [a[0] + (b[0] - a[0]) * (k + 1) / n, a[1] + (b[1] - a[1]) * (k + 1) / n]; if (!binnen((p[0] + q[0]) / 2 + nx * .5, (p[1] + q[1]) / 2 + ny * .5)) uit.push([...p, ...q, nx, ny]); } return uit; }));
  return { vlakken, binnen, hart, drie, rand, BAND, nabij: (x, y, r) => vlakken.filter(v => v.doos[0] < x + r && v.doos[2] > x - r && v.doos[1] < y + r && v.doos[3] > y - r) };
}
