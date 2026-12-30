// Foto's voor en na het werk, als bewijs voor de klant. De foto staat los van het werk, zodat de lijsten licht blijven.
export const FOTO_MAX = 480e3, BEWAAR_FOTO = 2 * 365 * 864e5;
export const isFoto = v => typeof v === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v) && v.length <= FOTO_MAX;
/** Bewaart de foto's bij afgevinkt werk. id: van het bezoek of de klus. Geeft 'v', 'n', 'vn', of null zonder foto. */
export async function zetFotos(k, id, b) {
  const l = [['v', b?.voor], ['n', b?.na]].filter(([, f]) => f); for (const [, f] of l) if (!isFoto(f)) throw new Error('Deze foto kan niet gebruikt worden');
  for (const [s, f] of l) await k.zet('fotos', id + s, { data: f, by: k.me.name, ts: k.NU }); return l.map(([s]) => s).join('') || null;
}
