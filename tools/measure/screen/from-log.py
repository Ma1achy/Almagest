"""from-log.py LOG.json OUT : a film of the clock's line alone, drawn from a page's log, so that the check can be tried without a screen."""
import json, os, re, subprocess, sys
import numpy as np
log = json.load(open(sys.argv[1])); L = log['layout']; W, H, dot = 2048, 480, L['dot']
G = dict(re.findall(r"'(.)': '([^']*)'", open(os.path.dirname(os.path.abspath(__file__)) + '/../../../src/engine/render/drawing/dots.ts').read()))
def line(text):
    out = np.zeros((L['rows'], len(L['finder']) + len(text) * L['columns'] + 1), np.uint8)
    out[2:9, :len(L['finder'])] = L['finder']
    for i, c in enumerate(text):
        for y, row in enumerate(G.get(c, '').split('/')):
            for x, d in enumerate(row):
                if d == '#': out[y + 2, len(L['finder']) + i * L['columns'] + x] = 1
    return np.kron(out, np.ones((dot, dot), np.uint8)) * 219 + 16
rows = [r for r in log['rows'] if r['picture']]; times = sys.argv[2] + '.times'
open(times, 'w').write('\n'.join(str(r['clock'] / 1000) for r in rows))
p = subprocess.Popen([os.environ['RECORDER'], 'encode', sys.argv[2], str(W), str(H), times], stdin=subprocess.PIPE); grey = np.full(W * H // 2, 128, np.uint8).tobytes(); band = L['rows'] * dot
for r in rows:
    ms = int(r['clock']); img = np.full((H, W), 16, np.uint8)
    for k, text in enumerate([f"{ms // 1000:04d}.{ms % 1000:03d} s   turn {r['tick']:06d}   picture {r['picture']:06d}   drawn from the log", f"picture {r['picture']:06d}"]):
        a = line(text)[:, :W]; img[k * band:(k + 1) * band, :a.shape[1]] = a
    p.stdin.write(img.tobytes()); p.stdin.write(grey)
p.stdin.close(); sys.exit(p.wait())
