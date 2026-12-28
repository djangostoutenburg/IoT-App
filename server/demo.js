// DEMO=1: een account met echte openbare metingen rond Utrecht.
// DEMO=sim: een gesimuleerde stad, om prullenbakken en bomen te tonen zonder hardware.
import { readFileSync } from 'node:fs';
import { all, get, run, tx } from './db.js';
import { createOrg, createProject } from './api.js';
import { ingest, checkOffline } from './ingest.js';
import { hashPassword, newToken } from './auth.js';

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const wave = (t, peak) => Math.cos(((t / 3600e3 + 1 - peak) % 24) / 24 * 2 * Math.PI); // 1 op het piekuur
const season = t => { const d = new Date(t); return 10.5 - 8 * Math.cos((d.getUTCMonth() + d.getUTCDate() / 30 - 0.7) / 12 * 2 * Math.PI); };
const r1 = v => Math.round(v * 10) / 10;

const start = {
  bin: () => ({ fill: rnd() * 60, rate: 0.5 + rnd() * 1.6, empty: 78 + rnd() * 20 }),
  tree: () => ({ soil: 24 + rnd() * 22, dry: 0.07 + rnd() * 0.13, low: 13 + rnd() * 12 }),
  climate: () => ({ bias: rnd() * 4 - 1.5 }), air: () => ({ bias: rnd() * 8 }), water: () => ({ level: 55 + rnd() * 25 }), energy: () => ({ base: 6 + rnd() * 9 }),
};
// Eén stap van h uur; geeft de meting.
function step(type, s, h, t) {
  const temp = season(t) + 2.6 * wave(t, 15) + Math.sin(t / 5e7) * 1.5, battery = Math.round(s.battery = Math.max(5, s.battery - h * 0.006));
  switch (type) {
    case 'bin': {
      s.fill += s.rate * h * Math.max(0.1, 1 + 0.9 * wave(t, 15)) * (0.6 + rnd() * 0.8);
      if (s.fill > s.empty) { s.fill = 2 + rnd() * 4; s.empty = 78 + rnd() * 20; }
      return { fill: Math.round(Math.min(100, s.fill)), temperature: r1(temp + 1), battery };
    }
    case 'tree':
      s.soil -= s.dry * h * (0.7 + rnd() * 0.6);
      if (s.soil < s.low) { s.soil = 38 + rnd() * 8; s.low = 13 + rnd() * 12; }
      return { soil: r1(s.soil), temperature: r1(temp - 0.5), battery };
    case 'climate': return { temperature: r1(temp + s.bias + rnd() * 0.5), humidity: Math.round(82 - 9 * wave(t, 15) + rnd() * 4), battery };
    case 'air': return { pm25: Math.round(9 + s.bias + 5 * wave(t, 19) + rnd() * 4), co2: Math.round(430 + 25 * wave(t, 8) + rnd() * 20), noise: Math.round(54 + 8 * wave(t, 15) + rnd() * 5), battery };
    case 'water': s.level += (72 - s.level) * 0.02 * h + (rnd() - 0.48) * 3 * Math.sqrt(h); return { level: Math.round(s.level), temperature: r1(season(t) + 3), battery };
    case 'energy': return { power: r1(s.base * (1 + 0.6 * wave(t, 13)) + rnd() * 2) };
  }
}

const COUNT = { bin: 20, tree: 14, climate: 8, air: 4, water: 4, energy: 2 };
const sim = new Map();

export async function startDemo(simulate) {
  if (!simulate) {
    if (get('SELECT 1 FROM orgs WHERE demo = 2')) return;
    const org = createOrg('Demo Nederland', { plan: 'team', demo: 2, project: { kind: 'gemeente', name: 'Utrecht', lat: 52.0907, lng: 5.1214, public: true } });
    createProject(org, { kind: 'gemeente', name: 'Rotterdam', lat: 51.9225, lng: 4.4792, public: true });
    createProject(org, { kind: 'gemeente', name: 'Groningen', lat: 53.2194, lng: 6.5665, public: true });
    return run('INSERT INTO users(org,email,name,pass,role) VALUES(?,?,?,?,?)', org, 'open@demo.invalid', 'Demo-beheerder', await hashPassword(newToken('')), 'beheerder');
  }
  if (!get('SELECT 1 FROM orgs WHERE demo = 1')) await create();
  for (const d of all('SELECT d.* FROM devices d JOIN orgs o ON o.id = d.org WHERE o.demo = 1')) {
    const last = JSON.parse(d.last);
    sim.set(d.id, { ...start[d.type](), battery: last.battery ?? 90, ...(last.fill !== undefined && { fill: last.fill }),
      ...(last.soil !== undefined && { soil: last.soil }), ...(last.level !== undefined && { level: last.level }) });
  }
  checkOffline();
  setInterval(tick, 5000).unref();
}

