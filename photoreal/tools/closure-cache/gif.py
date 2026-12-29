"""gif.py <images dir> <clip prefix> <out.gif>: old | new, from the frames clip.js saved."""
import glob, sys
from PIL import Image
root, pre, out = sys.argv[1:4]; fr = []
for p in sorted(glob.glob(f'{root}/{pre}-[0-9][0-9]-new.png')):
    a, b = Image.open(p.replace('-new', '-old')).convert('RGB'), Image.open(p).convert('RGB')
    m = Image.new('RGB', (a.width + b.width + 6, a.height), (90, 90, 90)); m.paste(a, (0, 0)); m.paste(b, (a.width + 6, 0)); fr.append(m)
fr[0].save(out, save_all=True, append_images=fr[1:], duration=100, loop=0); print(out, len(fr))
