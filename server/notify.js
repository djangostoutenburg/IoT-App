import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';

const blocked = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) blocked.addSubnet(a, p, 'ipv4');
export const isPublic = ip => net.isIPv4(ip) ? !blocked.check(ip) : /^[23]/.test(ip) && !/^2002:|^2001:0?:/i.test(ip);

// Alleen https naar een publieke hostnaam, zodat een klant de server niet het interne netwerk in kan sturen.
export function checkWebhook(url) {
  let u; try { u = new URL(url); } catch { return 'Dit is geen geldige URL'; }
  if (u.protocol !== 'https:') return 'De webhook moet met https:// beginnen';
  if (net.isIP(u.hostname.replace(/[[\]]/g, '')) || u.username || (u.port && u.port !== '443')) return 'Gebruik een gewone https-hostnaam';
  return null;
}
// Controle bij het verbinden zelf: het adres dat we goedkeuren is het adres dat we gebruiken.
const lookup = (host, opts, cb) => dns.lookup(host, { ...opts, all: true }, (e, list) => {
  if (e) return cb(e);
  const ok = list.filter(a => isPublic(a.address));
  if (!ok.length) return cb(new Error('Adres niet toegestaan'));
  opts.all ? cb(null, ok) : cb(null, ok[0].address, ok[0].family);
});

export function postWebhook(url, payload) {
  return new Promise(resolve => {
    if (checkWebhook(url)) return resolve(false);
    const body = JSON.stringify(payload);
    const req = https.request(url, { method: 'POST', lookup, timeout: 8000,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } },
      res => { res.resume(); resolve(res.statusCode < 300); });
    req.on('timeout', () => req.destroy());
    req.on('error', e => { console.warn('webhook mislukt:', e.message); resolve(false); });
    req.end(body);
  });
}
