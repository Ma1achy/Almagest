#!/usr/bin/env python3
"""The two clouds of debris of cloud/rings-ice-2 (ringrecord.py `debris_scene`) as maps for the engine: ring-debris.py OUT OLD PIECES     OLD: folder with ringrecord.py. Needs rustc, numpy.
Writes OUT/NAME.f32 (ring-debris.rs) and OUT/NAME.json; ring-debris.ts packs them."""
import json, pathlib, subprocess, sys, types
import numpy as np
out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True); sys.path.insert(0, sys.argv[2]); sys.modules['swarm'] = types.ModuleType('swarm')
import ringrecord as R
subprocess.run(['rustc', '--edition', '2021', '-O', '-A', 'warnings', str(pathlib.Path(__file__).with_suffix('.rs')), '-o', str(out / 'ring-debris')], check=True)
a = 2.02; vc = a**-.5; ph = 2.1; T = 2 * np.pi * a**1.5; pos, vel = np.array([a * np.cos(ph), a * np.sin(ph), 0]), vc * np.array([-np.sin(ph), np.cos(ph), 0]); inc = np.radians(4.); vel = vel * np.cos(inc) + np.array([0, 0, vc * np.sin(inc)])
young = [[*pos, *vel, .020, .55, .004, 0, 0, 0, .35, 0], [*pos, *(vel * 1.012), .006, .30, .003, 0, 0, 0, .15, 0], [*pos, *(vel * .985), .010, .15, .003, .0, 0, 0, .5, 0]]
age = 5. * 3600; t = age * R.rate(R.SATURN, 1.); nd = np.radians(100.); cross = []
for r in np.linspace(1.57, 2.13, 90):
    for sg in (1, -1):
        x = sg * r * np.array([np.cos(nd), np.sin(nd), 0]); v1 = np.cross([0, 0, 1.], x) / r**1.5; n2 = np.array([np.sin(np.radians(30)) * np.sin(nd), -np.sin(np.radians(30)) * np.cos(nd), np.cos(np.radians(30))]); v2 = -np.cross(n2, x) / r**1.5; cross += [[*x, *(.5 * (v1 + v2)), .16, 1 / 180, .012, 0, t, 0, .8, .12]]
for name, src, time, damp, r1 in (('young', young, 9. * T, .0006, 5.), ('cross', cross, t, 0., 5.)):
    if name == 'cross': np.savetxt(out / 'cross.txt', np.array(src, float), fmt='%.17g'); subprocess.run([str(out / 'ring-debris'), str(out / 'cross.txt'), sys.argv[3], repr(float(time)), repr(R.SATURN.J2), '5.0', '0.0', '1', '1', '1', '1.0', '5.0', str(out / 'cross.f32'), repr(float(nd))], check=True); json.dump(dict(line=float(nd)), open(out / 'cross.json', 'w')); m = np.fromfile(out / 'cross.f32', '<f4'); print('cross', m.size, m.reshape(-1, 3).max(0)); continue
    np.savetxt(out / f'{name}.txt', np.array(src, float), fmt='%.17g'); nr, na = 512, 1120; subprocess.run([str(out / 'ring-debris'), str(out / f'{name}.txt'), sys.argv[3], repr(float(time)), repr(R.SATURN.J2), '5.0', repr(damp), '1', str(nr), str(na), '1.0', str(r1), str(out / f'{name}.f32')], check=True)
    m = np.fromfile(out / f'{name}.f32', '<f4').reshape(na, nr, 5); d = m[..., 0] + m[..., 1]; rr = 1 + (np.arange(nr) + .5) * (r1 - 1) / nr; cell = rr * (r1 - 1) / nr * 2 * np.pi / na; s = np.sqrt(np.maximum(m[..., 3] / np.maximum(d, 1e-12) - (m[..., 2] / np.maximum(d, 1e-12))**2, 0)); on = d > 1e-4
    json.dump(dict(nr=nr, na=na, r0=1., r1=r1), open(out / f'{name}.json', 'w')); print(name, 'area in the map', (d * cell).sum(), 'greatest depth', d.max(), 'depth by hundredths', np.percentile(d[on], [50, 90, 99]).round(4), 'height', np.percentile((m[..., 2] / np.maximum(d, 1e-12))[on], [1, 99]).round(3), 'thickness', np.percentile(s[on], [1, 50, 99]).round(4), 'glow', m[..., 4].max(), 'past the rim', d[:, -2].max())
