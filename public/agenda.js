// De agenda bij tickets: het hoofdaccount zet tijden open, een klant kiest er een voor een belafspraak.
import { $, html, icon, put, renew, toast } from './ui.js';
import { HALFUUR } from './shared/tickets.js';

const VAN = 8, TOT = 20, vak = (dag, n) => new Date(dag.getFullYear(), dag.getMonth(), dag.getDate(), VAN, n * 30).getTime();
export const klok = ts => new Date(ts).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
const D = (ts, o) => new Date(ts).toLocaleDateString('nl-NL', o), dagKop = ts => D(ts, { weekday: 'long', day: 'numeric', month: 'long' });
const maandag = d => new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7), plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** Een blaadje van de scheurkalender. */
export const blaadje = ts => html`<time class="blaadje" datetime="${new Date(ts).toISOString()}"><i>${D(ts, { month: 'short' }).replace('.', '')}</i><b>${new Date(ts).getDate()}</b></time>`;

/** Een bestand dat de agenda op telefoon of computer begrijpt. */
export function inAgenda(t) {
  const u = ts => new Date(ts).toISOString().replace(/[-:]|\.\d+/g, ''), e = s => String(s).replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
  const r = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MijnBOR//NL', 'BEGIN:VEVENT', `UID:${t.id}-${t.bel.ts}@bor-iot`, `DTSTAMP:${u(Date.now())}`, `DTSTART:${u(t.bel.ts)}`, `DTEND:${u(t.bel.ts + HALFUUR)}`, `SUMMARY:${e('Bellen met MijnBOR: ' + t.titel)}`, `DESCRIPTION:${e(`${t.naam}, ${t.orgnaam}\nTelefoon: ${t.bel.tel}`)}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Bellen', 'TRIGGER:-PT10M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'];
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([r.join('\r\n') + '\r\n'], { type: 'text/calendar' })); a.download = 'belafspraak.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
}

/** Kies een vrije tijd. */
export async function kiesTijd(x, t, baas) {
  const dlg = $('#dialog'), vrij = (await x.api('GET', '/agenda')).filter(m => !m.uid && m.ts > Date.now()), per = new Map(); for (const m of vrij) { const k = new Date(m.ts).toDateString(); per.set(k, [...per.get(k) ?? [], m.ts]); }
  put(dlg, html`<header><h2>${t.bel?.ts > Date.now() ? 'Afspraak verzetten' : 'Belafspraak plannen'}</h2><button type="button" class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>${per.size ? html`<form data-form="belaf" data-id="${t.id}" class="vraagaan"><p>${baas ? `Kies een tijd uit je agenda. ${t.naam} krijgt er bericht van.` : 'Kies een tijd, dan bellen we je. Reken op een half uur.'}</p>
    <div class="tijden">${[...per.values()].map(l => html`<fieldset><legend>${dagKop(l[0])}</legend><div>${l.map(ts => html`<label><input type="radio" name="ts" value="${ts}" required><span>${klok(ts)}</span></label>`)}</div></fieldset>`)}</div>
    <label>${baas ? 'Telefoonnummer van de klant' : 'Op welk nummer mogen we bellen?'}<input name="tel" type="tel" maxlength="30" autocomplete="tel" required value="${t.bel?.tel ?? t.tel}"></label><div class="acts"><button class="btn">${icon('calendar', 18)}Plan afspraak</button></div></form>`
    : html`<div class="vraagaan"><p>${baas ? 'Je hebt nog geen vrije tijden openstaan. Zet ze eerst open in je agenda.' : 'Er zijn nu geen vrije tijden. Schrijf in je ticket wanneer het je uitkomt.'}</p>${baas && html`<div class="acts"><button class="btn" data-act="tfilter" data-v="agenda">Naar je agenda</button></div>`}</div>`}`);
  if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0;
}

