"""Side-by-side halation sheet: real clipped sources beside rendered ones.

python3 -I tools/studies/film/halation/halo_sheet.py <out.png> <title> <frameMm> <refs.json> <refDir> \
    <label>=<render.png> [<label>=<render.png> ...] [--full <label>=<png> ...]

Each crop spans the same 3 mm of film around an isolated clipped core found by
tools/studies/film/halation/halo.py, so halo size reads directly across rows. Rows: real scans
(up to 12 sources), then each render's sources. --full adds whole frames.
"""
import json
import os
import sys

from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import halo  # noqa: E402

C = 160
SPAN = 3.0  # mm of film per crop


def crops(path, frame_mm, sources, n):
    im = Image.open(path).convert('RGB')
    if max(im.size) > 3000:
        im.thumbnail((3000, 3000))
    px = SPAN/(frame_mm/max(im.size))
    out = []
    for s in sources[:n]:
        cx, cy = s['centre']
        box = (int(cx-px/2), int(cy-px/2), int(cx+px/2), int(cy+px/2))
        out.append(im.crop(box).resize((C, C), Image.LANCZOS))
    return out


def main():
    args = [a for a in sys.argv[1:]]
    full = []
    if '--full' in args:
        i = args.index('--full')
        full = [a.split('=', 1) for a in args[i+1:]]
        args = args[:i]
    out, title, frame, refjson, refdir = args[:5]
    frame = float(frame)
    renders = [a.split('=', 1) for a in args[5:]]
    rows = []
    ref = json.load(open(refjson))['sources']
    seen, picks = set(), []
    for s in ref:
        if s['file'] in seen:
            continue
        seen.add(s['file'])
        picks.append(s)
    real = []
    for s in picks[:12]:
        real += crops(os.path.join(refdir, s['file']), frame, [s], 1)
    rows.append(('real', real[:6]))
    rows.append(('real', real[6:12]))
    for label, path in renders:
        found = halo.measure(path, frame)
        found.sort(key=lambda s: s['core_mm'])
        rows.append((label, crops(path, frame, found, 6)))
    fulls = [(label, Image.open(p).convert('RGB')) for label, p in full]
    for i, (label, im) in enumerate(fulls):
        im.thumbnail((3*C+12, 2*C+8))
        fulls[i] = (label, im)
    width = 100+6*(C+6)
    height = 30+len(rows)*(C+8)+sum(im.height+22 for _, im in fulls[::2])
    sheet = Image.new('RGB', (width, height), (20, 20, 20))
    d = ImageDraw.Draw(sheet)
    d.text((8, 8), title+'  (each crop = %.0f mm of film)' % SPAN, fill=(235, 235, 235))
    y = 30
    for label, ims in rows:
        d.text((8, y+C//2), label, fill=(210, 210, 210))
        for i, im in enumerate(ims):
            sheet.paste(im, (100+i*(C+6), y))
        y += C+8
    for i in range(0, len(fulls), 2):
        x = 100
        for label, im in fulls[i:i+2]:
            d.text((x, y), label, fill=(210, 210, 210))
            sheet.paste(im, (x, y+14))
            x += im.width+12
        y += max(im.height for _, im in fulls[i:i+2])+22
    sheet.save(out)


if __name__ == '__main__':
    main()
