"""Contact sheet: real prints beside before/after renders, one row per type.

python3 -I tools/studies/film/instant/sheet.py OUT.png REFROOT RENDERDIR [BEFOREDIR] -- stock:refFolder ...

Each row: four reference prints (first four files in sources.tsv order),
then the 'before' render of the same scenes (if any), then 'after'.
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw

H = 150


def tile(path):
    im = Image.open(path).convert('RGB')
    im.thumbnail((int(H * 1.3), H))
    return im


def main():
    args = sys.argv[1:]
    split = args.index('--')
    out, refs, after = Path(args[0]), Path(args[1]), Path(args[2])
    before = Path(args[3]) if split > 3 else None
    rows = []
    for spec in args[split + 1:]:
        stock, folder = spec.split(':')
        cells = []
        if folder != '-':
            files = sorted(p for p in (refs / folder).iterdir() if p.suffix.lower() in ('.jpg', '.jpeg', '.png', '.webp'))
            cells += [tile(p) for p in files[:4]]
        for d in (before, after):
            if d is None:
                continue
            for scene in ('kodim04', 'kodim20', 'kodim23'):
                p = d / f'{stock}-{scene}.png'
                if p.exists():
                    cells.append(tile(p))
        rows.append((stock, folder, cells))
    width = max(sum(c.width + 4 for c in cells) for _, _, cells in rows) + 200
    sheet = Image.new('RGB', (width, (H + 6) * len(rows)), (40, 40, 40))
    draw = ImageDraw.Draw(sheet)
    for i, (stock, folder, cells) in enumerate(rows):
        y = i * (H + 6)
        draw.text((4, y + 4), stock, fill=(230, 230, 230))
        draw.text((4, y + 20), 'refs: ' + folder, fill=(160, 160, 160))
        x = 200
        for c in cells:
            sheet.paste(c, (x, y))
            x += c.width + 4
    sheet.save(out)


if __name__ == '__main__':
    main()
