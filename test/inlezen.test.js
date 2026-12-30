// Leest echte bestanden in alle soorten en kijkt of er de goede assets uitkomen. De bestanden zijn gemaakt met Excel-, GIS- en CAD-software en bevatten alleen proefgegevens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { leesBestanden, wkt } from '../shared/bestand.js';
import * as I from '../shared/inlees.js';

const lees = async (...n) => { const r = await leesBestanden(n.map(naam => ({ naam, data: new Uint8Array(readFileSync(new URL('./bestanden/' + naam, import.meta.url))) }))); return { ...r, l: r.lagen.flatMap(I.bereid) }; };
const tekst = (naam, s) => leesBestanden([{ naam, data: new TextEncoder().encode(s) }]).then(r => ({ ...r, l: r.lagen.flatMap(I.bereid) }));
const uit = (l, o) => l.flatMap(y => I.assets(y, Object.fromEntries(I.groepen(y).map(g => [g.sleutel, g.type])), o));

test('lijsten: Excel, oud Excel en LibreOffice geven hetzelfde', async () => {
  for (const f of ['lijst.xlsx', 'lijst.ods', 'oud.xls']) {
    const { l } = await lees(f), a = uit(l); assert.deepEqual(a.slice(0, 3).map(b => [b.type, b.name, b.config.merk, b.config.jaar, b.config.staat]), [['tree', 'Boom 1001', 'Quercus robur', 1985, 'goed'], ['tree', 'Boom 1002', "Tilia cordata 'Greenspire'", 1999, 'matig'], ['tree', 'Boom 1003', 'Gewone es', 2010, 'slecht']], f);
    assert.ok(Math.abs(a[0].lat - 52.09104) < 1e-4 && Math.abs(a[0].lng - 5.10997) < 1e-4, f); assert.equal(new Date(a[0].config.laatst).toISOString().slice(0, 10), '2025-03-14', f);
  }
  const a = uit((await lees('lijst.xlsx')).l).slice(3); assert.deepEqual(a.map(b => [b.type, b.vraag]), [['bank', 'Domplein 9, Utrecht'], ['picknick', 'Domplein 9, Utrecht'], ['bloembak', 'Oudegracht 100, Utrecht']]); assert.equal(a[0].config.notitie, 'latje los');
  const c = uit((await lees('bakken.csv')).l); assert.deepEqual(c.map(b => [b.type, b.config.nummer, b.lat]), [['bin', 'B1', 52.0907], ['hond', 'B2', 52.091]]); assert.equal(c[1].config.dagen, 7);
});
test('kaarten en tekeningen houden hun plek en vorm', async () => {
  const g = uit((await lees('groen.gpkg')).l); assert.equal(g.length, 705); assert.ok(g.every(a => a.type === 'haag' && a.config.vorm && a.lat > 52 && a.lat < 52.1)); assert.equal(g[700].config.notitie.length, 490, 'een lang veld over meer bladzijden');
  const s = uit((await lees('shape.zip')).l); assert.deepEqual(s.map(a => a.type), ['speeltoestel', 'speeltoestel', 'gras']); assert.ok(s[2].config.vorm.includes(' '), 'met een gat erin');
  const d = await lees('tek.dxf'), t = uit(d.l); assert.deepEqual(t.map(a => a.type).sort(), ['gras', 'haag', 'licht', 'licht', 'licht']); assert.equal(t.find(a => a.type === 'licht').config.nummer, 'LM0');
  assert.deepEqual(uit((await lees('bgt.gml')).l).map(a => a.type), ['licht', 'bin']); const k = uit((await lees('punten.kml')).l)[0]; assert.deepEqual([k.type, k.name, k.config.jaar, k.lat], ['bin', 'Hoek park', 2018, 52.09]); assert.equal(uit((await lees('rek.geojson')).l)[0].type, 'fiets');
});
test('documenten en foto’s', async () => {
  const p = uit((await lees('inspectie.pdf')).l); assert.equal(p.length, 80); assert.ok(p.every(a => a.type === 'speeltoestel' && a.lat && a.config.staat)); assert.equal(p[79].config.nummer, 'T79'); assert.equal(p[0].config.merk, 'Klimtoestel met lange naam');
  const w = uit((await lees('bon.docx')).l); assert.deepEqual(w.map(a => [a.type, a.vraag]), [['licht', 'Domplein 9, Utrecht'], ['put', 'Domplein 10, Utrecht'], ['bin', 'Oudegracht 12, Utrecht'], ['bank', 'Dorpsstraat 4, 3512AB Utrecht']]);
  const f = await lees('foto.jpg', 'zonder.jpg'); assert.equal(f.meldingen.length, 1); assert.ok(Math.abs(f.l[0].rijen[0].g.coordinates[1] - 52.0908) < 1e-3);
});
test('wat de app niet kan lezen, zegt hij duidelijk', async () => {
  for (const [n, w] of [['tekening.dwg', /DXF/], ['oud.doc', /docx/], ['kaart.qgz', /GeoPackage/], ['los.prj', /shapefile/]]) { const r = await tekst(n, 'iets'); assert.equal(r.l.length, 0, n); assert.match(r.meldingen[0].tekst, w); }
  const z = await leesBestanden([{ naam: 'kapot.zip', data: Uint8Array.of(80, 75, 3, 4, 1, 2, 3) }, { naam: 'kapot.pdf', data: new TextEncoder().encode('%PDF-1.4 niets') }, { naam: 'leeg.csv', data: new Uint8Array() }]); assert.equal(z.lagen.length, 0); assert.equal(z.meldingen.length, 3); assert.ok(z.meldingen.every(m => m.tekst && !m.fout));
});
test('kolommen, plekken en waarden herkennen', async () => {
  const a = uit((await tekst('x.csv', 'Bomenlijst;;\n;;\nID;Omschrijving object;RD-X;RD-Y;Freq. per jaar\n7;Quercus robur;155.000,00;463.000,00;2\n').then(r => r)).l); assert.equal(a[0].type, 'tree'); assert.ok(Math.abs(a[0].lat - 52.15517) < 1e-4);
  const p = I.plekVan(121000, 487000), nd = x => x.map(y => Math.round(y * 100) / 100); assert.deepEqual(nd(p), [4.89, 52.37]); assert.deepEqual(nd(I.plekVan(487000, 121000)), [4.89, 52.37], 'omgedraaid'); assert.deepEqual(nd(I.plekVan(121000000, 487000000)), [4.89, 52.37], 'millimeters'); assert.deepEqual(I.plekVan(52.1, 5.2), [5.2, 52.1]); assert.equal(I.plekVan(48.8, 2.3), null, 'Parijs'); assert.equal(I.plekVan(0, 0), null);
  assert.deepEqual(I.plekUit('52.1, 5.2').coordinates, [5.2, 52.1]); assert.deepEqual(I.plekUit('52,1; 5,2').coordinates, [5.2, 52.1]); assert.ok(I.plekUit('POINT (155000 463000)')); assert.equal(I.plekUit('Dorpsstraat 4'), null); assert.equal(wkt('MULTIPOLYGON (((0 0, 1 0, 1 1, 0 0)))').type, 'MultiPolygon');
  for (const [s, t] of [['Prullenbak', 'bin'], ['afvalbak rond', 'bin'], ['Hondentoilet', 'hond'], ['Ondergrondse container glas', 'container'], ['Tilia cordata', 'tree'], ['Zomereik', 'tree'], ['Haagbeuk', 'tree'], ['Beukenhaag', 'haag'], ['Boombank', 'bank'], ['Fietsenrek', 'fiets'], ['Bushalte', 'abri'], ['VRI', 'verkeerslicht'], ['Straatnaambord', 'verkeersbord'], ['Laadpaal', 'laadpaal'], ['Anti-parkeerpaal', 'paal'], ['Kolk', 'put'], ['Brandkraan', 'brandkraan'], ['Gazon', 'gras'], ['Heesters', 'plantvak'], ['Duikelrek', 'speeltoestel'], ['Wadi', 'vijver'], ['iets vreemds', null]]) assert.equal(I.soortVan(s), t, s);
  assert.equal(I.dagenUit('2x per week'), 4); assert.equal(I.dagenUit('1x per 4 weken'), 28); assert.equal(I.dagenUit('2', 'beurten per jaar'), 182); assert.equal(I.dagenUit('soms'), null); assert.equal(I.staatVan('2'), 'goed'); assert.equal(I.staatVan('Onvoldoende'), 'slecht'); assert.equal(I.jaarVan('01-03-2014'), 2014); assert.equal(I.datumVan('14-3-2025') , Date.UTC(2025, 2, 14, 11)); assert.equal(I.datumVan('1-1-2999'), null, 'toekomst');
});
test('adressen: alleen als straat en plaats kloppen', () => {
  const d = (weergavenaam, type = 'adres', gemeentenaam = '') => ({ type, weergavenaam, gemeentenaam, centroide_ll: 'POINT(5.1 52.1)' }); assert.ok(I.adresKlopt('Domplein 9, Utrecht', d('Domplein 9, 3512JC Utrecht'))); assert.equal(I.adresKlopt('Domplein 9, Utrecht', d('Domstraat 9, 3512JC Utrecht')), null); assert.equal(I.adresKlopt('Kerkstraat 1, Almere', d('Kerkstraat 1, 1017GA Amsterdam')), null); assert.ok(I.adresKlopt('Dorpsstraat 1, Utrecht', d('Dorpsstraat 1, 3451BH Vleuten', 'adres', 'Utrecht'))); assert.equal(I.adresKlopt('Domplein 9, Utrecht', d('Domplein, Utrecht', 'weg')).grof, true);
  assert.equal(I.adresUit('Bank kapot op Dorpsstraat 4, 3512 AB Utrecht'), 'Dorpsstraat 4, 3512AB Utrecht'); assert.equal(I.adresUit('Parkbank Lindelaan 12a in Almere Haven'), 'Lindelaan 12a, Almere Haven'); assert.equal(I.adresUit('Graag nalopen'), null);
});
test('niets komt dubbel, ook niet bij een tweede keer', async () => {
  const { l } = await lees('lijst.xlsx'), een = uit(l); een.forEach(a => { if (a.vraag) Object.assign(a, { lat: 52.09, lng: 5.12, bron: 'adres' }); }); assert.equal(I.dubbel(een, []).size, 0); const er = I.namen(I.spreid(een.map(a => ({ ...a }))), []); assert.equal(I.dubbel(een, er).size, 6);
  const twee = [{ type: 'bank', name: 'Bank Domplein 9', lat: 52, lng: 5, bron: 'adres', config: {} }, { type: 'bank', name: 'Bank Domplein 9', lat: 52, lng: 5, bron: 'adres', config: {} }]; assert.equal(I.dubbel(twee, []).size, 0); assert.equal(I.dubbel(twee, [twee[0]]).size, 1); const w = I.spreid(twee.map(a => ({ ...a }))); assert.notEqual(w[0].lat, w[1].lat);
});
test('opslaan: alleen eigen project, alles of niets, en terug te draaien', async () => {
  const { hulpMag } = await import('../shared/hulp.js'); assert.equal(hulpMag('POST', '/devices/lijst', true), true); assert.equal(hulpMag('POST', '/devices/lijst', false), false); assert.equal(hulpMag('POST', '/devices/terug', true), false);
  process.env.DB_PATH = ':memory:'; process.env.PORT = '0'; process.env.OPEN_REGISTRATION = '1'; const { server } = await import('../server/index.js'); if (!server.listening) await new Promise(r => server.once('listening', r)); const U = `http://127.0.0.1:${server.address().port}/api`;
  const maak = async n => { const r = await fetch(U + '/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ org: n, name: n, email: `${n}@test.nl`, password: 'lang-genoeg-1' }) }), cookie = r.headers.get('set-cookie').split(';')[0]; return async (m, p, o) => { const a = await fetch(U + p, { method: m, headers: { 'content-type': 'application/json', cookie }, body: o && JSON.stringify(o) }); return { s: a.status, d: await a.json() }; }; };
  const a = await maak('een'), b = await maak('twee'), P = async k => (await k('GET', '/state')).d.projects[0]?.id ?? (await k('POST', '/projects', { kind: 'project', name: 'P', lat: 52, lng: 5 })).d.id, pa = await P(a), pb = await P(b), l = [{ type: 'bank', name: 'B1', lat: 52, lng: 5, config: { nummer: 'x' } }, { type: 'gras', name: 'G1', lat: 52, lng: 5 }], eigen = async k => (await k('GET', '/state')).d.devices.filter(d => !d.config.public);
  assert.equal((await b('POST', '/devices/lijst', { project: pa, lijst: l })).s, 404); assert.notEqual((await a('POST', '/devices/lijst', { project: pa, lijst: [...l, { type: 'bank', name: 'fout', lat: 999, lng: 5 }] })).s, 200); assert.notEqual((await a('POST', '/devices/lijst', { project: pa, lijst: Array(101).fill(l[0]) })).s, 200); assert.equal((await eigen(a)).length, 0, 'niets half');
  const { d: { ids } } = await a('POST', '/devices/lijst', { project: pa, lijst: l }); assert.equal(ids.length, 2); assert.equal((await b('POST', '/devices/terug', { ids })).s, 404); assert.equal((await eigen(a)).length, 2); assert.equal((await a('POST', '/devices/terug', { ids })).s, 200); assert.equal((await eigen(a)).length, 0); assert.ok(pb); server.close(); server.closeAllConnections?.();
});
