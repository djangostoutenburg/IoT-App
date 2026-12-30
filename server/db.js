import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

// De app heette eerst Peilpunt; een bestaande database blijft gewoon in gebruik.
const path = process.env.DB_PATH || (existsSync('data/peilpunt.db') ? 'data/peilpunt.db' : 'data/bor-iot.db');
if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
const db = new DatabaseSync(path);
db.exec(`
PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS orgs(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, plan TEXT NOT NULL DEFAULT 'proef', webhook_url TEXT,
  token_hash TEXT UNIQUE, lat REAL NOT NULL DEFAULT 52.0907, lng REAL NOT NULL DEFAULT 5.1214,
  demo INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, org INTEGER NOT NULL REFERENCES orgs ON DELETE CASCADE, email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL, pass TEXT NOT NULL, role TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(
  hash TEXT PRIMARY KEY, user INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS devices(
  id INTEGER PRIMARY KEY, org INTEGER NOT NULL REFERENCES orgs ON DELETE CASCADE, type TEXT NOT NULL, name TEXT NOT NULL,
  lat REAL NOT NULL, lng REAL NOT NULL, key_hash TEXT UNIQUE, dev_eui TEXT, config TEXT NOT NULL DEFAULT '{}',
  last TEXT NOT NULL DEFAULT '{}', last_seen INTEGER, eta INTEGER, created INTEGER NOT NULL, UNIQUE(org, dev_eui));
CREATE TABLE IF NOT EXISTS readings(
  device INTEGER NOT NULL REFERENCES devices ON DELETE CASCADE, metric TEXT NOT NULL, ts INTEGER NOT NULL, value REAL NOT NULL,
  PRIMARY KEY(device, metric, ts)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rules(
  id INTEGER PRIMARY KEY, org INTEGER NOT NULL REFERENCES orgs ON DELETE CASCADE, type TEXT NOT NULL, metric TEXT NOT NULL,
  op TEXT NOT NULL, value REAL NOT NULL, severity TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS alerts(
  id INTEGER PRIMARY KEY, org INTEGER NOT NULL REFERENCES orgs ON DELETE CASCADE, device INTEGER NOT NULL REFERENCES devices ON DELETE CASCADE,
  metric TEXT NOT NULL, severity TEXT NOT NULL, value REAL, opened INTEGER NOT NULL, closed INTEGER, ack_by TEXT, ack_at INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS alerts_open ON alerts(device, metric) WHERE closed IS NULL;
CREATE INDEX IF NOT EXISTS alerts_org ON alerts(org, opened);
CREATE TABLE IF NOT EXISTS commands(
  id INTEGER PRIMARY KEY, device INTEGER NOT NULL REFERENCES devices ON DELETE CASCADE, liters REAL NOT NULL,
  by TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', created INTEGER NOT NULL, done INTEGER);
CREATE INDEX IF NOT EXISTS commands_device ON commands(device, status);
CREATE TABLE IF NOT EXISTS visits(
  id INTEGER PRIMARY KEY, device INTEGER NOT NULL REFERENCES devices ON DELETE CASCADE, by TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS visits_device ON visits(device, ts);
CREATE TABLE IF NOT EXISTS projects(
  id INTEGER PRIMARY KEY, org INTEGER NOT NULL REFERENCES orgs ON DELETE CASCADE, kind TEXT NOT NULL, name TEXT NOT NULL,
  lat REAL NOT NULL, lng REAL NOT NULL, public_on INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS zaken(
  soort TEXT NOT NULL, id TEXT NOT NULL, org INTEGER NOT NULL REFERENCES orgs ON DELETE CASCADE, ts INTEGER NOT NULL, status TEXT, data TEXT NOT NULL, PRIMARY KEY(soort, id));
CREATE INDEX IF NOT EXISTS zaken_org ON zaken(org, soort, status);
CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY, uid TEXT NOT NULL, status TEXT NOT NULL, laatst INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS momenten(ts INTEGER PRIMARY KEY, uid TEXT NOT NULL DEFAULT '', ticket TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS hulpvraag(uid TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS hulp(org INTEGER PRIMARY KEY REFERENCES orgs ON DELETE CASCADE, uid TEXT NOT NULL, naam TEXT NOT NULL, ticket TEXT NOT NULL, doen INTEGER NOT NULL, tot INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS offertes(id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS facturen(id TEXT PRIMARY KEY, org INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS bestellingen(id TEXT PRIMARY KEY, org INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS instel(id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS mail(id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS interesse(id TEXT PRIMARY KEY, ts INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS project_skip(project INTEGER NOT NULL REFERENCES projects ON DELETE CASCADE, source TEXT NOT NULL, PRIMARY KEY(project, source)) WITHOUT ROWID;
`);
// Kolommen die later zijn toegevoegd, ook voor bestaande databases.
const add = (table, col, def) => db.prepare(`SELECT 1 FROM pragma_table_info('${table}') WHERE name = ?`).get(col) || db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
add('orgs', 'public_on', 'INTEGER NOT NULL DEFAULT 0');
add('orgs', 'sensor', 'TEXT');
add('orgs', 'stijl', 'TEXT'); add('orgs', 'rollen', 'TEXT'); add('orgs', 'abo', 'TEXT'); add('orgs', 'dicht', 'INTEGER NOT NULL DEFAULT 0'); add('users', 'uit', 'INTEGER NOT NULL DEFAULT 0');
add('users', 'nieuw', 'INTEGER NOT NULL DEFAULT 0'); // 2: eerst een eigen wachtwoord, dan de uitleg. 1: nog de uitleg. 3: alleen een nieuw wachtwoord
add('users', 'gezien', 'INTEGER'); // wanneer iemand de app het laatst opende
add('devices', 'gezet', 'INTEGER');
add('visits', 'vol', 'INTEGER'); add('visits', 'kijk', 'INTEGER'); add('visits', 'vak', 'TEXT'); add('visits', 'heel', 'INTEGER'); add('visits', 'foto', 'TEXT');
add('devices', 'source', 'TEXT');
add('projects', 'zoom', 'INTEGER');
add('devices', 'project', 'INTEGER REFERENCES projects ON DELETE CASCADE');
// Organisaties van voor de projecten krijgen er één, met hun naam, startpunt en apparaten.
db.exec(`
INSERT INTO projects(org,kind,name,lat,lng,public_on,created) SELECT id,'project',name,lat,lng,public_on,created FROM orgs WHERE id NOT IN (SELECT org FROM projects);
UPDATE devices SET project = (SELECT MIN(id) FROM projects p WHERE p.org = devices.org) WHERE project IS NULL;
DROP INDEX IF EXISTS devices_source;
CREATE UNIQUE INDEX IF NOT EXISTS devices_project_source ON devices(project, source) WHERE source IS NOT NULL;
`);
if (db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'public_skip'").get())
  db.exec('INSERT OR IGNORE INTO project_skip SELECT p.id, s.source FROM public_skip s JOIN projects p ON p.org = s.org; DROP TABLE public_skip');

const cache = new Map();
const prep = sql => cache.get(sql) ?? cache.set(sql, db.prepare(sql)).get(sql);
export const all = (sql, ...a) => prep(sql).all(...a);
export const get = (sql, ...a) => prep(sql).get(...a);
export const run = (sql, ...a) => prep(sql).run(...a);
export function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}