/** De week van het hoofdaccount: tik op een half uur om het open te zetten of weer te sluiten. */
export function agenda(x, vindTicket) {
  let l = null, week = maandag(new Date()), slaat = 0; const er = () => new Map((l ?? []).map(m => [m.ts, m])), dagen = () => [0, 1, 2, 3, 4, 5, 6].map(n => plus(week, n)), N = [...Array((TOT - VAN) * 2).keys()];
  function toon() {
    const el = $('#agenda'); if (!el) return; const m = er(), nu = Date.now(), komt = (l ?? []).filter(a => a.uid && a.ts + HALFUUR > nu), open = dagen().flatMap(d => N.map(n => vak(d, n))).filter(ts => m.get(ts) && !m.get(ts).uid && ts > nu).length;
    renew(el, html`${komt.length > 0 && html`<section class="panel agkomt"><h2>Komende afspraken</h2><ul>${komt.slice(0, 6).map(a => { const t = vindTicket(a.ticket); return html`<li><button type="button" data-act="agopen" data-id="${a.ticket}">${blaadje(a.ts)}<span><b>${klok(a.ts)} ${t?.naam ?? 'Klant'}</b><small>${t ? `${t.orgnaam}, ${t.titel}` : ''}</small></span>${icon('next', 20)}</button></li>`; })}</ul></section>`}
      <section class="panel agweek"><header><div><h2>Wanneer ben je beschikbaar?</h2><p>Tik op een half uur om het open te zetten. Tik op een dag voor 9 tot 17 uur.</p></div><nav><button type="button" class="iconbtn" data-act="agweek" data-v="-1" aria-label="Vorige week" ${week <= maandag(new Date()) && 'disabled'}>${icon('back', 22)}</button><b>${D(week, { day: 'numeric', month: 'short' })} t/m ${D(plus(week, 6), { day: 'numeric', month: 'short' })}</b><button type="button" class="iconbtn" data-act="agweek" data-v="1" aria-label="Volgende week">${icon('next', 22)}</button></nav></header>
      <div class="agras"><span></span>${dagen().map(d => html`<button type="button" class="dagkop ${d.toDateString() === new Date().toDateString() && 'nu'}" data-act="agdag" data-v="${d.getTime()}" ${vak(d, N.length) < nu && 'disabled'}><small>${D(d, { weekday: 'short' })}</small><b>${d.getDate()}</b></button>`)}
        ${N.map(n => html`<i class="${n % 2 && 'half'}">${n % 2 ? '' : `${VAN + n / 2}:00`}</i>${dagen().map(d => { const ts = vak(d, n), a = m.get(ts), t = a?.uid && vindTicket(a.ticket); return a?.uid ? html`<button type="button" class="vol" data-act="agopen" data-id="${a.ticket}" title="${t ? `${t.naam}: ${t.titel}` : 'Afspraak'}" aria-label="${dagKop(ts)} ${klok(ts)}, afspraak met ${t?.naam ?? 'een klant'}">${icon('bel', 15)}</button>` : html`<button type="button" data-act="agtik" data-v="${ts}" aria-pressed="${!!a}" aria-label="${dagKop(ts)} ${klok(ts)}" ${ts <= nu && 'disabled'}></button>`; })}`)}</div>
      <footer><span class="leg"><i class="open"></i>Vrij om te bellen</span><span class="leg"><i class="vol"></i>Afspraak</span><b>${open ? `${open} ${open === 1 ? 'vrije tijd' : 'vrije tijden'} deze week` : 'Nog niets open deze week'}</b><button type="button" class="btn quiet" data-act="agkopie" ${!open && 'disabled'}>Neem over naar volgende week</button></footer></section>`);
  }
  async function haal() { l = await x.api('GET', '/agenda'); toon(); }
  /** Meteen zichtbaar; lukt het bewaren niet, dan staat er weer wat er echt is. */
  async function zet(aan, uit) {
    const weg = new Set(uit), m = er(); l = [...l.filter(a => !weg.has(a.ts)), ...aan.filter(ts => !m.has(ts)).map(ts => ({ ts, uid: '', ticket: '' }))]; toon(); slaat++;
    try { await x.api('PUT', '/agenda', { aan, uit }); } catch (e) { slaat--; await haal().catch(() => {}); throw e; } slaat--;
  }
  return {
    toon, haal: () => slaat ? null : haal(),
    act: {
      agweek: e => { week = plus(week, 7 * Number(e.dataset.v)); toon(); },
      agtik: e => { const ts = Number(e.dataset.v); return er().has(ts) ? zet([], [ts]) : zet([ts], []); },
      agdag: e => { const d = new Date(Number(e.dataset.v)), m = er(), v = N.map(n => vak(d, n)).filter(ts => ts > Date.now()), kan = v.filter(ts => { const u = new Date(ts).getHours(); return u >= 9 && u < 17; }); return v.some(ts => m.get(ts) && !m.get(ts).uid) ? zet([], v.filter(ts => m.get(ts) && !m.get(ts).uid)) : zet(kan.filter(ts => !m.has(ts)), []); },
      agkopie: async () => { const m = er(), aan = dagen().flatMap(d => N.filter(n => m.get(vak(d, n))).map(n => vak(plus(d, 7), n))).filter(ts => !m.has(ts) && ts > Date.now()); await zet(aan, []); week = plus(week, 7); toon(); toast('Overgenomen naar deze week'); },
    },
  };
}
