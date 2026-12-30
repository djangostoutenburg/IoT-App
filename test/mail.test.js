import test from 'node:test';
import assert from 'node:assert/strict';
import { adressen, mailVan } from '../shared/mail.js';
import { teamRoute } from '../shared/team.js';

test('adressen en controle van een mail', () => {
  assert.deepEqual(adressen('Kim <kim@test.nl>; info@test.nl, fout').map(a => [a.naam, a.email, a.goed]), [['Kim', 'kim@test.nl', true], ['', 'info@test.nl', true], ['', 'fout', false]]);
  const m = { map: 'uit', aan: 'kim@test.nl', onderwerp: 'Hallo\r\nBcc: x@y.nl', tekst: 'a' }; assert.equal(mailVan(m).onderwerp, 'Hallo Bcc: x@y.nl', 'geen extra kopregels');
  for (const o of [{ aan: '' }, { aan: 'fout' }, { cc: 'fout' }, { onderwerp: '' }, { map: 'verzonden' }, { tekst: 'x'.repeat(100001) }, { aan: Array(51).fill('a@b.nl').join() }]) assert.throws(() => mailVan({ ...m, ...o }), JSON.stringify(o).slice(0, 60)); assert.ok(mailVan({ map: 'concept', aan: 'half' }));
});
test('mappen: alleen het hoofdaccount, en alleen waar het kan', async () => {
  const D = new Map([['9', { map: 'in', tekst: 'x', gelezen: false }]]); let n = 10; const k = hoofd => ({ me: { hoofd, role: 'beheerder' }, nieuwId: () => n++, mails: async () => [...D].map(([id, m]) => ({ ...m, id })), mail: async id => D.has(id) ? { ...D.get(id), id } : null, maakMail: async (id, o) => { D.set(id, o); }, zetMails: async l => l.forEach(([id, o]) => D.set(id, { ...D.get(id), ...o })), wegMails: async l => l.forEach(id => D.delete(id)) });
  const doe = (m, p, b, h = true) => teamRoute(k(h), m, p, b); for (const [m, p] of [['GET', '/mail'], ['POST', '/mail'], ['PUT', '/mail/9'], ['PATCH', '/mail'], ['POST', '/mail/weg']]) await assert.rejects(doe(m, p, { ids: ['9'] }, false), /geen rechten/);
  const { uit: { id } } = await doe('POST', '/mail', { map: 'concept', aan: 'kim@' }); await assert.rejects(doe('PUT', '/mail/' + id, { map: 'uit', aan: 'kim@', onderwerp: 'a' })); assert.equal(D.get(id).map, 'concept');
  await doe('PUT', '/mail/' + id, { map: 'uit', aan: 'kim@test.nl', onderwerp: 'a', tekst: 'b' }); await assert.rejects(doe('PATCH', '/mail', { ids: [id], map: 'in' })); await doe('PATCH', '/mail', { ids: [id], map: 'verzonden' }); await assert.rejects(doe('PUT', '/mail/' + id, { map: 'concept' }), /niet meer aanpassen/); await assert.rejects(doe('PUT', '/mail/9', { map: 'concept' }));
  await assert.rejects(doe('POST', '/mail/weg', { ids: [id] }), /prullenbak/); await doe('PATCH', '/mail', { ids: [id], map: 'weg' }); await doe('PATCH', '/mail', { ids: [id], map: 'terug' }); assert.equal(D.get(id).map, 'verzonden'); await doe('PATCH', '/mail', { ids: [id], map: 'weg' }); await doe('POST', '/mail/weg', { ids: [id] }); assert.ok(!D.has(id));
  await doe('PATCH', '/mail', { ids: ['9'], gelezen: true, vlag: true, map: 'archief' }); assert.deepEqual(D.get('9'), { map: 'archief', tekst: 'x', gelezen: true, vlag: true }); await assert.rejects(doe('PATCH', '/mail', { ids: ['9'] })); await assert.rejects(doe('PATCH', '/mail', { ids: ['9', '77'], vlag: false }));
});
