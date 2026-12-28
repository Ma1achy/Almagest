"""Two pictures of one size, pixel by pixel: python3 tools/measure/tone/beside.py OLD.png NEW.png [BESIDE.png]. Prints the mean and the 99th hundredth of the difference, of 255."""
import sys
import numpy as np
from PIL import Image
a, b = (np.asarray(Image.open(f).convert('RGB'), float) for f in sys.argv[1:3])
if a.shape != b.shape: sys.exit(f'sizes differ: {a.shape} {b.shape}')
d = np.abs(a - b); print(f'{sys.argv[2]}: mean {d.mean():.3f}, 99 % under {np.percentile(d, 99):.1f}, most {d.max():.0f}')
if len(sys.argv) > 3: Image.fromarray(np.concatenate([a, b], 1).astype(np.uint8)).save(sys.argv[3])
