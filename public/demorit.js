// In de demo die je zelf geeft rijdt er een auto over de route, in plaats van de echte gps. De navigatie zelf merkt geen verschil.
import { bestuurder } from './shared/rijden.js';

/** Neemt de plaats in van navigator.geolocation. plek: [lat, lng] waar je begint. */
export function demoauto(plek) {
  const kijkers = new Map(); let nr = 1, rit = null, pauze = false, vaak = 480, laatst = 0, gemeld = 0, koers = null, v = 0;
  const meting = () => ({ coords: { latitude: plek[0], longitude: plek[1], accuracy: 5, speed: v, heading: v > 0 ? koers : null }, timestamp: Date.now() }), meld = () => kijkers.forEach(f => f(meting()));
  setInterval(() => {
    const t = performance.now(), dt = Math.min(1, (t - laatst) / 1000); laatst = t; if (!rit) return;
    if (pauze) v = 0; else { const n = rit.stap(dt); plek = [n.plek[1], n.plek[0]]; koers = n.koers ?? koers; v = n.v; if (n.klaar) rit = null; }
    if (t - gemeld > vaak || !rit) { gemeld = t; meld(); }
  }, 100);
  return {
    get rijdt() { return !!rit; }, get pauze() { return pauze; }, get plek() { return plek; },
    rijd(punten, wat) { vaak = wat === 'maaien' ? 180 : 480; rit = punten?.length > 1 ? bestuurder(punten, wat) : null; pauze = false; if (!rit) v = 0; }, wissel() { pauze = !pauze; }, vooruit() { pauze = false; rit?.vooruit(); },
    gps: { getCurrentPosition: f => { setTimeout(() => f(meting()), 50); }, watchPosition: f => { const i = nr++; kijkers.set(i, f); setTimeout(() => kijkers.has(i) && f(meting()), 50); return i; }, clearWatch: i => { kijkers.delete(i); } },
  };
}
