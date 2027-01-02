// Midden in een ronde sluit de telefoon de app: gaat de rit vanzelf verder, en blijft het geheugen laag? node hervat.cjs server url pc|tel
const { chromium, devices } = require('playwright'), V = process.env.UIT || require('os').tmpdir(), [, , modus, U, welk = 'tel'] = process.argv, tel = welk === 'tel', Z = (...a) => console.log(modus, welk, ...a), eis = (g, t) => { if (!g) throw Error('KAPOT ' + t); };
(async () => {
  const b = await chromium.launch(), c = await b.newContext({ ...(tel ? { ...devices['iPhone 14'], defaultBrowserType: undefined } : { viewport: { width: 1400, height: 860 } }), serviceWorkers: 'block', permissions: ['geolocation'], geolocation: { latitude: 52.0905, longitude: 5.1205, accuracy: 4 } }); let p = await c.newPage(); const post = async (pad, data) => (await c.request.post(U + 'api' + pad, { data })).json(), open = async q => { q.setDefaultTimeout(15000); q.on('pageerror', e => Z('FOUT', e.stack.slice(0, 400))); return q; }, rijdt = q => q.waitForFunction(() => document.querySelector('#view')?.dataset.fase === 'rijden');
  await open(p);
  try {
    await post('/register', { org: 'BOR', name: 'Sam', email: 'sam@test.nl', password: 'lang-genoeg-1' }); const project = (await post('/projects', { kind: 'gemeente', name: 'Utrecht', lat: 52.0907, lng: 5.1214 })).id, ids = []; for (let i = 0; i < 3; i++) ids.push((await post('/devices', { type: 'bin', name: 'Bak ' + (i + 1), lat: 52.0945 + i * .003, lng: 5.1215 + i * .002, project, config: {} })).id);
    const rit = (await post('/ritten', { naam: 'Ronde', stops: ids, dag: new Date().toLocaleDateString('sv'), voor: null })); eis(rit, 'ronde');
    await p.goto(U + '#rondes'); await p.waitForSelector('#view > *', { state: 'attached' }); await p.evaluate(i => { const k = document.createElement('button'); k.dataset.act = 'navigeer'; k.dataset.id = i; document.body.append(k); k.click(); k.remove(); }, ids[0]); await p.click('[data-act=nstart]'); await rijdt(p); await p.waitForTimeout(3500);
    eis(await p.evaluate(() => JSON.parse(localStorage.getItem('bor-onderweg'))?.rijdt), 'de rit wordt onthouden');
    const mb = await p.evaluate(() => [...document.querySelectorAll('canvas')].reduce((s, e) => s + e.width * e.height * 4, 0) / 1048576); eis(mb < (tel ? 170 : 260), 'geheugen van de kaart: ' + Math.round(mb) + ' MB'); await p.screenshot({ path: `${V}/hv-${welk}.png` });
    // Een hele ronde, met al een stop gedaan
    await p.evaluate(([a, h]) => { const v = JSON.parse(localStorage.getItem('bor-onderweg')); window.stopHier = true; const s = JSON.stringify({ ...v, rit: a, af: [[a[0], 'leeg']], hash: '#navigeer-' + a[1], t: Date.now() }); history.replaceState(null, '', '#navigeer-' + a[1]); Storage.prototype.setItem = () => {}; Storage.prototype.removeItem = () => {}; const f = document.createElement('iframe'); document.body.append(f); f.contentWindow.localStorage.setItem('bor-onderweg', s); }, [ids]);
    await p.reload(); await rijdt(p); await p.click('[data-act=ninfo]').catch(() => {}); eis(/Stop 2 van 3/.test(await p.textContent('#nonder')), 'na opnieuw laden verder bij stop 2: ' + (await p.textContent('#nonder')).slice(0, 120)); await p.waitForTimeout(3300);
    // Helemaal opnieuw geopend, zonder adres van de rit
    await p.close(); p = await open(await c.newPage()); await p.goto(U); await rijdt(p); eis(/^#navigeer-/.test(await p.evaluate(() => location.hash)), 'na opnieuw openen verder');
    // Geen verversing als het internet terugkomt
    await p.evaluate(() => { window.zelfde = 1; }); await c.setOffline(true); await p.waitForTimeout(300); await c.setOffline(false); await p.waitForTimeout(700); eis(await p.evaluate(() => window.zelfde === 1), 'niet ververst');
    // Zelf gesloten: dan blijft hij dicht
    await p.locator('#nsluit:visible, #nonder [data-act=nstop]:visible').first().click(); await p.waitForFunction(() => !/navigeer/.test(location.hash)); await p.waitForTimeout(3300); await p.close(); p = await open(await c.newPage()); await p.goto(U); await p.waitForTimeout(1500); eis(!/navigeer/.test(await p.evaluate(() => location.hash)), 'zelf gesloten blijft dicht');
    Z('klaar', Math.round(mb) + ' MB'); await b.close(); process.exit(0);
  } catch (e) { Z('STOP', e.message.slice(0, 500), p.url()); await p.screenshot({ path: `${V}/hv-${welk}-stop.png` }).catch(() => {}); await b.close(); process.exit(1); }
})();
