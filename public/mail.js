// De mailpagina van het hoofdaccount: links de mappen, in het midden de lijst, rechts lezen en schrijven. Op de telefoon staat lezen op een eigen scherm (#mail-lees).
import { $, html, icon, put, renew, toast } from './ui.js';
import { MAPPEN, TEGELIJK, adressen } from './shared/mail.js';
import { WENS } from './shared/interesse.js';

const LIJST = [['in', 'Postvak IN', 'postin'], ['concept', 'Concepten', 'pen'], ['uit', 'Postvak UIT', 'postuit'], ['verzonden', 'Verzonden', 'stuur'], ['vraag', 'Aanvragen', 'ticket'], ['archief', 'Archief', 'archief'], ['weg', 'Prullenbak', 'bin']];
const LEEG = { in: ['Je postvak is leeg', 'Je mailbox is nog niet gekoppeld. Zodra dat is gedaan, komt je post hier binnen.'], concept: ['Geen concepten', 'Wat je begint te schrijven, wordt hier vanzelf bewaard.'], uit: ['Niets te versturen', 'Mails die nog weg moeten, wachten hier.'], verzonden: ['Nog niets verzonden', 'Verstuurde mails vind je hier terug.'], vraag: ['Geen aanvragen', 'Vraagt iemand op het inlogscherm een offerte of demo aan, dan staat die hier.'], archief: ['Je archief is leeg', 'Bewaar hier post die je hebt afgehandeld.'], weg: ['De prullenbak is leeg', ''] };
const NIEUW = () => ({ id: null, aan: '', cc: '', bcc: '', onderwerp: '', tekst: '' }), VELD = ['aan', 'cc', 'bcc', 'onderwerp', 'tekst'];
const datum = (ts, o) => new Date(ts).toLocaleString('nl-NL', o), klok = ts => datum(ts, { hour: '2-digit', minute: '2-digit' }), voluit = ts => datum(ts, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const dagen = ts => Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ts).setHours(0, 0, 0, 0)) / 864e5);
const groep = ts => { const n = dagen(ts); return n <= 0 ? 'Vandaag' : n === 1 ? 'Gisteren' : n < 7 ? 'Afgelopen week' : n < 31 ? 'Afgelopen maand' : datum(ts, { month: 'long', year: 'numeric' }).replace(/^./, c => c.toUpperCase()); };
const kortDatum = ts => { const n = dagen(ts); return n <= 0 ? klok(ts) : n < 7 ? datum(ts, { weekday: 'short', day: 'numeric' }) : datum(ts, { day: 'numeric', month: 'short', ...(new Date(ts).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }); };
const kleur = s => { let n = 0; for (const c of s) n = (n * 31 + c.charCodeAt(0)) % 997; return n % 6; }, letters = s => (s.match(/[\p{L}\d]+/gu) ?? ['?']).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const naamVan = a => a.naam || a.email;

export function mail(x) {
  let l = [], vragen = [], mensen = [], map = 'in', keus = null, filter = 'alles', zoek = '', schrijf = null, geladen = false, toon = 100, klok1 = null, rij = Promise.resolve(), staat = '';
  const lezend = () => location.hash === '#mail-lees', vind = id => alles().find(m => m.id === id);
  const alles = () => [...l, ...vragen.map(a => ({ id: 'a' + a.id, map: 'vraag', van: { naam: a.naam, email: a.email }, org: a.org, onderwerp: `${WENS[a.soort]}: ${a.org}`, tekst: [a.tekst || (a.soort === 'vraag' ? '' : `${a.naam} vraagt een ${WENS[a.soort].toLowerCase()} aan.`), a.tel && `Telefoon: ${a.tel}`, a.assets > 0 && `Assets: ${a.assets.toLocaleString('nl-NL')}`, a.users > 0 && `Gebruikers: ${a.users.toLocaleString('nl-NL')}`].filter(Boolean).join('\n\n'), ts: a.ts, gelezen: a.status !== 'nieuw' }))];
  const wie = m => m.van ? naamVan(m.van) : adressen(m.aan).map(naamVan).join(', ') || 'Nog geen ontvanger';
  const rijen = () => { const q = zoek.trim().toLowerCase(); return alles().filter(m => (q ? m.map !== 'weg' || map === 'weg' : m.map === map) && (filter === 'alles' || (filter === 'nieuw' ? !m.gelezen : m.vlag)) && (!q || [wie(m), m.van?.email, m.aan, m.cc, m.org, m.onderwerp, m.tekst].join(' ').toLowerCase().includes(q))).sort((a, b) => b.ts - a.ts); };

  /* ---------- opslaan van wat je schrijft ---------- */
  const lees = () => { const f = $('#mschrijf'); if (f && schrijf) for (const v of VELD) schrijf[v] = f.elements[v].value; };
  const zegt = t => { staat = t; const e = $('#mstaat'); if (e) e.textContent = t; };
  /** Bewaart na elkaar, zodat een snelle tweede keer geen dubbel concept maakt. */
  const bewaar = (s, als = 'concept') => rij = rij.catch(() => {}).then(async () => {
    const o = Object.fromEntries(VELD.map(v => [v, s[v]])), nu = JSON.stringify([als, o]); if (s.was === nu || (!s.id && als === 'concept' && !VELD.some(v => s[v].trim()))) return;
    if (s.id) await x.api('PUT', '/mail/' + s.id, { ...o, map: als }); else s.id = (await x.api('POST', '/mail', { ...o, map: als })).id;
    s.was = nu; const oud = l.find(m => m.id === s.id), m = { gelezen: true, vlag: false, ...oud, ...o, id: s.id, map: als, ts: Date.now() }; l = [m, ...l.filter(y => y !== oud)]; if (schrijf === s) zegt('Bewaard bij Concepten'); tekenLijst();
  });
  const straks = () => { lees(); zegt('Bewaren…'); clearTimeout(klok1); const s = schrijf; klok1 = setTimeout(() => bewaar(s).catch(e => zegt(e.message)), 900); };
  /** Klaar met schrijven: bewaren, of weg als er niets in staat. */
  async function sluit() {
    if (!schrijf) return; lees(); clearTimeout(klok1); const s = schrijf; schrijf = null;
    try { if (VELD.some(v => s[v].trim())) await bewaar(s); else { await rij.catch(() => {}); if (s.id) { if (s.was !== undefined) await x.api('PUT', '/mail/' + s.id, { ...NIEUW(), map: 'concept' }); await x.api('POST', '/mail/weg', { ids: [s.id] }); l = l.filter(m => m.id !== s.id); tekenLijst(); } } } catch (e) { toast(e.message); }
  }
  addEventListener('hashchange', () => { if (!location.hash.startsWith('#mail') || (x.tel() && !lezend())) sluit(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && schrijf) { lees(); bewaar(schrijf).catch(() => {}); } });

  /* ---------- tekenen ---------- */
  const knop = (act, ic, t, o = {}) => html`<button type="button" data-act="${act}" ${o.v !== undefined && html`data-v="${o.v}"`} ${o.uit && 'disabled'} aria-label="${t}" title="${t}">${icon(ic, 20)}<span>${t}</span></button>`;
  function balk() {
    const m = keus && !schrijf ? vind(keus) : null, post = m?.van, uit = !m, vraag = m?.map === 'vraag';
    return html`${knop('mantwoord', 'antwoord', 'Beantwoorden', { uit: !post })}${knop('mallen', 'allen', 'Allen', { uit: !post || vraag })}${knop('mdoor', 'door', 'Doorsturen', { uit: uit || vraag })}<i></i>
      ${m?.map === 'weg' ? knop('mzet', 'undo', 'Terugzetten', { v: 'terug' }) : m?.map === 'archief' ? knop('mzet', 'postin', 'Naar Postvak IN', { v: 'in', uit: !post }) : knop('mzet', 'archief', 'Archiveren', { v: 'archief', uit: !['in', 'verzonden'].includes(m?.map) })}
      ${m?.map === 'weg' ? html`<button type="button" class="rood" data-act="mvoorgoed" data-sure>Voorgoed verwijderen</button>` : knop('mzet', 'bin', 'Verwijderen', { v: 'weg', uit: uit || vraag })}<i></i>
      ${knop('mvlag', 'vlag', m?.vlag ? 'Vlag weghalen' : 'Vlag', { uit: uit || vraag })}${knop('mongelezen', 'mail', 'Ongelezen', { uit: !post || vraag })}`;
  }
  const aantal = k => k === 'in' || k === 'vraag' ? alles().filter(m => m.map === k && !m.gelezen).length : ['concept', 'uit'].includes(k) ? l.filter(m => m.map === k).length : 0;
  function tekenMappen() { const e = $('#mmappen'); if (e) renew(e, html`${LIJST.map(([k, t, ic]) => html`<button type="button" data-act="mmap" data-v="${k}" aria-current="${map === k}">${icon(ic, 20)}<span>${t}</span><em class="${['in', 'vraag'].includes(k) ? 'nieuw' : ''}">${aantal(k) || ''}</em></button>`)}`); }
  function tekenLijst() {
    const e = $('#mlijst'); if (!e) return; tekenMappen(); const z = rijen(), [t, u] = LEEG[map]; let vorig = '';
    $('#mtitel').textContent = zoek.trim() ? 'Zoekresultaten' : LIJST.find(y => y[0] === map)[1]; document.querySelectorAll('[data-act=mfilter]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === filter)); $('[data-act=mfilter][data-v=nieuw]').hidden = ['concept', 'uit', 'verzonden'].includes(map); $('#mleeg').hidden = map !== 'weg' || !!zoek.trim() || !z.length;
    renew(e, z.length ? html`${z.slice(0, toon).map(m => { const g = groep(m.ts), kop = g !== vorig && html`<h3>${vorig = g}</h3>`, w = wie(m), eigen = m.map === 'vraag'; return html`${kop}<div class="mrij ${!m.gelezen && 'nieuw'} ${keus === m.id && 'nu'}"><button type="button" data-act="mopen" data-id="${m.id}" aria-current="${keus === m.id}"><i class="mfoto k${kleur(w)}">${letters(w)}</i><span><b>${w}</b><time>${kortDatum(m.ts)}</time><strong>${m.onderwerp || '(geen onderwerp)'}</strong><small>${zoek.trim() && html`<u>${MAPPEN[m.map] ?? 'Aanvragen'}</u>`}${m.tekst.replace(/\s+/g, ' ').slice(0, 140) || 'Geen tekst'}</small></span></button>${!eigen && html`<div class="msnel"><button type="button" class="${m.vlag && 'aan'}" data-act="mvlag" data-id="${m.id}" aria-label="${m.vlag ? 'Vlag weghalen' : 'Vlag zetten'}" aria-pressed="${!!m.vlag}">${icon('vlag', 18)}</button>${m.map !== 'weg' && html`<button type="button" data-act="mzet" data-v="weg" data-id="${m.id}" aria-label="Verwijderen">${icon('bin', 18)}</button>`}</div>`}</div>`; })}${z.length > toon && html`<div class="mmeer"><button type="button" class="btn quiet" data-act="mmeer">Toon meer, nog ${z.length - toon}</button></div>`}`
      : html`<div class="mniets">${icon(zoek.trim() ? 'search' : LIJST.find(y => y[0] === map)[2], 34)}<b>${!geladen ? 'Laden…' : zoek.trim() || filter !== 'alles' ? 'Niets gevonden' : t}</b>${geladen && !zoek.trim() && filter === 'alles' && html`<p>${u}</p>`}</div>`);
  }
  const personen = v => adressen(v).map(a => a.naam ? `${a.naam} <${a.email}>` : a.email).join('; ');
  /** De mail openen in het eigen mailprogramma. Een lange tekst past niet in zo'n link: die gaat via het klembord. */
  const LANG = 1500, buiten = m => { const q = o => encodeURIComponent(o), a = v => adressen(v).map(y => q(y.email).replace('%40', '@')).join(','), d = [m.cc && `cc=${a(m.cc)}`, m.bcc && `bcc=${a(m.bcc)}`, `subject=${q(m.onderwerp)}`, m.tekst.length <= LANG && `body=${q(m.tekst.replace(/\r?\n/g, '\r\n'))}`].filter(Boolean); return `mailto:${a(m.aan)}?${d.join('&')}`; };
  function tekenLees() {
    const e = $('#mlees'); if (!e) return; put($('#mbalk'), balk()); if (schrijf) return void tekenSchrijf(e); const m = keus && vind(keus);
    if (!m) return void put(e, html`<div class="mniets groot">${icon('mail', 54)}<b>Kies een mail om te lezen</b><p>Of begin zelf met een nieuwe mail.</p></div>`);
    const w = wie(m); put(e, html`<article class="mbrief"><h2>${m.onderwerp || '(geen onderwerp)'}</h2><header><i class="mfoto k${kleur(w)}">${letters(w)}</i><div>${m.van ? html`<b>${naamVan(m.van)}</b><small>${m.van.naam && m.van.email}</small>` : html`<b>Aan: ${personen(m.aan) || 'nog niemand'}</b>`}${m.van && m.aan && html`<small>Aan: ${personen(m.aan)}</small>`}${m.cc && html`<small>Cc: ${personen(m.cc)}</small>`}${m.bcc && html`<small>Bcc: ${personen(m.bcc)}</small>`}</div><time>${voluit(m.ts)}</time></header>
      ${m.map === 'uit' && html`<aside class="mwacht"><p><b>Deze mail is nog niet verstuurd</b>Je mailbox is nog niet gekoppeld. Tot die tijd kun je hem zelf versturen met je eigen mailprogramma.${m.tekst.length > LANG && ' De tekst is lang en wordt gekopieerd. Plak hem daar in je mail.'}</p><div class="acts"><a class="btn" href="${buiten(m)}" data-act="mbuiten">${icon('stuur', 18)}Open in mailprogramma</a><button type="button" class="btn quiet" data-act="mzet" data-v="verzonden">${icon('check', 18)}Is verstuurd</button><button type="button" class="btn quiet" data-act="mbewerk">${icon('pen', 18)}Aanpassen</button></div></aside>`}
      <div class="mtekst">${m.tekst || 'Geen tekst'}</div><footer class="acts">${m.van && html`<button type="button" class="btn quiet" data-act="mantwoord">${icon('antwoord', 18)}Beantwoorden</button>`}${m.map === 'vraag' ? html`<a class="btn quiet" href="#aanvragen">${icon('ticket', 18)}Naar Aanvragen</a>` : m.map !== 'uit' && html`<button type="button" class="btn quiet" data-act="mdoor">${icon('door', 18)}Doorsturen</button>`}</footer></article>`); e.scrollTop = 0;
  }
  function tekenSchrijf(e) {
    const s = schrijf, meer = s.cc || s.bcc || s.meer;
    put(e, html`<form id="mschrijf" class="mschrijf" data-form="mstuur" autocomplete="off"><div class="mkop2"><button class="btn">${icon('stuur', 18)}Verzenden</button><span id="mstaat" role="status">${staat}</span><button type="button" class="iconbtn" data-act="mweggooien" data-sure aria-label="Concept weggooien" title="Concept weggooien">${icon('bin', 20)}</button><button type="button" class="iconbtn" data-act="msluit" aria-label="Sluiten en bewaren" title="Sluiten en bewaren">${icon('x', 20)}</button></div>
      <div class="mveld"><label for="maan">Aan</label><input id="maan" name="aan" value="${s.aan}" maxlength="4000" inputmode="email" autocapitalize="off" spellcheck="false">${!meer && html`<button type="button" data-act="mcc">Cc en Bcc</button>`}</div>
      <div class="mveld" ${!meer && 'hidden'}><label for="mccv">Cc</label><input id="mccv" name="cc" value="${s.cc}" maxlength="4000" inputmode="email" autocapitalize="off" spellcheck="false"></div><div class="mveld" ${!meer && 'hidden'}><label for="mbccv">Bcc</label><input id="mbccv" name="bcc" value="${s.bcc}" maxlength="4000" inputmode="email" autocapitalize="off" spellcheck="false"></div>
      <div class="mveld"><label for="mond">Onderwerp</label><input id="mond" name="onderwerp" value="${s.onderwerp}" maxlength="300" autocapitalize="sentences"></div><textarea name="tekst" aria-label="Je mail" placeholder="Schrijf je mail">${s.tekst}</textarea><ul id="mtips" class="mtips" hidden></ul></form>`);
    const f = $('#mschrijf'); f.oninput = ev => { straks(); tips(ev.target); }; f.onfocusout = () => setTimeout(() => { const t = $('#mtips'); if (t && !t.contains(document.activeElement)) t.hidden = true; }, 150);
    f.onkeydown = ev => { const t = $('#mtips'); if (ev.key === 'Escape' && !t.hidden) { t.hidden = true; ev.stopPropagation(); } if (ev.target.tagName === 'INPUT' && ev.key === 'Enter') { ev.preventDefault(); if (!t.hidden) $('button', t).click(); } if (ev.key === 'ArrowDown' && !t.hidden) { ev.preventDefault(); $('button', t).focus(); } if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) f.requestSubmit(); };
    const vak = f.elements[s.aan ? s.onderwerp ? 'tekst' : 'onderwerp' : 'aan']; vak.focus(); if (vak.name === 'tekst') { vak.setSelectionRange(0, 0); vak.scrollTop = 0; }
  }
  /** Adressen die je al kent, terwijl je typt. */
  const kent = () => { const k = new Map(), bij = a => { if (a.goed !== false && a.email && !k.get(a.email.toLowerCase())?.naam) k.set(a.email.toLowerCase(), a); }; mensen.forEach(bij); for (const m of l) { if (m.van) bij(m.van); if (['verzonden', 'uit'].includes(m.map)) [m.aan, m.cc, m.bcc].flatMap(adressen).forEach(bij); } return [...k.values()]; };
  function tips(e) {
    const t = $('#mtips'); if (!t) return; const q = ['aan', 'cc', 'bcc'].includes(e.name) ? e.value.split(/[,;]/).at(-1).trim().toLowerCase() : '', z = q ? kent().filter(a => `${a.naam} ${a.email} ${a.org ?? ''}`.toLowerCase().includes(q) && a.email.toLowerCase() !== q).slice(0, 5) : [];
    t.hidden = !z.length; put(t, html`${z.map(a => html`<li><button type="button" data-act="mtip" data-veld="${e.name}" data-v="${a.naam ? `${a.naam.replace(/[<>,;"]/g, ' ')} <${a.email}>` : a.email}"><b>${naamVan(a)}</b><small>${[a.naam && a.email, a.org].filter(Boolean).join(', ')}</small></button></li>`)}`); if (z.length) { const v = e.closest('.mveld'); t.style.top = `${v.offsetTop + v.offsetHeight}px`; }
  }

  /* ---------- doen ---------- */
  const naarLees = () => { if (x.tel() && !lezend()) location.hash = 'mail-lees'; else { tekenLijst(); tekenLees(); } }, terug = () => { if (x.tel() && lezend()) history.back(); else { tekenLijst(); tekenLees(); } };
  async function begin(o = {}) { await sluit(); staat = ''; schrijf = { ...NIEUW(), ...o }; naarLees(); }
  const ervoor = m => (/^(re|antw)\s*:/i.test(m.onderwerp) ? '' : 'Re: ') + m.onderwerp, citaat = m => `\n\n\nOp ${voluit(m.ts)} schreef ${naamVan(m.van)}:\n${m.tekst.split('\n').map(r => '> ' + r).join('\n')}`, adres = a => a.naam ? `${a.naam.replace(/[<>,;"]/g, ' ')} <${a.email}>` : a.email;
  const zet = async (m, o) => { await x.api('PATCH', '/mail', { ids: [m.id], ...o }); const { map: naar, ...rest } = o; Object.assign(m, rest, naar === 'terug' ? { map: m.was || 'archief', was: '' } : naar === 'weg' ? { map: 'weg', was: m.map } : naar && { map: naar, ...(naar === 'verzonden' && { ts: Date.now() }) }); };
  const nu = e => vind(e.dataset.id ?? keus), open = m => { const o = Object.fromEntries(VELD.map(v => [v, m[v] ?? ''])); return { ...o, id: m.id, was: JSON.stringify([m.map, o]) }; };
  /** Na verplaatsen of weggooien staat de volgende mail klaar, op de telefoon ga je terug naar de lijst. */
  const volgende = (id, z) => { if (keus !== id) return terug2(); const n = z.findIndex(m => m.id === id), v = z[n + 1] ?? z[n - 1]; keus = x.tel() ? null : v?.id ?? null; const m = keus && vind(keus); if (m && !m.gelezen && m.map !== 'vraag') zet(m, { gelezen: true }).then(tekenLijst).catch(() => {}); terug(); }, terug2 = () => { tekenLijst(); if (!schrijf) tekenLees(); };
  async function haal() {
    await new Promise(r => setTimeout(r)); await rij.catch(() => {}); const eerst = rij, [a, b, c] = await Promise.all([x.api('GET', '/mail'), x.api('GET', '/interesse').catch(() => vragen), x.api('GET', '/tickets').catch(() => [])]); if (eerst !== rij) return haal(); l = a; vragen = b; geladen = true;
    mensen = [...b.map(v => ({ naam: v.naam, email: v.email, org: v.org })), ...(Array.isArray(c) ? c : c.tickets ?? []).filter(t => t.email).map(t => ({ naam: t.naam, email: t.email, org: t.orgnaam }))]; tekenLijst(); if (!schrijf) tekenLees();
  }
  const act = {
    mnieuw: () => { keus = null; return begin(); }, msluit: async () => { await sluit(); terug(); },
    mmap: async e => { await sluit(); map = e.dataset.v; zoek = ''; $('#mzoek').value = ''; filter = 'alles'; toon = 100; keus = null; $('#mlijst').scrollTop = 0; tekenLijst(); tekenLees(); },
    mfilter: e => { filter = e.dataset.v; toon = 100; tekenLijst(); }, mmeer: () => { toon += 200; tekenLijst(); },
    mopen: async e => { await sluit(); const m = vind(e.dataset.id); if (!m) return tekenLijst(); keus = m.id; if (m.map === 'concept') return begin(open(m)); if (!m.gelezen && m.map !== 'vraag') zet(m, { gelezen: true }).then(tekenLijst).catch(() => {}); naarLees(); },
    mbewerk: () => begin(open(vind(keus))),
    mantwoord: () => { const m = vind(keus); return begin(m.map === 'vraag' ? { aan: adres(m.van), onderwerp: 'Je aanvraag bij BOR-IoT', tekst: `Beste ${m.van.naam},\n\n` } : { aan: adres(m.van), onderwerp: ervoor(m), tekst: citaat(m) }); },
    mallen: () => { const m = vind(keus), ik = [x.S.me.email, m.van.email].map(a => a.toLowerCase()); return begin({ aan: adres(m.van), cc: [m.aan, m.cc].flatMap(adressen).filter(a => a.goed && !ik.includes(a.email.toLowerCase())).map(adres).join('; '), onderwerp: ervoor(m), tekst: citaat(m) }); },
    mdoor: () => { const m = vind(keus); return begin({ onderwerp: (/^(fwd?|doorst)\s*:/i.test(m.onderwerp) ? '' : 'Fwd: ') + m.onderwerp, tekst: `\n\n\nDoorgestuurd bericht\n${m.van ? `Van: ${adres(m.van)}\n` : ''}Datum: ${voluit(m.ts)}\nOnderwerp: ${m.onderwerp}\n\n${m.tekst}` }); },
    mvlag: async e => { const m = nu(e); await zet(m, { vlag: !m.vlag }); tekenLijst(); if (!schrijf) put($('#mbalk'), balk()); },
    mongelezen: async e => { await zet(nu(e), { gelezen: false }); keus = null; terug(); },
    mzet: async e => { const m = nu(e), z = rijen(), v = e.dataset.v; if (schrijf?.id === m.id) await sluit(); await zet(m, { map: v }); toast({ weg: 'Naar de prullenbak', archief: 'Gearchiveerd', terug: 'Teruggezet', in: 'Terug in Postvak IN', verzonden: 'Staat nu bij Verzonden' }[v]); volgende(m.id, z); },
    mvoorgoed: async () => { const id = keus, z = rijen(); await x.api('POST', '/mail/weg', { ids: [id] }); l = l.filter(m => m.id !== id); toast('Voorgoed verwijderd'); volgende(id, z); },
    mleegmaken: async () => { const ids = l.filter(m => m.map === 'weg').map(m => m.id); for (let i = 0; i < ids.length; i += TEGELIJK) { const deel = ids.slice(i, i + TEGELIJK); await x.api('POST', '/mail/weg', { ids: deel }); l = l.filter(m => !deel.includes(m.id)); } keus = null; toast('Prullenbak geleegd'); tekenLijst(); if (!schrijf) tekenLees(); },
    mweggooien: async () => { clearTimeout(klok1); const s = schrijf; schrijf = null; await rij.catch(() => {}); if (s.id) { const m = vind(s.id); await zet(m, { map: 'weg' }); toast('Naar de prullenbak'); } if (keus === s.id) keus = null; terug(); },
    mcc: () => { lees(); schrijf.meer = true; tekenSchrijf($('#mlees')); $('#mccv').focus(); },
    mtip: e => { const v = $('#mschrijf').elements[e.dataset.veld], d = v.value.split(/[,;]/); d[d.length - 1] = ` ${e.dataset.v}`; v.value = d.join(';').trim() + '; '; $('#mtips').hidden = true; v.focus(); straks(); },
    mbuiten: async () => { const m = vind(keus); if (m.tekst.length > LANG) { await navigator.clipboard.writeText(m.tekst); toast('De tekst is gekopieerd'); } },
  };
  return {
    scherm(el) {
      if (!x.S.me.hoofd) { location.hash = 'instellingen'; return null; } if (x.tel() && lezend() && !schrijf && !(keus && vind(keus))) { location.replace('#mail'); return null; }
      put(el, html`<div class="mail ${x.tel() && lezend() && 'leest'}"><div class="mboven"><button type="button" class="btn" data-act="mnieuw">${icon('pen', 19)}<span>Nieuwe mail</span></button><div class="mbalk" id="mbalk" role="toolbar" aria-label="Wat wil je met deze mail doen?"></div><label class="mzoek">${icon('search', 19)}<input id="mzoek" type="search" placeholder="Zoek in je mail" aria-label="Zoek in je mail" value="${zoek}"></label></div>
        <nav class="mmappen" id="mmappen" aria-label="Mappen"></nav><section class="mmidden" aria-label="Mails"><header><h2 id="mtitel"></h2><button type="button" id="mleeg" data-act="mleegmaken" data-sure hidden>Leegmaken</button><div class="mfilter">${[['alles', 'Alles'], ['nieuw', 'Ongelezen'], ['vlag', 'Met vlag']].map(([k, t]) => html`<button type="button" data-act="mfilter" data-v="${k}">${t}</button>`)}</div></header><div id="mlijst"></div></section><section class="mlees" id="mlees" aria-label="Lezen"></section></div>`);
      $('#mzoek').oninput = e => { zoek = e.target.value; toon = 100; tekenLijst(); };
      $('#mlijst').onkeydown = e => { const r = [...e.currentTarget.querySelectorAll('[data-act=mopen]')], n = r.indexOf(e.target); if (n < 0) return; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const v = r[n + (e.key === 'ArrowDown' ? 1 : -1)]; if (v) { v.focus(); if (!x.tel()) v.click(); } } else if (e.key === 'Delete' && !/^a/.test(e.target.dataset.id) && vind(e.target.dataset.id)?.map !== 'weg') act.mzet({ dataset: { id: e.target.dataset.id, v: 'weg' } }).catch(f => toast(f.message)); };
      tekenLijst(); tekenLees(); if (!lezend() || !x.tel()) haal().catch(e => toast(e.message)); return {};
    },
    act, form: { mstuur: async () => { lees(); clearTimeout(klok1); const s = schrijf; await bewaar(s, 'uit'); schrijf = null; map = 'uit'; keus = s.id; toast('Klaargezet in Postvak UIT'); tekenLijst(); tekenLees(); } },
  };
}
