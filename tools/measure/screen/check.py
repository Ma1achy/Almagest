#!/usr/bin/env python3
"""Reads the clock and the picture numbers out of a film and compares them with the page's log and the film's own time.
check.py FILM LOG.json [--hz 120] [--json OUT]    LOG: {"layout": ..., "rows": [{tick, clock, picture}, ...]}   Ends 1 when the film fails."""
import argparse, json, subprocess, sys
import numpy as np

a = argparse.ArgumentParser(); a.add_argument('film'); a.add_argument('log'); a.add_argument('--hz', type=float, default=120); a.add_argument('--json'); a = a.parse_args()
log = json.load(open(a.log)); L = log['layout']; rows = {r['tick']: r for r in log['rows']}; turn = 1000 / a.hz
probe = json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:packet=pts_time', '-of', 'json', a.film]))
W, H = probe['streams'][0]['width'], probe['streams'][0]['height']; pts = sorted(float(p['pts_time']) for p in probe['packets'])
STRIP = min(H, 400); SW, SH = 192, 2 * round(96 * H / W / 1)
graph = f"[0:v]split=2[a][b];[a]crop={W}:{STRIP}:0:0,format=gray[a1];[b]scale={W}:-2,crop={W}:{H - H % 2}:0:0,scale={SW}:{SH}:flags=area,format=gray,pad={W}:{SH}[b1];[a1][b1]vstack"
pipe = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', a.film, '-filter_complex', graph, '-fps_mode', 'passthrough', '-enc_time_base', '1:1000000', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], stdout=subprocess.PIPE)

COLS, ROWS = L['columns'], L['rows']; F = np.array(L['finder'], float)
glyphs = np.zeros((10, 7, COLS - 1))
for d in range(10):
    for y, row in enumerate(L['glyphs'][str(d)].split('/')):
        for x, c in enumerate(row): glyphs[d, y, x] = c == '#'

def find(img):
    """The two lines' places: the finder's bars over seven rows of dots, at any whole or half size."""
    out = []
    for dot in (L['dot'], L['dot'] * .5):
        kernel = np.repeat(F, round(dot)) * 2 - 1 if dot >= 2 else None
        if kernel is None: continue
        flat = (img > 128) * 2. - 1
        band = round(7 * dot); sums = np.cumsum(np.vstack([np.zeros(W), flat]), 0); mean = (sums[band:] - sums[:-band]) / band
        wide = min(W, 400); score = np.stack([np.correlate(r[:wide], kernel, 'valid') for r in mean]) / len(kernel)
        for _ in range(2):
            y, x = np.unravel_index(score.argmax(), score.shape)
            if score[y, x] < .9: break
            out.append((y - 2 * dot, float(x), dot)); score[max(0, y - round(ROWS * dot * .7)):y + round(ROWS * dot * .7)] = -1
        if len(out) == 2: return sorted(out)
        out = []
    return None

# The video softens single pixels, so a dot is the mean of its middle.
MIDDLE = (.25, .5, .75)
def read(img, place, at, count):
    top, left, dot = place; value = 0
    for k in range(count):
        x0 = left + (len(F) + (at + k) * COLS) * dot; y0 = top + 2 * dot
        across = [((np.arange(n) + part) * dot).astype(int)[:, None] for n in (7, COLS - 1) for part in MIDDLE]
        ys = int(y0) + np.hstack(across[:len(MIDDLE)]).ravel(); xs = int(x0) + np.hstack(across[len(MIDDLE):]).ravel()
        if ys[-1] >= img.shape[0] or xs[-1] >= W: return None
        dots = img[np.ix_(ys, xs)].reshape(7, len(MIDDLE), COLS - 1, len(MIDDLE)).mean((1, 3))
        seen = (dots > 128) + 0.; wrong = np.abs(glyphs - seen).sum((1, 2)); d = int(wrong.argmin())
        if wrong[d]: return None
        value = value * 10 + d
    return value

def number(img, place, parts):
    value = 0
    for at, count in parts:
        part = read(img, place, at, count)
        if part is None: return None
        value = value * 10 ** count + part
    return value

films, place, before, same_view = [], None, None, 0; size = W * (STRIP + SH)
while True:
    raw = pipe.stdout.read(size)
    if len(raw) < size: break
    img = np.frombuffer(raw, np.uint8).reshape(-1, W); top, small = img[:STRIP], img[STRIP:, :SW].astype(int)
    place = place or find(top)
    r = dict(clock=None, tick=None, picture=None, inside=None)
    if place: r = {k: number(top, place[k == 'inside'], L['fields'][k]) for k in r}
    cut = SH * STRIP // H // 2; r['moved'] = None if before is None else float(np.abs(small[cut:] - before[cut:]).mean()); before = small; films.append(r)
