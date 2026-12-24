"""Native-size crops of the two, side by side, each at its own exposure. python gpu/duel.py DATA/VIEW"""
import glob, os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import numpy as np
from PIL import Image
import develop as V

if __name__ == '__main__':
    d = sys.argv[1]
    for n in ('volume', 'layers'):
        e = None
        for f in sorted(glob.glob(f'{d}/duel-{n}-*.bin')):
            im = np.nan_to_num(np.fromfile(f, '<f4').reshape(900, 1600, 4)[..., :3]).clip(0); e = e or V.meter(im, .8); Image.fromarray(V.develop(im, None, exposure=e)[0]).save(f[:-4] + '.png'); print(f, 'bright', float((im @ V.LUMA).max()))
