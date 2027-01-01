// Het bord met rondes: per week, met een rij voor elke medewerker en een kolom voor elke dag. Hier geef, verschuif en verwijder je rondes.
import { dagVan, isDag, maandag, plusDag, ritDag, tussenDagen, weekVan } from './shared/plan.js';
import { voortgang } from './shared/extra.js';
import { soortRij } from './kenmerken.js';
import { TAKEN } from './shared/types.js';
import { taakVan } from './shared/beurt.js';
import { rechtenVan } from './shared/rechten.js';
import { html, put, renew, $, icon, termijn, toast } from './ui.js';
import { slimKiezen } from './shared/slim.js';
import { makeMap, drawRoute, fit } from './map.js';

const opDatum = (dag, o) => new Date(dag + 'T12:00').toLocaleDateString('nl-NL', o), hoofdletter = t => t[0].toUpperCase() + t.slice(1), stops = n => `${n} ${n === 1 ? 'stop' : 'stops'}`;
const initialen = n => n.split(/\s+/).filter(w => /^[\p{L}\d]/u.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase(), nu = () => dagVan(Date.now());
/** Vandaag, Morgen, Gisteren of de hele datum. */
export const dagNaam = dag => ({ 0: 'Vandaag', 1: 'Morgen', '-1': 'Gisteren' })[tussenDagen(nu(), dag)] ?? hoofdletter(opDatum(dag, { weekday: 'long', day: 'numeric', month: 'long' }));
/** Mensen die een ronde kunnen rijden. */
export const rijders = async x => x.can('ronde') ? (await x.api('GET', '/users')).filter(u => !u.uit && (rechtenVan(u.role, x.S.org.rollen).includes('werk') || String(u.id) === String(x.S.me.id))) : [x.S.me];
export const wieLijst = (x, team, nuVoor) => team.map(u => html`<option value="${u.id}" ${String(u.id) === String(nuVoor) && 'selected'}>${u.name}${String(u.id) === String(x.S.me.id) ? ' (jij)' : ''}</option>`);

export function rittenbord(x) {
  const dlg = $('#dialog'), V = { dag: '' }; let team = null, klaar = [], sleept = null, kaart = null;
  dlg.addEventListener('close', () => { if (!dlg.open) { kaart?.remove(); kaart = null; } });
  const ik = () => String(x.S.me.id), hier = l => (l ?? []).filter(r => r.project === x.P.id), vind = id => (x.S.ritten ?? []).find(r => r.id === Number(id)), baas = () => x.can('ronde');
  /** Verwijderen mag wie rondes verdeelt, en wie zelf rondes maakt bij de eigen rondes. */
  const magWeg = r => x.can('ronde|weg') || x.can('vrij') && String(r.voor) === ik();
  const week = () => { const m = maandag(V.dag); return Array.from({ length: 7 }, (_, i) => plusDag(m, i)); };
  /** Een ronde zoals hij op het bord staat. Wat te laat is, schuift door naar vandaag. */
  const stand = r => { const { klaar: af, over } = voortgang(r, x.S.visits ?? [], x.byId), dag = ritDag(r), laat = over.length ? Math.max(0, tussenDagen(dag, nu())) : 0; return { r, af, over, dag: laat ? nu() : dag, laat }; };
  /** Welke bakken deze ronde kan overslaan: ze zijn niet vol voor iemand er weer langskomt. Dat is een latere ronde met dezelfde bak, en anders een week later. */
  const kanWachten = i => i.klaar || !baas() ? [] : i.over.filter(id => { const d = x.byId(id); if (d?.type !== 'bin' || d.config.public) return false; const later = (x.S.ritten ?? []).filter(r => r.id !== i.r.id && r.stops.includes(id) && ritDag(r) > i.dag).map(ritDag).sort()[0] ?? plusDag(i.dag, 7); return slimKiezen([d], new Date(later + 'T17:00').getTime()).over.length > 0; });
  const soort = r => { const l = [...new Set(r.stops.map(x.byId).filter(Boolean).map(d => d.type === 'bin' ? 'legen' : d.beurt ? taakVan(d) : 'water'))]; return l.length === 1 ? l[0] : 'klus'; };
  const rondje = n => html`<em class="mens">${initialen(n)}</em>`;

  function reken() {
    const open = hier(x.S.ritten).map(stand), af = hier(klaar).map(r => ({ r, af: r.stops, over: [], dag: dagVan(r.klaar_ts), laat: 0, klaar: true })), alles = [...open, ...af], dagen = week(), m = new Map((team ?? [x.S.me]).map(u => [String(u.id), u.name]));
    for (const i of alles) if ((dagen.includes(i.dag) || !i.klaar) && !m.has(String(i.r.voor))) m.set(String(i.r.voor), i.r.voor_naam);
    return { dagen, alles, laat: open.filter(i => i.laat).length, rijen: [...m].map(([id, naam]) => ({ id, naam, items: alles.filter(i => String(i.r.voor) === id && dagen.includes(i.dag)) })).sort((a, b) => a.naam.localeCompare(b.naam, 'nl')) };
  }
  const zegt = i => i.klaar ? 'Afgerond' : !i.over.length ? 'Alle stops gedaan' : i.laat ? `${termijn(i.laat)} te laat` : i.af.length ? `${i.af.length} van ${stops(i.r.stops.length)}` : stops(i.r.stops.length);
  const kaartje = i => html`<button class="rk t-${soort(i.r)} ${i.laat && 'laat'} ${(i.klaar || !i.over.length) && 'af'}" data-act="rbopen" data-id="${i.r.id}" ${i.klaar && 'disabled'} draggable="${baas() && !i.klaar ? 'true' : 'false'}"><span class="rkkop">${icon(i.klaar || !i.over.length ? 'check' : 'route', 17)}<b>${i.r.naam}</b></span><small>${zegt(i)}</small>${(n => n > 0 && html`<small class="slrk">${n} ${n === 1 ? 'kan' : 'kunnen'} wachten</small>`)(kanWachten(i).length)}${!i.klaar && html`<span class="meter"><i style="width:${i.af.length / i.r.stops.length * 100}%"></i></span>`}</button>`;
  const erbij = (dag, rij, vol) => dag >= nu() && (baas() || rij.id === ik()) && html`<button class="rplus" data-act="rbnieuw" data-dag="${dag}" data-wie="${rij.id}" data-naam="${rij.naam}" aria-label="Ronde voor ${rij.naam} op ${opDatum(dag, { weekday: 'long', day: 'numeric', month: 'long' })}">${icon('plus', 18)}${vol && 'Ronde geven'}</button>`;
  const wieKop = (r, n) => html`${rondje(r.naam)}<span><b>${r.naam}${r.id === ik() && ' (jij)'}</b><small>${n === 1 ? '1 ronde' : n ? `${n} rondes` : 'Geen rondes'}</small></span>`;

  function groot({ dagen, rijen }) {
    return html`<div class="pteam rteam"><div class="prij pdagen"><span></span>${dagen.map(dag => html`<span class="rdag ${dag === nu() && 'nu'}">${opDatum(dag, { weekday: 'short' })} <b>${Number(dag.slice(8))}</b></span>`)}</div>
      ${rijen.map(r => html`<div class="prij"><div class="pwie">${wieKop(r, r.items.length)}</div>${dagen.map(dag => html`<div class="pvakje ${dag < nu() && 'oud'}" data-dag="${dag}" data-wie="${r.id}">${r.items.filter(i => i.dag === dag).map(kaartje)}${erbij(dag, r)}</div>`)}</div>`)}</div>
      ${baas() && html`<p class="note">Sleep een ronde naar een andere dag of een andere medewerker. Klik erop voor de kaart en om te wijzigen of verwijderen.</p>`}`;
  }
  function klein({ dagen, rijen }) {
    return html`<div class="pstrook">${dagen.map(dag => { const l = rijen.flatMap(r => r.items.filter(i => i.dag === dag && !i.klaar)); return html`<button data-act="rbdag" data-v="${dag}" aria-pressed="${dag === V.dag}" class="${dag === nu() && 'nu'}" aria-label="${dagNaam(dag)}, ${l.length} rondes"><span>${opDatum(dag, { weekday: 'short' })}</span><b>${Number(dag.slice(8))}</b><i class="${l.some(i => i.laat) && 'laat'}">${l.length || ''}</i></button>`; })}</div>
      <h2 class="rbdag">${dagNaam(V.dag)}</h2><div class="pgroepen">${rijen.map(r => { const l = r.items.filter(i => i.dag === V.dag); return html`<div class="panel pvak pmens"><header>${wieKop(r, l.length)}</header><div class="rklijst">${l.map(kaartje)}${erbij(V.dag, r, true)}</div></div>`; })}</div>`;
  }
  function teken() {
    if (!$('#rbord') || sleept) return; const p = reken(), m = p.dagen[0], z = p.dagen[6], buiten = !p.dagen.includes(nu());
    renew($('#rbbalk'), html`<div class="pnav"><button class="iconbtn" data-act="rbstap" data-v="-7" aria-label="Vorige week">${icon('back')}</button><button class="iconbtn" data-act="rbstap" data-v="7" aria-label="Volgende week">${icon('next')}</button><h2>Week ${weekVan(V.dag)}<small>${opDatum(m, { day: 'numeric', ...(m.slice(0, 7) !== z.slice(0, 7) && { month: 'short' }) })} tot ${opDatum(z, { day: 'numeric', month: 'short' })}</small></h2>${(buiten || x.tel() && V.dag !== nu()) && html`<button class="btn quiet small" data-act="rbdag" data-v="">Vandaag</button>`}</div>
      <button class="btn pnieuw" data-act="rbnieuw">${icon('plus', 18)}Ronde maken</button>`);
    renew($('#rbord'), html`${p.laat > 0 && buiten && html`<button class="plaat2" data-act="rbdag" data-v="">${icon('let', 20)}<b>${p.laat === 1 ? '1 ronde is te laat' : `${p.laat} rondes zijn te laat`}</b><span>Bekijk vandaag</span></button>`}${x.tel() ? klein(p) : groot(p)}`);
  }
  const haalTeam = async () => { team ??= await rijders(x); return team; };
  function scherm(el) {
    if (!V.dag || V.van !== nu()) V.dag = V.van = nu();
    put(el, html`<div class="rbordvak"><div class="pbalk" id="rbbalk"></div><div id="rbord"></div></div>`); teken();
    x.api('GET', '/ritten/klaar').then(l => { klaar = l; teken(); }).catch(() => {}); // zonder internet: alleen wat er nog openstaat
    if (baas()) { team = null; haalTeam().then(teken).catch(() => {}); }
    const vak = $('#rbord'), licht = c => vak.querySelectorAll('.hier').forEach(y => y !== c && y.classList.remove('hier')), stil = () => { sleept = null; licht(null); vak.querySelector('.mee')?.classList.remove('mee'); };
    vak.addEventListener('dragstart', e => { const k = e.target.closest('.rk[draggable=true]'); if (!k) return; sleept = k.dataset.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', vind(sleept)?.naam ?? ''); k.classList.add('mee'); });
    vak.addEventListener('dragover', e => { if (!sleept) return; const c = e.target.closest('[data-wie].pvakje'), mag = c && c.dataset.dag >= nu(); licht(mag ? c : null); if (mag) { e.preventDefault(); c.classList.add('hier'); } });
    vak.addEventListener('dragend', () => { if (sleept) { stil(); teken(); } });
    vak.addEventListener('drop', e => {
      const c = e.target.closest('[data-wie].pvakje'), r = vind(sleept); if (!c || !sleept) return; e.preventDefault(); const zelfde = c.contains(vak.querySelector('.mee')); stil(); if (zelfde || !r) return teken();
      wijzig(r, { dag: c.dataset.dag, voor: c.dataset.wie }).catch(err => { toast(err.message); teken(); });
    });
    return { update: teken };
  }
  async function wijzig(r, { dag, voor, naam = r.naam }) {
    if (!isDag(dag)) throw new Error('Kies een datum'); if (dag < nu() && dag !== ritDag(r)) throw new Error('Deze dag is al voorbij');
    const u = (await haalTeam()).find(y => String(y.id) === String(voor)), w = { naam, dag, voor: u?.id ?? r.voor, voor_naam: u?.name ?? r.voor_naam };
    await x.api('PUT', '/ritten/' + r.id, w); Object.assign(r, w); teken(); toast(`${naam} staat bij ${w.voor_naam}, ${dagNaam(dag).toLowerCase()}`); x.refresh();
  }

  /* ---------- één ronde ---------- */
  async function toon(id) {
    const r = vind(id); if (!r) throw new Error('Deze ronde is er niet meer'); if (baas()) await haalTeam();
    const i = stand(r), l = r.stops.map(x.byId).filter(Boolean), over = l.some(d => i.over.includes(d.id)), wacht = x.S.me.hulp ? [] : kanWachten(i), rijden = x.can('werk') && (String(r.voor) === ik() || x.can('vrij'));
    put(dlg, html`<header><h2>${r.naam}</h2><button class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header><div class="ritblad">
      <p class="ritwie">${rondje(r.voor_naam)}<span><b>${r.voor_naam}</b><small>${dagNaam(ritDag(r))}${i.laat ? `, ${termijn(i.laat)} te laat` : ''}. ${i.af.length} van ${stops(r.stops.length)} klaar</small></span></p>${soortRij(r.soorten)}<div class="meter"><i style="width:${i.af.length / r.stops.length * 100}%"></i></div>
      ${l.length > 0 && html`<div id="ritkaart" class="kleinkaart"></div>`}
      <div class="acts">${rijden && over && html`<button class="btn" data-act="ritstart" data-id="${r.id}">${icon('nav', 18)}${i.af.length ? 'Ga verder' : 'Start de ronde'}</button>`}${x.can('werk|ronde') && (rijden || baas()) && html`<button class="btn ${over && 'quiet'}" data-act="ritklaar" data-id="${r.id}">${icon('check', 18)}Afronden</button>`}${magWeg(r) && html`<button class="btn danger" data-act="rbweg" data-sure data-id="${r.id}">Verwijder</button>`}</div>
      ${wacht.length > 0 && html`<section class="slover"><p><b>${wacht.length}</b><span>${wacht.length === 1 ? 'bak kan' : 'bakken kunnen'} wachten<small>Niet vol voordat er weer iemand langskomt</small></span></p><ul>${wacht.map(x.byId).map(d => html`<li>${d.name}<small>${x.etaText(d) || 'voorlopig niet vol'}</small></li>`)}</ul>${wacht.length < r.stops.length ? html`<button class="btn quiet small" data-act="rbslim" data-id="${r.id}">Haal ${wacht.length === 1 ? 'hem' : 'ze'} uit de ronde</button>` : html`<p class="note">Geen enkele bak hoeft nu geleegd te worden. Kies hieronder een latere dag, of verwijder de ronde.</p>`}</section>`}
      <details ${l.length < 7 && 'open'}><summary>${stops(l.length)}</summary><ol class="ritstops">${l.map((d, n) => html`<li class="${i.af.includes(d.id) && 'done'}"><i class="stop ${d.status}">${i.af.includes(d.id) ? icon('check', 15) : n + 1}</i>${d.name}</li>`)}</ol></details>
      ${baas() && html`<form data-form="rbzet" data-id="${r.id}"><h3>Wijzigen</h3><label>Naam<input name="naam" maxlength="80" required value="${r.naam}"></label><div class="twee"><label>Wanneer?<input type="date" name="dag" required value="${ritDag(r)}"></label><label>Voor wie?<select name="voor">${!team.some(u => String(u.id) === String(r.voor)) && html`<option value="${r.voor}" selected>${r.voor_naam}</option>`}${wieLijst(x, team, r.voor)}</select></label></div><button class="btn quiet">Opslaan</button></form>`}</div>`);
    if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; kaart?.remove(); kaart = null;
    if (l.length) { kaart = makeMap($('#ritkaart'), x.S); drawRoute(kaart, null, [], l, false, () => {}); fit(kaart, l, 30, 17); }
  }
  const act = {
    rbopen: e => toon(e.dataset.id), rbstap: e => { V.dag = plusDag(V.dag, +e.dataset.v); teken(); }, rbdag: e => { V.dag = e.dataset.v || nu(); teken(); },
    rbnieuw: e => { const { wie, naam, dag } = e.dataset; Object.assign(x.R, { keuze: null, geef: dag ? { voor: wie, naam, dag } : null }); location.hash = 'rondes-nieuw'; },
    rbslim: async e => { const r = vind(e.dataset.id), weg = new Set(kanWachten(stand(r))), stops = r.stops.filter(y => !weg.has(y)); await x.api('PUT', `/ritten/${r.id}/stops`, { stops }); r.stops = stops; toast(weg.size === 1 ? '1 bak eruit gehaald' : `${weg.size} bakken eruit gehaald`); teken(); await toon(r.id); x.refresh(); },
    rbweg: async e => { const id = Number(e.dataset.id); await x.api('DELETE', '/ritten/' + id); x.S.ritten = x.S.ritten.filter(r => r.id !== id); dlg.close(); teken(); toast('Ronde verwijderd'); x.refresh(); },
  };
  return { scherm, act, form: { rbzet: async (f, el) => { const r = vind(el.dataset.id); if (!r) throw new Error('Deze ronde is er niet meer'); await wijzig(r, f); dlg.close(); } }, naar: dag => { V.dag = dag; V.van = nu(); location.hash = 'rondes'; } };
}
