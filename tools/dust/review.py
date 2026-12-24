"""R3 diagnostic sheets. Each column has its own S0 camera calibration."""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import map_coordinates

root, images = map(Path, sys.argv[1:3])
joint = '--joint' in sys.argv[3:]
cells = ['offoff', 'onon' if joint else 'offon']
variant = 'G1b + G2' if joint else 'G2   /   gas only'
prefix = 'joint-' if joint else ''
states = {}
for cell in cells:
    metrics = json.loads((root / cell / 'metrics.json').read_text())
    for size in (512, 1920):
        report = json.loads((root / cell / f'report{size}.json').read_text())
        for job in report['results']:
            state = job['state']
            scale = metrics['catalogues'][str(state['params']['seed'])]['kpcPerUnit']
            states[cell, job['id']] = state['camera'], scale


def view(cell, name):
    base = root / cell
    path = base / name / 'display.png'
    if name == 's5_towards_centre' and cell == 'offoff':
        path = base / 's5_physical.png'
    im = Image.open(path if path.exists() else base / (name + '.png')).convert('RGB')
    cam, scale = states[cell, name]
    if cam['mode'] == 'fly':
        return im, cam['fovYDeg']
    # Width at the pivot plane. The display may have a different pixel
    # count from the tap but spans the same physical field.
    focal = cam['focalLength_mm'] * cam.get('framingCrop', 1) / cam['sensorShortMm']
    return im, scale * cam['orbitDistance'] * im.width / min(im.size) / focal


def crop(im, fraction, x=.5, y=.5):
    if fraction > 1.001:
        raise ValueError('Requested field extends outside the capture')
    return im.crop(tuple(round(a) for a in (
        im.width * (x - fraction / 2), im.height * (y - fraction / 2),
        im.width * (x + fraction / 2), im.height * (y + fraction / 2))))


def sky(fov):
    mw = np.asarray(Image.open(images / 'mw.jpg'))
    y, x = np.indices((512, 512)) - 255.5
    f = 256 / np.tan(np.deg2rad(fov / 2))
    u = np.arctan2(x, f) / (2 * np.pi) + .5
    v = np.arctan2(y, np.hypot(x, f)) / np.pi + .5
    return Image.fromarray(np.stack([
        map_coordinates(channel, [v * mw.shape[0], u * mw.shape[1]], order=1)
        for channel in mw.transpose(2, 0, 1)], axis=2))


def sheet(filename, rows, h):
    w = 512
    sheet = Image.new('RGB', (3 * w + 32, (h + 50) * len(rows) + 46), '#111925')
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf', 18)
    for i, (name, span, title, ref) in enumerate(rows):
        pair = [view(cell, name) for cell in cells]
        if ref:
            im, field, x, y = ref
            span = min(span, *(width for _, width in pair))
            panels = [crop(im0, span / width) for im0, width in pair]
            # The reference is square-pixel, independent of the capture aspect.
            side = im.width * span / field
            cx, cy = x * im.width, y * im.height
            panels.append(im.crop((cx-side/2, cy-side*h/w/2, cx+side/2, cy+side*h/w/2)))
            label = f'{span:.2f} kpc'
        else:
            assert pair[0][1] == pair[1][1]
            label = f'{pair[0][1]:g}°'
            panels = [pair[0][0], pair[1][0], sky(pair[0][1])]
        y0 = i * (h + 50)
        for j, (im, caption) in enumerate(zip(panels, ['S0   /   flags off', variant, title])):
            left = 8 + j * (w + 8)
            draw.text((left, y0 + 14), f'{caption}    ·    {label}', font=font)
            sheet.paste(im.resize((w, h), Image.Resampling.LANCZOS), (left, y0 + 44))
    draw.text((8, sheet.height - 33), 'Projected fields at matched scale. Exposures and passbands differ.', font=font)
    sheet.save(root / (prefix + filename))


whirl = (Image.open(images / 'm51.jpg'), 9.56 * 60 * 8580 / 206265, .39, .48)
edge = (Image.open(images / '4013.jpg').rotate(37.4, Image.Resampling.BICUBIC),
        1.73 * 60 * 17000 / 206265, .62, .437)
sheet('disc.png', [
    ('spiral_faceon', 14, 'M51   /   HST ACS', whirl),
    ('spiral_edgeon', 5, 'NGC 4013   /   HST WFPC2', edge),
], 512)
sheet('close.png', [(f'base_i{i}', 6.5, f'NGC 4013   /   HST WFPC2   ({i}° model)', edge)
                    for i in (84, 87, 88)], 288)
sheet('s5.png', [('s5_towards_centre', 0, 'Milky Way   /   ESO, S. Brunier', None)], 512)
