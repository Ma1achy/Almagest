"""Pictures side by side with their labels written on them: sheet.py OUT.png FOOT "LABEL=PICTURE.png" ..."""
import sys
from PIL import Image, ImageDraw, ImageFont

out, foot, *parts = sys.argv[1:]
panes = [(p.split('=', 1)[0], Image.open(p.split('=', 1)[1]).convert('RGB')) for p in parts]
font = ImageFont.load_default(15)
wide, high, bar = sum(i.width for _, i in panes) + 4 * (len(panes) - 1), max(i.height for _, i in panes), 24
sheet = Image.new('RGB', (wide, high + 2 * bar), (24, 24, 24))
draw, x = ImageDraw.Draw(sheet), 0
for label, image in panes:
    sheet.paste(image, (x, bar)); draw.text((x + 6, 3), label, font=font, fill=(255, 255, 255)); x += image.width + 4
draw.text((6, high + bar + 3), foot + '  |  software, engine', font=font, fill=(200, 200, 200))
sheet.save(out)
