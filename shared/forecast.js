// Schat wanneer een meetwaarde een grens bereikt, op basis van de trend sinds de laatste
// leging of watergift. points: [{ts, value}] oplopend. Geeft een tijdstip of null.
export function forecast(points, target, op, resetJump = 12) {
  const dir = op === '>' ? 1 : -1;
  let start = 0;
  for (let i = 1; i < points.length; i++) if ((points[i].value - points[i - 1].value) * dir < -resetJump) start = i;
  const p = points.slice(start);
  if (p.length < 6 || p.at(-1).ts - p[0].ts < 3 * 3600e3) return null;
  const last = p.at(-1);
  if ((last.value - target) * dir >= 0) return null;
  const mt = p.reduce((s, x) => s + x.ts, 0) / p.length, mv = p.reduce((s, x) => s + x.value, 0) / p.length;
  let num = 0, den = 0;
  for (const x of p) { num += (x.ts - mt) * (x.value - mv); den += (x.ts - mt) ** 2; }
  const slope = num / den;
  if (slope * dir <= 0) return null;
  const eta = last.ts + (target - last.value) / slope;
  return eta - last.ts > 21 * 864e5 ? null : Math.round(eta);
}
