// Ververst server/public-stations.json: vaste meetpunten van Luchtmeetnet en Rijkswaterstaat.
// Luchtmeetnet staat weinig verzoeken per minuut toe, daarom leveren we de lijst mee.
import { writeFileSync } from 'node:fs';
const json = async (u, body) => {
  for (let i = 0; i < 8; i++) {
    const r = await fetch(u, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (r.ok) return r.json();
    if (r.status !== 429) return null;
    await new Promise(f => setTimeout(f, 15e3));
  }
  throw new Error('Te vaak 429: ' + u);
};
const LM = 'https://api.luchtmeetnet.nl/open_api/stations', ids = [];
for (let p = 1, last = 1; p <= last; p++) { const d = await json(`${LM}?page=${p}`); last = d.pagination.last_page; ids.push(...d.data.map(s => s.number)); }
const air = [];
for (let i = 0; i < ids.length; i += 4) for (const [k, d] of (await Promise.all(ids.slice(i, i + 4).map(n => json(`${LM}/${n}`)))).entries()) {
  const s = d?.data, c = s?.geometry?.coordinates;
  if (c && s.components.includes('PM25')) air.push([ids[i + k], s.location, c[1], c[0]]);
}
const c = await json('https://ddapi20-waterwebservices.rijkswaterstaat.nl/METADATASERVICES/OphalenCatalogus', { CatalogusFilter: { Compartimenten: true, Grootheden: true, Hoedanigheden: true } });
const wanted = new Set(c.AquoMetadataLijst.filter(m => m.Grootheid?.Code === 'WATHTE' && m.Compartiment?.Code === 'OW' && m.Hoedanigheid?.Code === 'NAP').map(m => m.AquoMetadata_MessageID));
const has = new Set(c.AquoMetadataLocatieLijst.filter(x => wanted.has(x.AquoMetaData_MessageID ?? x.AquoMetadata_MessageID)).map(x => x.Locatie_MessageID));
const water = c.LocatieLijst.filter(l => has.has(l.Locatie_MessageID) && l.Lat).map(l => [l.Code, l.Naam, +l.Lat.toFixed(5), +l.Lon.toFixed(5)]);
writeFileSync(new URL('../server/public-stations.json', import.meta.url), JSON.stringify({ air, water }).replaceAll('],[', '],\n['));
console.log(air.length, 'luchtstations,', water.length, 'waterstanden');
