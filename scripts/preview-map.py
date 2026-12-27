"""Zet kaartdelen van PDOK klaar voor het losse voorbeeld (npm run preview), dat zelf geen kaartserver mag aanroepen.
Leest de sensoren uit preview/data/snapshot.json en schrijft preview-map/. Vraagt Pillow. Kaart: PDOK, Kadaster (CC BY 4.0)."""
import io, json, math, os, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

URL = 'https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/standaard/EPSG:3857/%d/%d/%d.png'
state = json.load(open('preview/data/snapshot.json'))['state']
centers = [(p['lat'], p['lng']) for p in state['projects']]
spots = [(d['lat'], d['lng']) for d in state['devices']] + centers

def xy(lat, lng, z):
    n = 2 ** z
    return (lng + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n

def cover(z, s, w, n, e):  # vakken van 4x4 kaartdelen
    x0, y0 = xy(n, w, z); x1, y1 = xy(s, e, z)
    return {(z, x, y) for x in range(int(x0) // 4, int(x1) // 4 + 1) for y in range(int(y0) // 4, int(y1) // 4 + 1)}

want = set()
for z in range(7, 11): want |= cover(z, 50.7, 3.3, 53.6, 7.25)  # heel Nederland
# Steeds meer detail, steeds dichter bij de sensoren (straal in meters).
for z, m, points in ((11, 28000, centers), (12, 24000, centers), (13, 16000, centers), (14, 1800, spots), (15, 1300, spots), (16, 600, spots), (17, 300, spots)):
    for lat, lng in points:
        a, b = m / 111320, m / 111320 / math.cos(math.radians(lat))
        want |= cover(z, lat - a, lng - b, lat + a, lng + b)

def build(key):
    z, X, Y = key; path = f'preview-map/{z}-{X}-{Y}.webp'
    if os.path.exists(path): return
    im = Image.new('RGB', (1024, 1024), '#f2efe9')
    for i in range(16):
        x, y = X * 4 + i % 4, Y * 4 + i // 4
        r = urllib.request.Request(URL % (z, x, y), headers={'User-Agent': 'bor-iot/0.1'})
        part = Image.open(io.BytesIO(urllib.request.urlopen(r, timeout=20).read())).convert('RGBA')
        im.paste(part, (i % 4 * 256, i // 4 * 256), part)  # buiten Nederland is de kaart doorzichtig
    im.save(path, 'webp', quality=60, method=4)

os.makedirs('preview-map', exist_ok=True)
with ThreadPoolExecutor(10) as ex: list(ex.map(build, sorted(want)))
for f in os.listdir('preview-map'):  # vakken van een vorige keer
    if tuple(map(int, f[:-5].split('-'))) not in want: os.remove('preview-map/' + f)
print(len(want), 'kaartvakken')
