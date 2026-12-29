"""sheet.py <images dir> <prefix> <out.png>: fresh | cached over production moving | 16 x difference."""
import sys
from PIL import Image
d, p, out = sys.argv[1:4]
ims = [Image.open(f'{d}/{p}-{k}.png').convert('RGB') for k in ('ref', 'k8', 'base', 'diff')]
w, h = ims[0].size; o = Image.new('RGB', (2*w, 2*h))
for i, m in enumerate(ims): o.paste(m, ((i % 2)*w, (i//2)*h))
o.save(out)
