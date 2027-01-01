// Een ronde maken voor alleen bepaalde soorten gras, hem geven en daarna maaien. node grasronde.cjs server url pc|tel
const { chromium, devices } = require('playwright'), V = process.env.UIT || require('os').tmpdir(), [, , modus, U, welk = 'pc'] = process.argv, tel = welk === 'tel', Z = (...a) => console.log(modus, welk, ...a), eis = (g, t) => { if (!g) throw Error('KAPOT ' + t); };
(async () => {
  const { samen, vlakkenUit, delenVan } = await import('../../shared/vorm.js'), b = await chromium.launch(), c = await b.newContext({ ...(tel ? { ...devices['iPhone 14'], defaultBrowserType: undefined } : { viewport: { width: 1400, height: 860 } }), serviceWorkers: 'block', reducedMotion: 'reduce', permissions: ['geolocation'], geolocation: { latitude: 52.0905, longitude: 5.1195, accuracy: 8 } });
  const p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', e => Z('FOUT', e.stack.slice(0, 400)));
  const foto = n => p.screenshot({ path: `${V}/gr-${welk}-${n}.png` }), post = async (pad, data) => (await c.request.post(U + 'api' + pad, { data })).json(), staat = async () => (await c.request.get(U + 'api/state')).json();
  try {
    await post('/register', { org: 'BOR', name: 'Sam', email: 'sam@test.nl', password: 'lang-genoeg-1' }); const project = (await post('/projects', { kind: 'gemeente', name: 'Utrecht', lat: 52.09, lng: 5.12, zoom: 16 })).id;
    const vak = (y, x) => ({ vorm: vlakkenUit({ type: 'Polygon', coordinates: [[[x, y], [x + .0008, y], [x + .0008, y + .0005], [x, y + .0005], [x, y]]] }) }), groot = samen([vak(52.0910, 5.1190), vak(52.0910, 5.1215), vak(52.0920, 5.1190)]), k = delenVan(groot).map(v => v.k), maai = { taak: 'maaien', dagen: 7, laatst: Date.now() - 9 * 864e5 };
    const wijk = (await post('/devices', { type: 'gras', name: 'Gras Wijk', lat: 52.0912, lng: 5.1194, project, config: { ...maai, vorm: groot, beheer: 'gazon', delen: { [k[1]]: { beheer: 'bloemrijk' } } } })).id;
    await post('/devices', { type: 'gras', name: 'Ruig', lat: 52.0895, lng: 5.1204, project, config: { ...maai, vorm: vak(52.0893, 5.1200).vorm, beheer: 'ruw' } }); await post('/devices', { type: 'gras', name: 'Kaal', lat: 52.0885, lng: 5.1204, project, config: { ...maai, vorm: vak(52.0883, 5.1200).vorm } });
    await p.goto(U + '#kaart'); await p.waitForSelector('#map'); await p.selectOption('#pick', String(project), { force: true }); await p.evaluate(() => { location.hash = 'rondes-nieuw'; }); await p.waitForSelector('#rwat, #side');
    if (await p.locator('#rwat').count()) await p.selectOption('#rwat', 's-gras'); await p.waitForSelector('.rsoorten'); const stops = () => p.locator('.stops li').count(); eis(await stops() === 3, 'alles ' + await stops()); eis(await p.locator('.rsoorten button').count() === 5, 'soorten');
    const knop = t => p.click(`.rsoorten button:has-text("${t}")`); await knop('Bloemrijk'); eis(await stops() === 1, 'alleen bloemrijk'); await knop('Ruw gras'); eis(await stops() === 2, 'twee soorten'); await foto('1kies'); await knop('Ruw gras');
    // uitzetten
    await p.waitForSelector('[data-act=ritgeef]', { timeout: 25000 }); await p.click('[data-act=ritgeef]'); await p.waitForSelector('[data-form=rit]'); await foto('2geef'); eis((await p.innerText('[data-form=rit]')).includes('Bloemrijk'), 'label'); await p.click('[data-form=rit] .btn'); await p.waitForTimeout(900);
    const r = (await staat()).ritten[0]; eis(r?.soorten?.join() === 'gras:bloemrijk' && r.stops.join() === String(wijk), JSON.stringify(r));
    // rijden: alleen het bloemrijke vak telt
    await p.click('.rk'); await p.waitForSelector('.ritblad'); eis((await p.innerText('.ritblad')).includes('Bloemrijk'), 'op de ronde'); await foto('3rit'); await p.click('[data-act=ritstart]'); await p.waitForSelector('.maaimeter'); await p.waitForTimeout(900); await foto('4maai'); const t = await p.innerText('#nonder'); eis(/vak 2, 0 van 1 klaar/i.test(t) && t.includes('Bloemrijk'), t);
    await p.click('[data-act=maan]'); await p.click('[data-act=mklaar]'); await p.waitForTimeout(150); await p.click('[data-act=mklaar]'); await p.waitForFunction(() => /1 van 1 klaar/i.test(document.querySelector('#nonder').innerText)); await p.waitForTimeout(500); await foto('5klaar');
    const d = (await staat()).devices.find(y => y.id === wijk); eis(d.beurt.vakken.find(v => v.k === k[1]).ts > Date.now() - 6e4 && d.beurt.vakken.find(v => v.k === k[0]).ts < Date.now() - 864e5, 'andere vakken blijven staan');
    await p.evaluate(() => { location.hash = 'rondes'; }); await p.waitForSelector('.rk'); await p.waitForTimeout(700); eis(/Alle stops gedaan/.test(await p.innerText('.rk')), await p.innerText('.rk'));
    Z('klaar'); await b.close(); process.exit(0);
  } catch (e) { Z('STOP', e.message.slice(0, 400)); await foto('stop'); await b.close(); process.exit(1); }
})();
