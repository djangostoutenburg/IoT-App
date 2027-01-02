// De rondleiding in de demo: elke stap laat het echte scherm zien met uitleg erbij. Zelf klikken in de app kan niet; na de laatste stap gaat het terug naar het inlogscherm.
import { besparing } from './besparing.js';
import { $, html, icon, put, raw, vervang } from './ui.js';

/** Wie voor het eerst inlogt, krijgt dezelfde rondleiding als welkom: beheer (alles) of werk (zonder het beheer). Daarna door naar de eigen app. */
const WELKOM = new URLSearchParams(location.search).get('welkom'), TERUG = WELKOM ? 'inloggen#klaar' : 'inloggen';

const BAK = 'apparaat-100', telefoon = matchMedia('(max-width:800px), (max-height:500px) and (pointer:coarse)');

/** Een voorbeeld van de sticker. De code opent gewoon het inlogscherm. */
async function sticker() {
  const { qrcode } = await import('./vendor/qr.js'), q = qrcode(0, 'M'); q.addData(new URL('inloggen', location.href).href); q.make();
  const n = q.getModuleCount(); let p = ''; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) p += `M${c} ${r}h1v1h-1z`;
  return html`<div class="ubeeld ustick"><div class="vel een"><figure><section class="plak" style="--k:#15803d"><b><span>Vol of</span><span>kapot?</span></b><p>Scan en meld het anoniem</p><div>${raw(`<svg viewBox="-3 -3 ${n + 6} ${n + 6}" shape-rendering="crispEdges" role="img" aria-label="Voorbeeld van een QR-code"><rect x="-3" y="-3" width="${n + 6}" height="${n + 6}" fill="#fff"/><path d="${p}" fill="#000"/></svg>`)}</div></section></figure></div>
    <ul><li>${icon('qr', 22)}QR-sticker</li><li>${icon('nfc', 22)}NFC-tag</li><li>${icon('laag', 22)}3D-plaatje</li></ul></div>`;
}
const bewoner = () => html`<div class="ubeeld utel"><div><span class="bsoort">${icon('bin', 26)}</span><b>Prullenbak</b><p>Wat is er aan de hand?</p>${['Vol', 'Kapot of beschadigd', 'Afval ernaast'].map((t, i) => html`<span class="uk ${!i && 'aan'}">${t}</span>`)}<span class="uv">Verstuur melding</span></div></div>`;
const overal = () => html`<div class="ubeeld uover"><span>${icon('chart', 30)}Computer</span><span>${icon('phone', 30)}Telefoon</span><span>${icon('lock', 30)}Eigen omgeving</span></div>`;

