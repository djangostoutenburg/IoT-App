const R = 6371;
const rad = d => d * Math.PI / 180;
export function km(a, b) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Beste volgorde langs alle plekken, beginnend bij plek 0 en zonder terug te keren. t[i][j]: tijd van i naar j, heen en terug mag verschillen. */
export function volgorde(t) {
  const n = t.length, som = p => { let s = 0; for (let i = 1; i < p.length; i++) s += t[p[i - 1]][p[i]]; return s; }, eind = Date.now() + 1500;
  const vanaf = eerste => { // begin met deze stop, dan steeds de dichtstbijzijnde, en daarna schaven
    let best = [0, eerste], kost, beter = true; const over = new Set([...Array(n).keys()].slice(1)); over.delete(eerste);
    while (over.size) { const a = best.at(-1); let k = null; for (const j of over) if (k === null || t[a][j] < t[a][k]) k = j; best.push(k); over.delete(k); }
    kost = som(best); const probeer = p => { const s = som(p); if (s < kost - 1e-6) { best = p; kost = s; beter = true; } };
    while (beter && Date.now() < eind) {
      beter = false;
      for (let i = 1; i < n; i++) for (let j = i + 1; j < n; j++) probeer([...best.slice(0, i), ...best.slice(i, j + 1).reverse(), ...best.slice(j + 1)]); // een stuk omkeren
      for (let i = 1; i < n; i++) for (let l = 1; l <= 3 && i + l <= n; l++) for (let j = 1; j <= n - l; j++) { const rest = [...best], stuk = rest.splice(i, l); rest.splice(j, 0, ...stuk); probeer(rest); } // een stuk verplaatsen
    }
    return { best, kost };
  };
  let top = { best: [0], kost: Infinity };
  for (const k of [...Array(n).keys()].slice(1).sort((a, b) => t[0][a] - t[0][b])) { if (top.kost < Infinity && Date.now() > eind) break; const r = vanaf(k); if (r.kost < top.kost - 1e-6) top = r; }
  return top.best.slice(1);
}