pipe.wait()
if len(films) != len(pts): sys.exit(f'{len(films)} pictures decoded, {len(pts)} times: cannot be compared')
for r, t in zip(films, pts): r['film'] = t * 1000
faults = []; add = lambda kind, i, text: faults.append(dict(kind=kind, at=round(films[i]['film'] / 1000, 3), text=text))
good = [i for i, r in enumerate(films) if None not in (r['clock'], r['tick'], r['picture'], r['inside'])]
for i in range(len(films)):
    if i not in set(good) if len(good) < 50 else films[i]['tick'] is None or films[i]['clock'] is None or films[i]['picture'] is None or films[i]['inside'] is None: add('unreadable', i, 'the numbers cannot be read')
for i in good:
    r, w = films[i], rows.get(films[i]['tick'])
    if not w: add('not in log', i, f"turn {r['tick']} is not in the log"); continue
    if int(w['clock']) != r['clock'] or w['picture'] != r['picture']: add('not as logged', i, f"turn {r['tick']}: film {r['clock']} ms picture {r['picture']}, log {int(w['clock'])} ms picture {w['picture']}")
    if r['inside'] != r['picture']: add('numbers differ', i, f"clock line says picture {r['picture']}, the picture itself {r['inside']}")
offset = float(np.median([films[i]['film'] - films[i]['clock'] for i in good])) if good else 0
for p, i in zip(good, good[1:]):
    b, r = films[p], films[i]; step = r['tick'] - b['tick']
    if step == 0: add('doubled', i, f"turn {r['tick']} is there twice")
    elif step < 0: add('backwards', i, f"turn {b['tick']} then {r['tick']}")
    elif step > 1: add('missing', i, f"{step - 1} turns between {b['tick']} and {r['tick']}: pictures {b['picture'] + 1} to {r['picture'] - 1}" if r['picture'] - b['picture'] > 1 else f"{step - 1} turns between {b['tick']} and {r['tick']}, no picture among them")
again = {i for p, i in zip(good, good[1:]) if films[i]['tick'] == films[p]['tick']}
for i in good:
    if i in again: continue
    late = films[i]['film'] - films[i]['clock'] - offset
    if abs(late) > .75 * turn: add('late' if late > 0 else 'early', i, f"turn {films[i]['tick']} is {late:+.1f} ms from its place")
# The film's time against the page's clock over its whole length: one second of film is one second of life
drift = 0.
if len(good) > 2:
    x = np.array([films[i]['clock'] for i in good], float); y = np.array([films[i]['film'] for i in good]); drift = float(np.polyfit(x - x[0], y - y[0], 1)[0] - 1)
    if abs(drift) * (x[-1] - x[0]) > turn: add('wrong speed', good[-1], f'film time runs {drift * 100:+.3f} % against the clock')
length = (films[good[-1]]['film'] - films[good[0]]['film']) / 1000 if len(good) > 1 else 0; seen = [films[i] for i in good]
new = [r for b, r in zip(seen, seen[1:]) if r['picture'] != b['picture']]; gaps = np.diff([r['film'] for r in new]) if len(new) > 1 else np.array([0.])
still = sum(1 for r in new if r['moved'] is not None and r['moved'] < .002)
kinds = {k: sum(f['kind'] == k for f in faults) for k in dict.fromkeys(f['kind'] for f in faults)}
told = dict(film_pictures=len(films), seconds=round(length, 3), engine_pictures_on_film=len(new) + bool(seen), engine_pictures_a_second=round(len(new) / length, 2) if length else 0,
            longest_gap_ms=round(float(gaps.max()), 2), new_number_same_view=still, film_minus_clock_ms=round(offset, 2), speed_error_percent=round(drift * 100, 4), faults=kinds, film_agrees_with_log=not faults)
print(json.dumps(told, indent=1)); [print(f"{f['at']:9.3f} s  {f['kind']}: {f['text']}") for f in faults[:40]]; len(faults) > 40 and print(f'and {len(faults) - 40} more')
if a.json: json.dump(dict(told, all=faults, pictures=films), open(a.json, 'w'))
sys.exit(bool(faults))
