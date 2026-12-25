"""Panels as raw bytes to one labelled sheet: matter-sheet.py in.raw out.png px across title label..."""
import sys
from PIL import Image, ImageDraw, ImageFont

raw, out, px, across, title, *labels = sys.argv[1:]
px, across = int(px), int(across)
data, rows, top = open(raw, 'rb').read(), -(-len(labels) // across), 34
font = ImageFont.load_default(size=17)
sheet = Image.new('RGB', (across * px, top + rows * px), (20, 20, 20))
draw = ImageDraw.Draw(sheet)
draw.text((8, 7), title, font=font, fill=(235, 235, 235))
for i, label in enumerate(labels):
    x, y, n = i % across * px, top + i // across * px, 3 * px * px
    sheet.paste(Image.frombytes('RGB', (px, px), data[i * n:(i + 1) * n]), (x, y))
    if label != '-':
        draw.rectangle((x, y + px - 24, x + 10 + draw.textlength(label, font=font), y + px), fill=(20, 20, 20))
        draw.text((x + 5, y + px - 22), label, font=font, fill=(235, 235, 235))
sheet.save(out)
