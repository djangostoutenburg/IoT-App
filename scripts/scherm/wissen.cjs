// De knop naar je eigen plek, en assets en losse vakken verwijderen met een getekend gebied. node wissen.cjs server url pc|tel
const { chromium, devices } = require('playwright'), V = process.env.UIT || require('os').tmpdir(), [, , modus, U, welk = 'pc'] = process.argv, tel = welk === 'tel', Z = (...a) => console.log(modus, welk, ...a), eis = (g, t) => { if (!g) throw Error('KAPOT ' + t); };
(async () => {
  const { samen, vlakkenUit } = await import('../../shared/vorm.js'), b = await chromium.launch(), opt = { ...(tel ? { ...devices['iPhone 14'], defaultBrowserType: undefined } : { viewport: { width: 1400, height: 860 } }), serviceWorkers: 'block', reducedMotion: 'reduce', permissions: ['geolocation'], geolocation: { latitude: 52.0952, longitude: 5.1305, accuracy: 12 } };
  const c = await b.newContext(opt), p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', e => Z('FOUT', e.stack.slice(0, 400)));
  const foto = n => p.screenshot({ path: `${V}/wi-${welk}-${n}.png` }), post = async (pad, data) => (await c.request.post(U + 'api' + pad, { data })).json(), lijst = async () => (await (await c.request.get(U + 'api/state')).json()).devices;
  try {
    await post('/register', { org: 'BOR', name: 'Sam', email: 'sam@test.nl', password: 'lang-genoeg-1' }); const project = (await post('/projects', { kind: 'gemeente', name: 'Utrecht', lat: 52.09, lng: 5.12, zoom: 16 })).id;
    const vak = (y, x) => ({ vorm: vlakkenUit({ type: 'Polygon', coordinates: [[[x, y], [x + .0008, y], [x + .0008, y + .0005], [x, y + .0005], [x, y]]] }) });
    for (let i = 0; i < 6; i++) await post('/devices', { type: i % 3 ? 'tree' : 'bin', name: 'Asset ' + i, lat: 52.0904 + (i % 2) * .0004, lng: 5.1190 + i * .0002, project, config: i % 3 ? { taak: 'water', dagen: 7 } : {} });
    await post('/devices', { type: 'bin', name: 'Blijft', lat: 52.0880, lng: 5.1230, project, config: {} }); const veld = await post('/devices', { type: 'gras', name: 'Grasveld 1', lat: 52.09125, lng: 5.1194, project, config: { taak: 'maaien', dagen: 7, vorm: samen([vak(52.0910, 5.1190), vak(52.0910, 5.1215)]) } }); eis(veld.id, JSON.stringify(veld));
    await p.goto(U + '#kaart'); await p.waitForSelector('#map'); await p.selectOption('#pick', String(project), { force: true }); await p.waitForTimeout(900);
    // eigen plek
    const mij = p.locator('.mapbtn[title="Naar mijn locatie"]'); await mij.click(); await p.waitForSelector('.nik'); await p.waitForTimeout(900); const n = await p.locator('.nik').boundingBox(), w = p.viewportSize(); eis(n.x > w.width * .25 && n.x < w.width * .75 && n.y > w.height * .2 && n.y < w.height * .8, 'niet in beeld ' + JSON.stringify(n)); await foto('1plek'); await mij.click(); await p.waitForTimeout(500);
    // tekenen: alles behalve "Blijft" en het tweede vak
    await p.click('[data-knop=wis]'); await p.waitForSelector('.wissen:not([hidden])'); await p.evaluate(() => document.querySelector('.leaflet-container').focus()); await p.waitForTimeout(400);
    const punten = await p.evaluate(() => { const m = document.querySelector('#map'), r = m.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }), doos = await p.locator('.wissen').boundingBox(); Z('venster', JSON.stringify(doos));
    // Welke pixel hoort bij welke plek? De twee vakken van het gras staan als vlak op de kaart.
    const P = tel ? [[.02, .13], [.5, .13], [.5, .5], [.02, .5]] : [[.32, .15], [.49, .15], [.49, .6], [.32, .6]]; for (const [u, v] of P) { await p.mouse.click(punten.x + punten.w * u, punten.y + punten.h * v); await p.waitForTimeout(330); } eis((await p.innerText('.wissen')).includes('4 hoeken'), 'hoeken'); await foto('2teken'); await p.click('[data-w=klaar]'); await p.waitForTimeout(300); await foto('3keuze'); Z('keuze', (await p.innerText('.wissen')).replace(/\n+/g, ' | '));
    // een soort uitzetten en weer aan, dan verwijderen
    const eerst = await p.innerText('.wissen p'); await p.locator('.wissen [data-soort]').first().click(); eis(await p.innerText('.wissen p') !== eerst, 'soort uit'); await p.locator('.wissen [data-soort]').first().click(); eis(await p.innerText('.wissen p') === eerst, 'soort aan');
    const voor = await lijst(); await p.click('[data-w=zeker]'); await foto('4zeker'); eis((await lijst()).length === voor.length, 'te vroeg weg'); await p.click('[data-w=nee]'); await p.click('[data-w=zeker]'); await p.click('[data-w=doen]'); await p.waitForFunction(() => /verwijderd$/.test(document.querySelector('#toast').textContent)); await p.waitForTimeout(500); await foto('5weg');
    const na = await lijst(), gras = na.find(d => d.id === veld.id); Z('over', na.map(d => d.name).join(', ')); eis(na.some(d => d.name === 'Blijft') && na.length < voor.length, 'aantal'); eis(gras?.config.vorm.split('!').length === 1, 'los vak weg'); eis(await p.locator('.wissen').isHidden(), 'venster dicht');
    Z('klaar'); await b.close(); process.exit(0);
  } catch (e) { Z('STOP', e.message.slice(0, 400)); await foto('stop'); await b.close(); process.exit(1); }
})();
