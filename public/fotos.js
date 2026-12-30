// Foto's voor en na het werk: maken bij het afvinken, en later naast elkaar bekijken als bewijs voor de klant.
import { gedaan } from './shared/beurt.js';
import { $, html, icon, put, toast } from './ui.js';
import { klein } from './werk.js';

const kop = t => html`<header><h2>${t}</h2><button type="button" class="iconbtn" data-act="wclose" aria-label="Sluiten">${icon('x')}</button></header>`, NAAM = { voor: 'Voor', na: 'Na' };
const lang = ts => new Date(ts).toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const goed = v => /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v ?? '');
export function fotowerk(x) {
  const dlg = $('#dialog'); let N = null, Z = null;
  // De foto vooraf blijft op dit toestel staan tot het werk klaar is: tussendoor mag je de app sluiten.
  const sleutel = n => `bor-voor-${x.S.me.id}-${n.klus ? 'k' : 'd'}${n.id}`, pak = n => { try { const v = JSON.parse(localStorage.getItem(sleutel(n))); return v && Date.now() - v.ts < 3 * 864e5 && goed(v.f) ? v.f : ''; } catch { return ''; } }, leg = (n, f) => { try { if (f) localStorage.setItem(sleutel(n), JSON.stringify({ f, ts: Date.now() })); else localStorage.removeItem(sleutel(n)); return true; } catch { return false; } };
  const vak = k => html`<label class="fwvak ${N[k] && 'vol'}">${N[k] ? html`<img src="${N[k]}" alt="Foto ${NAAM[k].toLowerCase()} het werk"><b>${NAAM[k]}</b><span>Opnieuw</span>` : html`<i>${icon('foto', 30)}</i><b>${NAAM[k]}</b><span>${k === 'voor' ? 'Voordat je begint' : 'Als je klaar bent'}</span>`}<input type="file" accept="image/*" capture="environment" data-fw="${k}" hidden></label>`;
  function teken() {
    put(dlg, html`${kop(N.titel)}<div class="fwerk"><div class="fwpaar">${vak('voor')}${vak('na')}</div><p class="note">${N.voor && !N.na ? N.bewaard ? 'De foto vooraf is bewaard op dit toestel. Doe je werk en kom hier terug voor de foto na.' : 'Houd de app open tot je klaar bent. Deze foto past niet meer in het geheugen van je toestel.' : 'Zet geen mensen of kentekens op de foto. Eén foto mag ook.'}</p><div class="acts"><button class="btn" data-act="fwklaar" ${!N.voor && !N.na && 'disabled'}>${icon('check', 20)}${N.knop}</button></div></div>`);
    dlg.querySelectorAll('[data-fw]').forEach(i => { i.onchange = async () => { const f = i.files[0], n = N; if (!f) return; try { const v = await klein(f); if (N !== n) return; N[i.dataset.fw] = v; if (i.dataset.fw === 'voor') N.bewaard = leg(N, v); teken(); } catch (e) { toast(e.message); } }; });
  }
  function begin(n) { N = { ...n, voor: '', na: '', bewaard: true }; N.voor = pak(N); teken(); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
  /** Twee foto's over elkaar, met een schuif ertussen. */
  async function zien({ titel, wat, ts, foto, nr }) {
    put(dlg, html`${kop(titel)}<div class="fwzien"><p class="empty">Foto laden…</p></div>`); if (!dlg.open) dlg.showModal(); const z = Z = { titel, wat, ts, f: {} };
    await Promise.all([...foto].map(async s => { const { data } = await x.api('GET', `/fotos/${nr}${s}`); if (!goed(data)) throw new Error('Deze foto kan niet getoond worden'); z.f[s] = data; })); if (Z !== z || !dlg.open) return; const { v, n } = z.f;
    put($('.fwzien', dlg), html`${v && n ? html`<div class="fwschuif" style="--p:50%"><img src="${n}" alt="Na het werk"><img src="${v}" alt="Voor het werk"><b>Voor</b><b>Na</b><i></i><input type="range" min="0" max="100" value="50" aria-label="Schuif tussen voor en na"></div>` : html`<figure><img src="${v ?? n}" alt="Foto ${v ? 'voor' : 'na'} het werk"><b>${v ? 'Voor' : 'Na'}</b></figure>`}<p><b>${wat}</b><small>${lang(ts)}</small></p>${!x.PRE && html`<div class="acts"><button class="btn quiet" data-act="fwbewaar">${icon('down', 18)}Bewaar als afbeelding</button></div>`}`);
    const r = $('.fwschuif input', dlg); if (r) r.oninput = () => r.parentElement.style.setProperty('--p', r.value + '%');
  }
  /** Eén afbeelding met beide foto's, wat er gedaan is en wanneer. Zonder de naam van de medewerker. */
  async function bewaar() {
    const l = await Promise.all([['Voor', Z.f.v], ['Na', Z.f.n]].filter(y => y[1]).map(async ([t, src]) => { const i = new Image(); i.src = src; await i.decode(); return [t, i]; })), H = 900, maten = l.map(([, i]) => Math.round(i.width * H / i.height)), W = maten.reduce((s, b) => s + b, 0) + (l.length - 1) * 12, c = Object.assign(document.createElement('canvas'), { width: W, height: H + 120 }), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H + 120); let px = 0;
    l.forEach(([t, i], n) => { g.drawImage(i, px, 0, maten[n], H); g.font = '700 30px "Public Sans", sans-serif'; const b = g.measureText(t).width + 40; g.fillStyle = '#0b3d1e'; g.beginPath(); g.roundRect(px + 20, 20, b, 54, 27); g.fill(); g.fillStyle = '#fff'; g.fillText(t, px + 40, 57); px += maten[n] + 12; });
    g.fillStyle = '#16301f'; g.font = '700 32px "Public Sans", sans-serif'; g.fillText(`${Z.titel}: ${Z.wat.toLowerCase()}`, 24, H + 52, W - 48); g.fillStyle = '#52655a'; g.font = '400 26px "Public Sans", sans-serif'; g.fillText(lang(Z.ts), 24, H + 92, W - 48);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .88)), naam = `voor-en-na-${Z.titel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'werk'}.jpg`, bestand = new File([blob], naam, { type: 'image/jpeg' });
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [bestand] })) { await navigator.share({ files: [bestand] }).catch(() => {}); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = naam; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2e4);
  }
  dlg.addEventListener('close', () => { if (!dlg.open) N = Z = null; });
  return {
    /** De knop bij een regel in het logboek of de planning. */
    knop: (o, titel, wat) => o.foto && html`<button class="btn quiet small fwknop" data-act="fwzien" data-nr="${o.id}" data-foto="${o.foto}" data-titel="${titel}" data-wat="${wat}" data-ts="${o.ts}">${icon('foto', 17)}${o.foto === 'vn' ? 'Voor en na' : 'Foto'}</button>`,
    act: {
      fwerk: e => { const d = x.byId(+e.dataset.id), klus = e.dataset.klus && x.S.klussen.find(k => String(k.id) === e.dataset.klus); begin(klus ? { klus, id: klus.id, titel: klus.titel, knop: 'Klus klaar' } : { d, id: d.id, titel: d.name, knop: gedaan(d) ?? 'Bezocht' }); },
      fwklaar: async () => {
        const n = N, b = { ...(n.voor && { voor: n.voor }), ...(n.na && { na: n.na }) };
        if (n.klus) { const r = await x.api('POST', `/klussen/${n.klus.id}/klaar`, b); leg(n, ''); dlg.close(); toast(r.later ? 'Bewaard. Wordt verstuurd zodra er internet is.' : `Klaar: ${n.klus.titel}`); await x.load().catch(() => {}); x.view?.update?.(); return; }
        if (await x.visit({ dataset: { id: n.d.id }, fotos: b })) { leg(n, ''); if (dlg.open) dlg.close(); }
      },
      fwzien: e => zien({ titel: e.dataset.titel, wat: e.dataset.wat, ts: +e.dataset.ts, foto: e.dataset.foto, nr: e.dataset.nr }).catch(err => { dlg.close(); throw err; }), fwbewaar: bewaar,
    },
  };
}
