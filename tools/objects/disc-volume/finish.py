"""Develops every finished picture of a state with one exposure, taken from its 30 degree view, as one camera setting would;
the view from inside is taken two stops darker. python finish.py OUT [state,..]
Then, with `sheet`, the hero beside a written list of what NASA's and the film's pictures show: python finish.py OUT sheet"""
import glob, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import link, shots as S, develop as V

SKY = dict(sky_ev=-8.6)
# what the others show | shown by ours. NASA's from its own description and memory, the film's from the paper's abstract, descriptions and memory: neither picture is copied here
LIST = [('Both', 'Glowing gas, not a surface: far side seen through near side', 'shown'), ('Both', 'White-hot inner edge, orange, then dim red outside', 'shown'), ('NASA', 'Light and dark lanes drawn out by shear', 'shown'),
        ('NASA', 'Bright knots that form and fade', 'partly: arcs, few knots'), ('NASA', 'Approaching side much brighter', 'shown'), ('Film', 'Both sides equally bright (shift left out on purpose)', 'not ours: we keep the shift'),
        ('Both', 'Far side of the disc arched over and under the hole', 'shown'), ('NASA', 'Several photon rings, each thinner', 'two resolved'), ('Film', 'Light spilling in a real lens, before the film', 'shown: wings only, no flare pattern'),
        ('Film', 'Rough, cloudy gas with depth', 'partly: soft sheets'), ('Both', 'Black hole', 'dark grey: lens glare fills it a little')]


def states(out, names):
    for n in names:
        q = f'{out}/{n}-v30.npz'
        for band in ('', '-xray'):
            ref = f'{out}/{n}-v30{band}.npz'
            if not os.path.exists(ref): print('missing', ref); continue
            p = dict(state=n, scene=dict(band='xeye' if band else 'eye')); e = S.tone(np.load(ref)['im'], p)['exposure']
            for v in ('v5', 'v30', 'v0', 'v_in', 'v_far'):
                f = f'{out}/{n}-{v}{band}'
                if os.path.exists(f + '.npz'): S.dev(out, f'{n}-{v}{band}', **{**S.tone(np.load(f + '.npz')['im'], p), **SKY, 'exposure': e * (.25 if v == 'v_in' else 1)}); print(f)


def sheet(out):
    im = Image.open(f'{out}/thin-v5.png'); b = Image.open(f'{out}/thin-v30.png'); w, h = 1600, 900; o = Image.new('RGB', (2 * w, h + 640), (14, 14, 16)); o.paste(im, (0, 0)); o.paste(b, (w, 0)); d = ImageDraw.Draw(o)
    f = ImageFont.load_default(30); y = h + 24; d.text((40, y), 'Seen in', (150, 150, 155), f); d.text((200, y), "What NASA's and the film's pictures show", (150, 150, 155), f); d.text((1500, y), 'In ours', (150, 150, 155), f)
    for a, t, r in LIST: y += 50; d.text((40, y), a, (200, 200, 205), f); d.text((200, y), t, (240, 240, 242), f); d.text((1500, y), r, (240, 200, 140) if not r.startswith('shown') and not r.startswith('two') else (170, 220, 170), f)
    o.save(f'{out}/sheet-beside-the-others.png')


if __name__ == '__main__':
    if len(sys.argv) > 2 and sys.argv[2] == 'sheet': sheet(sys.argv[1])
    else: states(sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else 'thin,opaque,thick').split(','))
