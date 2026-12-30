// Mail van het hoofdaccount: mappen, concepten en wat er verstuurd moet worden. De mailbox zelf koppelen komt later; tot dan wacht een mail in Postvak UIT.
const need = (goed, msg) => { if (!goed) throw new Error(msg); };
export const MAPPEN = { in: 'Postvak IN', concept: 'Concepten', uit: 'Postvak UIT', verzonden: 'Verzonden', archief: 'Archief', weg: 'Prullenbak' };
/** Naar welke map een mail mag, en waarvandaan. terug: uit de prullenbak naar waar hij stond. */
const NAAR = { in: ['archief'], archief: ['in', 'verzonden'], verzonden: ['uit'], weg: ['in', 'concept', 'uit', 'verzonden', 'archief'], terug: ['weg'] };
export const TEGELIJK = 100, TEKST = 100000;
const kort = (v, max, wat) => { v = String(v ?? '').trim(); need(v.length <= max, `${wat} is te lang`); return v; };
/** "Kim <kim@voorbeeld.nl>; info@voorbeeld.nl" wordt een lijst met naam en adres. goed: klopt het adres? */
export const adressen = v => String(v ?? '').split(/[,;\n]+/).map(s => s.trim()).filter(Boolean).map(s => {
  const m = /^(.*?)<([^<>]*)>$/.exec(s), email = (m ? m[2] : s).trim(); return { naam: m ? m[1].replace(/"/g, '').trim() : '', email, goed: email.length <= 200 && /^[^\s@?&<>]+@[^\s@?&<>]+\.[^\s@?&<>]+$/.test(email) };
});
/** Een mail die je zelf schrijft. Een concept mag nog half zijn; wat weg moet, heeft goede adressen nodig. */
export function mailVan(b = {}) {
  need(['concept', 'uit'].includes(b.map), 'Kies een concept of versturen');
  const m = { map: b.map, aan: kort(b.aan, 4000, 'Aan'), cc: kort(b.cc, 4000, 'Cc'), bcc: kort(b.bcc, 4000, 'Bcc'), onderwerp: kort(b.onderwerp, 300, 'Het onderwerp').replace(/\s+/g, ' '), tekst: String(b.tekst ?? '') };
  need(m.tekst.length <= TEKST, 'Je mail is te lang');
  if (m.map === 'uit') { const l = [m.aan, m.cc, m.bcc].flatMap(adressen), fout = l.find(a => !a.goed); need(adressen(m.aan).length, 'Vul in naar wie de mail moet'); need(!fout, `Dit adres klopt niet: ${fout?.email}`); need(l.length <= 50, 'Een mail kan naar hooguit 50 adressen'); need(m.onderwerp, 'Vul een onderwerp in'); }
  return m;
}
const eigen = m => ['concept', 'uit'].includes(m.map);
export const mailRoutes = [
  ['GET', /^\/mail$/, 'hoofd', async k => (await k.mails()).sort((a, b) => b.ts - a.ts)],
  ['POST', /^\/mail$/, 'hoofd', async (k, _, b) => { const id = String(k.nieuwId()); await k.maakMail(id, { ...mailVan(b), ts: Date.now(), gelezen: true, vlag: false }); return { id }; }],
  ['PUT', /^\/mail\/(\w+)$/, 'hoofd', async (k, id, b) => { const m = await k.mail(id); need(m, 'Deze mail bestaat niet meer'); need(eigen(m), 'Deze mail kun je niet meer aanpassen'); await k.zetMails([[id, { ...mailVan(b), ts: Date.now() }]]); return { ok: true }; }],
  ['PATCH', /^\/mail$/, 'hoofd', async (k, _, b) => {
    need(Array.isArray(b.ids) && b.ids.length > 0 && b.ids.length <= TEGELIJK, `Kies 1 tot ${TEGELIJK} mails tegelijk`); const l = await Promise.all([...new Set(b.ids.map(String))].map(id => k.mail(id))); need(l.every(Boolean), 'Deze mail bestaat niet meer');
    const o = {}; for (const f of ['gelezen', 'vlag']) if (b[f] !== undefined) o[f] = b[f] === true;
    if (b.map !== undefined) need(Object.hasOwn(NAAR, b.map) && l.every(m => NAAR[b.map].includes(m.map)), 'Deze mail kan niet naar die map'); need(b.map !== undefined || Object.keys(o).length, 'Er is niets te wijzigen');
    await k.zetMails(l.map(m => [m.id, { ...o, ...(b.map === 'terug' ? { map: m.was || 'archief', was: '' } : b.map === 'weg' ? { map: 'weg', was: m.map } : b.map === 'verzonden' ? { map: 'verzonden', ts: Date.now() } : b.map && { map: b.map }) }])); return { ok: true };
  }],
  // Voorgoed weg kan alleen vanuit de prullenbak, of als je een leeg concept sluit.
  ['POST', /^\/mail\/weg$/, 'hoofd', async (k, _, b) => {
    need(Array.isArray(b.ids) && b.ids.length > 0 && b.ids.length <= TEGELIJK, `Kies 1 tot ${TEGELIJK} mails tegelijk`); const l = (await Promise.all(b.ids.map(id => k.mail(String(id))))).filter(Boolean);
    need(l.every(m => m.map === 'weg' || (m.map === 'concept' && ![m.aan, m.cc, m.bcc, m.onderwerp, m.tekst.trim()].some(Boolean))), 'Verplaats de mail eerst naar de prullenbak'); if (l.length) await k.wegMails(l.map(m => m.id)); return { ok: true };
  }],
];
