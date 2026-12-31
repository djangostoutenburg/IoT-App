// Extra onderdelen voor het grote scherm: kerncijfers, planning, ranglijst, sensorgegevens en het scherm Analyse.
import { maaibaar } from './shared/maaien.js';
import { VOL } from './shared/schatting.js';
import { nlTijd } from './shared/toets.js';
import { dagVan, planVan, plusDag } from './shared/plan.js';
import { TYPES } from './shared/types.js';
import { html, put, renew, $, icon, when, nl, cijfer, toast, feiten, nogDagen } from './ui.js';
import { widget } from './widgets.js';

const DAG = 864e5;
export const ADVIES = { vaker: ['Vaker legen', 'warn'], minder: ['Kan minder vaak', ''], goed: ['Goed zo', 'ok'], wacht: ['Nog te weinig legingen', ''] };
const kpi = (l) => html`<div class="kpis">${l.filter(Boolean).map(([naam, v, uitleg, doel, kleur]) => html`<${doel ? 'button' : 'div'} class="kpi ${kleur}" ${doel && html`data-act="kpi" data-v="${doel}"`}><span>${naam}</span><strong>${v}</strong><small>${uitleg}</small></${doel ? 'button' : 'div'}>`)}</div>`;
const dagnaam = (t, i) => i === 0 ? 'Vandaag' : i === 1 ? 'Morgen' : new Date(t).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric' });

