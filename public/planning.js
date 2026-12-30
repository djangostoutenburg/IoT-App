// De planning als agenda: per dag, week of maand zien wat er moet gebeuren, werk verplaatsen, verdelen en losse klussen bijhouden.
import { dagVan, isDag, maandBlad, maandag, perTaak, planVan, plusDag, tussenDagen, vastVan, weekVan, wieVan } from './shared/plan.js';
import { TAKEN, TYPES } from './shared/types.js';
import { rechtenVan } from './shared/rechten.js';
import { html, put, renew, $, icon, ago, herkomst, termijn, toast } from './ui.js';

const opDatum = (dag, o) => new Date(dag + 'T12:00').toLocaleDateString('nl-NL', o), hoofdletter = t => t[0].toUpperCase() + t.slice(1);
const lang = dag => hoofdletter(opDatum(dag, { weekday: 'long', day: 'numeric', month: 'long' })), stuks = n => `${n} ${n === 1 ? 'taak' : 'taken'}`;
const zin = t => t && hoofdletter(t), initialen = n => n.split(/\s+/).filter(w => /^[\p{L}\d]/u.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase();

export function planner(x) {
  const dlg = $('#dialog'), kop = t => html`<header><h2>${t}</h2><button class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>`, open = h => { put(dlg, h); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; };
  const nu = () => dagVan(Date.now()), V = { wijze: '', dag: '', taak: '', wie: '' }; let klaar = [], team = null, N = null, sleept = null, P = null;
  const hier = l => (l ?? []).filter(k => k.project === x.P.id), alles = () => x.can('zteam'), wijze = () => { const w = V.wijze === 'team' && !alles() ? '' : V.wijze; return x.tel() ? ['maand', 'team'].includes(w) ? w : 'dag' : w || 'week'; };
  const bereik = () => { const w = wijze(); if (w === 'maand') { const l = maandBlad(V.dag); return [l[0], l.at(-1)]; } if (w === 'dag' && !x.tel()) return [V.dag, V.dag]; const m = maandag(V.dag); return [m, plusDag(m, 6)]; };
  const mijnNaam = () => x.S.me.name, wieNaam = () => V.wie === 'mij' ? mijnNaam() : mensen().get(V.wie);
  /** Iedereen aan wie je werk kunt geven, en wie al werk heeft: nummer en naam. */
  const mensen = () => new Map([...(team ?? []).map(u => [String(u.id), u.name]), ...hier(x.S.klussen).flatMap(k => [k, ...Object.values(k.vast ?? {})]).filter(k => k.voor && !team?.some(u => String(u.id) === String(k.voor))).map(k => [String(k.voor), k.voor_naam])]), ikke = () => String(x.S.me.id);
  const past = i => (alles() || !i.wie || String(i.wie.voor) === ikke()) && (!V.taak || (i.klus ? 'klus' : i.taak) === V.taak) && (!V.wie || wijze() === 'team' || String(i.wie?.voor ?? '') === (V.wie === 'mij' ? ikke() : V.wie)), pastKlaar = i => (alles() || i.by === mijnNaam()) && (!V.taak || (i.klus ? 'klus' : i.taak) === V.taak) && (!V.wie || wijze() === 'team' || i.by === wieNaam());
  function reken() {
    const [van, tot] = bereik(), p = planVan({ devices: x.S.devices, klussen: hier(x.S.klussen), klaar: hier(klaar), visits: x.S.visits ?? [], van, tot, vandaag: nu(), grens: x.S.rules.find(r => r.type === 'bin' && r.metric === 'fill' && r.severity === 'crit')?.value });
    for (const d of Object.values(p.dagen)) { d.open = d.open.filter(past); d.klaar = d.klaar.filter(pastKlaar); } p.laat = p.laat.filter(past); return p;
  }
  const naam = i => i.klus?.titel ?? i.d.name, plaatje = (i, n) => icon(i.klus ? 'klus' : i.d.type, n), taakNaam = i => i.klus ? 'Klus' : TAKEN[i.taak][0];
  const rondje = n => html`<em class="mens" title="${n}">${initialen(n)}</em>`, mens = i => i.wie && wijze() !== 'team' && rondje(i.wie.voor_naam), laat = i => i.laat ? `${termijn(i.laat)} te laat` : i.vol ? 'Vol' : '';
  const kanSlepen = i => x.can('ronde') && !i.straks;

  /* ---------- week, voor het grote scherm ---------- */
  const kaartje = i => html`<button class="pk ${(i.laat || i.vol) && 'laat'} ${i.straks && 'straks'}" data-act="plan" data-v="${i.sleutel}" draggable="${kanSlepen(i) ? 'true' : 'false'}">${plaatje(i, 17)}<span><b>${naam(i)}</b>${laat(i) && html`<small>${laat(i)}</small>`}</span>${mens(i)}</button>`;
  const RIJEN = 5;
  const kolom = (dag, { open, klaar: af }) => html`<section class="pdag ${dag === nu() && 'nu'} ${dag < nu() && 'oud'}" data-dag="${dag}"><button class="pdkop" data-act="pdag" data-v="${dag}" aria-label="${lang(dag)}, ${stuks(open.length)}"><span>${opDatum(dag, { weekday: 'short' })}</span><b>${Number(dag.slice(8))}</b>${open.length > 0 && html`<em>${open.length}</em>`}</button>
    ${perTaak(open).map(g => html`<div class="pgroep t-${g.taak}"><h3>${g.naam}<span>${g.items.length}</span></h3>${g.items.slice(0, RIJEN).map(kaartje)}${g.items.length > RIJEN && html`<button class="pmeer" data-act="pdag" data-v="${dag}">Nog ${g.items.length - RIJEN}</button>`}</div>`)}
    ${af.length > 0 && html`<button class="pmeer af" data-act="pdag" data-v="${dag}">${icon('check', 16)}${af.length} gedaan</button>`}</section>`;

  /* ---------- maand ---------- */
  const vakje = (dag, { open, klaar: af }) => { const g = perTaak(open); return html`<button class="pcel ${dag === nu() && 'nu'} ${dag.slice(0, 7) !== V.dag.slice(0, 7) && 'buiten'}" data-act="pdag" data-v="${dag}" data-dag="${dag}" aria-label="${lang(dag)}, ${stuks(open.length)}${af.length ? `, ${af.length} gedaan` : ''}"><b>${Number(dag.slice(8))}</b><span class="pstips">${g.slice(0, 3).map(q => html`<i class="t-${q.taak}"><u>${q.items.length}</u> <s>${q.naam}</s></i>`)}${g.length > 3 && html`<small>+${g.length - 3}</small>`}${af.length > 0 && html`<small class="af">${icon('check', 14)}${af.length}</small>`}</span></button>`; };

  /* ---------- één dag ---------- */
  const rij = i => html`<li class="${(i.laat || i.vol) && 'laat'} ${i.straks && 'straks'}"><button class="link" data-act="plan" data-v="${i.sleutel}">${plaatje(i, 22)}<span><b>${naam(i)}</b><small>${zin([laat(i), i.klus ? i.klus.notitie || i.d?.name : i.straks ? 'Verwacht' : i.d.type !== 'bin' && herkomst(i.d).replace(/^[^,]*, /, ''), wijze() !== 'team' && i.wie?.voor_naam].filter(Boolean).join(', '))}</small></span></button>${!i.straks && x.can(i.klus ? 'werk|ronde' : 'werk') && html`<button class="pvink" data-act="pklaarnu" data-v="${i.sleutel}" aria-label="${naam(i)} is klaar">${icon('check', 20)}</button>`}</li>`;
  function dagblad(dag) {
    const { open, klaar: af } = P.dagen[dag], n = open.length + af.length, vandaag = dag === nu(), stops = open.filter(i => i.d && !i.straks), vast = open.filter(i => !i.straks), over = tussenDagen(nu(), dag);
    return html`<section class="pblad"><header><div><h2>${over === 0 ? 'Vandaag' : over === 1 ? 'Morgen' : over === -1 ? 'Gisteren' : lang(dag)}</h2><p>${Math.abs(over) < 2 ? lang(dag) + '. ' : ''}${!n ? '' : af.length && (vandaag || over < 0) ? `${af.length} van ${n} klaar` : stuks(open.length)}</p></div>
      <div class="acts">${stops.length > 0 && x.can('vrij') && html`<button class="btn small" data-act="planronde" data-v="${[...new Set(stops.map(i => i.d.id))].join()}">${icon('route', 17)}Ronde met ${stops.length} ${stops.length === 1 ? 'stop' : 'stops'}</button>`}${x.can('ronde') && vast.length > 1 && html`<button class="btn quiet small" data-act="palles" data-v="${dag}">${icon('calendar', 17)}Alles verplaatsen</button>`}</div></header>
      ${af.length > 0 && (vandaag || over < 0) && html`<div class="meter"><i style="width:${af.length / n * 100}%"></i></div>`}
      ${!n && html`<p class="pleeg">${over < 0 ? 'Op deze dag is niets afgevinkt.' : V.taak || V.wie ? 'Niets te doen met deze keuze.' : 'Niets te doen.'}</p>`}
      <div class="pgroepen">${perTaak(open).map(g => html`<div class="panel pvak t-${g.taak}"><h3>${g.naam}<span>${g.items.length}</span>${x.can('ronde') && g.items.some(i => !i.straks) && html`<button data-act="pverdeel" data-v="${dag}" data-taak="${g.taak}">${icon('mensen', 18)}Verdeel</button>`}</h3><ul>${g.items.map(rij)}</ul></div>`)}
      ${af.length > 0 && html`<div class="panel pvak af"><h3>Gedaan<span>${af.length}</span></h3><ul>${af.map(i => html`<li><div class="link">${icon('check', 20)}<span><b>${naam(i)}</b><small>${taakNaam(i)}, ${i.by}, ${new Date(i.ts).toLocaleTimeString('nl-NL', { hour: 'numeric', minute: '2-digit' })}</small></span>${x.foto(i, i.klus && i.d ? i.d.name : naam(i), i.klus ? i.klus.titel : taakNaam(i))}</div></li>`)}</ul></div>`}</div></section>`;
  }
  const strook = () => html`<div class="pstrook">${Object.entries(P.dagen).map(([dag, { open }]) => html`<button data-act="pdag" data-v="${dag}" aria-pressed="${dag === V.dag}" class="${dag === nu() && 'nu'}" aria-label="${lang(dag)}, ${stuks(open.length)}"><span>${opDatum(dag, { weekday: 'short' })}</span><b>${Number(dag.slice(8))}</b><i class="${open.some(i => i.laat || i.vol) && 'laat'}">${open.length || ''}</i></button>`)}</div>`;

  /* ---------- per medewerker ---------- */
  function teamrijen() {
    const l = new Map([['', 'Nog niet verdeeld'], ...mensen()]), items = Object.values(P.dagen).flatMap(d => d.open);
    if (!l.has(ikke()) && items.some(i => String(i.wie?.voor) === ikke())) l.set(ikke(), mijnNaam());
    return [...l].map(([id, naam]) => ({ id, naam, items: items.filter(i => String(i.wie?.voor ?? '') === id), nu: P.dagen[V.dag]?.open.filter(i => String(i.wie?.voor ?? '') === id) ?? [] })).sort((a, b) => !!a.id - !!b.id || a.naam.localeCompare(b.naam, 'nl'));
  }
  const wieKop = (r, n) => html`${r.id ? rondje(r.naam) : html`<em class="mens leeg">${icon('mensen', 17)}</em>`}<span><b>${r.naam}</b><small>${stuks(n)}</small></span>`;
  function teamblad(dagen) {
    const rijen = teamrijen(), uitleg = x.can('ronde') && html`<div class="pteamkop"><p class="note">${x.tel() ? 'Tik een taak aan om hem aan iemand te geven.' : 'Sleep een taak naar een medewerker en een dag.'}</p><button class="btn quiet small" data-act="pvast">${icon('koppel', 17)}Vaste medewerkers</button></div>`;
    if (x.tel()) return html`${strook()}${uitleg}<div class="pgroepen">${rijen.filter(r => r.nu.length || r.id).map(r => html`<div class="panel pvak pmens"><header>${wieKop(r, r.nu.length)}</header>${r.nu.length > 0 && html`<ul>${r.nu.map(rij)}</ul>`}</div>`)}</div>`;
    return html`${uitleg}<div class="pteam"><div class="prij pdagen"><span></span>${dagen.map(([dag]) => html`<button data-act="pdag" data-v="${dag}" class="${dag === nu() && 'nu'}">${opDatum(dag, { weekday: 'short' })} <b>${Number(dag.slice(8))}</b></button>`)}</div>
      ${rijen.map(r => html`<div class="prij"><div class="pwie">${wieKop(r, r.items.length)}</div>${dagen.map(([dag, { open }]) => { const l = open.filter(i => String(i.wie?.voor ?? '') === r.id); return html`<div class="pvakje ${dag < nu() && 'oud'}" data-dag="${dag}" data-wie="${r.id}">${perTaak(l).map(g => html`<div class="pgroep t-${g.taak}">${g.items.slice(0, 3).map(kaartje)}${g.items.length > 3 && html`<button class="pmeer" data-act="pdag" data-v="${dag}" data-wie="${r.id}">Nog ${g.items.length - 3} ${g.naam.toLowerCase()}</button>`}</div>`)}</div>`; })}</div>`)}</div>`;
  }

  /* ---------- het scherm ---------- */
  function titel() {
    const w = wijze(); if (w === 'maand') return hoofdletter(opDatum(V.dag, { month: 'long', year: 'numeric' })); if (w === 'dag' && !x.tel()) return `Week ${weekVan(V.dag)}`;
    const m = maandag(V.dag), z = plusDag(m, 6), zelfde = m.slice(0, 7) === z.slice(0, 7); return html`Week ${weekVan(V.dag)}<small>${opDatum(m, { day: 'numeric', ...(!zelfde && { month: 'short' }) })} tot ${opDatum(z, { day: 'numeric', month: 'short' })}</small>`;
  }
  function balk() {
    const w = wijze(), taken = [...new Set([...x.S.devices.filter(d => !d.config.public && (d.type === 'bin' || d.beurt?.dagen)).map(d => d.beurt ? d.beurt.taak : 'legen'), ...(hier(x.S.klussen).some(k => k.titel) ? ['klus'] : [])])];
    return html`<div class="pnav"><button class="iconbtn" data-act="pstap" data-v="-1" aria-label="Terug">${icon('back')}</button><button class="iconbtn" data-act="pstap" data-v="1" aria-label="Verder">${icon('next')}</button><h2>${titel()}</h2>${V.dag !== nu() && html`<button class="btn quiet small" data-act="pdag" data-v="" data-blijf="1">Vandaag</button>`}</div>
      <div class="seg small">${(x.tel() ? [['dag', 'Week'], ['maand', 'Maand'], ['team', 'Team']] : [['dag', 'Dag'], ['week', 'Week'], ['maand', 'Maand'], ['team', 'Medewerkers']]).filter(([k]) => k !== 'team' || alles()).map(([k, l]) => html`<button data-act="pwijze" data-v="${k}" aria-pressed="${w === k}">${l}</button>`)}</div>
      ${taken.length > 1 && html`<select id="ptaak" aria-label="Soort werk"><option value="">Al het werk</option>${taken.map(t => html`<option value="${t}" ${t === V.taak && 'selected'}>${t === 'klus' ? 'Klussen' : TAKEN[t][0]}</option>`)}</select>`}
      ${w !== 'team' && alles() && html`<select id="pwie" aria-label="Van wie"><option value="">Iedereen</option><option value="mij" ${V.wie === 'mij' && 'selected'}>Voor mij</option>${[...mensen()].filter(([id]) => id !== ikke()).map(([id, n]) => html`<option value="${id}" ${id === V.wie && 'selected'}>${n}</option>`)}</select>`}
      ${x.can('ronde') && html`<button class="btn pnieuw" data-act="pklus">${icon('plus', 18)}Klus</button>`}`;
  }
  function teken() {
    if (!$('#pbalk')) return; if (sleept) return; P = reken(); const w = wijze(), dagen = Object.entries(P.dagen), iets = x.S.devices.some(d => !d.config.public);
    renew($('#pbalk'), balk()); if ($('#pwie')) $('#pwie').onchange = e => { V.wie = e.target.value; teken(); }; if ($('#ptaak')) $('#ptaak').onchange = e => { V.taak = e.target.value; teken(); };
    if (!iets && !hier(x.S.klussen).length) return renew($('#pinhoud'), html`<section class="widget start"><h2>Nog geen assets</h2><p>Zodra je assets hebt geplaatst, zie je hier wat er wanneer moet gebeuren.</p></section>`);
    renew($('#pinhoud'), html`${P.laat.length > 0 && !(V.dag === nu() && (w === 'dag' || w === 'team' && x.tel())) && html`<button class="plaat2" data-act="pdag" data-v="" data-open="1">${icon('let', 20)}<b>${P.laat.length === 1 ? '1 taak is te laat' : `${P.laat.length} taken zijn te laat`}</b><span>Bekijk vandaag</span></button>`}
      ${w === 'dag' ? html`${x.tel() && strook()}${dagblad(V.dag)}` : w === 'team' ? teamblad(dagen) : w === 'week' ? html`<div class="pweek">${dagen.map(([d, v]) => kolom(d, v))}</div>` : html`<div class="pmaand"><div class="pkop">${dagen.slice(0, 7).map(([d]) => html`<span>${opDatum(d, { weekday: 'short' })}</span>`)}</div><div class="pcellen">${dagen.map(([d, v]) => vakje(d, v))}</div></div>`}
      ${w === 'week' && x.can('ronde') && html`<p class="note">Sleep een taak naar een andere dag om hem te verplaatsen.</p>`}
      ${P.zonder.length > 0 && w !== 'maand' && html`<details class="pzonder"><summary>${P.zonder.length === 1 ? '1 asset heeft' : `${P.zonder.length} assets hebben`} nog geen datum</summary><p class="note">Hier is nog te weinig aangetikt om te voorspellen wanneer er iets moet gebeuren. ${x.can('ronde') ? 'Tik er een aan om zelf een dag te kiezen.' : ''}</p><div>${P.zonder.slice(0, 60).map(d => html`<button data-act="plan" data-v="b${d.id}">${icon(d.type, 16)}${d.name}</button>`)}</div></details>`}`);
  }
  const haalKlaar = () => x.api('GET', '/klussen/klaar').then(l => { klaar = l; teken(); }).catch(() => {}); // zonder internet: dan alleen wat er nog openstaat
  function scherm(el) {
    V.dag ||= nu(); if (V.dag < nu() && V.van !== nu()) V.dag = nu(); V.van = nu();
    put(el, html`<div class="pbalk" id="pbalk"></div><div id="pinhoud"></div>`); teken(); haalKlaar(); if (x.can('ronde')) haalTeam().then(teken).catch(() => {});
    const vak = $('#pinhoud'), doel = e => e.target.closest('[data-dag]'), anders = (i, c) => c.dataset.wie !== undefined && c.dataset.wie !== String(i.wie?.voor ?? ''), licht = c => vak.querySelectorAll('.hier').forEach(y => y !== c && y.classList.remove('hier'));
    vak.addEventListener('dragstart', e => { const k = e.target.closest('.pk[draggable=true]'); if (!k) return; sleept = k.dataset.v; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', naam(vind(sleept))); k.classList.add('mee'); });
    vak.addEventListener('dragover', e => { const c = doel(e); if (!sleept) return; const mag = c && c.dataset.dag >= nu(); licht(mag ? c : null); if (mag) { e.preventDefault(); c.classList.add('hier'); } });
    vak.addEventListener('dragend', () => { if (!sleept) return; sleept = null; licht(null); vak.querySelector('.mee')?.classList.remove('mee'); teken(); });
    vak.addEventListener('drop', e => { const c = doel(e), v = sleept; if (!c || !v) return; e.preventDefault(); sleept = null; licht(null); const i = vind(v), oud = c.contains(vak.querySelector('.mee')); vak.querySelector('.mee')?.classList.remove('mee'); if (!oud && i) geef(i, c.dataset.dag, anders(i, c) ? c.dataset.wie : '=').catch(err => { toast(err.message); teken(); }); });
    return { update: teken };
  }

  /* ---------- één taak ---------- */
  /** Losgelaten op een dag, en soms ook bij een medewerker. Werk dat te laat is en vandaag blijft, houdt zijn eigen datum. */
  async function geef(i, dag, voor) {
    if (voor === '' && i.wie?.vast) throw new Error(`Dit werk hoort vast bij ${i.wie.voor_naam}. Pas dat aan bij Vaste medewerkers.`);
    if (voor !== '=') await haalTeam(); await zet([i], dag === nu() && i.dag < dag ? null : dag, voor);
  }
  function vind(v) {
    const id = Number(v.slice(1)); if (v[0] === 'k') { const k = (x.S.klussen ?? []).find(y => y.id === id); return k && { sleutel: v, klus: k, wie: wieVan(null, null, k), d: k.device != null ? x.byId(k.device) : undefined, plan: k, dag: k.dag }; }
    const d = x.byId(id); const taak = d && (d.beurt ? d.beurt.taak : 'legen'); return d && { sleutel: v, d, plan: d.plan, taak, wie: wieVan(d, taak, v[0] === 's' ? null : d.plan, vastVan(x.S.klussen ?? [])), dag: d.plan?.dag ?? (d.eta ? dagVan(d.eta) : nu()), straks: v[0] === 's' };
  }
  const haalTeam = async () => team ??= (await x.api('GET', '/users')).filter(u => !u.uit && (rechtenVan(u.role, x.S.org.rollen).includes('werk') || String(u.id) === String(x.S.me.id)));
  const wieKeus = (nuVoor, zoals, leeg = 'Iedereen') => html`<label>Voor wie?<select name="voor">${zoals && html`<option value="=">Laat zoals het is</option>`}<option value="">${leeg}</option>${team.map(u => html`<option value="${u.id}" ${!zoals && String(u.id) === String(nuVoor ?? '') && 'selected'}>${u.name}${String(u.id) === String(x.S.me.id) ? ' (jij)' : ''}</option>`)}</select></label>`;
  const dagKeus = dag => html`<label>Wanneer?<input type="date" name="dag" required value="${dag}"></label><div class="psnel">${[['Vandaag', 0], ['Morgen', 1], ['Over een week', 7]].map(([l, n]) => html`<button type="button" class="btn quiet small" data-act="psnel" data-v="${plusDag(nu(), n)}">${l}</button>`)}</div>`;
  async function toon(v) {
    const i = vind(v); if (!i) throw new Error('Deze taak is er niet meer'); const mag = x.can('ronde') && !i.straks; if (mag) await haalTeam(); const eigenVast = i.d && !i.klus && !!hier(x.S.klussen).find(k => k.vast)?.vast['d' + i.d.id]; N = { items: [i], eigenVast };
    const te = i.dag < nu() ? `, ${termijn(tussenDagen(i.dag, nu()))} te laat` : '';
    open(html`${kop(naam(i))}<div class="ptaak"><p class="pwat t-${i.klus ? 'klus' : i.taak}"><i>${plaatje(i, 24)}</i><span><b>${i.klus ? i.d ? i.d.name : 'Losse klus' : `${taakNaam(i)}, ${TYPES[i.d.type].label.toLowerCase()}`}</b><small>${i.straks ? 'Dit is een verwachte volgende beurt. De datum staat pas vast als de vorige is gedaan.' : !i.klus && !i.plan && !i.d.eta ? herkomst(i.d) : `${lang(i.dag)}${te}`}</small>${i.wie && html`<small>${i.wie.vast ? 'Vaste medewerker:' : 'Voor'} ${i.wie.voor_naam}</small>`}${i.plan && html`<small>${i.klus ? 'Gemaakt' : 'Gepland'} door ${i.plan.by}, ${ago(i.plan.ts)}</small>`}</span></p>${i.klus?.notitie && html`<p>${i.klus.notitie}</p>`}
      <div class="acts">${!i.straks && x.can(i.klus ? 'werk|ronde' : 'werk') && html`<button class="btn" data-act="pklaarnu" data-v="${v}">${icon('check', 18)}Klaar</button>${x.can('werk') && html`<button class="btn quiet" data-act="fwerk" data-id="${i.d?.id ?? ''}" data-klus="${i.klus?.id ?? ''}">${icon('foto', 18)}Klaar met foto’s</button>`}`}${i.d && html`<button class="btn quiet" data-act="pnaar" data-v="${i.d.id}">${icon('map', 18)}Kaart</button><button class="btn quiet" data-act="popen" data-v="${i.d.id}">${icon(i.d.type, 18)}Gegevens</button>`}</div>
      ${mag && (i.klus ? klusForm(i.klus) : html`<form data-form="plzet"><h3>Verplaatsen of toewijzen</h3>${dagKeus(i.dag)}${wieKeus(eigenVast ? i.wie.voor : i.plan?.voor, false, i.wie?.vast && !eigenVast ? `Vast: ${i.wie.voor_naam}` : 'Iedereen')}<label class="check"><input type="checkbox" name="altijd" ${eigenVast && 'checked'}><span>Deze medewerker doet dit bij deze asset altijd</span></label><div class="acts"><button class="btn">Opslaan</button>${i.plan && html`<button type="button" class="btn quiet" data-act="pterug" data-v="${i.d.id}">Volg weer het vaste ritme</button>`}</div></form>`)}</div>`);
  }
  const klusForm = k => html`<form data-form="plklus" data-id="${k?.id ?? ''}"><label>Wat moet er gebeuren?<input name="titel" maxlength="80" required value="${k?.titel ?? ''}" placeholder="Bijvoorbeeld: losse tegel vastleggen"></label>${dagKeus(k?.dag ?? (V.dag >= nu() && wijze() === 'dag' ? V.dag : nu()))}${wieKeus(k?.voor)}
    <label>Bij welke asset?<select name="device"><option value="">Geen</option>${x.S.devices.filter(d => !d.config.public).sort((a, b) => a.name.localeCompare(b.name, 'nl', { numeric: true })).map(d => html`<option value="${d.id}" ${d.id === k?.device && 'selected'}>${d.name}</option>`)}</select></label>
    <label>Notitie<textarea name="notitie" rows="2" maxlength="300" placeholder="Mag leeg blijven">${k?.notitie ?? ''}</textarea></label><div class="acts"><button class="btn">${k ? 'Opslaan' : 'Klus toevoegen'}</button>${k && html`<button type="button" class="btn danger" data-act="pklusweg" data-sure data-id="${k.id}">Verwijder</button>`}</div></form>`;
  /** Verplaatst of verdeelt een of meer taken. dag: null laat de dag staan. voor: '=' laat staan wie het doet, '' is iedereen. */
  async function zet(items, dag, voor = '=') {
    if (dag !== null && !isDag(dag)) throw new Error('Kies een datum'); if (dag !== null && dag < nu() && items.some(i => i.dag !== dag)) throw new Error('Deze dag is al voorbij'); const u = voor && voor !== '=' ? team.find(y => String(y.id) === voor) : null, wie = i => voor === '=' ? { voor: i.plan?.voor ?? '', voor_naam: i.plan?.voor_naam ?? '' } : { voor, voor_naam: u?.name ?? '' };
    const groepen = new Map(); for (const i of items.filter(y => !y.klus)) { const w = { dag: dag ?? i.dag, ...wie(i) }, k = JSON.stringify(w); if (!groepen.has(k)) groepen.set(k, { ...w, ids: [] }); groepen.get(k).ids.push(i.d.id); }
    for (const { ids, ...w } of groepen.values()) for (let n = 0; n < ids.length; n += 100) await x.api('POST', '/planning', { devices: ids.slice(n, n + 100), ...w });
    for (const { klus, ...i } of items.filter(y => y.klus)) await x.api('PUT', '/klussen/' + klus.id, { titel: klus.titel, notitie: klus.notitie, device: klus.device, dag: dag ?? klus.dag, ...wie({ ...i, klus }) });
    if (dag === null) return na(`${items.length === 1 ? naam(items[0]) : stuks(items.length)} ${u ? `voor ${u.name}` : 'voor iedereen'}`);
    await na(`${items.length === 1 ? naam(items[0]) + ' staat' : `${stuks(items.length)} staan`} op ${opDatum(dag, { weekday: 'long', day: 'numeric', month: 'long' })}`);
  }
  async function na(tekst) { dlg.close(); if (tekst) toast(tekst); await x.load(); x.view?.update?.(); }

  return {
    scherm,
    act: {
      plan: e => toon(e.dataset.v), pwijze: e => { V.wijze = e.dataset.v; teken(); },
      pstap: e => { const n = +e.dataset.v, w = wijze(); if (w === 'maand') { const [j, m] = V.dag.split('-').map(Number), t = new Date(Date.UTC(j, m - 1 + n, 1)).toISOString().slice(0, 10); V.dag = t.slice(0, 7) === nu().slice(0, 7) ? nu() : t; } else V.dag = plusDag(V.dag, n * (w === 'dag' && !x.tel() ? 1 : 7)); teken(); },
      pdag: e => { if (e.dataset.wie !== undefined) V.wie = e.dataset.wie === ikke() ? 'mij' : e.dataset.wie; V.dag = e.dataset.v || nu(); if (!e.dataset.blijf && !(x.tel() && wijze() === 'team')) V.wijze = 'dag'; teken(); if (!x.tel()) $('#view').scrollTop = 0; },
      psnel: e => { e.closest('form').elements.dag.value = e.dataset.v; },
      pklus: async () => { await haalTeam(); open(html`${kop('Nieuwe klus')}${klusForm()}`); },
      pklusweg: async e => { await x.api('DELETE', '/klussen/' + e.dataset.id); await na('Klus verwijderd'); },
      palles: async e => { await haalTeam(); const items = P.dagen[e.dataset.v].open.filter(i => !i.straks); N = { items }; open(html`${kop(`${stuks(items.length)} verplaatsen`)}<form data-form="plzet">${dagKeus(plusDag(e.dataset.v < nu() ? nu() : e.dataset.v, 1))}${wieKeus('', true)}<div class="acts"><button class="btn">Verplaatsen</button></div></form>`); },
      pverdeel: async e => { await haalTeam(); const items = P.dagen[e.dataset.v].open.filter(i => !i.straks && (i.klus ? 'klus' : i.taak) === e.dataset.taak); N = { items }; open(html`${kop(`${stuks(items.length)} verdelen`)}<form data-form="plgeef"><p>${items.slice(0, 6).map(naam).join(', ')}${items.length > 6 ? ` en ${items.length - 6} meer` : ''}</p>${wieKeus(items[0].wie?.voor)}<p class="note">De dag blijft hetzelfde.</p><div class="acts"><button class="btn">Toewijzen</button></div></form>`); },
      pvast: async () => {
        await haalTeam(); const vast = vastVan(hier(x.S.klussen)).get(x.P.id) ?? {}, taken = Object.keys(TAKEN).filter(t => vast[t] || x.S.devices.some(d => !d.config.public && (d.type === 'bin' ? t === 'legen' : d.beurt?.dagen && d.beurt.taak === t))), per = Object.entries(vast).filter(([s]) => !Object.hasOwn(TAKEN, s)).map(([s, w]) => [s, w, x.byId(s.slice(1))]).filter(r => r[2]);
        const keus = (s, w) => html`<select name="v_${s}" aria-label="Vaste medewerker"><option value="">Niemand vast</option>${w && !team.some(u => String(u.id) === String(w.voor)) && html`<option value="${w.voor}" selected>${w.voor_naam} (niet meer actief)</option>`}${team.map(u => html`<option value="${u.id}" ${String(u.id) === String(w?.voor) && 'selected'}>${u.name}</option>`)}</select>`;
        N = { vast }; open(html`${kop('Vaste medewerkers')}<form data-form="plvast"><p>Kies wie welk werk doet in ${x.P.name}. Nieuwe taken staan dan meteen bij de juiste persoon.</p>${!taken.length && html`<p class="note">Er staat nog geen werk op de planning.</p>`}<div class="pvasten">${taken.map(t => html`<label class="t-${t}"><i></i><span>${TAKEN[t][0]}</span>${keus(t, vast[t])}</label>`)}</div>
          ${per.length > 0 && html`<h3>Per asset</h3><div class="pvasten">${per.map(([s, w, d]) => html`<label>${icon(d.type, 20)}<span>${d.name}</span>${keus(s, w)}</label>`)}</div>`}<p class="note">Wil je voor één asset iemand anders? Tik de taak aan en zet het vinkje bij altijd aan.</p><div class="acts"><button class="btn">Opslaan</button></div></form>`);
      },
      pterug: async e => { const d = x.byId(e.dataset.v); await x.api('POST', '/planning', { devices: [d.id], dag: null }); await na(`${d.name} volgt weer het vaste ritme`); },
      pklaarnu: async e => {
        const i = vind(e.dataset.v); if (!i) throw new Error('Deze taak is er niet meer'); if (!i.klus) { if (dlg.open) dlg.close(); return x.visit({ dataset: { id: i.d.id } }); }
        const r = await x.api('POST', `/klussen/${i.klus.id}/klaar`); x.S.klussen = x.S.klussen.filter(k => k !== i.klus); if (r.later) { dlg.close(); toast('Bewaard. Wordt verstuurd zodra er internet is.'); return teken(); } await na(`Klaar: ${i.klus.titel}`); haalKlaar();
      },
      pnaar: e => { dlg.close(); x.opKaart(Number(e.dataset.v)); }, popen: e => { dlg.close(); location.hash = 'apparaat-' + e.dataset.v; },
    },
    form: {
      plgeef: f => zet(N.items, null, f.voor),
      plvast: async f => { const w = {}; for (const [k, v] of Object.entries(f)) { const s = k.slice(2); if (k.startsWith('v_') && String(N.vast[s]?.voor ?? '') !== v) w[s] = v ? { voor: v, voor_naam: team.find(u => String(u.id) === v).name } : null; } if (Object.keys(w).length) await x.api('POST', '/verdeling', { project: x.P.id, vast: w }); await na('Opgeslagen'); },
      plzet: async f => {
        const [i] = N.items; if (N.items.length > 1 || i.klus || !(f.altijd || N.eigenVast)) return zet(N.items, f.dag, f.voor);
        const u = f.altijd && team.find(y => String(y.id) === f.voor); if (f.altijd && !u) throw new Error('Kies eerst een medewerker');
        await x.api('POST', '/verdeling', { project: i.d.project, vast: { ['d' + i.d.id]: u ? { voor: f.voor, voor_naam: u.name } : null } });
        if (f.dag !== i.dag || i.plan || !u) return zet([i], f.dag, u ? '' : f.voor); await na(`${naam(i)} is altijd voor ${u.name}`);
      },
      plklus: async (f, el) => { const id = el.dataset.id, u = team.find(y => String(y.id) === f.voor), b = { titel: f.titel, notitie: f.notitie, dag: f.dag, voor: f.voor, voor_naam: u?.name ?? '', device: f.device ? Number(f.device) : null, project: x.P.id }; await x.api(id ? 'PUT' : 'POST', '/klussen' + (id ? '/' + id : ''), b); await na(id ? 'Opgeslagen' : 'Klus toegevoegd'); },
    },
  };
}
