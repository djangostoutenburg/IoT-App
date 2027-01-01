// Het beginscherm: de kaart en het kaartje van de gekozen asset. Zonder assets staat er een knop met uitleg om te beginnen.
import { TYPES, rulesFor } from './shared/types.js';
import { gedaan, primair } from './shared/beurt.js';
import { html, put, renew, raw, $, icon, bak, stand, cijfer, bron, herkomst, opDag } from './ui.js';
import { makeMap, markers, fit, randkleur } from './map.js';
import { maaibaar, maaivakken } from './shared/maaien.js';
import { zoeker } from './zoek.js';
import { leesVorm } from './shared/vorm.js';
import { filtervak, kaartfilter } from './filter.js';
import { wisser } from './wissen.js';
import { gebiedLaag, kaderVan } from './gebieden.js';
import { bgt, vormenErbij } from './bgt.js';
import { bgtIds } from './shared/bgt.js';

/** x geeft toegang tot de toestand en functies van app.js. */
export function thuis(x) {
  let gekozen, project = null, uit = false, lijnen = {}, wilBgt = false;
  const f = kaartfilter(x), maait = d => maaibaar(d) && x.can('werk');

  const leegkop = () => x.P.none ? 'Welkom bij MijnBOR' : x.P.public && !x.PRE ? 'Meetpunten worden opgehaald' : x.can('plaats') ? 'Plaats je eerste asset' : 'Nog geen assets';
  const leeg = () => { const { P } = x, none = P.none; return html`<div class="tleeg"><h2>${leegkop()}</h2>
    <p>${!x.can(none ? 'project' : 'plaats') ? 'Zodra je beheerder hier iets heeft geplaatst, zie je het op de kaart.' : none ? 'Maak eerst een project of gemeente aan. Daarna plaats je alles wat er buiten staat.' : P.public && !x.PRE ? 'Ze verschijnen hier vanzelf, meestal binnen een minuut.' : `Een prullenbak, boom, speeltoestel, bank of iets anders. Kies wat het is en prik op de kaart waar het staat in ${P.name}. Je krijgt meteen een QR-sticker.`}</p>
    ${none ? x.can('project') && html`<button class="btn" data-act="newproject">${icon('plus')}Project aanmaken</button>` : x.can('plaats') && html`<button class="btn" data-act="add">${icon('plus')}Asset plaatsen</button>`}
    ${!none && x.can('project') && html`<button class="btn quiet" data-act="editproject" data-id="${P.id}">Project aanpassen</button>`}</div>`; };

  /** Klein verloop van de laatste week, met de grens waarop een melding komt. */
  function lijn(d) {
    const p = lijnen[d.id]; if (d.beurt || !p || p.length < 3) return '';
    const [lo, hi] = TYPES[d.type].scale, t0 = p[0].ts, t1 = p.at(-1).ts, X = t => ((t - t0) / (t1 - t0) * 300).toFixed(1), Y = v => (92 - Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * 86).toFixed(1);
    const pad = p.map((q, i) => `${i ? 'L' : 'M'}${X(q.ts)} ${Y(q.value)}`).join(''), g = rulesFor(x.S.rules, d.type, d.config, TYPES[d.type].primary).find(r => r.severity === 'crit');
    return raw(`<svg class="lijn3" viewBox="0 0 300 96" preserveAspectRatio="none" role="img" aria-label="Verloop van de laatste week"><path class="vlak3" d="${pad}L300 96L0 96Z"/>${g ? `<path class="grens" d="M0 ${Y(g.value)}H300"/>` : ''}<path class="streep" d="${pad}"/></svg>`);
  }
  function kaartje(d) {
    const klaar = gedaan(d), eta = d.status !== 'crit' && x.etaText(d);
    return html`<section class="tkaart"><button class="iconbtn dicht" data-act="tdicht" aria-label="Sluiten">${icon('x', 20)}</button><header><div><h2>${d.name}</h2><p>${herkomst(d)}</p></div><div class="tstand ${d.status}">${d.type === 'bin' ? bak(d.value, d.status, 'klein') : icon(d.type, 26)}${stand(d) && html`<span><strong class="${d.beurt && 'woord'}">${cijfer(d, true)}</strong>${bron(d) && html`<small>${bron(d)}</small>`}</span>`}</div></header>
      ${(n => n > 1 && html`<p class="teta">${n.toLocaleString('nl-NL')} ${TYPES[d.type].plural.toLowerCase()} samen als 1 asset</p>`)(bgtIds(d).length)}${lijn(d)}${eta && html`<p class="teta">${eta[0].toUpperCase() + eta.slice(1)}</p>`}
      ${(l => l.length > 0 && html`<div class="maailijst"><b>${l.length > 1 ? `${l.filter(v => v.stand === 'fris').length} van ${l.length} vakken net gemaaid` : 'Laatst gemaaid'}</b><ul>${l.slice(0, 40).map(v => html`<li><i class="${v.stand ?? ''}"></i>${l.length > 1 && html`<span>Vak ${v.nr}</span>`}<span>${v.ts ? opDag(v.ts) : 'nog niet gemaaid'}</span>${v.by && html`<small>${v.by}</small>`}</li>`)}${l.length > 40 && html`<li>en ${l.length - 40} andere vakken</li>`}</ul></div>`)(maaivakken(d))}
      <div class="tknop">${klaar && !d.config.public && x.can('werk') && html`<button class="btn" data-act="visit" data-id="${d.id}">${klaar}</button>`}<button class="btn quiet" data-act="open" data-id="${d.id}">Openen</button><button class="btn quiet" data-act="navigeer" data-id="${d.id}">${icon(maait(d) ? d.type : 'nav', 18)}${maait(d) ? 'Maaien' : 'Route'}</button></div></section>`;
  }

  function kaart(el) {
    const tel = x.tel(), n = x.S.devices.length;
    if (project !== x.P.id) { project = x.P.id; gekozen = undefined; lijnen = {}; }
    uit = false; el.classList.remove('uitgeklapt', 'gekozen');
    put(el, html`<div id="map"></div>${!n && html`<button class="tklap eerst" id="tklap" data-act="tklap" aria-expanded="false" aria-controls="paneel"><span>${leegkop()}</span>${icon('down', 18)}</button>
      <section class="paneel" id="paneel"><button class="iconbtn tsluit" data-act="tklap" aria-label="Sluiten">${icon('x', 20)}</button>${leeg()}</section>`}<div id="tkaart"></div>`);
    const magWis = n > 0 && x.can('beheerder') && !x.PRE; let wis = null;
    const map = x.map = makeMap($('#map'), x.S, { all: () => f.zien(x.S.devices), pad: () => ruimte(), zoom: 'topright', filter: n > 0 && (() => { gekozen = null; toon(); if (basis.aan()) basis.open(false); wis?.open(false); lagen.open(); }), wis: magWis && (() => { gekozen = null; toon(); if (basis.aan()) basis.open(false); lagen.open(false); wis.open(); }), zoek: () => { gekozen = null; toon(); if (basis.aan()) basis.open(false); lagen.open(false); wis?.open(false); zoekt(); }, bgt: x.can('plaats') && !x.S.org.zonder?.includes('bgt') && !x.P.none && (() => { gekozen = null; toon(); lagen.open(false); wis?.open(false); basis.open(); }) }), zoekt = zoeker(map, el), draw = markers(map, id => kies(id, false)); if (tel) randkleur(map); const pinnen = x.problemen(map);
    const basis = bgt(map, el, x, f.laatZien), lagen = filtervak(el, x, f, () => update()), eigen = x.eigenGebied(), perk = gebiedLaag(map, { buitenDof: eigen }); wis = magWis ? wisser(map, el, x, () => f.zien(x.S.devices)) : null; let perkWas = ''; // wie zelf een gebied heeft, ziet altijd waar het ophoudt
    const perken = () => { const l = eigen || f.lees().perk ? x.S.gebieden ?? [] : [], k = l.map(g => g.id + g.kleur + g.delen.map(d => d.vorm.length + d.vorm.slice(0, 30))).join(); if (k !== perkWas) { perkWas = k; perk(l); } };
    // Bij het openen de hele stad in beeld, of de zoom die bij het project is ingesteld.
    const begin = x.P.zoom ?? (tel ? 12 : 13);
    map.setZoom(x.P.none ? 8 : begin, { animate: false });
    /** Vrije ruimte op de kaart, naast of boven de panelen. */
    const ruimte = () => tel ? { paddingTopLeft: [40, 96], paddingBottomRight: [40, Math.max(80, ($('#paneel')?.offsetHeight ?? 0) + 30)] } : { paddingTopLeft: uit ? [450, 110] : [70, 110], paddingBottomRight: [innerWidth > 1300 && gekozen !== null ? 400 : 70, 70] };
    function toonBij(d, zoom) {
      const z = Math.max(map.getZoom(), zoom), r = ruimte(), s = map.getSize(), dx = (r.paddingTopLeft[0] - r.paddingBottomRight[0]) / 2, dy = (r.paddingTopLeft[1] - r.paddingBottomRight[1]) / 2;
      const c = map.unproject(map.project([d.lat, d.lng], z).subtract([dx, dy]), z); s.x && map.flyTo(c, z, { duration: .6 });
    }
    /** Een grasveld of haag: zorg dat de hele vorm in beeld is, naast of boven het kaartje. Staat hij er al goed op, dan blijft de kaart staan. */
    function toonVlak(d) {
      const p = leesVorm(d.config.vorm)?.flatMap(v => v.ringen[0]), s = map.getSize(); if (!p?.length || !s.x) return toonBij(d, 16); const b = L.latLngBounds(p), v = $('#tkaart')?.firstElementChild?.getBoundingClientRect(), k = $('#map').getBoundingClientRect();
      const vrij = tel ? [20, 110, s.x - 80, Math.max(190, (v ? v.top - k.top : s.y) - 24)] : [60, 110, Math.min(s.x - 80, v ? v.left - k.left - 30 : s.x), s.y - 50], a = map.latLngToContainerPoint(b.getNorthWest()), c = map.latLngToContainerPoint(b.getSouthEast());
      if (a.x >= vrij[0] && a.y >= vrij[1] && c.x <= vrij[2] && c.y <= vrij[3] && Math.hypot(c.x - a.x, c.y - a.y) > 130) return;
      map.flyToBounds(b, { paddingTopLeft: [vrij[0], vrij[1]], paddingBottomRight: [s.x - vrij[2], s.y - vrij[3]], maxZoom: 18, duration: .7 });
    }
    function kies(id, vlieg = true) {
      if (basis.aan()) basis.open(false); lagen.open(false); const doel = x.byId(id); if (doel) f.laatZien(doel); gekozen = id; update();
      const d = x.byId(id); if (!d) return;
      if (d.config?.vorm) toonVlak(d); else if (vlieg || tel) toonBij(d, vlieg ? 16 : 0);
      haal(d);
    }
    async function haal(d) {
      if (d.beurt || !x.can('zgesch')) return;
      const pts = await x.api('GET', `/devices/${d.id}/series?metric=${primair(d)}&range=7d`).catch(() => []);
      lijnen[d.id] = pts; if (gekozen === d.id && $('#tkaart')) toon();
    }
    function toon() {
      const d = gekozen && x.S.devices.find(y => y.id === gekozen);
      renew($('#tkaart'), d ? kaartje(d) : ''); el.classList.toggle('gekozen', !!d);
      draw.kies(gekozen ?? null);
    }
    function update() {
      if (!!x.S.devices.length !== !!n || x.P.id !== project) return x.go();
      const zie = f.zien(x.S.devices); if (gekozen && !zie.some(d => d.id === gekozen)) gekozen = null; // bijvoorbeeld net geleegd terwijl je alleen volle bakken ziet
      draw(zie, true, f.lees().vlak); pinnen(); perken(); basis.update(); lagen.update(); wis?.update();
      toon();
    }
    map.on('click', () => uit && klap(false)); el.onkeydown = e => { if (e.key === 'Escape' && uit) klap(false); };
    gekozen ??= null;
    const thuis = eigen && kaderVan(x.S.gebieden); if (thuis && (x.P.none || map.getBounds().pad(1).intersects(thuis))) map.fitBounds(thuis, { ...(tel ? { paddingTopLeft: [24, 90], paddingBottomRight: [24, 90] } : { paddingTopLeft: [60, 110], paddingBottomRight: [90, 60] }), maxZoom: 16, animate: false }); else if (x.P.zoom) map.setView([x.P.lat, x.P.lng], begin, { animate: false }); else if (n) fit(map, f.zien(x.S.devices), ruimte(), begin);
    update();
    const d = gekozen && x.S.devices.find(y => y.id === gekozen); if (d) { haal(d); if (tel) toonBij(d, 16); }
    if (!x.PRE && x.S.tiles === 'pdok' && x.can('pas')) vormenErbij(x);
    if (wilBgt) { wilBgt = false; basis.open(true); } else basis.verder();
    return { update, kies, bgt: basis, lagen };
  }
  /** De uitleg openen of sluiten; bij het openen van de app is hij altijd dicht. */
  function klap(open = !uit) {
    const p = $('#paneel'); if (!p) return;
    uit = open; p.parentElement.classList.toggle('uitgeklapt', open); $('#tklap').setAttribute('aria-expanded', open);
    $(open ? '.tsluit' : '#tklap').focus({ preventScroll: true });
  }
  const act = {
    bgt: () => { $('#dialog').close(); if (x.view?.bgt) { gekozen = null; x.view.update(); x.view.lagen.open(false); x.view.bgt.open(true); } else { wilBgt = true; location.hash = 'kaart'; } },
    tklap: () => klap(),
    tdicht: () => { gekozen = null; x.view.update(); },
    opkaart: e => { project = x.P.id; gekozen = Number(e.dataset.id); const d = x.byId(gekozen); if (d) f.laatZien(d); location.hash = 'kaart'; },
  };
  return { kaart, act, laatZien: f.laatZien };
}
