// De foto's staan in de bestandsopslag van Firebase: veel goedkoper dan de database. De regels staan in storage.rules.
// Lukt opslaan daar niet (nog niet aangezet, regels nog niet online), dan gaat de foto alsnog naar de database. Oude foto's staan daar ook nog.
const PROEF = location.hostname === '127.0.0.1';
export function fotokast({ bak, sleutel }) {
  const bron = `${PROEF ? 'http://127.0.0.1:9199' : 'https://firebasestorage.googleapis.com'}/v0/b/${bak}/o`, plek = (org, id) => encodeURIComponent(`orgs/${org}/fotos/${id}`);
  const vraag = async (url, o = {}) => { const token = await sleutel(); try { return await fetch(url, { ...o, headers: { authorization: 'Firebase ' + token, ...o.headers }, signal: AbortSignal.timeout(60e3) }); } catch { throw Object.assign(new Error('De foto komt niet over. Controleer je verbinding.'), { weg: true }); } };
  return {
    /** true: de foto staat er. false: deze opslag doet het niet, bewaar hem in de database. */
    async zet(org, id, data) {
      const b = atob(data.slice(data.indexOf(',') + 1)), r = await vraag(`${bron}?uploadType=media&name=${plek(org, id)}`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: Uint8Array.from(b, c => c.charCodeAt(0)) });
      return r.ok || (await vraag(`${bron}/${plek(org, id)}`)).ok; // al aangekomen bij een eerdere poging? dan is het ook goed
    },
    /** De foto als tekst, of null als hij hier niet staat. */
    async haal(org, id) {
      const r = await vraag(`${bron}/${plek(org, id)}?alt=media`); if (!r.ok) return null; const f = await r.blob();
      return new Promise((goed, nee) => { const l = new FileReader(); l.onload = () => goed(l.result); l.onerror = () => nee(new Error('Deze foto kan niet getoond worden')); l.readAsDataURL(new Blob([f], { type: 'image/jpeg' })); });
    },
    /** Weghalen. Staat hij hier niet, dan is er niets te doen. */
    async weg(org, id) { await vraag(`${bron}/${plek(org, id)}`, { method: 'DELETE' }); },
  };
}
