import { doeTaak } from './factuur.js';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { routes, Fail, hulpLog, stopHulp } from './api.js';
import { userOf } from './auth.js';
import { heeft } from '../shared/rechten.js';
import { GEENHULP, hulpMag, hulpTekst } from '../shared/hulp.js';
import { bus, checkOffline } from './ingest.js';
import { all, run } from './db.js';
import { BEWAAR_MELDING } from '../shared/extra.js';
import { syncAll } from './sources.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
const tileHost = process.env.TILE_URL ? new URL(process.env.TILE_URL.replace(/\{\w+\}/g, 'a')).origin : 'https://service.pdok.nl';
const HEADERS = {
  'content-security-policy': `default-src 'self'; img-src 'self' data: ${tileHost}; connect-src 'self' https://api.pdok.nl; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`,
  'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin',
};
const table = routes.map(([method, path, role, fn]) => ({ method, role, fn, re: path instanceof RegExp ? new RegExp('^\\/api' + path.source.slice(1)) : new RegExp('^' + path.replaceAll('.', '\\.').replace(':id', '(\\d{1,12})') + '$') }));

async function readBody(req, max = 64 * 1024) {
  let size = 0; const parts = [];
  for await (const c of req) { if ((size += c.length) > max) throw new Fail(413, 'Bericht is te groot'); parts.push(c); }
  if (!size) return {};
  // Een kruisverzoek vanaf een andere site kan geen JSON sturen zonder toestemming (CORS).
  if (!/^application\/json/i.test(req.headers['content-type'] ?? '')) throw new Fail(415, 'Stuur JSON met content-type application/json');
  let v; try { v = JSON.parse(Buffer.concat(parts)); } catch { throw new Fail(400, 'Dit is geen geldige JSON'); }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Fail(400, 'Stuur een JSON-object');
  return v;
}

function stream(req, res, user) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
  res.write('retry: 4000\n\n');
  const on = org => org === user.org && res.write('data: change\n\n');
  // Elke 25 s een teken van leven; meteen ook controleren of de sessie nog geldig is.
  const beat = setInterval(() => userOf(req) ? res.write(':\n\n') : res.end(), 25e3);
  bus.on('change', on);
  res.on('close', () => { bus.off('change', on); clearInterval(beat); });
}

async function serveFile(path, req, res) {
  let rel; try { rel = normalize(decodeURIComponent(path)); } catch { throw new Fail(400, 'Ongeldig pad'); }
  if (rel === sep || rel === sep + 'inloggen') rel = '/index.html';
  if (rel === sep + 'demo') rel = '/demo.html';
  const base = rel.startsWith('/shared/') ? root : join(root, 'public');
  if (rel.includes('..') || rel.includes('\0')) throw new Fail(404, 'Niet gevonden');
  const data = await readFile(join(base, rel)).catch(() => { throw new Fail(404, 'Niet gevonden'); });
  const zip = data.length > 1024 && extname(rel) !== '.woff2' && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
  const out = zip ? await promisify(gzip)(data) : data;
  res.writeHead(200, { 'content-type': MIME[extname(rel)] ?? 'application/octet-stream', vary: 'accept-encoding', ...(zip && { 'content-encoding': 'gzip' }),
    'cache-control': /^\/(fonts|vendor|data)\//.test(rel) ? 'public, max-age=86400' : 'no-cache' });
  res.end(out);
}

export const server = http.createServer(async (req, res) => {
  for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v);
  const json = (status, v) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)); };
  try {
    const url = new URL(req.url, 'http://x');
    if (!url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new Fail(405, 'Niet toegestaan');
      return await serveFile(url.pathname, req, res);
    }
    if (url.pathname === '/api/stream') {
      const user = userOf(req);
      if (!user) throw new Fail(401, 'Log eerst in');
      return stream(req, res, user);
    }
    const hits = table.filter(r => r.re.test(url.pathname)), r = hits.find(x => x.method === req.method);
    if (!r) throw new Fail(hits.length ? 405 : 404, hits.length ? 'Niet toegestaan' : 'Niet gevonden');
    let user = null;
    if (r.role) {
      user = userOf(req);
      if (!user) throw new Fail(401, 'Log eerst in');
      if (user.hulp) { // meekijken bij een klant: alleen wat daarvoor bedoeld is, en elke wijziging staat eerst in het logboek
        const pad = url.pathname.slice(4); if (req.method === 'DELETE' && pad === '/hulp') return json(200, stopHulp(user.org)); if (!hulpMag(req.method, pad, user.hulp.doen) || !heeft(user, r.role)) throw new Fail(403, GEENHULP); if (req.method !== 'GET') hulpLog(user, naam => hulpTekst(req.method, pad, naam), pad);
      }
      if (!heeft(user, r.role)) throw new Fail(403, 'Hiervoor heb je geen rechten');
      if (user.nieuw >= 2 && !['/api/state', '/api/password', '/api/logout'].includes(url.pathname)) throw new Fail(403, 'Kies eerst een eigen wachtwoord');
    }
    const body = req.method === 'GET' ? {} : await readBody(req, user && (url.pathname === '/api/problemen' || /^\/api\/devices(\/\d+)?$/.test(url.pathname)) ? 600e3 : user && /^\/api\/(devices\/\d+\/visit|klussen\/\d+\/klaar)$/.test(url.pathname) ? 1100e3 : user && /^\/api\/veegroutes(\/\d+(\/(stand|klaar))?)?$/.test(url.pathname) ? 2e6 : undefined); // een foto of een route met alle wegen mag groter zijn
    // Achter een eigen proxy staat het echte adres achteraan in x-forwarded-for.
    const ip = process.env.TRUST_PROXY === '1' ? (req.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim() : req.socket.remoteAddress;
    const out = await r.fn({ req, res, user, body, ip, id: r.re.exec(url.pathname)[1], query: url.searchParams, setCookie: c => res.setHeader('set-cookie', c) });
    if (!res.headersSent) json(200, out);
  } catch (e) {
    if (!(e instanceof Fail)) console.error(e);
    if (res.headersSent) return res.destroy();
    json(e.status ?? 500, { error: e instanceof Fail ? e.message : 'Er ging iets mis op de server' });
  }
});

if (process.env.DEMO) await (await import('./demo.js')).startDemo(process.env.DEMO === 'sim');
syncAll();
setInterval(syncAll, 5 * 60e3).unref();
setInterval(checkOffline, 60e3).unref();
const keepDays = Number(process.env.RETENTION_DAYS) || 400;
setInterval(() => run('DELETE FROM readings WHERE ts < ?', Date.now() - keepDays * 864e5), 6 * 3600e3).unref();

// Opgeloste meldingen en hun foto's gaan na een jaar weg.
const opruimen = () => { const oud = all("SELECT soort, id FROM zaken WHERE soort IN ('problemen','bewoners') AND status = 'klaar' AND json_extract(data, '$.klaar_ts') < ?", Date.now() - BEWAAR_MELDING); for (const x of oud) run("DELETE FROM zaken WHERE id = ? AND soort IN (?, 'fotos')", x.id, x.soort); };
opruimen(); setInterval(opruimen, 24 * 3600e3).unref();

// Elk uur: is er een factuur aan de beurt, en is er al betaald?
const facturen = () => doeTaak({ soort: 'nu' }).catch(e => console.warn('Facturen', e.message)); if (!process.env.DEMO) { setTimeout(facturen, 20e3).unref(); setInterval(facturen, 3600e3).unref(); }

const port = process.env.PORT ?? 3000;
server.listen(port, () => console.log(`MijnBOR draait op http://localhost:${server.address().port}/inloggen`));
