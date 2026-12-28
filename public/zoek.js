// Zoeken op straat, adres, postcode of plaats, met een puntje op de kaart. Gegevens: PDOK Locatieserver.
import { html, put, $, icon } from './ui.js';

const L = window.L, BRON = 'https://api.pdok.nl/bzk/locatieserver/search/v3_1/suggest?';
const SOORT = { weg: ['Straat', 17], adres: ['Adres', 19], postcode: ['Postcode', 17], woonplaats: ['Plaats', 13] };
let punt = null; // blijft staan als je naar een ander scherm gaat

async function haal(q, bij) {
  const r = await fetch(BRON + new URLSearchParams({ q, rows: 6, fq: `type:(${Object.keys(SOORT).join(' OR ')})`, fl: 'type,weergavenaam,centroide_ll', lat: bij.lat.toFixed(3), lon: bij.lng.toFixed(3) }));
  if (!r.ok) throw new Error('zoekdienst ' + r.status);
  return (await r.json()).response.docs.map(d => { const [lng, lat] = d.centroide_ll.match(/-?[\d.]+/g).map(Number); return { naam: d.weergavenaam, soort: d.type, lat, lng }; });
}

/** Maakt het zoekvak op deze kaart. Geeft een functie die het opent of sluit. */
export function zoeker(map, el) {
  const vak = document.createElement('section'); vak.className = 'szoek'; vak.hidden = true; el.append(vak);
  put(vak, html`<form role="search"><label>${icon('search', 20)}<input type="search" placeholder="Zoek een straat of adres" aria-label="Zoek een straat of adres" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search"></label><button type="button" class="iconbtn" aria-label="Sluiten">${icon('x', 20)}</button></form><div role="status"></div>`);
  const veld = $('input', vak), lijst = $('[role=status]', vak); let beurt = 0, wekker, uit = [], merk;
  const open = aan => { vak.hidden = !aan; el.classList.toggle('zoekt', aan); if (aan) { veld.focus({ preventScroll: true }); veld.select(); } else veld.blur(); };
  function teken() {
    merk?.remove(); merk = null; if (!punt) return;
    const h = document.createElement('div'); h.className = 'zpunt'; put(h, html`<i></i><button type="button" aria-label="${punt.naam}, puntje weghalen">${punt.naam}${icon('x', 15)}</button>`);
    L.DomEvent.disableClickPropagation(h); $('button', h).onclick = () => { punt = null; teken(); };
    merk = L.marker([punt.lat, punt.lng], { icon: L.divIcon({ className: 'pinwrap', html: h, iconSize: [0, 0] }), keyboard: false, zIndexOffset: 2000 }).addTo(map);
  }
  function kies(p) { punt = p; veld.value = p.naam; open(false); teken(); map.flyTo([p.lat, p.lng], SOORT[p.soort][1], { duration: .7 }); }
  async function zoek() {
    clearTimeout(wekker); const q = veld.value.trim(), nr = ++beurt; uit = [];
    if (q.length < 2) return put(lijst, '');
    try {
      const l = await haal(q, map.getCenter()); if (nr !== beurt) return; uit = l;
      put(lijst, l.length ? html`<ul>${l.map((p, i) => html`<li><button type="button" data-i="${i}"><b>${p.naam}</b><small>${SOORT[p.soort][0]}</small></button></li>`)}</ul>` : html`<p>Niets gevonden. Probeer de straat met de plaats erbij.</p>`);
    } catch { if (nr === beurt) put(lijst, html`<p>${navigator.onLine ? 'Zoeken lukt nu niet. Probeer het zo opnieuw.' : 'Zoeken kan alleen met internet.'}</p>`); }
  }
  veld.oninput = () => { beurt++; uit = []; clearTimeout(wekker); wekker = setTimeout(zoek, 220); };
  $('form', vak).onsubmit = async e => { e.preventDefault(); if (!uit.length) await zoek(); if (uit.length) kies(uit[0]); };
  lijst.onclick = e => { const b = e.target.closest('[data-i]'); if (b) kies(uit[b.dataset.i]); };
  $('.iconbtn', vak).onclick = () => open(false);
  vak.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); open(false); } };
  map.on('click', () => vak.hidden || open(false)); map.on('unload', () => { beurt++; clearTimeout(wekker); });
  teken();
  return () => open(vak.hidden);
}
