// Extra onderdelen voor het grote scherm: kerncijfers, planning, ranglijst, sensorgegevens en het scherm Analyse.
import { TYPES, fmt, rulesFor } from './shared/types.js';
import { nlTijd } from './shared/toets.js';
import { html, put, renew, $, icon, mini, badge, ago, when, nl, toast } from './ui.js';
import { widget } from './widgets.js';

const DAG = 864e5, WEEK = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];
export const ADVIES = { vaker: ['Vaker legen', 'warn'], minder: ['Kan minder vaak', ''], goed: ['Goed zo', 'ok'], wacht: ['Nog te weinig metingen', ''] };
const kpi = (l) => html`<div class="kpis">${l.filter(Boolean).map(([naam, v, uitleg, doel, kleur]) => html`<${doel ? 'button' : 'div'} class="kpi ${kleur}" ${doel && html`data-act="kpi" data-v="${doel}"`}><span>${naam}</span><strong>${v}</strong><small>${uitleg}</small></${doel ? 'button' : 'div'}>`)}</div>`;
const dagnaam = (t, i) => i === 0 ? 'Vandaag' : i === 1 ? 'Morgen' : new Date(t).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric' });

export function pc(x) {
  const grens = () => rulesFor(x.S.rules, 'bin', {}, 'fill').find(r => r.severity === 'crit')?.value ?? 85;
  const bakken = l => l.filter(d => d.type === 'bin' && d.value !== undefined);

  /* ---------- dashboard ---------- */
  function cijfers(l) {
    const b = bakken(l), nu = Date.now(), vol = new Set(x.S.alerts.filter(a => a.metric === 'fill').map(a => a.device)), straks = b.filter(d => d.eta && d.eta < nu + DAG && !vol.has(d.id)).length;
    const n = f => l.filter(f).length, legen = n(d => vol.has(d.id)), droog = x.S.alerts.filter(a => a.metric === 'soil').length, stil = n(d => d.status === 'offline'), accu = n(d => d.last.battery < 20);
    return kpi([['Sensoren', l.length, `${n(d => d.status === 'ok')} in orde`, 'alle'],
      b.length && ['Nu legen', legen, legen ? 'bekijk de ronde' : 'niets te doen', 'ronde', legen && 'crit'],
      b.length && ['Vol binnen 24 uur', straks, 'verwacht', 'eta'],
      b.length && ['Gemiddeld gevuld', nl(b.reduce((s, d) => s + d.value, 0) / b.length) + '%', `van ${b.length} ${b.length === 1 ? 'bak' : 'bakken'}`, 'stand'],
      l.some(d => d.type === 'tree') && ['Water nodig', droog, droog ? 'bekijk de ronde' : 'niets te doen', 'waterronde', droog && 'crit'],
      ['Geen signaal', stil, stil ? 'controleer de sensor' : 'alles meldt zich', 'offline', stil && 'crit'],
      ['Batterij bijna leeg', accu, 'onder 20%', 'accu', accu && 'crit']]);
  }
  /** Welke bakken zijn de komende week op welke dag vol. */
  function planning(l) {
    const nu = Date.now(), start = new Date(); start.setHours(0, 0, 0, 0);
    const dagen = Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() + i); return { t: +d, l: [] }; }), vol = new Set(x.S.alerts.filter(a => a.metric === 'fill').map(a => a.device));
    for (const d of bakken(l)) { const t = vol.has(d.id) ? nu : d.eta; if (!t) continue; const i = dagen.findLastIndex(q => q.t <= Math.max(t, nu)); if (t < dagen[6].t + DAG) dagen[i].l.push(d); }
    if (!dagen.some(d => d.l.length)) return html`<p class="empty">Nog geen verwachting. Na ongeveer een dag meten zie je hier wanneer elke bak vol raakt.</p>`;
    return html`<ol class="week">${dagen.map((d, i) => html`<li><b>${dagnaam(d.t, i)}</b><div>${d.l.slice(0, 6).map(s => html`<button data-act="open" data-id="${s.id}" class="${vol.has(s.id) && 'nu'}">${s.name}</button>`)}${d.l.length > 6 && html`<small>en ${d.l.length - 6} meer</small>`}${!d.l.length && html`<small>geen</small>`}</div></li>`)}</ol>`;
  }
  const ranglijst = l => { const b = bakken(l).sort((p, q) => q.value - p.value).slice(0, 12); return b.length ? html`<ol class="rang">${b.map(d => html`<li><button data-act="open" data-id="${d.id}"><span>${d.name}</span><i class="baan"><i class="${d.status}" style="width:${d.value}%"></i></i><b>${fmt('fill', d.value)}</b><small>${ago(d.last_seen)}</small></button></li>`)}</ol>` : html`<p class="empty">Nog geen metingen.</p>`; };
  const extra = l => bakken(l).length || l.some(d => d.type === 'bin') ? html`${widget('week', 'Wanneer raakt wat vol', '', 'c5')}${widget('rang', 'Volste bakken', '', 'c7')}` : '';
  const vul = l => { renew($('#kpis'), cijfers(l)); if ($('#b-week')) { renew($('#b-week'), planning(l)); renew($('#b-rang'), ranglijst(l)); } };

  /* ---------- sensor ---------- */
  const sensor = d => { const c = d.config, r = (a, b) => b !== undefined && b !== null && b !== false && html`<div><dt>${a}</dt><dd>${b}</dd></div>`; return html`<dl class="feiten">
    ${r('Laatste meting', d.last_seen ? when(d.last_seen) : 'nog niet')}${r('Meet om de', c.every_h && (c.every_h < 1 ? c.every_h * 60 + ' min' : c.every_h + ' uur'))}${r('Bij een volle bak', c.fast && `vanaf ${c.fast_at}% om de ${c.fast_h < 1 ? c.fast_h * 60 + ' min' : c.fast_h + ' uur'}`)}${r('Nachtpauze', c.night && `${c.night_from}:00 tot ${c.night_to}:00`)}
    ${r('Afstand tot het afval', d.last.distance_cm !== undefined && nl(d.last.distance_cm, 1) + ' cm')}${d.type === 'bin' && r('Lege en volle bak', `${nl(c.depth_cm ?? 100, 1)} en ${nl(c.full_cm ?? 0, 1)} cm`)}${r('Melding zonder signaal na', (c.offline_h ?? 6) + ' uur')}
    ${r('Plek', html`<button class="link plekknop" data-act="navigeer" data-id="${d.id}">${nl(d.lat, 5)}, ${nl(d.lng, 5)}</button>`)}</dl>`; };
  async function legingen(el, d, range) {
    const [r] = await x.api('GET', `/report?project=${d.project}&device=${d.id}&range=${range === '24h' ? '7d' : range}`).catch(() => []);
    if (!el.isConnected) return;
    renew(el, !r?.metingen ? html`<p class="empty">Nog geen metingen in deze periode.</p>` : html`<dl class="figs"><div><dt>Legingen</dt><dd>${r.legingen.length}</dd></div><div><dt>Vult per dag</dt><dd>${r.per_dag === null ? '–' : html`${nl(r.per_dag)}<small>%</small>`}</dd></div><div><dt>Overvol</dt><dd>${nl(r.overvol_uur)}<small> uur</small></dd></div></dl>
      <p class="raad">${badge2(r.advies)}</p>${r.legingen.length ? html`<ul class="log">${[...r.legingen].reverse().slice(0, 8).map(l => html`<li><span>Geleegd bij ${fmt('fill', l.van)}</span><time>${when(l.ts)}</time></li>`)}</ul>` : html`<p class="note">Niet geleegd in deze periode.</p>`}`);
  }
  const badge2 = a => html`<span class="badge ${ADVIES[a][1]}">${ADVIES[a][0]}</span>`;

  /* ---------- analyse ---------- */
  const A = { range: '30d', op: 'overvol_uur', rij: [] };
  function analyse(el) {
    put(el, html`<div class="tools"><div class="seg small">${[['7d', 'Laatste week'], ['30d', 'Laatste maand']].map(([k, l]) => html`<button data-act="aduur" data-v="${k}" aria-pressed="${k === A.range}">${l}</button>`)}</div><p></p><button class="btn quiet small" data-act="acsv">Exporteer rapport</button><button class="btn small" data-act="maandrapport">Maandrapport (pdf)</button><button class="btn quiet small" data-act="aprint">Afdrukken</button></div><div id="arap"></div>`);
    const update = async () => {
      const pid = x.P.id, range = A.range, got = await x.api('GET', `/report?project=${pid}&range=${range}`).catch(e => (toast(e.message), []));
      if (!$('#arap') || pid !== x.P.id || range !== A.range) return;
      A.rij = got.map(r => ({ ...r, d: x.byId(r.id) })).filter(r => r.d && r.metingen); teken();
    };
    update(); return { update, every: update };
  }
  function teken() {
    const R = A.rij, alle = R.flatMap(r => r.legingen), n = alle.length, dagen = A.range === '7d' ? 7 : 30;
    if (!R.length) return renew($('#arap'), html`<section class="widget start"><h2>Nog geen metingen om te analyseren</h2><p>Zodra je sensoren meten, zie je hier hoe vaak bakken geleegd worden, wanneer ze vol raken en welke bakken vaker of juist minder vaak geleegd kunnen worden.</p></section>`);
    const vroeg = alle.filter(l => l.van < 50).length, over = R.reduce((s, r) => s + r.overvol_uur, 0);
    // Legingen per dag; dagen zonder leging tellen ook mee.
    const per = new Map(Array.from({ length: dagen }, (_, i) => { const t = Date.now() - (dagen - 1 - i) * DAG; return [nlTijd(t).datum, { t, n: 0 }]; }));
    for (const l of alle) { const v = per.get(nlTijd(l.ts).datum); if (v) v.n++; }
    const top = Math.ceil(Math.max(4, ...[...per.values()].map(v => v.n)) / 2) * 2, staven = [...per.values()];
    const druk = WEEK.map((_, i) => Array.from({ length: 6 }, (_, j) => R.reduce((s, r) => s + r.druk[i][j], 0))), som = druk.flat().reduce((a, b) => a + b, 0), hoog = Math.max(...druk.flat());
    const kop = (k, l, c = 'num') => html`<th class="${c}" aria-sort="${A.op === k ? 'descending' : 'none'}"><button data-act="asort" data-v="${k}">${l}${A.op === k && icon('caret', 13)}</button></th>`;
    const rij = [...R].sort((a, b) => A.op === 'naam' ? a.d.name.localeCompare(b.d.name, 'nl') : (A.op === 'legingen' ? b.legingen.length - a.legingen.length : (b[A.op] ?? -1) - (a[A.op] ?? -1)));
    renew($('#arap'), html`${kpi([['Legingen', n, `laatste ${dagen} dagen`], ['Gevuld bij legen', n ? nl(alle.reduce((s, l) => s + l.van, 0) / n) + '%' : '–', 'gemiddeld'], ['Te vroeg geleegd', vroeg, 'minder dan half vol'], ['Overvol geweest', nl(over) + ' uur', `boven ${grens()}%, alle bakken samen`, null, R.some(r => r.advies === 'vaker') && 'crit'], ['Vaker legen', R.filter(r => r.advies === 'vaker').length, 'bakken'], ['Kan minder vaak', R.filter(r => r.advies === 'minder').length, 'bakken']])}
      <div class="board">
        <section class="widget c7"><header><h2>Legingen per dag</h2></header><div class="body"><div class="staven" style="--n:${dagen}">${[top, top / 2, 0].map(v => html`<span class="lijn" style="bottom:${v / top * 100}%"><small>${nl(v)}</small></span>`)}${staven.map(v => html`<i tabindex="0" data-tip="${new Date(v.t).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' })}: ${v.n} ${v.n === 1 ? 'leging' : 'legingen'}"><b style="height:${v.n / top * 100}%"></b></i>`)}</div><div class="as">${[0, Math.floor(dagen / 2), dagen - 1].map(i => html`<span>${new Date(staven[i].t).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })}</span>`)}</div></div></section>
        <section class="widget c5"><header><h2>Wanneer raken bakken vol</h2></header><div class="body">${som ? html`<table class="druk"><thead><tr><th></th>${[0, 4, 8, 12, 16, 20].map(u => html`<th>${u}–${u + 4}</th>`)}</tr></thead><tbody>${druk.map((r, i) => html`<tr><th>${WEEK[i]}</th>${r.map((v, j) => html`<td tabindex="0" style="--s:${Math.round(v / hoog * 100)}%" data-tip="${WEEK[i]} ${j * 4}–${j * 4 + 4} uur: ${nl(v / som * 100)}% van al het afval"></td>`)}</tr>`)}</tbody></table><p class="note">Hoe donkerder, hoe meer afval er in die uren bij kwam.</p>` : html`<p class="empty">Meet om de 4 uur of vaker om dit te zien.</p>`}</div></section>
        <section class="widget c12"><header><h2>Per bak</h2></header><div class="body vrij"><table class="perbak"><thead><tr>${kop('naam', 'Naam', '')}${kop('legingen', 'Legingen')}${kop('bij', 'Gevuld bij legen')}${kop('per_dag', 'Vult per dag')}${kop('overvol_uur', 'Overvol')}<th>Advies</th></tr></thead><tbody>${rij.map(r => html`<tr><td><button class="link" data-act="open" data-id="${r.id}">${r.d.name}</button></td><td class="num">${r.legingen.length}</td><td class="num">${r.bij === null ? '–' : nl(r.bij) + '%'}</td><td class="num">${r.per_dag === null ? '–' : nl(r.per_dag) + '%'}</td><td class="num">${nl(r.overvol_uur)} uur</td><td>${badge2(r.advies)}</td></tr>`)}</tbody></table></div></section></div>`);
  }

  const act = {
    aduur: e => { A.range = e.dataset.v; e.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === e)); x.view.update(); },
    asort: e => { A.op = e.dataset.v; teken(); },
    aprint: () => print(),
    acsv: () => {
      if (!A.rij.length) return toast('Er zijn nog geen metingen om te exporteren');
      const g = v => v === null ? '' : String(Math.round(v * 10) / 10).replace('.', ','), t = s => `"${(/^[=+\-@]/.test(s) ? "'" + s : s).replaceAll('"', '""')}"`;
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeffnaam;legingen;gevuld bij legen (%);vult per dag (%);overvol (uur);advies\r\n' + A.rij.map(r => [t(r.d.name), r.legingen.length, g(r.bij), g(r.per_dag), g(r.overvol_uur), ADVIES[r.advies][0]].join(';')).join('\r\n')], { type: 'text/csv' }));
      a.download = `bor-iot-rapport-${A.range === '7d' ? 'week' : 'maand'}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
    },
    kpi: e => { const v = e.dataset.v; if (v === 'ronde' || v === 'waterronde') return x.ronde(v === 'ronde' ? 'bin' : 'tree'); Object.assign(x.q, { text: '', type: '', status: v === 'offline' ? v : '', sort: { stand: 'stand', eta: 'eta', accu: 'accu' }[v] ?? 'status', om: false }); location.hash = 'apparaten'; },
  };
  return { act, extra, vul, sensor, legingen, analyse };
}
