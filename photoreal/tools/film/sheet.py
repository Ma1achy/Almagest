"""Before/after comparison sheet for one stock against real photographs.

python3 -I tools/film/sheet.py <stock> <beforeDir> <afterDir> <refDir> <out.png> [--halo]

Row 1: up to six reference photographs (centre crops), row 2: the bench
ColorChecker before, row 3: after (exposures -2, 0, +2 and tungsten), with
the measured neutral cast, chroma and memory-colour hues printed beneath.
With --halo, rows 2-3 show the halation targets instead (+4, +7, +10).
"""
import json
import os
import sys

from PIL import Image, ImageDraw

T = 220


def thumb(path, size=T):
    im = Image.open(path).convert('RGB')
    w, h = im.size
    s = min(w, h)
    im = im.crop(((w-s)//2, (h-s)//2, (w+s)//2, (h+s)//2))
    return im.resize((size, size))


def refs(directory, n=6):
    if not os.path.isdir(directory):
        return []
    names = sorted(f for f in os.listdir(directory) if f.lower().endswith(('.jpg', '.jpeg', '.png', '.webp')))
    step = max(1, len(names)//n)
    return [os.path.join(directory, f) for f in names[::step][:n]]


def stats_line(directory, stock):
    path = os.path.join(directory, 'stats.json')
    if not os.path.exists(path):
        return ''
    s = json.load(open(path)).get(stock)
    if not s:
        return ''
    c = s['charts'].get('day+0', {}).get('raw')
    if not c:
        return ''
    return 'neutral C* %.1f  chroma %.1f  skin h %.0f  foliage h %.0f  sky h %.0f  mid gamma %.2f' % (
        c['neutralChroma'], c['chromaMean'], c['skin'][1][0], c['foliage'][0][0], c['sky'][0][0],
        s['ramp']['midGamma'])


def main():
    stock, before, after, refdir, out = sys.argv[1:6]
    halo = '--halo' in sys.argv
    if halo:
        names = ['halo-%s-%d.png' % (stock, s) for s in (4, 7, 10)]
    else:
        names = ['%s-chart%d.png' % (stock, e) for e in (-2, 0, 2)] + ['%s-tungsten.png' % stock]
    rows = [('real', [thumb(p) for p in refs(refdir)])]
    for tag, d in (('before', before), ('after', after)):
        rows.append((tag, [Image.open(os.path.join(d, n)).convert('RGB').resize((T*3//2, T))
                           for n in names if os.path.exists(os.path.join(d, n))]))
    width = max(sum(im.width+6 for im in r) for _, r in rows)+90
    sheet = Image.new('RGB', (width, len(rows)*(T+34)+30), (24, 24, 24))
    draw = ImageDraw.Draw(sheet)
    draw.text((8, 6), stock, fill=(240, 240, 240))
    y = 28
    for tag, ims in rows:
        draw.text((8, y+T//2), tag, fill=(200, 200, 200))
        x = 80
        for im in ims:
            sheet.paste(im, (x, y))
            x += im.width+6
        if tag != 'real' and not halo:
            draw.text((80, y+T+4), stats_line(before if tag == 'before' else after, stock), fill=(200, 200, 200))
        y += T+34
    sheet.save(out)


if __name__ == '__main__':
    main()
