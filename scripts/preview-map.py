"""Zet kaartdelen van PDOK klaar voor het losse voorbeeld (npm run preview), dat zelf geen kaartserver mag aanroepen.
Leest de sensoren uit preview/data/snapshot.json en schrijft preview-map/. Vraagt Pillow. Kaart: PDOK, Kadaster (CC BY 4.0)."""
import io, json, math, os, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

URL = 'https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/standaard/EPSG:3857/%d/%d/%d.png'
W, S, E, N = 4.985, 51.965, 5.275, 52.18
state = json.load(open('preview/data/snapshot.json'))['state']
spots = [(d['lat'], d['lng']) for d in state['devices']] + [(state['org']['lat'], state['org']['lng'])]

def xy(lat, lng, z):
    n = 2 ** z
    return (lng + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n

def cover(z, s, w, n, e):  # vakken van 4x4 kaartdelen
    x0, y0 = xy(n, w, z); x1, y1 = xy(s, e, z)
    return {(z, x, y) for x in range(int(x0) // 4, int(x1) // 4 + 1) for y in range(int(y0) // 4, int(y1) // 4 + 1)}

want = set()
for z in (11, 12, 13): want |= cover(z, S - .12, W - .3, N + .12, E + .3)  # ruim, zodat je uitgezoomd geen rand ziet
for z in (14, 15): want |= cover(z, S, W, N, E)
for z, m in ((16, 700), (17, 330)):
    for lat, lng in spots:
        a, b = m / 111320, m / 111320 / math.cos(math.radians(lat))
        want |= cover(z, lat - a, lng - b, lat + a, lng + b)

def build(key):
    z, X, Y = key; path = f'preview-map/{z}-{X}-{Y}.webp'
    if os.path.exists(path): return
    im = Image.new('RGB', (1024, 1024), '#fff')
    for i in range(16):
        x, y = X * 4 + i % 4, Y * 4 + i // 4
        r = urllib.request.Request(URL % (z, x, y), headers={'User-Agent': 'bor-iot/0.1'})
        im.paste(Image.open(io.BytesIO(urllib.request.urlopen(r, timeout=20).read())).convert('RGB'), (i % 4 * 256, i // 4 * 256))
    im.save(path, 'webp', quality=80, method=4)

os.makedirs('preview-map', exist_ok=True)
with ThreadPoolExecutor(10) as ex: list(ex.map(build, sorted(want)))
print(len(want), 'kaartvakken')