/* Een stap: hoofdstuk, titel, tekst, scherm (hash), doel (wat er oplicht; [pc, telefoon] als dat verschilt), doe (iets openen), beeld. */
const STAPPEN = [
  { h: 'Welkom', t: 'Dit is MijnBOR', p: 'Alles wat buiten staat op één kaart: prullenbakken, bomen, speeltoestellen, banken en meer. In een paar minuten zie je wat de app kan. Alle gegevens zijn verzonnen.', hash: 'kaart', midden: true, welkom: { t: 'Welkom bij MijnBOR', p: 'Fijn dat je er bent. In een paar minuten zie je hoe de app werkt. Je kijkt nu naar voorbeeldgegevens. Daarna ga je naar je eigen app.' } },
  { h: 'Kaart', t: 'Alles op één kaart', p: 'Staan er veel assets bij elkaar, dan zie je een bolletje met het aantal. Zoom je in, dan valt het uit elkaar. Groen is in orde, oranje is bijna aan de beurt en rood moet nu. Druk je op een grasveld of haag, dan zie je de vorm.', hash: 'kaart' },
  { h: 'Kaart', t: 'Zoeken en filteren', p: 'Zoek een straat, ga naar je eigen plek of laat alleen bomen of alleen prullenbakken zien. Je kunt ook lagen aan- en uitzetten.', hash: 'kaart', doel: '.leaflet-right .leaflet-control:not(.leaflet-control-attribution)' },
  { h: 'Assets', t: 'Een asset plaatsen', p: 'Kies wat je wilt bijhouden en prik het op de kaart. Er zijn tientallen soorten, van afvalbak tot brug. Je legt ook merk, jaar, staat en een notitie vast.', hash: 'kaart', doe: x => x.act.add(), doel: '#ksoorten' },
  { h: 'Assets', t: 'Overnemen van de officiële kaart', p: 'Veel staat al in de BGT, de kaart van alle gemeentes. Klik een bak, boom of grasveld aan en hij staat in je app. Je kunt ook eerst een wijk of buurt kiezen, of een gebied tekenen. Dan zie je hoeveel er ligt en zet je alles er in één keer in.', hash: 'kaart', doe: x => x.act.add(), doel: '.bgtknop' },
  { h: 'Assets', t: 'Je eigen bestanden inlezen', p: 'Heb je al een lijst, een kaart of een inspectierapport? Kies het bestand, zoals Excel, pdf, GeoPackage of een tekening. De app zoekt uit wat het is en waar het staat. Jij kijkt het na en zet alles in één keer op de kaart.', hash: 'kaart', doe: x => x.act.add(), doel: '[data-act=inlezen]' },
  { h: 'Assets', t: 'Hoe staat het ervoor?', p: 'Van elke asset zie je de stand en alles wat er gedaan is. Een bak heeft geen sensor nodig: de app leert van elke leging hoe snel hij vol raakt en schat wanneer hij weer aan de beurt is.', hash: BAK, doel: ['#w-m-0', '#mstand'] },
  { h: 'Melden', t: 'Een code op elke asset', p: 'Je maakt in de app een QR-sticker, een NFC-tag of een 3D-geprint plaatje. Elke code is uniek en niet te raden. Wordt hij misbruikt, dan blokkeer je hem.', hash: BAK, beeld: sticker, midden: true },
  { h: 'Melden', t: 'Een bewoner meldt iets', p: 'Een bewoner scant de code met de camera van zijn telefoon en meldt anoniem wat er mis is. Zonder app en zonder account. Hij ziet alleen die ene asset.', hash: BAK, beeld: bewoner, midden: true },
  { h: 'Melden', t: 'De melding komt meteen binnen', p: 'Deze bak is door een bewoner als vol gemeld. Je ziet waar het is en wat er aan de hand is. Collega’s melden hier ook problemen, met een foto erbij. Is het klaar, dan tik je op Opgelost.', hash: 'problemen', doel: '#popen li' , een: true },
  { h: 'Melden', t: 'Je mist niets', p: 'Hier staat alles wat aandacht nodig heeft, zoals een volle bak of een boom die water moet. Je kunt er ook een pushbericht van krijgen op je telefoon.', hash: 'meldingen', doel: '#open' },
  { h: 'Melden', t: 'Jij bepaalt de grens', p: 'Met slimme regels stel je in wanneer je een melding krijgt. Bijvoorbeeld bij 70% een waarschuwing en bij 85% vol.', hash: 'regels', beheer: true, doel: '.rules' },
  { h: 'Buiten', t: 'De slimste ronde', p: 'De app zoekt alles wat aan de beurt is en maakt daar de kortste route van, over echte straten. Hij weet hoe snel elke bak vol raakt en zegt welke je kunt overslaan.', hash: 'rondes-nieuw', doel: ['.stage, #side', '#map'] },
  { h: 'Buiten', t: 'Rondes verdelen', p: 'Geef elke ronde een dag en een medewerker. Je ziet de hele week in één overzicht, en live hoe ver iedereen is.', hash: 'rondes', beheer: true, doel: '#rbord' },
  { h: 'Buiten', t: 'Navigeren van stop naar stop', p: 'De app wijst de weg van je huidige plek naar elke stop. Onderweg tik je aan dat een bak geleegd is en je rijdt door naar de volgende.', hash: 'navigeer-100', doel: [null, '#nonder'], rechts: true },
  { h: 'Buiten', t: 'Werk afvinken', p: 'Scan de code of open de asset en tik aan hoe vol de bak was. Daarna staat hij weer op leeg. Bomen, speeltoestellen en al het andere vink je net zo makkelijk af. Ook zonder internet.', hash: BAK, doe: x => x.act.visit({ dataset: { id: '100' } }), doel: '#dialog' },
  { h: 'Buiten', t: 'Gras maaien per vak', p: 'Een grasveld is verdeeld in vakken. Is een vak voor 80% overgereden, dan kleurt het groen en is het vanzelf afgemeld, met de datum erbij. Daarna wijst de app meteen de weg naar het volgende grasveld.', hash: x => 'navigeer-' + (x.S.devices.find(d => d.type === 'gras')?.id ?? 100), doel: [null, '#nonder'], rechts: true },
  { h: 'Buiten', t: 'Speeltoestellen keuren', p: 'Loop buiten een vaste lijst langs en maak een foto van wat er mis is. De app zegt wanneer elk toestel weer aan de beurt is en bewaart alles in een logboek, met een pdf voor de inspecteur.', hash: 'keuringen', doel: ['.krkop', '#krvak'] },
  { h: 'Planning', t: 'De hele week vooruit', p: 'De app zet al het werk vanzelf op de goede dag: legen, water geven, controleren en maaien. Je verplaatst werk en maakt zelf klussen aan.', hash: 'planning', doe: () => wijze('week', 'dag'), doel: '#pinhoud' },
  { h: 'Planning', t: 'Wie doet wat?', p: 'Verdeel het werk over je medewerkers. Je ziet per persoon hoe druk de week is. Een vaste medewerker per asset kan ook.', hash: 'planning', doe: () => wijze('team'), beheer: true, doel: '#pinhoud' },
  { h: 'Inzicht', t: 'Dashboard', p: 'In één oogopslag zie je hoe de buitenruimte ervoor staat. Je kiest zelf welke blokken je wilt zien en waar ze staan.', hash: 'overzicht', doel: '#kpis', alleen: 'pc' },
  { h: 'Inzicht', t: 'Laat zien wat het oplevert', p: 'Je ziet hoeveel ritten, uren en CO₂ er bespaard zijn, en elke wijk krijgt een cijfer voor schoon, heel en veilig. Schuif over de kaart om toen en nu te vergelijken.', hash: 'resultaat', doel: ['.rsspaar', '#rsvak'] },
  { h: 'Inzicht', t: 'Slimmer legen', p: 'De analyse laat zien hoe vaak je leegt en hoe vol de bakken dan waren. Zo zie je welke bak vaker moet en welke minder vaak kan. Dat scheelt ritten.', hash: 'analyse', doel: ['.board .widget', '.kpis'], een: true },
  { h: 'Inzicht', t: 'Rapport met één klik', p: 'Elke maand krijg je vanzelf een rapport per mail: wat er is gedaan, foto’s voor en na, opgeloste problemen en kosten. Of maak hier zelf een rapport.', hash: 'analyse', beheer: true, doel: '#view .tools' },
  { h: 'Inzicht', t: 'De hele lijst', p: 'Al je assets onder elkaar, met stand, laatste keer en volgende keer. Zoek op naam of nummer en filter op soort.', hash: 'apparaten', doel: ['#view .panel', '#view .tools'] },
  { h: 'Veegroutes', t: 'Welke straten vegen we?', p: 'Kies een wijk of teken een gebied. De app zoekt alle wegen, fietspaden en stoepen erin. Jij klikt aan wat geveegd moet worden en geeft de route aan een collega.', hash: 'veegroutes', beheer: true, doel: '#gpaneel' },
  { h: 'Veegroutes', t: 'Zien wat al schoon is', p: 'Elke straat heeft twee kanten. Tijdens het vegen kleurt de kant groen waar je rijdt, en te snel rijden telt niet. Op kantoor kijk je live mee, en later zie je terug wanneer er geveegd is.', hash: 'veegroutes-700', beheer: true, doel: '#gpaneel' },
  { h: 'Beheer', t: 'Projecten en gemeentes', p: 'Werk je voor meer wijken of gemeentes? Geef elk een eigen project met een eigen kaart en wissel hier.', hash: 'kaart', beheer: true, doel: ['.switch', '.switch, .kop'], een: true },
  { h: 'Beheer', t: 'Wie mag wat', p: 'Geef collega’s een eigen account. Per rol bepaal je precies wat iemand mag, bijvoorbeeld alleen kijken of alleen werk afvinken.', hash: 'gebruikers', beheer: true, doe: () => $('[data-act=gtab][data-v=rollen]')?.click(), doel: '#gvak' },
  { h: 'Beheer', t: 'Helemaal van jullie', p: 'De app werkt op de computer en de telefoon en krijgt jullie eigen naam, kleur en logo. Elke organisatie ziet alleen haar eigen gegevens.', hash: 'kaart', verkoop: true, beeld: overal, midden: true },
  { h: 'Besparing', t: 'Wat scheelt het jou?', p: 'Minder dagen rijden voor hetzelfde werk. Tik aan hoeveel dagen per week je nu rijdt en hoeveel straks.', hash: 'resultaat', verkoop: true, midden: true, reken: true },
  { h: 'Klaar', t: 'Dit was MijnBOR', p: 'Je hebt alles gezien. Wil je er meer over weten? Vraag een offerte aan, of een gratis online demo. Je zit nergens aan vast.', hash: 'kaart', midden: true, eind: true, welkom: { t: 'Je kunt beginnen', p: 'Dit was de uitleg. Wil je hem later nog eens zien? Je vindt hem bij Instellingen.' } },
];
const wijze = (...namen) => namen.map(v => $(`[data-act=pwijze][data-v=${v}]`)).find(Boolean)?.click();
const even = ms => new Promise(r => setTimeout(r, ms));

