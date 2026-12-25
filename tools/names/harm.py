"""What is left of a picture's place after what people and services do to pictures.  harm.py OUT.json picture.png ...   (needs Pillow and numpy)"""
import io, json, os, struct, subprocess, sys, tempfile
import numpy as np
from PIL import Image, ImageFilter
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__))
def codec(fmt, **k):
    def go(i): b = io.BytesIO(); i.convert('RGB').save(b, fmt, **k); b.seek(0); return Image.open(b).convert('RGB')
    return go
jpg = lambda q: codec('JPEG', quality=q); webp = lambda q: codec('WEBP', quality=q)
scale = lambda f: lambda i: i.resize((round(i.width * f), round(i.height * f)), Image.LANCZOS)
def longest(n): return lambda i: i if max(i.size) <= n else i.resize((round(i.width * n / max(i.size)), round(i.height * n / max(i.size))), Image.BICUBIC)
def crop(share):
    def go(i): w, h = round(i.width * share ** .5), round(i.height * share ** .5); a, b = round((i.width - w) * .37), round((i.height - h) * .61); return i.crop((a, b, a + w, b + h))
    return go
turn = lambda d: lambda i: i.rotate(d, Image.BICUBIC, expand=True, fillcolor=(255, 255, 255))
def then(*f):
    def go(i):
        for g in f: i = g(i)
        return i
    return go
def screen(i): o = Image.new('RGB', (i.width + 260, i.height + 180), (24, 26, 32)); o.paste(i, (140, 73)); return o
HARMS = {'nothing (alpha lost)': lambda i: i, 'JPEG 90': jpg(90), 'JPEG 75': jpg(75), 'JPEG 50': jpg(50), 'WebP 75': webp(75), 'half size': scale(.5), 'a third of the size': scale(.34), 'half the area cut off': crop(.5), '70 % cut off': crop(.3),
  'turned by 90': lambda i: i.transpose(Image.ROTATE_90), 'turned by 5': turn(5), 'mirrored': lambda i: i.transpose(Image.FLIP_LEFT_RIGHT), 'brighter by 25 %': lambda i: i.point(lambda v: min(255, int(v * 1.25))), 'blurred by 1': lambda i: i.filter(ImageFilter.GaussianBlur(1)),
  'screenshot with a frame': screen, 'long side 2048, JPEG 80': then(longest(2048), jpg(80)), 'long side 1600, JPEG 75': then(longest(1600), jpg(75)), 'long side 1080, JPEG 70': then(longest(1080), jpg(70)), 'half cut off, half size, JPEG 75': then(crop(.5), scale(.5), jpg(75))}
def put(i, f):
    i = i.convert('RGBA'); open(f, 'wb').write(struct.pack('<II', *i.size) + i.tobytes())
def get(f): b = open(f, 'rb').read(); w, h = struct.unpack('<II', b[:8]); return Image.frombytes('RGBA', (w, h), b[8:])
class Node:
    def __init__(s): s.p = subprocess.Popen(['node', os.path.join(HERE, 'marks.mjs')], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    def ask(s, q): s.p.stdin.write(json.dumps(q) + '\n'); s.p.stdin.flush(); return json.loads(s.p.stdout.readline())
out, files = sys.argv[1], sys.argv[2:]; nodes = [Node() for _ in range(3)]; rows = []
with tempfile.TemporaryDirectory() as T:
    def one(k):
        n = nodes[k]
        for j, f in list(enumerate(files))[k::3]:
            i = Image.open(f).convert('RGB'); a, m = f'{T}/{j}a', f'{T}/{j}m'; put(i, a); n.ask({'mark': a, 'out': m}); marked = get(m).convert('RGB')
            d = np.asarray(marked).astype(float) - np.asarray(i).astype(float); rows.append({'picture': os.path.basename(f), 'size': i.size, 'rms': float((d ** 2).mean() ** .5), 'most': float(abs(d).max())})
            for h, g in HARMS.items(): put(g(marked), a); rows.append({'picture': os.path.basename(f), 'harm': h, **n.ask({'read': a})})
            put(i, a); rows.append({'picture': os.path.basename(f), 'harm': 'never marked', **n.ask({'read': a})})
    with ThreadPoolExecutor(3) as p: list(p.map(one, range(3)))
json.dump(rows, open(out, 'w'))
for r in rows:
    if 'size' in r: print(r['picture'], r['size'], 'change rms %.2f, most %.0f levels' % (r['rms'], r['most']))
for h in [*HARMS, 'never marked']:
    l = [r for r in rows if r.get('harm') == h]; print(f"{h:34s} place {sum(r['right'] for r in l)}/{len(l)}  with lens {sum(r['whole'] and r['right'] for r in l)}  wrong {sum(r['found'] and not r['right'] for r in l)}  {np.median([r['ms'] for r in l]):.0f} ms  lost: {' '.join(r['picture'][:22] for r in l if not r['right'])}")
