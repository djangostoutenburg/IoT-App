// Tekent de stad van het inlogscherm en de film (scripts/tekening.py) en zet haar als kant-en-klare plaatjes in public/.
// Draaien: node scripts/platen.cjs   (nodig: python3 en playwright)
const { chromium } = require('playwright'), { execFileSync } = require('node:child_process'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
(async () => {
  const map = fs.mkdtempSync(path.join(os.tmpdir(), 'bor-')), uit = path.join(__dirname, '../public');
  execFileSync('python3', [path.join(__dirname, 'tekening.py'), map]); fs.copyFileSync(path.join(map, 'film-delen.js'), path.join(uit, 'film-delen.js'));
  const b = await chromium.launch(), p = await b.newPage();
  const plaat = async (svg, naam, breed, hoog, schaal, stukken, q) => {
    const uri = 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(map, svg)).toString('base64');
    const l = await p.evaluate(async ([uri, breed, hoog, s, stukken, q]) => { const i = new Image(); i.src = uri; await i.decode(); return stukken.map(([x, w]) => { const c = document.createElement('canvas'); c.width = Math.ceil(w * s); c.height = Math.ceil(hoog * s); c.getContext('2d').drawImage(i, -x * s, 0, breed * s, hoog * s); return c.toDataURL('image/webp', q).split(',')[1]; }); }, [uri, breed, hoog, schaal, stukken, q]);
    l.forEach((d, i) => { const f = naam.replace('#', i); fs.writeFileSync(path.join(uit, f), Buffer.from(d, 'base64')); console.log(f, Math.round(d.length * .75 / 1024) + ' KB'); });
  };
  const vel = fs.readFileSync(path.join(map, 'film-delen.svg'), 'utf8').match(/height="(\d+(?:\.\d+)?)"/)[1];
  await plaat('film.svg', 'film-#.webp', 3420, 1200, 2, [0, 1, 2, 3, 4, 5].map(i => [i * 570, i < 5 ? 572 : 570]), .82); // 2 eenheden overlap, tegen naden
  await plaat('film-delen.svg', 'film-delen.webp', 1000, +vel, 2, [[0, 1000]], .9);
  await plaat('poster.svg', 'poster.webp', 1920, 1200, 1.5, [[0, 1920]], .85);
  await b.close(); fs.rmSync(map, { recursive: true });
})();