async function create() {
  console.log('Demogegevens aanmaken…');
  const pass = await hashPassword(newToken(''));
  tx(() => {
    const org = createOrg('Demo Stadsbeheer', { plan: 'team', demo: 1 });
    run('INSERT INTO users(org,email,name,pass,role) VALUES(?,?,?,?,?)', org, 'demo@demo.invalid', 'Demo-beheerder', pass, 'beheerder');
    const spots = JSON.parse(readFileSync(new URL('./demo-spots.json', import.meta.url)));
    const now = Date.now(), H = 3600e3, project = get('SELECT id FROM projects WHERE org = ?', org).id;
    const put = 'INSERT OR REPLACE INTO readings VALUES(?,?,?,?)';
    for (const [type, n] of Object.entries(COUNT)) for (let i = 0; i < n; i++) {
      let place;
      if (type === 'water') { const k = spots.findIndex(s => /brug|gracht|singel|kade/i.test(s[0])); place = spots.splice(k, 1)[0]; }
      else { const k = spots.findIndex(s => !/brug|Fietsen|passage/i.test(s[0])); place = spots.splice(k, 1)[0]; }
      const conf = { offline_h: 6, ...(type === 'bin' && { depth_cm: 90 }), ...(type === 'tree' && { auto: { on: i % 3 === 0, below: 20, liters: 40 } }) };
      const id = Number(run('INSERT INTO devices(org,project,type,name,lat,lng,config,created) VALUES(?,?,?,?,?,?,?,?)', org, project, type, place[0], place[2], place[1], JSON.stringify(conf), now - 90 * 864e5).lastInsertRowid);
      if (type === 'bin') { bakLegen(id, i, now); continue; }
      const s = { ...start[type](), battery: i === 5 ? 16.3 : 60 + rnd() * 40 };
      const until = now - 4 * 60e3, begin = now - 30 * 864e5;
      let prev = null;
      for (let t = begin; t < until; t += H) {
        const m = step(type, s, 1, t);
        if (t > until - H) { run('UPDATE devices SET last_seen = ? WHERE id = ?', t, id); prev = { m, t }; break; }
        for (const [k, v] of Object.entries(m)) run(put, id, k, Math.round(t), v);
        prev = { m, t };
      }
      queue.push([id, prev.m, until]);
    }
  });
  // De laatste meting loopt via de echte verwerking, zodat meldingen en voorspellingen kloppen.
  for (const [id, m, ts] of queue) ingest({ ...get('SELECT * FROM devices WHERE id = ?', id), last_seen: null }, { ...m, ts }, { quiet: true });
}
const queue = [];
/** Drie maanden legingen: elke bak vult in zijn eigen tempo en in het weekend sneller. De laatste bak is nieuw. */
function bakLegen(id, i, now) {
  const rate = .5 + rnd() * 1.3, H = 3600e3; let v = 0, dag = 0;
  for (let t = now - 90 * 864e5; t < now - H; t += H) {
    const d = new Date(t); v += rate * ([0, 6].includes(d.getDay()) ? 1.6 : 1) * (.7 + rnd() * .6);
    if (i === 19 && t < now - 4 * 864e5) continue; if (d.getHours() !== 9 || (++dag + i) % 3 || v < 45 + rnd() * 25) continue;
    run('INSERT INTO visits(device,by,ts,vol) VALUES(?,?,?,?)', id, ['Sam', 'Mo', 'Bo'][Math.floor(rnd() * 3)], Math.round(t + rnd() * 2 * H), Math.min(100, Math.round(v / 25) * 25)); v = 0;
  }
}

function tick() {
  const list = all(`SELECT d.*, (SELECT id FROM commands c WHERE c.device = d.id AND c.status = 'queued' LIMIT 1) cmd
    FROM devices d JOIN orgs o ON o.id = d.org WHERE o.demo = 1 AND d.last_seen > ?`, Date.now() - 6 * 3600e3).filter(d => sim.has(d.id));
  if (!list.length) return;
  const d = list.find(x => x.cmd) ?? list[Math.floor(Math.random() * list.length)], s = sim.get(d.id);
  const r = ingest(d, step(d.type, s, 0.1, Date.now()));
  if (r.commands?.length) {
    // Gesimuleerde klep: geeft water en meldt de opdracht af.
    s.soil = Math.min(48, s.soil + r.commands.reduce((n, c) => n + c.liters, 0) * 0.4);
    ingest(get('SELECT * FROM devices WHERE id = ?', d.id), { ...step('tree', s, 0, Date.now()), done: r.commands.map(c => c.id) });
  }
}
