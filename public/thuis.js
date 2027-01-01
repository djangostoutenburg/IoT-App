// Het beginscherm: de kaart en het kaartje van de gekozen asset. Zonder assets staat er een knop met uitleg om te beginnen.
import { TYPES, rulesFor } from './shared/types.js';
import { gedaan, primair } from './shared/beurt.js';
import { html, put, renew, raw, $, icon, bak, stand, cijfer, bron, herkomst, opDag, toast } from './ui.js';
import { makeMap, markers, fit, randkleur } from './map.js';
import { delenStand, maaibaar, maaivakken } from './shared/maaien.js';
import { eerste, rest } from './shared/wissen.js';
import { zoeker } from './zoek.js';
import { leesVorm } from './shared/vorm.js';
import { filtervak, kaartfilter } from './filter.js';
import { wisser } from './wissen.js';
import { gebiedLaag, kaderVan } from './gebieden.js';
import { bgt, vormenErbij } from './bgt.js';
import { schuifbaar } from './schuif.js';
import { bgtIds } from './shared/bgt.js';
import { maatTekst } from './shared/kenmerk.js';
import { beheerRegel, beheerVelden, leesBeheer, niveauVeld } from './kenmerken.js';

const L = window.L;
/** x geeft toegang tot de toestand en functies van app.js. */
export function thuis(x) {
  let gekozen, deel = null, project = null, uit = false, lijnen = {}, wilBgt = false;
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
  /** De delen van een asset die uit meer stukken bestaat. Elke regel opent dat deel. */
  function deelLijst(d) {
    const delen = delenStand(d), maai = maaivakken(d), alle = delen.length ? delen : maai, l = maai.length ? alle : alle.filter(v => Object.keys(v.eigen ?? {}).length); if (!alle.length) return '';
    return html`${delen.length > 0 && html`<p class="tdeel">${x.tel() ? 'Tik' : 'Klik'} op de kaart op een ${maai.length ? 'vak' : 'deel'} om het apart te bekijken${x.can('pas') && ' of aan te passen'}.</p>`}${l.length > 0 && html`<div class="maailijst"><b>${!maai.length ? 'Met eigen gegevens' : l.length > 1 ? `${l.filter(v => v.stand === 'fris').length} van ${l.length} vakken net gemaaid` : 'Laatst gemaaid'}</b><ul>${l.slice(0, 40).map(v => { const in_ = html`<i class="${v.stand ?? ''}"></i>${l.length > 1 || v.label ? html`<span>${v.naam ?? v.label ?? `Vak ${v.nr}`}</span>` : ''}<span>${v.ts ? opDag(v.ts) : maai.length ? 'nog niet gemaaid' : ''}</span>${v.by && html`<small>${v.by}</small>`}`; return html`<li>${delen.length ? html`<button type="button" data-act="vak" data-k="${v.k}">${in_}</button>` : in_}</li>`; })}${l.length > 40 && html`<li>en ${l.length - 40} andere, zie de kaart</li>`}</ul></div>`}`;
  }
  /** Wat voor een deel geldt: wat daar zelf is ingevuld, en anders wat bij de hele asset staat. */
  const samenDeel = (d, q) => ({ beheer: q.eigen.beheer ?? d.config.beheer, niveau: q.eigen.niveau ?? d.config.niveau, kenmerk: [...new Set([...(d.config.kenmerk ?? []), ...(q.eigen.kenmerk ?? [])])], uitvoerder: d.config.uitvoerder });
  /** Op de telefoon schuif je het kaartje hiermee omlaag en weer omhoog. */
  const greep = () => x.tel() && html`<button type="button" class="tgreep" aria-label="Kaartje omlaag schuiven" aria-expanded="true"></button>`;
  /** Het kaartje van één deel. */
  const deelkaart = (d, q) => html`<section class="tkaart tvak">${greep()}<button class="iconbtn dicht" data-act="tdicht" aria-label="Sluiten">${icon('x', 20)}</button><button type="button" class="link tterug" data-act="vak">${icon('back', 18)}${d.name}</button><header><div><h2>${q.naam ?? q.label}</h2><p>${q.naam ? `${q.label}, ` : ''}${d.beurt && d.beurt.taak !== 'geen' ? q.ts ? `${gedaan(d).toLowerCase()} ${opDag(q.ts)}${q.by ? ` door ${q.by}` : ''}` : 'nog niet gedaan' : `onderdeel van ${d.name}`}</p></div><div class="tstand ${q.stand === 'fris' ? 'ok' : q.stand ?? ''}">${icon(d.type, 26)}</div></header>
    ${beheerRegel(d.type, samenDeel(d, q))}${maatTekst(q.vorm) && html`<p class="tdeel">${maatTekst(q.vorm)}</p>`}${q.notitie && html`<p class="tnotitie">${q.notitie}</p>`}
    <div class="tknop">${d.beurt && gedaan(d) && x.can('werk') && html`<button class="btn" data-act="vakklaar">${gedaan(d)}</button>`}${x.can('pas') && html`<button class="btn quiet" data-act="vakpas">${icon('pen', 18)}Aanpassen</button>`}</div></section>`;
  function kaartje(d) {
    const klaar = gedaan(d), eta = d.status !== 'crit' && x.etaText(d);
    return html`<section class="tkaart">${greep()}<button class="iconbtn dicht" data-act="tdicht" aria-label="Sluiten">${icon('x', 20)}</button><header><div><h2>${d.name}</h2><p>${herkomst(d)}</p></div><div class="tstand ${d.status}">${d.type === 'bin' ? bak(d.value, d.status, 'klein') : icon(d.type, 26)}${stand(d) && html`<span><strong class="${d.beurt && 'woord'}">${cijfer(d, true)}</strong>${bron(d) && html`<small>${bron(d)}</small>`}</span>`}</div></header>
      ${(n => n > 1 && html`<p class="teta">${n.toLocaleString('nl-NL')} ${TYPES[d.type].plural.toLowerCase()} samen als 1 asset</p>`)(bgtIds(d).length)}${lijn(d)}${eta && html`<p class="teta">${eta[0].toUpperCase() + eta.slice(1)}</p>`}
      ${beheerRegel(d.type, d.config)}${deelLijst(d)}
      <div class="tknop">${klaar && !d.config.public && x.can('werk') && html`<button class="btn" data-act="visit" data-id="${d.id}">${klaar}</button>`}<button class="btn quiet" data-act="open" data-id="${d.id}">Openen</button><button class="btn quiet" data-act="navigeer" data-id="${d.id}">${icon(maait(d) ? d.type : 'nav', 18)}${maait(d) ? 'Maaien' : 'Route'}</button></div></section>`;
  }

  function kaart(el) {
    const tel = x.tel(), n = x.S.devices.length;
    if (project !== x.P.id) { project = x.P.id; gekozen = undefined; lijnen = {}; }
    uit = false; el.classList.remove('uitgeklapt', 'gekozen');
    put(el, html`<div id="map"></div>${!n && html`<button class="tklap eerst" id="tklap" data-act="tklap" aria-expanded="false" aria-controls="paneel"><span>${leegkop()}</span>${icon('down', 18)}</button>
      <section class="paneel" id="paneel"><button class="iconbtn tsluit" data-act="tklap" aria-label="Sluiten">${icon('x', 20)}</button>${leeg()}</section>`}<div id="tkaart"></div>`);
    const magWis = n > 0 && (x.can('beheerder') || x.can('pas')) && !x.PRE; let wis = null, was = null; // was: de asset die open stond toen je een gebied ging tekenen
    const opzij = () => { was = gekozen = null; draw.vast(null); toon(); };
    const map = x.map = makeMap($('#map'), x.S, { all: () => f.zien(x.S.devices), pad: () => ruimte(), zoom: 'topright', filter: n > 0 && (() => { opzij(); if (basis.aan()) basis.open(false); wis?.open(false); lagen.open(); }), wis: magWis && (() => { if (wis.aan()) return wis.open(false); was = gekozen; gekozen = null; draw.vast(was); toon(); if (basis.aan()) basis.open(false); lagen.open(false); wis.open(); }), zoek: () => { opzij(); if (basis.aan()) basis.open(false); lagen.open(false); wis?.open(false); zoekt(); }, bgt: x.can('plaats') && !x.S.org.zonder?.includes('bgt') && !x.P.none && (() => { opzij(); lagen.open(false); wis?.open(false); basis.open(); }) }), zoekt = zoeker(map, el), draw = markers(map, (id, k) => kies(id, false, k)); if (tel) randkleur(map); const pinnen = x.problemen(map);
    const basis = bgt(map, el, x, f.laatZien), lagen = filtervak(el, x, f, () => update()), eigen = x.eigenGebied(), perk = gebiedLaag(map, { buitenDof: eigen }); wis = magWis ? wisser(map, el, x, () => f.zien(x.S.devices), () => { draw.vast(null); if (was !== null && x.byId(was)) gekozen = was; was = null; toon(); }) : null; let perkWas = ''; // wie zelf een gebied heeft, ziet altijd waar het ophoudt
    const perken = () => { const l = eigen || f.lees().perk ? x.S.gebieden ?? [] : [], k = l.map(g => g.id + g.kleur + g.delen.map(d => d.vorm.length + d.vorm.slice(0, 30))).join(); if (k !== perkWas) { perkWas = k; perk(l); } };
    // Bij het openen de hele stad in beeld, of de zoom die bij het project is ingesteld.
    const begin = x.P.zoom ?? (tel ? 12 : 13);
    map.setZoom(x.P.none ? 8 : begin, { animate: false });
    const blad = tel ? schuifbaar($('#tkaart'), () => act.tdicht()) : null;
    /** Vrije ruimte op de kaart, naast of boven de panelen. */
    const ruimte = () => tel ? { paddingTopLeft: [40, 96], paddingBottomRight: [40, Math.max(80, ($('#paneel')?.offsetHeight ?? 0) + 30)] } : { paddingTopLeft: uit ? [450, 110] : [70, 110], paddingBottomRight: [gekozen !== null ? Math.min(470, innerWidth * .45) : 70, 70] };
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
    function kies(id, vlieg = true, k) {
      if (wis?.aan()) return; // dan kies je met het gebied
      if (k && id === gekozen && !basis.aan()) return kiesDeel(k); deel = null; // de eerste tik kiest de hele asset, de volgende een deel ervan
      if (basis.aan()) basis.open(false); lagen.open(false); const doel = x.byId(id); if (doel) f.laatZien(doel); gekozen = id; update(); blad?.laag(false, true);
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
      const q = d && deel && delenStand(d).find(y => y.k === deel); if (!q) deel = null; renew($('#tkaart'), q ? deelkaart(d, q) : d ? kaartje(d) : ''); el.classList.toggle('gekozen', !!d); blad?.bij(true);
      draw.kies(gekozen ?? null); draw.deel(q ? q.vorm : null);
    }
    function kiesDeel(k) {
      deel = k ?? null; toon(); blad?.laag(false, true); const q = deel && delenStand(x.byId(gekozen)).find(y => y.k === deel); if (!q) return; const p = L.latLng(eerste(q.vorm)), s = map.latLngToContainerPoint(p), v = $('#tkaart').firstElementChild?.getBoundingClientRect(), m = $('#map').getBoundingClientRect(), g = map.getSize();
      if (s.x < 30 || s.y < 90 || s.x > g.x - 70 || s.y > g.y - 30 || v && s.x > v.left - m.left - 20 && s.y > v.top - m.top - 20) toonBij(p, 16);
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
    return { update, kies, kiesDeel, bgt: basis, lagen };
  }
  /** De uitleg openen of sluiten; bij het openen van de app is hij altijd dicht. */
  function klap(open = !uit) {
    const p = $('#paneel'); if (!p) return;
    uit = open; p.parentElement.classList.toggle('uitgeklapt', open); $('#tklap').setAttribute('aria-expanded', open);
    $(open ? '.tsluit' : '#tklap').focus({ preventScroll: true });
  }
  const nuDeel = () => { const d = x.byId(gekozen), q = d && delenStand(d).find(y => y.k === deel); if (!q) throw new Error('Dit deel bestaat niet meer'); return [d, q]; };
  const klaar = async (t, k = null) => { $('#dialog').close(); deel = k; await x.load().catch(() => {}); x.view?.update?.(); toast(t); };
  const act = {
    vak: e => x.view?.kiesDeel?.(e.dataset.k),
    vakklaar: async () => { const [d, q] = nuDeel(), heel = delenStand(d).every(y => y.k === q.k || y.stand === 'fris'); await x.visit({ dataset: { id: d.id }, vak: q.k, heel, deel: q.naam ?? q.label }); },
    vakpas: () => {
      const [d, q] = nuDeel(), dlg = $('#dialog'); put(dlg, html`<header><h2>${q.label} aanpassen</h2><button class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>
        <form><label>Naam<input name="naam" maxlength="80" value="${q.naam ?? ''}" placeholder="${q.label}" autocomplete="off"></label>${beheerVelden(d.type, q.eigen, d.name)}${niveauVeld(q.eigen, d.name)}<label>Notitie<textarea name="notitie" maxlength="300" rows="3">${q.notitie ?? ''}</textarea></label><div class="acts"><button class="btn">Opslaan</button></div></form>
        <div class="vakmeer">${x.can('plaats') && html`<button type="button" class="btn quiet" data-act="vaklos" data-sure>Maak er een losse asset van</button><p class="note">Dan krijgt het een eigen planning${d.type !== 'gras' ? ', QR-code' : ''} en geschiedenis.</p>`}<button type="button" class="btn danger" data-act="vakweg" data-sure>Haal weg uit ${d.name}</button></div>`);
      if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; $('form', dlg).onsubmit = async e => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)); try { await x.api('PATCH', '/devices/' + d.id, { config: { delen: { ...d.config.delen, [q.k]: { naam: v.naam, notitie: v.notitie, ...leesBeheer(v) } } } }); await klaar('Opgeslagen', q.k); } catch (f) { toast(f.message); } };
    },
    vaklos: async () => {
      const [d, q] = nuDeel(), l = rest({ d, weg: new Set([q.i]) }), c = d.config, ids = bgtIds(d), name = (q.naam ?? `${d.name}, ${q.label.toLowerCase()}`).slice(0, 120);
      const config = { ...(q.soort !== 'P' && { vorm: q.vorm }), ...(ids.length === c.vorm.split('!').length && { bgt: ids[q.i] }), ...Object.fromEntries(['taak', 'dagen', 'merk', 'jaar', 'bestek'].filter(k => c[k] != null).map(k => [k, c[k]])), ...samenDeel(d, q), ...(q.ts && { laatst: q.ts }), ...(q.notitie && { notitie: q.notitie }), sinds: c.sinds ?? Date.now() };
      const r = await x.api('POST', '/devices', { type: d.type, project: d.project, name, ...eerste(q.vorm), config }); await x.api('PATCH', '/devices/' + d.id, l); if (r.id) gekozen = r.id; await klaar(`${name} is nu een losse asset`);
    },
    vakweg: async () => { const [d, q] = nuDeel(); await x.api('PATCH', '/devices/' + d.id, rest({ d, weg: new Set([q.i]) })); await klaar(`${q.naam ?? q.label} is weggehaald`); },
    bgt: () => { $('#dialog').close(); if (x.view?.bgt) { gekozen = null; x.view.update(); x.view.lagen.open(false); x.view.bgt.open(true); } else { wilBgt = true; location.hash = 'kaart'; } },
    tklap: () => klap(),
    tdicht: () => { gekozen = deel = null; x.view.update(); },
    opkaart: e => { project = x.P.id; gekozen = Number(e.dataset.id); const d = x.byId(gekozen); if (d) f.laatZien(d); location.hash = 'kaart'; },
  };
  return { kaart, act, laatZien: f.laatZien };
}
