"""The picture sheets. sheets.py WHICH RUNS_DIR THEIRS_DIR OUT_DIR   WHICH: pwn wind remnant pillars shapes light"""
import sys, os, json, glob, numpy as np; H = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [H, H + '/ref', H + '/sim', H + '/light']
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt; from PIL import Image, ImageDraw, ImageFont; import laws
which, RUN, TH, OUT = sys.argv[1:5]; C = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17']; INK, SOFT = '#191919', '#666666'
plt.rcParams.update({'font.size': 13, 'axes.edgecolor': '#cccccc', 'axes.labelcolor': SOFT, 'xtick.color': SOFT, 'ytick.color': SOFT, 'text.color': INK, 'axes.spines.top': False, 'axes.spines.right': False, 'axes.grid': True, 'grid.color': '#eeeeee', 'lines.linewidth': 2, 'legend.frameon': False, 'axes.titlelocation': 'left', 'axes.titlesize': 14})
FONT = ImageFont.truetype(os.path.join(matplotlib.get_data_path(), 'fonts/ttf/DejaVuSans.ttf'), 22)
def tone(im, g=.45, p=99.6): return ((im / max(np.percentile(im, p), 1e-30)).clip(0, 1) ** g * 255).astype(np.uint8)
def two(a, g=.45):          # two line groups: low ions red, [O III] teal
    k = np.percentile(a.sum(-1), 99.6); a = (a / k).clip(0, None); rgb = a[..., :1] * np.array([1, .30, .24]) + a[..., 1:2] * np.array([.10, .80, .66]); return (rgb.clip(0, 1) ** g * 255).astype(np.uint8)