export function uitleg(x) {
  const tel = telefoon.matches, stappen = STAPPEN.filter(s => (!s.alleen || (s.alleen === 'tel') === tel) && !(WELKOM && s.verkoop) && !(WELKOM === 'werk' && s.beheer)).map(s => WELKOM && s.welkom ? { ...s, ...s.welkom } : s), dlg = $('#dialog'), app = $('#app');
  document.body.classList.add('demo'); app.inert = dlg.inert = true; dlg.showModal = dlg.show; // een gewoon venster, zodat de uitleg ernaast kan staan
  const licht = document.createElement('div'), kaart = document.createElement('section'); licht.id = 'ulicht'; kaart.id = 'uitleg'; kaart.setAttribute('aria-label', 'Rondleiding'); document.body.append(licht, kaart);
  let nr = 0, beurt = 0, doel = null;
  new ResizeObserver(() => document.body.style.setProperty('--uhoog', kaart.offsetHeight + 'px')).observe(kaart);

  const zoek = s => { const w = Array.isArray(s.doel) ? s.doel[+telefoon.matches] : s.doel; if (!w) return null; const l = [...document.querySelectorAll(w)].filter(e => e.getClientRects().length); return l.length ? s.een ? l.slice(0, 1) : l : null; };
  /** De lichtplek volgt het doel, ook als er nog iets inlaadt of je scrolt. */
  function volg() {
    const r = doel?.filter(e => e.isConnected).map(e => e.getBoundingClientRect()) ?? []; const s = stappen[nr]; if (doel && !r.length) doel = zoek(s);
    if (!r.length) { licht.className = s.midden ? 'udim' : 'uopen'; return null; }
    const m = 6, a = Math.max(4, Math.min(...r.map(q => q.left)) - m), b = Math.max(4, Math.min(...r.map(q => q.top)) - m), c = Math.min(innerWidth - 4, Math.max(...r.map(q => q.right)) + m), d = Math.min(innerHeight - (telefoon.matches ? kaart.offsetHeight : 0) - 4, Math.max(...r.map(q => q.bottom)) + m);
    if (c <= a || d <= b) { licht.className = 'uopen'; return null; }
    licht.className = ''; Object.assign(licht.style, { left: a + 'px', top: b + 'px', width: c - a + 'px', height: d - b + 'px' }); return { a, b, c, d };
  }
  /** Op de computer staat de kaart waar hij het minst van het doel bedekt; op de telefoon altijd onderin. */
  function zetKaart(vak) {
    kaart.style.left = kaart.style.top = ''; const s = stappen[nr]; kaart.classList.toggle('midden', !!s.midden); if (telefoon.matches || s.midden) return;
    const w = kaart.offsetWidth, h = kaart.offsetHeight, W = innerWidth, H = innerHeight, g = 20, v = vak ?? { a: 0, b: 0, c: 0, d: 0 }, in1 = (n, max) => Math.max(g, Math.min(n, max - g));
    const plekken = [[v.c + g, in1(v.b, H - h)], [v.a - w - g, in1(v.b, H - h)], [in1(v.a, W - w), v.d + g], [in1(v.a, W - w), v.b - h - g], [W - w - g, H - h - g], [g, H - h - g]].filter(([l, t]) => l >= g && t >= g && l + w <= W - g + 1 && t + h <= H - g + 1);
    const bedekt = ([l, t]) => Math.max(0, Math.min(l + w, v.c) - Math.max(l, v.a)) * Math.max(0, Math.min(t + h, v.d) - Math.max(t, v.b));
    const [l, t] = vak ? plekken.sort((p, q) => bedekt(p) - bedekt(q))[0] ?? [g, H - h - g] : [s.rechts ? W - w - g : g, H - h - g]; kaart.style.left = l + 'px'; kaart.style.top = t + 'px';
  }
  async function toon(n) {
    const ik = ++beurt, s = stappen[nr = Math.max(0, Math.min(stappen.length - 1, n))], hash = '#' + (typeof s.hash === 'function' ? s.hash(x) : s.hash), beeld = await s.beeld?.(); if (ik !== beurt) return;
    doel = null; if (dlg.open) dlg.close();
    put(kaart, html`<div class="ukop"><span>${s.h}</span><small>${nr + 1} van ${stappen.length}</small></div><div class="ubalk"><i style="width:${(nr + 1) / stappen.length * 100}%"></i></div>
      ${beeld}<h2 tabindex="-1">${s.t}</h2><p>${s.p}</p>${s.reken && html`<div id="ureken"></div>`}
      ${s.eind && WELKOM ? html`<div class="uknop eind"><a class="btn" href="${TERUG}">Naar mijn app</a></div><button type="button" class="ustop" data-u="0">Bekijk de uitleg nog een keer</button>` : s.eind ? html`<div class="uknop eind"><a class="btn" href="inloggen#offerte">${icon('mail', 18)}Offerte of demo aanvragen</a><a class="btn quiet" href="inloggen#prijs">Wat kost het?</a><a class="btn quiet" href="inloggen">Terug naar inloggen</a></div><button type="button" class="ustop" data-u="0">Bekijk de uitleg nog een keer</button>`
        : html`<div class="uknop">${nr > 0 && html`<button type="button" class="btn quiet" data-u="${nr - 1}">Vorige</button>`}<button type="button" class="btn" data-u="${nr + 1}">${nr ? 'Volgende' : 'Start de uitleg'}</button></div><a class="ustop" href="${TERUG}">${WELKOM ? 'Sla de uitleg over' : 'Terug naar inloggen'}</a>`}`);
    kaart.classList.toggle('rekent', !!s.reken); kaart.scrollTop = 0; if (s.reken) besparing($('#ureken', kaart));
    $('h2', kaart).focus({ preventScroll: true }); volg(); zetKaart();
    if (location.hash !== hash) { vervang(hash); await even(80); } else await even(20); // vervangen, zodat de terugknop de demo verlaat
    if (ik !== beurt) return; scrollTo(0, 0);
    if (s.doe) try { Promise.resolve(s.doe(x)).catch(() => {}); } catch { /* dan staat alleen het scherm er */ }
    for (let i = 0; i < 25 && s.doel; i++) { doel = zoek(s); if (doel) break; await even(80); if (ik !== beurt) return; }
    if (doel) { const e = doel[0], r = e.getBoundingClientRect(), onder = innerHeight - (telefoon.matches ? kaart.offsetHeight : 0); if (r.top < 0 || r.bottom > onder) { e.style.scrollMarginTop = telefoon.matches ? '76px' : '110px'; e.scrollIntoView({ block: 'start' }); } }
    await even(30); if (ik === beurt) zetKaart(volg());
  }
  kaart.addEventListener('click', e => { const b = e.target.closest('[data-u]'); if (b) toon(+b.dataset.u); });
  addEventListener('keydown', e => { if (e.target.closest?.('input')) return; if (e.key === 'ArrowRight') toon(nr + 1); else if (e.key === 'ArrowLeft') toon(nr - 1); });
  addEventListener('scroll', volg, { capture: true, passive: true }); addEventListener('resize', () => zetKaart(volg())); setInterval(volg, 250);
  toon(0);
}
