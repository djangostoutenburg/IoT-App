import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { get, run } from './db.js';
import { HOOFD, rechtenVan } from '../shared/rechten.js';

const kdf = promisify(scrypt);
export const sha = s => createHash('sha256').update(s).digest('hex');
export const newToken = prefix => prefix + randomBytes(24).toString('base64url');

export async function hashPassword(pw) {
  const salt = randomBytes(16);
  return salt.toString('hex') + ':' + (await kdf(pw, salt, 32)).toString('hex');
}
export async function checkPassword(pw, stored) {
  // Ook bij een onbekend account rekenen, zodat de antwoordtijd niets verraadt.
  const [salt, hash] = (stored ?? '00'.repeat(16) + ':' + '00'.repeat(32)).split(':');
  const ok = timingSafeEqual(await kdf(pw, Buffer.from(salt, 'hex'), 32), Buffer.from(hash, 'hex'));
  return ok && !!stored;
}

/** Is dit het hoofdaccount? HOOFD is de sha256 van een ander e-mailadres. */
export const hoofdMail = mail => sha(String(mail).trim().toLowerCase()) === (process.env.HOOFD || HOOFD);

const WEEK = 7 * 864e5;
export function startSession(userId) {
  const token = newToken('');
  run('DELETE FROM sessions WHERE expires < ?', Date.now());
  run('INSERT INTO sessions VALUES(?,?,?)', sha(token), userId, Date.now() + WEEK);
  return cookie(token, WEEK / 1000);
}
export const cookie = (v, age) =>
  `sid=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${process.env.COOKIE_SECURE === '1' ? '; Secure' : ''}`;
export const sidOf = req => /(?:^|;\s*)sid=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
export function userOf(req) {
  const sid = sidOf(req);
  const u = sid && get(`SELECT u.id, u.org, u.email, u.name, u.role, u.nieuw, o.rollen, o.abo FROM sessions s JOIN users u ON u.id = s.user JOIN orgs o ON o.id = u.org
    WHERE s.hash = ? AND s.expires > ? AND u.uit = 0 AND o.dicht = 0`, sha(sid), Date.now());
  if (!u) return null;
  const { rollen, abo, ...rest } = u, { tot = 0, zonder = [] } = JSON.parse(abo ?? '{}'); return { ...rest, tot, zonder, rechten: rechtenVan(u.role, JSON.parse(rollen ?? '{}')), hoofd: hoofdMail(u.email) };
}

// Eenvoudige teller per sleutel in het geheugen; genoeg voor één serverproces.
const hits = new Map();
setInterval(() => { const n = Date.now(); for (const [k, h] of hits) if (h.until < n) hits.delete(k); }, 60e3).unref();
export function limited(key, max, ms) {
  const n = Date.now(), h = hits.get(key);
  if (!h || h.until < n) { hits.set(key, { n: 1, until: n + ms }); return false; }
  return ++h.n > max;
}