def sheet(cells, name, cols):
    W = cells[0][0].shape[0]; rows = -(-len(cells) // cols); o = Image.new('RGB', (cols * W, rows * W)); d = ImageDraw.Draw(o)
    for i, (im, t) in enumerate(cells): x, y = i % cols * W, i // cols * W; o.paste(Image.fromarray(im).convert('RGB').resize((W, W), Image.LANCZOS), (x, y)); d.text((x + 14, y + 10), t, fill=(225, 225, 225), font=FONT)
    o.save(f'{OUT}/{name}.png')
def light(f, wind=0, cut=2.0):
    from view import load; q, dx, t = load(f); w = q[2] / q[0]; n = q[0].shape[0]; g = (np.arange(n) + .5) / n; r2 = g[:, None, None] ** 2 + g[None, :, None] ** 2 + g[None, None, :] ** 2
    am = np.where(r2 < wind ** 2, 1 / r2, .08) if wind else np.median(q[0][-6:, -6:, -6:]); return np.where((w < .35) & (q[0] > cut * am), q[0] ** 2, 0), (np.where(w > .5, 1, 0).mean() * 8 / 4.18879) ** (1 / 3)
def raw(f, W, ch): return np.fromfile(f, np.float32).reshape(W, W, ch)
if which == 'pwn':
    import net; from view import picture, frame; cells = []; big = sorted(glob.glob(RUN + '/p192.[0-9].bin')) or sorted(glob.glob(RUN + '/p128.[0-9].bin'))
    for f, a in ((big[3], 'middle'), (big[-1], 'late')): e, R = light(f, cut=2.5); cells.append((tone(picture(e, 1000, 1.4 * R)), f'our 3D run, {a}: an eighth, mirrored'))
    A, B, F = frame(5)
    for age, t in ((.45, 'middle'), (.8, 'late')): M, p = net.maps(3, 1800, count=130, split=4, age=age); cells.append((two(net.picture(M, p, 1000, 1.45, A, B, F, np.array([0, 0, 1.]), 1.35, steps=900)), f'replacement formula, {t}'))
    for s in (1, 2): a = raw(f'{TH}/pwnbig_{s}.f32', 1000, 3); cells.append((two(a), f'cloud/remnants as it stands, seed {s} (threads only)'))
    sheet([cells[i] for i in (0, 2, 4, 1, 3, 5)], '1-pulsar-nebula', 3)
if which == 'wind':
    from view import picture; cells = []
    for k in (1, 2, 3): e, R = light(f'{RUN}/wA.{k}.bin', .55); cells.append((tone(picture(e, 1000, min(1.45 * R, 1.25))), f'our run, bubble at {R / .55:.2f} of the slow wind'))
    for s in (1, 3, 5): cells.append((two(raw(f'{TH}/windbig_{s}.f32', 1000, 3)), f'cloud/remnants as it stands, seed {s}'))
    sheet(cells, '2-wind-bubbles', 3)
if which == 'remnant':
    from view import picture, load; cells = []
    for f, t in (('snr1.0', '0.25'), ('snr1.1', '0.7'), ('snr1.2', '1.3')): q, dx, _ = load(f'{RUN}/{f}.bin'); cells.append((tone(picture(np.maximum(q[4], 0), 1000, 1., eighth=False)), f'our run, lumpy gas, age {t} of shell time: all cooling light'))
    for s in (2, 3, 5): cells.append((two(raw(f'{TH}/oldbig_{s}.f32', 1000, 3)), f'cloud/remnants as it stands, seed {s}: H-alpha, [O III]'))
    sheet(cells, '3-remnants', 3)
if which == 'pillars':
    from fields import load; cells = []
    def pic(f):
        q, dx, t = load(f); rho, x = q[0], np.clip(q[3] / q[0], 0, 1)
        if rho.shape[0] > 1: s = rho.shape[0]; e = (rho * x) ** 2; tau = np.cumsum(rho * (1 - x) * dx * 3.09e18 / 1.9e21, 0); em = (e * np.exp(-.8 * tau)).sum(0); back = .012 * np.percentile(em, 97) * 0; im = em
        else: im = (rho[0] * x[0]) ** 2 + 0; im = im * np.exp(-np.minimum(rho[0] * (1 - x[0]) * 1e-4, 4))
        n = im.shape[0]; i0 = im.shape[1] - n; best = max(range(0, im.shape[1] - n + 1, 8), key=lambda a: np.abs(np.diff(np.log(im[:, a:a + n] + im.max() * 1e-4), axis=0)).sum()); return np.array(Image.fromarray(tone(im[:, best:best + n], .4, 99.3)).resize((1000, 1000), Image.BICUBIC)), t * .9778
    fs = [x for x in (f'{RUN}/pA.1.bin', f'{RUN}/pB.0.bin', f'{RUN}/pB.1.bin') if os.path.exists(x)] + [f'{RUN}/k1.2_1.1.bin', f'{RUN}/k1.2_2.2.bin', f'{RUN}/k1.8_1.1.bin']
    for f in fs[:6]: im, t = pic(f); cells.append((im, f"{'3D' if '/p' in f else '2D slice'}, light from the left, {t:.2f} Myr"))
    sheet(cells[:len(cells) // 3 * 3], '4-pillars', 3)
if which == 'shapes':
    import pn_shape as P; fig = plt.figure(figsize=(32, 10), dpi=100); gs = fig.add_gridspec(1, 3, wspace=.12); sub = gs[0].subgridspec(1, 4, wspace=.25); ax = [None, fig.add_subplot(gs[1]), fig.add_subplot(gs[2])]
    th = (np.arange(60) + .5) / 60 * np.pi / 2
    for i, g in enumerate((.5, .2, .05, .01)):
        a = fig.add_subplot(sub[i]); f = sorted(glob.glob(f'{RUN}/e_{g}_0.5.?.bin'))[-1]; R, _ = P.outline(f); R = R / np.nanmedian(R[-6:])
        for v, st, c, l in ((R, '-', C[0], '2D run'), (laws.surface(np.cos(th), g, .5), '-', C[1], 'power 0.47 (ours)'), (P.law(np.cos(th), g, .5) ** -.2, '--', INK, 'power 1/5 (now)')): a.plot(v * np.sin(th), v * np.cos(th), st, color=c, label=l)
        a.set_xlim(0, 2.5); a.set_ylim(0, 9.5); a.set_aspect('equal'); a.set_title(('Bubble outline over waist radius\n' if i == 0 else '\n') + f'pole {g} of equator'); a.set_xlabel('from axis')
        if i == 0: a.legend(loc='upper left', fontsize=11); a.set_ylabel('height')
    import re; b = ax[1]; x = np.linspace(1.05, 250, 300); b.plot(x, laws.finger_length(x), color=C[0], label='fitted law')
    from shell_stats import stats
    for n, c in (('p128', C[1]), ('pS', C[2]), ('p192', C[3])):
        log = f'{RUN}/{n}.txt' if n == 'p128' else f'{RUN}/qd.txt' if n == 'p192' else f'{RUN}/qa.txt'; T = [float(m) for m in re.findall(rf'^{n} shot \d+ step \d+ t \S+ real (\S+)', open(log).read(), re.M)]; pts = []
        for k, t in enumerate(T):
            if os.path.exists(f'{RUN}/{n}.{k}.bin'): s = stats(f'{RUN}/{n}.{k}.bin')[0]; pts.append((t, max(s['reach'] - 1 + s['finger98'], 0), s['nodes']))
        if pts: p = np.array(pts); b.plot(p[:, 0], p[:, 1], 'o', ms=10, color=c, label={'p128': '128 cells, lumpy 20 %', 'pS': '128 cells, lumpy 3 %', 'p192': '192 cells, lumpy 20 %'}[n]); print(n, np.round(p, 3).tolist())
    b.set_xscale('log'); b.set_ylim(0, .45); b.legend(); b.set_title('Pulsar nebula: head to finger tip, over the radius'); b.set_xlabel('age over the time the push began'); b.set_ylabel('length / radius')
    c = ax[2]; from snr_stats import stats as ss
    for i, s in enumerate((.5, 1., 1.5)): v = [ss(f'{RUN}/snr{i}', f'{RUN}/t{i}.bin', k) for k in range(4)]; A = [q['t_kyr'] / 44 for q in v]; c.plot(A, [q['light_vs_density'] for q in v], '-o', ms=9, color=C[i], label=f'light against density met, rms ln n {s}'); c.plot(A, [q['slope'] for q in v], '--s', ms=8, color=C[i])
    x = np.linspace(.1, 2, 100); c.plot(x, -laws.density_power(x), color=INK, lw=1.5, label='law for the power of R (squares, dashed)'); c.axhline(0, color='#999999', lw=1); c.legend(); c.set_title('Remnants in lumpy gas: which directions shine (circles, correlation)\nand how the radius follows the density met (squares, power)'); c.set_xlabel('age over shell formation age')
    plt.savefig(f'{OUT}/5-shapes-and-laws.png', bbox_inches='tight')
if which == 'light':
    Z = json.load(open(H + '/tables/zones.json')); fig, ax = plt.subplots(2, 3, figsize=(30, 20), dpi=100); s = Z[0]['s']
    a = ax[0, 0]
    for i, T in enumerate((32000, 36000, 40000, 45000)): z = [q for q in Z if q['kind'] == 'hii' and q['Tstar'] == T and q['n'] == 300][0]; a.plot(s, z['overHb']['O3_5007'], color=C[i], label=f'star {T:,} K')
    x = np.linspace(0, 1, 200); hi = 1 / (1 + np.exp((.35 - x) / .08)) / .649; a.plot(x, hi, '--', color=INK, label='renderer now (same for every star; mean 1)'); a.set_title('Star-forming region: [O III] 5007 over H-beta by share of light left'); a.legend(); a.invert_xaxis(); a.set_xlabel('share of ionising photons left (star side at left)')
    a = ax[0, 1]
    for i, T in enumerate((60000, 90000, 130000, 180000)): z = [q for q in Z if q['kind'] == 'pn' and q['Tstar'] == T and q['n'] == 1000][0]; a.plot(s, z['overHb']['O3_5007'], color=C[i], label=f'star {T:,} K'); a.plot(s, np.array(z['overHb']['N2_6584']), '--', color=C[i], lw=1.5)
    a.axhline(13 / 1.34, color=INK, lw=1.5, ls=':', label='renderer now, [O III] at most'); a.legend(); a.invert_xaxis(); a.set_title('Planetary nebula, 1000 per cm3: [O III] 5007 (solid), [N II] 6584 (dashed) over H-beta'); a.set_xlabel('share of ionising photons left')
    a = ax[0, 2]; L = json.load(open(H + '/tables/layers.json')); h = [q for q in L if q['cut'] == 0]; pos = np.arange(3)
    for i, T in enumerate((50000, 100000, 150000)): a.plot(pos + (i - 1) * .08, [q['N2_over_O3'] for q in h if q['Tstar'] == T], 'o', ms=12, color=C[i], label=f'balance, star {T:,} K')
    th = []
    for f in sorted(glob.glob(f'{TH}/pn_*.f32')):
        j = json.load(open(f + '.json'))
        if j['kind'] in ('round', 'elliptical'): from measure import centre_radius; from check_object import mean_radius; im = raw(f, 400, 5); c, R = centre_radius(im[..., 2]); th.append(mean_radius(im[..., 3], c, R) / mean_radius(im[..., 1], c, R))
    a.plot(np.full(len(th), 3.) + np.linspace(-.2, .2, len(th)), th, 's', ms=10, color=C[3], label='cloud/planetary, round and elliptical seeds'); a.axhline(1, color='#999999', lw=1); a.set_xticks([0, 1, 2, 3], ['hollow 0.2', 'hollow 0.5', 'hollow 0.75', 'their pictures']); a.set_title('How far [N II] lies outside [O III]: ratio of mean radii'); a.legend(); print('their N2/O3 radii', np.round(th, 3))
    import shock as K; a = ax[1, 0]; v = np.array([55, 60, 65, 70, 75, 80, 90, 100, 110, 120, 140, 160, 200]); a.plot(v, [K.run(x)['o3'] for x in v], '-o', ms=7, color=C[0], label='made while cooling (light/shock.py)'); w = np.linspace(50, 200, 200); a.plot(w, K.ts(w), '--', color=INK, label='renderer now (remnant.ts)'); a.plot(w, laws.shock_o3(w), color=C[1], label='replacement'); a.axhline(2.22, color=C[2], lw=1.5, ls=':', label='Cygnus Loop, whole remnant (LAMOST)'); a.legend(); a.set_title('[O III] 5007 over H-beta behind a shock'); a.set_xlabel('shock speed, km/s')
    a = ax[1, 1]; m = [('5007', 3.84, 'O3_5007')]; z = [q for q in Z if q['kind'] == 'hii' and q['n'] == 5000]; keys = ['O3_5007', 'O2_3727', 'N2_6584', 'S2_6716', 'S2_6731', 'O1_6300']; 
    for i, q in enumerate(z[1:]): a.plot(range(len(keys)), [q['totals'][k] for k in keys], 'o', ms=11, color=C[i], label=f"balance, {q['Tstar']:,} K, 5000 per cm3")
    a.plot([0], [3.84], 's', ms=14, mfc='none', mew=2.5, color=INK, label='Orion nebula, measured (Esteban 2004, extract)'); a.set_yscale('log'); a.set_xticks(range(len(keys)), ['[O III] 5007', '[O II] 3727', '[N II] 6584', '[S II] 6716', '[S II] 6731', '[O I] 6300']); a.legend(); a.set_title('Whole region over H-beta, beside the Orion nebula')
    a = ax[1, 2]; Ts = (40000, 60000, 90000, 130000, 180000)
    for i, n in enumerate((5000, 1000, 200)): q = [z for z in Z if z['kind'] == 'pn' and z['n'] == n]; a.plot([z['totals']['He2_4686'] for z in q], [z['totals']['O3_5007'] for z in q], '-o', ms=9, color=C[i], label=f'balance, {n} per cm3, 40,000 to 180,000 K')
    hx, hy = [], []
    for f in sorted(glob.glob(f'{TH}/pn_*.f32')): t = raw(f, 400, 5).sum((0, 1)); hx.append(t[0] / t[2]); hy.append(t[1] / t[2] / 1.34)
    a.plot(hx, hy, 's', ms=9, color=C[3], label='cloud/planetary, seeds 1-24'); a.legend(); a.set_title('Planetary nebulae: [O III] 5007 against He II 4686, over H-beta'); a.set_xlabel('He II 4686 / H-beta'); print('their O3 median', np.median(hy), 'He2', np.median(hx))
    plt.tight_layout(); plt.savefig(f'{OUT}/6-light.png')
