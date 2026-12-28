"""Makes a film with the stamps on it through the recorder's own writer, with faults planted, and lets the check find them. No screen and no page is used."""
import json, re, subprocess, sys, os, tempfile
import numpy as np
here = os.path.dirname(os.path.abspath(__file__)); W, H, N, HZ = 3024, 1890, 240, 120; dot, cols, ROWS = 4, 6, 11; finder = [1, 0, 1, 1, 0, 1, 0, 0]
G = dict(re.findall(r"'(.)': '([^']*)'", open(here + '/../../../src/engine/render/drawing/dots.ts').read()))
def line(text):
    out = np.zeros((ROWS, len(finder) + len(text) * cols + 1), np.uint8)
    for x, on in enumerate(finder): out[2:9, x] = on
    for i, c in enumerate(text):
        for y, row in enumerate(G.get(c, '').split('/')):
            for x, d in enumerate(row):
                if d == '#': out[y + 2, len(finder) + i * cols + x] = 1
    return np.kron(out, np.ones((dot, dot), np.uint8)) * 219 + 16
work = tempfile.mkdtemp(prefix='planted-')
rng = np.random.default_rng(1); sky = (rng.random((H, W + 2 * N)) > .998) * rng.integers(60, 235, (H, W + 2 * N)); sky = np.maximum(sky, 16).astype(np.uint8); chroma = np.full(W * H // 2, 128, np.uint8).tobytes()
def run(name, plan, change=lambda k, t: (k, t), logged=lambda r: r):
    """plan: which turns are on the film and when (in turns)."""
    log = [logged(dict(tick=k, clock=5000 + k * 1000 / HZ, picture=k // 2 + 1)) for k in range(1, N + 1)]; out = f'{work}/{name}'
    for e in ('.mov', '.film.jsonl'): os.path.exists(out + e) and os.remove(out + e)
    json.dump(dict(layout=dict(dot=dot, columns=cols, rows=ROWS, finder=finder, fields=dict(clock=[[0, 4], [5, 3]], tick=[[18, 6]], picture=[[35, 6]], inside=[[8, 6]]), glyphs={d: G[d] for d in '0123456789'}), rows=log), open(out + '.log.json', 'w'))
    open(out + '.times', 'w').write('\n'.join(str(100 + t / HZ) for _, t, _ in plan))
    p = subprocess.Popen([os.environ['RECORDER'], 'encode', out, str(W), str(H), out + '.times'], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    for k, t, other in plan:
        n = k // 2 + 1; ms = int(5000 + k * 1000 / HZ); img = sky[:, 2 * n:2 * n + W].copy(); a = line(f'{ms // 1000:04d}.{ms % 1000:03d} s   turn {k:06d}   picture {n:06d}   060 a second   longest gap 0017 ms'); b = line(f'picture {n + other:06d}'); img[:44, :a.shape[1]] = a; img[44:88, :b.shape[1]] = b
        p.stdin.write(img.tobytes()); p.stdin.write(chroma)
    p.stdin.close(); print('==', name, p.stdout.read().decode().strip())
    r = subprocess.run([sys.executable, here + '/check.py', out + '.mov', out + '.log.json', '--json', out + '.check.json'], capture_output=True, text=True); print(r.stdout[r.stdout.find('"faults"') - 1:], r.stderr); return json.load(open(out + '.check.json')) if not r.stderr else {}
true = [(k, k, 0) for k in range(1, N + 1)]
want = {
 'true': (true, {}),
 'doubled': (true[:100] + [(100, 101, 0)] + true[101:], {'doubled': 1, 'missing': 1}),
 'missing': (true[:100] + true[101:], {'missing': 1}),
 'late': (true[:100] + [(101, 101.9, 0)] + true[101:], {'late': 1}),
 'number-lies': (true[:100] + [(101, 101, 1)] + true[101:], {'numbers differ': 1}),
 'slow-motion': ([(k, k * 1.02, 0) for k, _, _ in true], None),
 'stitched': ([(k, i + 1, 0) for i, k in enumerate(range(1, N + 1, 4))], None),
}
bad = 0
for name, (plan, faults) in want.items():
    got = run(name, plan).get('faults'); right = got == faults if faults is not None else bool(got); bad += not right; print('RIGHT' if right else f'WRONG, wanted {faults}', '\n')
got = run('log-differs', true, logged=lambda r: dict(r, clock=r['clock'] + (r['tick'] == 101) * 5))['faults']; right = got == {'not as logged': 1}; bad += not right; print('RIGHT' if right else 'WRONG'); print('wrong:', bad); sys.exit(bad)
