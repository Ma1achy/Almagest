"""Two paced runs of the bench side by side: pair.py OLD NEW OUT.png SCENE/MOVE FRAME. Their folders hold result pictures and pieces.jsonl.
Both are set against OLD's settled picture of that pose. Time: what the pieces of the counted frames took, march and all, a frame."""
import json, sys
import numpy as np
from PIL import Image, ImageDraw
old, new, out, what, k = sys.argv[1:6]; scene, move = what.split('/'); k = int(k)
pic = lambda d, kind: np.asarray(Image.open(f'{d}/{scene}/a/{move}-{k:03d}-{kind}.png').convert('RGB')).astype(np.float32)
truth = pic(old, 'reference')
def times(d):
    """Milliseconds of each counted frame of the replay, and those of its marches."""
    a, m, frames, n = 0., 0., [], 0
    for line in open(f'{d}/pieces.jsonl'):
        w, ms, _ = json.loads(line)
        if w.startswith('frame ') and w.endswith(f' of {move} is over'):
            i = int(w.split()[1])
            if i >= 0: frames.append((i, a, m, n))
            a = m = 0.; n = 0
        elif not w.startswith(('chip of ', 'grown ', 'counters ', 'prims in ', 'longest ')) and ' again, ' not in w: a += ms; m += ms * ('march' in w); n += 1
    return frames
tiles, says = [], []
for name, d in (('OLD', old), ('NEW', new)):
    p = pic(d, 'shown'); e = p - truth; lum = e @ [.2126, .7152, .0722]; t = times(d); a = np.array([x[1] for x in t]) if t else np.array([np.nan])
    m = np.array([x[2] for x in t]) if t else a
    line = f'{name}  error {np.sqrt((lum**2).mean()):.2f} of 255, over 2: {100*(np.abs(lum) > 2).mean():.1f} %, time {np.median(a):.1f} ms a frame (dearest {a.max():.1f}), marches {np.median(m):.1f}'
    says.append(line); tiles.append((name, p))
    if name == 'NEW': print('NEW settled against OLD settled:', f"{np.sqrt((((pic(d, 'reference') - truth) @ [.2126, .7152, .0722])**2).mean()):.2f}")
print('\n'.join(says))
h, w, _ = truth.shape; sheet = Image.new('RGB', (2 * w + 8, h + 22), (20, 20, 20)); draw = ImageDraw.Draw(sheet)
for i, (name, p) in enumerate(tiles): sheet.paste(Image.fromarray(p.astype(np.uint8)), (i * (w + 8), 22)); draw.text((i * (w + 8) + 6, 5), f'{name}   {what}, frame {k}   {says[i][5:]}'[:120], fill=(235, 235, 235))
sheet.save(out)
