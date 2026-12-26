import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

out = Path('out')
field = json.loads((out / 'deep-field.json').read_text())
ink, muted, dark = '#f4f6ff', '#aab7ce', '#070b14'
host = f"Seed {field['seed']}   /   {field['host']}   /   Today"
colours = field['colours']


def text(x, y, label, size=24, colour=muted, anchor='la'):
    draw.text((x, y), label, fill=colour, font=ImageFont.load_default(size=size), anchor=anchor)


def mark(x, y, radius, colour):
    draw.ellipse((x-radius, y-radius, x+radius, y+radius), fill=colour)


side = field['widthPx']
page = Image.new('RGB', (side+96, side+236), dark)
draw = ImageDraw.Draw(page)
text(48, 24, 'Deep field', 42, ink)
text(side+48, 39, host, 24, muted, 'ra')
text(48, 87, f"11 square arcmin   /   {field['listed']:,} catalogue centres to r = 31   /   {field['drawn']:,} selected for drawing at r < {field['targetR']}")
draw.rectangle((47, 143, side+48, side+144), outline='#35405a')
for m in reversed(field['marks']):
    mark(48+m['xPx'], 144+m['yPx'], 1 if m['form'] == 'even' else 2, colours[m['form']])
for i, (form, label) in enumerate(zip(colours, ('Point', 'Small profile', 'Full', 'Even light only'))):
    x = 55+i*side/4
    mark(x, side+188, 7, colours[form])
    text(x+18, side+174, f"{label}   {field['forms'][form]:,}", 24, ink)
page.save(out / 'deep-field-positions.png')

width = 2048
page = Image.new('RGB', (width+96, width//2+220), dark)
draw = ImageDraw.Draw(page)
text(48, 24, 'Whole sky', 42, ink)
text(width+48, 39, host, 24, muted, 'ra')
text(48, 87, f"{len(field['allSky']):,} catalogue centres   /   r < {field['mapLimitR']}   /   Hammer equal-area projection")
draw.ellipse((48, 144, width+48, width//2+144), outline='#465473')
for m in field['allSky']:
    mark(48+(1+m['x'])*width/2, 144+(1+m['y'])*width/4, 1, colours['point'])
text(48, width//2+165, 'The deep field lies at the centre. Each mark is one galaxy. Some marks overlap.')
page.save(out / 'whole-sky-positions.png')