export function pc(x) {
  const bakken = l => l.filter(d => d.type === 'bin' && d.value !== undefined);

  /* ---------- dashboard ---------- */
  function cijfers(l) {
    const b = bakken(l), nu = Date.now(), vol = new Set(x.S.alerts.filter(a => a.metric === 'fill').map(a => a.device)), straks = b.filter(d => d.eta && d.eta < nu + DAG && !vol.has(d.id)).length;
    const n = f => l.filter(f).length, legen = n(d => vol.has(d.id)), droog = x.S.alerts.filter(a => a.metric === 'soil').length, leert = n(d => d.type === 'bin' && d.status === 'new'), prob = x.problemen();
    const doen = l.filter(d => d.beurt?.dagen), nuDoen = doen.filter(d => d.status === 'crit').length, week = doen.filter(d => d.status !== 'crit' && d.eta && nogDagen(d) <= 7).length;
    return kpi([['Assets', l.length, `${n(d => d.status === 'ok' || d.status === 'new' && d.type !== 'bin')} in orde`, 'alle'],
      doen.length && ['Nu aan de beurt', nuDoen, nuDoen ? 'bekijk de ronde' : 'niets te doen', 'allesronde', nuDoen && 'crit'],
      doen.length && ['Komende week', week, 'aan de beurt', 'eta'],
      b.length && ['Bakken nu legen', legen, legen ? 'bekijk de ronde' : 'niets te doen', 'ronde', legen && 'crit'],
      b.length && ['Vol binnen 24 uur', straks, 'verwacht', 'eta'],
      !doen.length && b.length && ['Gemiddeld gevuld', nl(b.reduce((s, d) => s + d.value, 0) / b.length) + '%', 'geschat', 'stand'],
      l.some(d => d.type === 'tree' && !d.beurt) && ['Water nodig', droog, droog ? 'bekijk de ronde' : 'niets te doen', 'waterronde', droog && 'crit'],
      !doen.length && leert > 0 && ['Bakken leren nog', leert, leert ? 'scan ze bij het legen' : 'alles is voorspelbaar', 'leert'],
      ['Problemen', prob, prob ? 'open' : 'niets gemeld', 'problemen', prob && 'warn']]);
  }
  /** Wat is de komende week op welke dag vol of aan de beurt. */
  function planning(l) {
    const v = dagVan(Date.now()), eigen = new Set(l.map(d => d.id)), P = planVan({ devices: l, klussen: (x.S.klussen ?? []).filter(k => k.project === x.P.id && (k.device == null ? l.length === x.S.devices.length : eigen.has(k.device))), van: v, tot: plusDag(v, 6), vandaag: v, grens: x.S.rules.find(r => r.type === 'bin' && r.metric === 'fill' && r.severity === 'crit')?.value });
    const dagen = Object.entries(P.dagen).map(([dag, { open }]) => ({ t: +new Date(dag + 'T12:00'), l: open }));
    if (!dagen.some(d => d.l.length)) return html`<p class="empty">De komende week staat er niets op de planning.</p>`;
    return html`<ol class="week">${dagen.map((d, i) => html`<li><b>${dagnaam(d.t, i)}</b><div>${d.l.slice(0, 6).map(i => html`<button data-act="plan" data-v="${i.sleutel}" class="${(i.laat > 0 || i.vol) && 'nu'}">${icon(i.klus ? 'klus' : i.d.type, 15)}${i.klus?.titel ?? i.d.name}</button>`)}${d.l.length > 6 && html`<small>en ${d.l.length - 6} meer</small>`}${!d.l.length && html`<small>geen</small>`}</div></li>`)}</ol>`;
  }
  const ranglijst = l => { const b = bakken(l).sort((p, q) => q.value - p.value).slice(0, 12); return b.length ? html`<ol class="rang">${b.map(d => html`<li><button data-act="open" data-id="${d.id}"><span>${d.name}</span><i class="baan"><i class="${d.status}" style="width:${d.value}%"></i></i><b>${cijfer(d)}</b><small>${d.gemeld ? 'gemeld' : d.geschat ? 'geschat' : 'gemeten'}</small></button></li>`)}</ol>` : html`<p class="empty">Nog niets te schatten.</p>`; };
  /** Per soort: hoeveel er zijn en wat aandacht vraagt. */
  const soorten = l => html`<ul class="soortlijst">${Object.entries(TYPES).map(([k, t]) => [k, t, l.filter(d => d.type === k)]).filter(r => r[2].length).map(([k, t, r]) => { const nu = r.filter(d => d.status === 'crit').length, bijna = r.filter(d => d.status === 'warn').length; return html`<li><button data-act="soortlijst" data-v="${k}">${icon(k, 24)}<span><b>${r.length === 1 ? t.label : t.plural}</b><small class="${nu ? 'crit' : bijna ? 'warn' : ''}">${nu ? `${nu} nu${bijna ? `, ${bijna} binnenkort` : ''}` : bijna ? `${bijna} binnenkort` : 'in orde'}</small></span><strong>${r.length}</strong></button></li>`; })}</ul>`;
  const extra = (l, filter) => { const b = l.some(d => d.type === 'bin'), w = b || l.some(d => d.beurt); return html`${w && widget('week', 'Wat is wanneer aan de beurt', '', filter && !b ? 'c12' : 'c5')}${!filter && widget('soort', 'Per soort', '', w ? 'c7' : 'c12')}${b && widget('rang', 'Volste bakken', '', filter ? 'c7' : 'c12')}`; };
  const vul = l => { renew($('#kpis'), cijfers(l)); for (const [k, f] of [['week', planning], ['rang', ranglijst], ['soort', soorten]]) if ($('#b-' + k)) renew($('#b-' + k), f(l)); };

  /* ---------- bak ---------- */
  const bakinfo = d => { const r = (a, b) => b != null && b !== false && html`<div><dt>${a}</dt><dd>${b}</dd></div>`; if (d.type !== 'bin') return html`<dl class="feiten">${feiten(d).map(([k, v]) => r(k, v))}${r('Plek', html`<button class="link plekknop" data-act="navigeer" data-id="${d.id}">${maaibaar(d) ? 'Maaien' : 'Route hierheen'}</button>`)}</dl>`; return html`<dl class="feiten">
    ${r('Laatst geleegd', d.geleegd ? when(d.geleegd) : 'nog niet')}${r('Waarschijnlijk vol', d.value === undefined ? `na nog ${d.nodig} keer legen bekend` : d.eta ? when(d.eta) : d.status === 'crit' ? 'nu' : 'voorlopig niet')}${r('Vult per dag', d.per_dag != null && 'ongeveer ' + nl(d.per_dag) + '%')}${r('Opgegeven vultijd', d.config.vol_dagen && `${d.config.vol_dagen} ${d.config.vol_dagen === 1 ? 'dag' : 'dagen'}`)}
    ${feiten(d).slice(1).map(([k, v]) => r(k, v))}${r('Plek', html`<button class="link plekknop" data-act="navigeer" data-id="${d.id}">${maaibaar(d) ? 'Maaien' : 'Route hierheen'}</button>`)}</dl>`; };
  const hoeVol = l => l.van == null ? 'Geleegd' : `Geleegd, was ${VOL[l.van].toLowerCase()}`;
  async function legingen(el, d, range) {
    const [r] = await x.api('GET', `/report?project=${d.project}&device=${d.id}&range=${range === '24h' ? '7d' : range}`).catch(() => []);
    if (!el.isConnected || !r) return;
    renew(el, html`<dl class="figs"><div><dt>Legingen</dt><dd>${r.legingen.length}</dd></div><div><dt>Vult per dag</dt><dd>${r.per_dag === null ? '–' : html`${nl(r.per_dag)}<small>%</small>`}</dd></div><div><dt>Vol aangetroffen</dt><dd>${r.vol}<small> keer</small></dd></div></dl>
      <p class="raad">${badge2(r.advies)}</p>${r.legingen.length ? html`<ul class="log">${[...r.legingen].reverse().slice(0, 8).map(l => html`<li><span>${hoeVol(l)}</span><time>${when(l.ts)}</time></li>`)}</ul>` : html`<p class="note">Niet geleegd in deze periode.</p>`}`);
  }
  const badge2 = a => html`<span class="badge ${ADVIES[a][1]}">${ADVIES[a][0]}</span>`;

  /* ---------- analyse ---------- */
  const A = { range: '30d', op: 'vol', rij: [] }, DUUR = { '7d': 7, '30d': 30, '90d': 90 };
  function analyse(el) {
    put(el, html`<div class="tools"><div class="seg small">${[['7d', 'Laatste week'], ['30d', 'Laatste maand'], ['90d', '3 maanden']].map(([k, l]) => html`<button data-act="aduur" data-v="${k}" aria-pressed="${k === A.range}">${l}</button>`)}</div><p></p>${x.can('export') && html`<button class="btn quiet small" data-act="acsv">CSV</button>`}${x.can('export') && !x.S.org.zonder?.includes('rapport') && html`<button class="btn small" data-act="maandrapport">Maandrapport</button>`}<button class="btn quiet small" data-act="aprint">Afdrukken</button></div><div id="arap"></div>`);
    const update = async () => {
      const pid = x.P.id, range = A.range, got = await x.api('GET', `/report?project=${pid}&range=${range}`).catch(e => (toast(e.message), []));
      if (!$('#arap') || pid !== x.P.id || range !== A.range) return;
      A.rij = got.map(r => ({ ...r, d: x.byId(r.id) })).filter(r => r.d && r.legingen.length); teken();
    };
    update(); return { update, every: update };
  }
  function teken() {
    const R = A.rij, alle = R.flatMap(r => r.legingen), n = alle.length, dagen = DUUR[A.range];
    if (!R.length) return renew($('#arap'), html`<section class="widget start"><h2>Nog geen legingen in deze periode</h2><p>Leeg je een bak, tik dan aan hoe vol hij was. Hier zie je daarna hoe vaak bakken geleegd worden en welke vaker of juist minder vaak geleegd kunnen worden.</p></section>`);
    const wel = alle.filter(l => l.van !== null), vroeg = wel.filter(l => l.van < 50).length, volle = wel.filter(l => l.van === 100).length, per5 = Object.entries(VOL).map(([k, l]) => ({ l, k: +k, n: wel.filter(y => y.van === +k).length })), meest = Math.max(1, ...per5.map(p => p.n));
    // Legingen per dag; dagen zonder leging tellen ook mee.
    const per = new Map(Array.from({ length: dagen }, (_, i) => { const t = Date.now() - (dagen - 1 - i) * DAG; return [nlTijd(t).datum, { t, n: 0 }]; }));
    for (const l of alle) { const v = per.get(nlTijd(l.ts).datum); if (v) v.n++; }
    const top = Math.ceil(Math.max(4, ...[...per.values()].map(v => v.n)) / 2) * 2, staven = [...per.values()];
    const kop = (k, l, c = 'num') => html`<th class="${c}" aria-sort="${A.op === k ? 'descending' : 'none'}"><button data-act="asort" data-v="${k}">${l}${A.op === k && icon('caret', 13)}</button></th>`;
    const rij = [...R].sort((a, b) => A.op === 'naam' ? a.d.name.localeCompare(b.d.name, 'nl') : (A.op === 'legingen' ? b.legingen.length - a.legingen.length : (b[A.op] ?? -1) - (a[A.op] ?? -1)));
    renew($('#arap'), html`${kpi([['Legingen', n, `laatste ${dagen} dagen`], ['Gevuld bij legen', wel.length ? nl(wel.reduce((s, l) => s + l.van, 0) / wel.length) + '%' : '–', 'gemiddeld'], ['Te vroeg geleegd', vroeg, 'minder dan half vol'], ['Vol aangetroffen', volle, wel.length ? `${nl(volle / wel.length * 100)}% van de legingen` : '', null, volle / wel.length > .34 && 'crit'], ['Vaker legen', R.filter(r => r.advies === 'vaker').length, 'bakken'], ['Kan minder vaak', R.filter(r => r.advies === 'minder').length, 'bakken']])}
      <div class="board">
        <section class="widget c7"><header><h2>Legingen per dag</h2></header><div class="body"><div class="staven" style="--n:${dagen}">${[top, top / 2, 0].map(v => html`<span class="lijn" style="bottom:${v / top * 100}%"><small>${nl(v)}</small></span>`)}${staven.map(v => html`<i tabindex="0" data-tip="${new Date(v.t).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' })}: ${v.n} ${v.n === 1 ? 'leging' : 'legingen'}"><b style="height:${v.n / top * 100}%"></b></i>`)}</div><div class="as">${[0, Math.floor(dagen / 2), dagen - 1].map(i => html`<span>${new Date(staven[i].t).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })}</span>`)}</div></div></section>
        <section class="widget c5"><header><h2>Hoe vol waren ze bij het legen</h2></header><div class="body vrij"><ol class="rang verdeling">${per5.map(p => html`<li><span>${p.l}</span><i class="baan"><i class="ok" style="width:${p.n / meest * 100}%"></i></i><b>${p.n}</b></li>`)}</ol><p class="note">Veel leeg of kwart? Dan kun je minder vaak rijden. Veel vol? Dan kom je te laat.</p></div></section>
        <section class="widget c12"><header><h2>Per bak</h2></header><div class="body vrij"><table class="perbak"><thead><tr>${kop('naam', 'Naam', '')}${kop('legingen', 'Legingen')}${kop('bij', 'Gevuld bij legen')}${kop('per_dag', 'Vult per dag')}${kop('vol', 'Vol aangetroffen')}<th>Advies</th></tr></thead><tbody>${rij.map(r => html`<tr><td><button class="link" data-act="open" data-id="${r.id}">${r.d.name}</button></td><td class="num">${r.legingen.length}</td><td class="num">${r.bij === null ? '–' : nl(r.bij) + '%'}</td><td class="num">${r.per_dag === null ? '–' : nl(r.per_dag) + '%'}</td><td class="num">${r.vol} keer</td><td>${badge2(r.advies)}</td></tr>`)}</tbody></table></div></section></div>`);
  }

  const act = {
    soortlijst: e => { Object.assign(x.q, { text: '', status: '', soort: e.dataset.v }); location.hash = 'apparaten'; },
    aduur: e => { A.range = e.dataset.v; e.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === e)); x.view.update(); },
    asort: e => { A.op = e.dataset.v; teken(); },
    aprint: () => print(),
    acsv: () => {
      if (!A.rij.length) return toast('Er zijn nog geen legingen om te exporteren');
      const g = v => v === null ? '' : String(Math.round(v * 10) / 10).replace('.', ','), t = s => `"${(/^[=+\-@]/.test(s) ? "'" + s : s).replaceAll('"', '""')}"`;
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeffnaam;legingen;gevuld bij legen (%);vult per dag (%);vol aangetroffen;advies\r\n' + A.rij.map(r => [t(r.d.name), r.legingen.length, g(r.bij), g(r.per_dag), r.vol, ADVIES[r.advies][0]].join(';')).join('\r\n')], { type: 'text/csv' }));
      a.download = `mijnbor-rapport-${DUUR[A.range]}-dagen.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
    },
    kpi: e => { const v = e.dataset.v; if (/ronde$/.test(v)) return x.ronde({ ronde: 'bin', waterronde: 'tree', allesronde: 'alles' }[v]); if (v === 'problemen') return void (location.hash = v); Object.assign(x.q, { text: '', soort: v === 'leert' ? 'bin' : '', status: v === 'leert' ? 'new' : '', sort: { stand: 'stand', eta: 'eta' }[v] ?? 'status', om: false }); location.hash = 'apparaten'; },
  };
  return { act, extra, vul, bakinfo, legingen, analyse };
}
