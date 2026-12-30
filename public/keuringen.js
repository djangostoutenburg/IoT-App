// Speeltoestellen keuren: het overzicht, de controlelijst om buiten in te vullen, het logboek per toestel en het rapport als pdf.
import { ERNST, KEURING, UITSLAG, keurStand, keurbaar, punten, vraag } from './shared/keuring.js';
import { STAND, keurPdf } from './shared/keurpdf.js';
import { dagVan } from './shared/plan.js';
import { KLEUR } from './shared/extra.js';
import { taakVan } from './shared/beurt.js';
import { $, html, icon, put, renew, termijn, toast } from './ui.js';
import { klein } from './werk.js';

const kop = t => html`<header><h2>${t}</h2><button type="button" class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>`;
const datum = (dag, o = { day: 'numeric', month: 'long', year: 'numeric' }) => new Date(dag + 'T12:00').toLocaleDateString('nl-NL', o), goed = v => /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v ?? '');
const RANG = { dicht: 0, laat: 1, nieuw: 2, straks: 3, goed: 4 }, ANTW = [['goed', 'Ja', 'check'], ['mis', 'Nee', 'x'], ['nvt', 'N.v.t.', '']];
export function keuringen(x) {
  const dlg = $('#dialog'); let G = null, N = null, soort = '', toonN = 60;
  dlg.addEventListener('close', () => { if (!dlg.open) N = null; });
  const inDemo = () => x.PRE?.demo && !x.PRE.vrij, magKeur = () => x.can('werk') && !x.S.me.hulp;
  const mijn = () => x.S.devices.filter(d => keurbaar(d.type) && !d.config.public), wanneer = s => !s.eerst ? '' : s.over === null ? `${KEURING[s.eerst][0]} nog nooit gedaan` : `${KEURING[s.eerst][0]} ${s.over < 0 ? `${termijn(-s.over)} te laat` : s.over === 0 ? 'vandaag' : s.over === 1 ? 'morgen' : `over ${termijn(s.over)}`}`;
  const pil = s => html`<em class="krpil kr-${s}">${STAND[s][0]}</em>`;
  function reken() { const per = new Map(); for (const k of G.lijst) per.get(k.device)?.push(k) ?? per.set(k.device, [k]); return mijn().map(d => ({ d, s: keurStand(per.get(d.id) ?? [], G.inst) })).sort((a, b) => RANG[a.s.status] - RANG[b.s.status] || (a.s.over ?? 0) - (b.s.over ?? 0) || a.d.name.localeCompare(b.d.name, 'nl', { numeric: true })); }
  function teken() {
    if (!$('#krvak') || !G) return; const l = reken(), n = l.length, tel = f => l.filter(y => f.includes(y.s.status)).length, op = tel(['goed', 'straks']), doen = tel(['laat', 'nieuw']), dicht = tel(['dicht']), deel = n ? op / n : 0;
    if (!n) return renew($('#krvak'), html`<section class="akleeg">${icon('speeltoestel', 48)}<h2>Nog geen speeltoestellen</h2><p>Plaats speeltoestellen, zandbakken, sporttoestellen of sportvelden in ${x.P.name}. Daarna keur je ze hier met een vaste lijst en houdt de app het logboek bij.</p>${x.can('plaats') && html`<button class="btn" data-act="add" data-v="speeltoestel">Toestel plaatsen</button>`}</section>`);
    const zie = l.filter(y => !soort || (soort === 'doen' ? ['laat', 'nieuw', 'dicht'].includes(y.s.status) : y.s.laatst?.gebreken.length));
    renew($('#krvak'), html`<section class="krkop"><svg viewBox="0 0 120 120" role="img" aria-label="${op} van ${n} op tijd"><circle cx="60" cy="60" r="50"/><circle cx="60" cy="60" r="50" pathLength="100" stroke-dasharray="${deel * 100} 100"/><text x="60" y="66">${op}</text><text x="60" y="84">van ${n}</text></svg>
        <div><h2>${dicht ? dicht === 1 ? '1 toestel is afgesloten' : `${dicht} toestellen zijn afgesloten` : doen ? doen === 1 ? '1 toestel moet je nog keuren' : `${doen} toestellen moet je nog keuren` : 'Alles is op tijd gekeurd'}</h2><p>${op} van ${n} ${n === 1 ? 'toestel' : 'toestellen'} in ${x.P.name} op tijd${dicht && doen ? `, ${doen} nog te keuren` : ''}.</p>
        <div class="acts">${!x.PRE?.demo && html`<button class="btn" data-act="krpdf">${icon('down', 18)}Rapport als pdf</button>`}${x.can('beheerder') && !inDemo() && !x.S.me.hulp && html`<button class="btn quiet" data-act="krstel">${icon('calendar', 18)}Hoe vaak keuren?</button>`}</div></div></section>
      <div class="chips aksoort">${[['', 'Alles', n], ['doen', 'Aandacht nodig', doen + dicht], ['gebrek', 'Met gebreken', l.filter(y => y.s.laatst?.gebreken.length).length]].map(([k, t, a]) => html`<button data-act="krsoort" data-v="${k}" aria-pressed="${k === soort}">${t} ${a}</button>`)}</div>
      <ul class="krlijst">${zie.slice(0, toonN).map(({ d, s }) => html`<li class="kr-${s.status}"><button class="krnaam" data-act="kropen" data-id="${d.id}"><i>${icon(d.type, 26)}</i><span><b>${d.name}</b><small>${wanneer(s)}</small></span>${pil(s.status)}</button>${magKeur() && html`<button class="btn small ${['goed', 'straks'].includes(s.status) && 'quiet'}" data-act="krkeur" data-id="${d.id}" data-soort="${s.eerst ?? 'visueel'}">Keuren</button>`}</li>`)}</ul>
      ${!zie.length && html`<p class="empty">Hier is niets te doen.</p>`}${zie.length > toonN && html`<button class="btn quiet" data-act="krmeer">Toon meer</button>`}
      <p class="note">De lijsten zijn een hulp. Volg ook de handleiding van de fabrikant, en laat een grote keuring doen door iemand met kennis van speeltoestellen.</p>`);
  }
  const haal = async () => { const p = x.P.id, r = await x.api('GET', '/keuringen?project=' + p); if (x.P.id === p) { G = { ...r, p }; teken(); } };
  function scherm(el) { put(el, html`<div class="krvak" id="krvak"><p class="empty">Laden…</p></div>`); if (G?.p === x.P.id) teken(); else G = null; haal().catch(e => { if ($('#krvak') && !G) put($('#krvak'), html`<p class="empty">${e.message}</p>`); }); return { update: teken }; }

  /* ---------- het logboek van één toestel ---------- */
  async function logboek(id) {
    const d = x.byId(id); put(dlg, html`${kop(d.name)}<div class="krlog"><p class="empty">Laden…</p></div>`); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0;
    const r = await x.api('GET', '/keuringen/' + id), vak = $('.krlog', dlg); if (!vak || !dlg.open) return; const s = keurStand(r.lijst, r.inst);
    const regel = k => html`<li class="kr-${k.uitslag}"><i></i><div><b>${datum(k.dag)}</b><span>${KEURING[k.soort][0]}, ${UITSLAG[k.uitslag].toLowerCase()}</span><small>Door ${k.bureau || k.by}</small>${k.tekst && html`<p>${k.tekst}</p>`}${k.gebreken.map(g => html`<div class="krgeb"><span><b>${g.tekst || vraag(g.punt)}</b><small>${r.klaar[g.nr] ? `Opgelost op ${datum(dagVan(r.klaar[g.nr]))}` : g.taak ? 'Staat bij Problemen' : ERNST[g.ernst]}</small></span>${g.foto && html`<button class="btn quiet small" data-act="krfoto" data-nr="${g.nr}">${icon('foto', 17)}Foto</button>`}</div>`)}</div></li>`;
    put(vak, html`<div class="krsoorten">${Object.entries(s.soorten).map(([k, v]) => html`<div class="${v.over === null ? 'kr-nooit' : v.over < 0 && 'kr-laat'}"><b>${KEURING[k][0]}</b><span>${v.dag ? datum(v.dag, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Nog niet'}</span><small>${v.over === null ? 'Nu doen' : v.over < 0 ? `${termijn(-v.over)} te laat` : v.over === 0 ? 'Vandaag weer' : `Weer over ${termijn(v.over)}`}</small></div>`)}</div>
      <div class="acts">${magKeur() && html`<button class="btn" data-act="krkeur" data-id="${id}" data-soort="${s.eerst ?? 'visueel'}">${icon('check', 18)}Keuren</button>`}${!x.PRE?.demo && r.lijst.length > 0 && html`<button class="btn quiet" data-act="krpdf" data-id="${id}">${icon('down', 18)}Pdf</button>`}</div>
      ${r.lijst.length ? html`<ol class="krtijd">${r.lijst.map(regel)}</ol>` : html`<p class="empty">Dit toestel is nog niet gekeurd in de app.</p>`}`);
  }

  /* ---------- keuren ---------- */
  function begin(id, welke) { const d = x.byId(id); N = { id, d, soort: Object.hasOwn(KEURING, welke) ? welke : 'visueel', p: {}, g: {}, tekst: '', bureau: '', extern: false, dag: dagVan(Date.now()) }; tekenKeur(); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
  const nodig = () => N.extern ? [] : punten(N.d.type, N.soort), lijst = () => N.extern ? N.los ??= [{}] : null;
  const af = q => N.p[q] && (N.p[q] !== 'mis' || N.g[q]?.ernst && (N.g[q].tekst?.trim() || N.g[q].foto));
  const gebrekVak = (sleutel, g) => html`<div class="krmis"><label>Wat is er mis?<input data-krt="${sleutel}" maxlength="200" value="${g.tekst ?? ''}" placeholder="Bijvoorbeeld: ketting is versleten"></label>
      <div class="krmisrij"><label class="krfoto">${g.foto ? html`<img src="${g.foto}" alt="Foto van het gebrek">` : icon('foto', 24)}<span>${g.foto ? 'Andere foto' : 'Foto maken'}</span><input type="file" accept="image/*" capture="environment" data-krf="${sleutel}" hidden></label>
      <div class="krernst" role="group" aria-label="Hoe erg is het?">${Object.entries(ERNST).map(([k, t]) => html`<button type="button" class="kr-${k}" data-act="krernst" data-q="${sleutel}" data-v="${k}" aria-pressed="${g.ernst === k}">${t}</button>`)}</div></div></div>`;
  const vraagRij = (q, i) => html`<b><span>${i + 1}</span>${vraag(q)}</b><div class="krantw">${ANTW.map(([k, t, ic]) => html`<button type="button" class="kr-${k}" data-act="krantw" data-q="${q}" data-v="${k}" aria-pressed="${N.p[q] === k}">${ic && icon(ic, 18)}${t}</button>`)}</div>${N.p[q] === 'mis' && gebrekVak(q, N.g[q] ??= {})}`;
  function hang(el) {
    el.querySelectorAll('[data-krt]').forEach(i => { i.oninput = () => { gebrek(i.dataset.krt).tekst = i.value; voet(); }; });
    el.querySelectorAll('[data-krf]').forEach(i => { i.onchange = async () => { const f = i.files[0], n = N, s = i.dataset.krf; if (!f) return; try { const v = await klein(f); if (N !== n) return; gebrek(s).foto = v; opnieuw(s); } catch (e) { toast(e.message); } }; });
  }
  const gebrek = s => s[0] === '#' ? N.los[+s.slice(1)] : N.g[s] ??= {}, opnieuw = s => { const rij = s[0] === '#' ? $('#krlos', dlg) : dlg.querySelector(`[data-rij="${s}"]`); if (!rij) return; put(rij, s[0] === '#' ? losse() : vraagRij(s, nodig().indexOf(s))); hang(rij); voet(); };
  const losse = () => html`${lijst().map((g, i) => gebrekVak('#' + i, g))}<button type="button" class="btn quiet small" data-act="krbij">${icon('plus', 17)}Nog een gebrek</button>`;
  const uitkomst = () => { const l = N.extern ? (N.los ?? []).filter(g => g.ernst || g.tekst || g.foto) : Object.entries(N.g).filter(([q]) => N.p[q] === 'mis').map(([, g]) => g); return l.some(g => g.ernst === 'dicht') ? 'dicht' : l.length ? 'let' : 'goed'; };
  function voet() {
    const v = $('#krvoet', dlg); if (!v || !N) return; const q = nodig(), n = q.filter(af).length, vol = N.extern ? N.bureau.trim() && (N.los ?? []).every(g => !(g.ernst || g.tekst?.trim() || g.foto) || g.ernst && (g.tekst?.trim() || g.foto)) : n === q.length, u = uitkomst();
    renew(v, html`<div class="meter"><i style="width:${N.extern ? vol ? 100 : 0 : n / q.length * 100}%"></i></div><p>${vol ? html`<em class="krpil kr-${u}">${UITSLAG[u]}</em>` : N.extern ? 'Vul de naam van het bureau in' : `${n} van ${q.length} gedaan`}</p><button class="btn" type="button" data-act="krklaar" ${!vol && 'disabled'}>Opslaan</button>`);
  }
  function tekenKeur() {
    const { d } = N, q = nodig();
    put(dlg, html`${kop(d.name)}<div class="krform"><div class="krkies">${Object.entries(KEURING).map(([k, [t, u]]) => html`<button type="button" data-act="krwelke" data-v="${k}" aria-pressed="${k === N.soort}"><b>${t}</b><small>${u}</small></button>`)}</div>
      ${N.soort === 'jaar' && html`<div class="seg small krwie"><button type="button" data-act="krextern" data-v="" aria-pressed="${!N.extern}">We doen het zelf</button><button type="button" data-act="krextern" data-v="1" aria-pressed="${N.extern}">Door een bureau</button></div>`}
      ${N.soort === 'jaar' && html`<div class="two"><label>Wanneer?<input type="date" id="krdag" max="${dagVan(Date.now())}" value="${N.dag}"></label>${N.extern && html`<label>Welk bureau?<input id="krbureau" maxlength="80" value="${N.bureau}"></label>`}</div>`}
      ${N.extern ? html`<h3>Gebreken uit hun rapport</h3><p class="note">Zijn er geen? Laat dit dan leeg.</p><div id="krlos">${losse()}</div>` : html`<ol class="krvragen">${q.map((p, i) => html`<li data-rij="${p}">${vraagRij(p, i)}</li>`)}</ol>`}
      <label>Opmerking<textarea id="krtekst" rows="2" maxlength="500" placeholder="Mag leeg blijven">${N.tekst}</textarea></label></div><div class="krvoet" id="krvoet"></div>`);
    hang(dlg); const zet = (i, k) => { const e = $(i, dlg); if (e) e.oninput = () => { N[k] = e.value; voet(); }; }; zet('#krdag', 'dag'); zet('#krbureau', 'bureau'); zet('#krtekst', 'tekst'); voet();
  }
  async function klaar() {
    const n = N, u = uitkomst(), gebreken = (n.extern ? n.los.filter(g => g.ernst).map(g => ({ punt: 'anders', ...g })) : Object.entries(n.g).filter(([q]) => n.p[q] === 'mis').map(([punt, g]) => ({ punt, ...g }))).map(g => ({ punt: g.punt, ernst: g.ernst, tekst: g.tekst ?? '', foto: g.foto ?? '' }));
    if (n.bezig) return; n.bezig = true; const knop = $('[data-act=krklaar]', dlg); if (knop) { knop.disabled = true; knop.textContent = 'Opslaan…'; }
    let r; try { r = await x.api('POST', '/keuringen/' + n.id, { soort: n.soort, punten: n.extern ? {} : n.p, gebreken, tekst: n.tekst, ...(n.soort === 'jaar' && { dag: n.dag }), ...(n.extern && { bureau: n.bureau }) }); } catch (e) { n.bezig = false; if (knop) { knop.disabled = false; knop.textContent = 'Opslaan'; } throw e; }
    if (n.d.beurt && taakVan(n.d) === 'controle' && n.dag === dagVan(Date.now())) await x.api('POST', `/devices/${n.id}/visit`, {}).catch(() => {}); // de controle uit de planning is hiermee ook gedaan
    N = null; put(dlg, html`${kop(n.d.name)}<div class="kruit kr-${u}">${icon(u === 'goed' ? 'check' : u === 'dicht' ? 'lock' : 'let', 54)}<h2>${UITSLAG[u]}</h2><p>${r.later ? 'Bewaard op dit toestel. Wordt verstuurd zodra er internet is.' : u === 'dicht' ? 'Zorg dat niemand het toestel kan gebruiken, bijvoorbeeld met een hek of lint. Keur het opnieuw als het gemaakt is.' : u === 'let' ? 'De gebreken staan bij Problemen, zodat iemand ze oppakt.' : 'Het staat in het logboek.'}</p><button class="btn" data-act="wclose">Klaar</button></div>`);
    if (!r.later) { await Promise.all([x.load(), $('#krvak') && haal()]).catch(() => {}); x.view?.update?.(); }
  }

  /* ---------- het rapport ---------- */
  async function maakPdf(id) {
    toast('Rapport wordt gemaakt'); const r = await x.api('GET', id ? '/keuringen/' + id : `/keuringen?project=${x.P.id}&rapport=1`), assets = id ? [x.byId(id)] : mijn(), nrs = r.lijst.flatMap(k => k.gebreken.filter(g => g.foto).map(g => g.nr)).slice(0, 40), fotos = {};
    await Promise.all(nrs.map(async nr => { const f = await x.api('GET', '/keurfoto/' + nr).catch(() => null); if (goed(f?.data)) fotos[nr] = f.data; }));
    const b = keurPdf({ org: x.S.org.name, project: x.P.name, kleur: x.S.org.kleur ?? KLEUR, logo: await x.logo(), assets, lijst: r.lijst, inst: r.inst, klaar: r.klaar, fotos }), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([b], { type: 'application/pdf' })); a.download = `keuringen-${(id ? x.byId(id).name : x.P.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'rapport'}.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2e4);
  }
  return {
    scherm, mag: d => keurbaar(d.type) && !d.config.public,
    act: {
      krsoort: e => { soort = e.dataset.v; toonN = 60; teken(); }, krmeer: () => { toonN += 100; teken(); }, kropen: e => logboek(+e.dataset.id), krkeur: e => begin(+e.dataset.id, e.dataset.soort), krpdf: e => maakPdf(+e.dataset.id || 0),
      krwelke: e => { N.soort = e.dataset.v; if (N.soort !== 'jaar') { N.extern = false; N.dag = dagVan(Date.now()); } tekenKeur(); }, krextern: e => { N.extern = !!e.dataset.v; tekenKeur(); },
      krantw: e => { const { q, v } = e.dataset; N.p[q] = v; opnieuw(q); dlg.querySelector(v === 'mis' ? `[data-krt="${q}"]` : `[data-rij="${q}"] [data-v="${v}"]`)?.focus({ preventScroll: true }); }, krernst: e => { gebrek(e.dataset.q).ernst = e.dataset.v; opnieuw(e.dataset.q); }, krbij: () => { if (N.los.length < 12) N.los.push({}); opnieuw('#0'); }, krklaar: klaar,
      krfoto: async e => { const { data } = await x.api('GET', '/keurfoto/' + e.dataset.nr); if (!goed(data)) throw new Error('Deze foto kan niet getoond worden'); const f = document.createElement('img'); f.src = data; f.alt = 'Foto van het gebrek'; f.className = 'krgroot'; e.parentElement.after(f); e.remove(); },
      krstel: () => { put(dlg, html`${kop('Hoe vaak keuren?')}<form data-form="krstel"><p>Kijk in de handleiding van je toestellen wat de fabrikant aanraadt. Zet 0 bij een controle die jullie niet doen.</p>${Object.entries(KEURING).map(([k, [t, u]]) => html`<label>${t}<span class="unit">elke<input name="${k}" type="number" min="0" max="365" required value="${G.inst[k]}">dagen</span><small>${u}</small></label>`)}<div class="acts"><button class="btn">Opslaan</button></div></form>`); dlg.showModal(); dlg.scrollTop = 0; },
    },
    form: { krstel: async f => { await x.api('PUT', '/keurinstel', Object.fromEntries(Object.keys(KEURING).map(k => [k, Number(f[k])]))); dlg.close(); toast('Opgeslagen'); await haal(); } },
  };
}
