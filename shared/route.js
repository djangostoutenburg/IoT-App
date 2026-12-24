const R = 6371;
const rad = d => d * Math.PI / 180;
export function km(a, b) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Rondrit vanaf het depot: dichtstbijzijnde buur, daarna 2-opt. Afstanden zijn hemelsbreed.
export function planRoute(depot, stops) {
  const left = [...stops], path = [depot];
  while (left.length) {
    const at = path.at(-1);
    let best = 0;
    for (let i = 1; i < left.length; i++) if (km(at, left[i]) < km(at, left[best])) best = i;
    path.push(left.splice(best, 1)[0]);
  }
  path.push(depot);
  for (let better = true, round = 0; better && round < 30; round++) {
    better = false;
    for (let i = 1; i < path.length - 2; i++) for (let j = i + 1; j < path.length - 1; j++) {
      const gain = km(path[i - 1], path[i]) + km(path[j], path[j + 1]) - km(path[i - 1], path[j]) - km(path[i], path[j + 1]);
      if (gain > 1e-9) { path.splice(i, j - i + 1, ...path.slice(i, j + 1).reverse()); better = true; }
    }
  }
  let total = 0;
  for (let i = 1; i < path.length; i++) total += km(path[i - 1], path[i]);
  return { stops: path.slice(1, -1), km: stops.length ? total : 0 };
}
