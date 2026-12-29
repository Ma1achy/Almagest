"""clip.py <id> <setting> ...: what a setting adds in motion to every ray, from auto.js clips. Its difference from every ray, frame by frame:
grain in place, change a frame, and the same in 32 px means, where a pop would show. Makes a strip of the worst change and an mp4 of both side by side."""
import sys, subprocess, shutil, numpy as np, study as S
from PIL import Image
id = sys.argv[1]; rd = lambda n: np.fromfile(f'{S.ROOT}planes/{id}-{n}-clip.rgba', 'u1').reshape(-1, 420, 900, 4)[..., :3]
W = rd('whole'); w = W.astype('f4').mean(-1); m = lambda x: x[:, :416, :896].reshape(len(x), 13, 32, 28, 32).mean((2, 4)); rms = lambda x: float(np.sqrt((x ** 2).mean()))
dw = m(np.diff(w, axis=0)); print(id, 'every ray: 32 px means change', round(rms(dw), 3), 'worst', round(float(np.abs(dw).max()), 1), 'by frame', np.abs(dw).max((1, 2)).round(1))
for n in sys.argv[2:]:
    C = rd(n); e = C.astype('f4').mean(-1) - w; de = np.diff(e, axis=0); b = np.abs(m(de)); f, y, x = np.unravel_index(b.argmax(), b.shape)
    print(n, 'difference', round(rms(e), 2), 'its change a frame', round(rms(de), 2), '| 32 px means', round(rms(m(e)), 3), 'change', round(rms(m(de)), 3), 'p99.9', round(float(np.quantile(b, .999)), 2), 'worst', round(float(b.max()), 2), 'frames', f, f + 1, 'at', x * 32, y * 32)
    x0, y0 = int(np.clip(x * 32 - 84, 0, 700)), int(np.clip(y * 32 - 84, 0, 220)); fs = np.clip(np.arange(f - 2, f + 4), 0, len(W) - 1)
    Image.fromarray(np.vstack([np.hstack([c[k, y0:y0 + 200, x0:x0 + 200] for k in fs]) for c in (W, C)])).resize((2400, 800), 0).save(f'{S.ROOT}images/{id}-{n}-worst.png')
    if shutil.which('ffmpeg'):
        p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '900x840', '-r', '15', '-i', '-', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', f'{S.ROOT}images/{id}-{n}.mp4'], stdin=subprocess.PIPE)
        p.communicate(np.concatenate([W, C], 1).tobytes())
