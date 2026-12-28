#!/usr/bin/env python3
"""The star surface of src/kinds/cosmos/star/sun/surface.wgsl, run as it stands on the processor, against the study's kernels at 280 places (known.txt).
check.py [OUT]     needs clang++ and numpy. known.txt was made by known.py and probe.cpp beside the study's own files (cloud/stars-look-3, stars-look)."""
import pathlib, re, subprocess, sys, tempfile
import numpy as np
here = pathlib.Path(__file__).resolve().parent; root = here.parents[3]; out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()); out.mkdir(parents=True, exist_ok=True)
(out / 'in.wgsl').write_text('@group(0) @binding(0) var<uniform> sun: SunRow;\n@group(0) @binding(1) var<storage, read> sun_poles: array<vec4f>;\n' + ''.join((root / 'src' / f).read_text() for f in ('engine/render/study/shaders/star-noise.wgsl', 'kinds/cosmos/star/sun/surface.wgsl')))
subprocess.run([sys.executable, str(root / 'tools/studies/stars/wgsl2cpp/wgsl2cpp.py'), str(out), 'in.wgsl', str(out / 'sun.gen.hpp'), 'sun,sun_poles,sn_noise,sn_fbm,sn_ridge,sn_cells,sn_field,sn_granules,sn_network,sun_surface,sun_kelvin'], check=True, stdout=subprocess.DEVNULL)
t = (out / 'sun.gen.hpp').read_text()
for n in re.findall(r'^struct (\w+) \{', t, re.M):      # a struct made by its name: braces in C++
    i = 0
    while (m := re.compile(r'\b%s\(' % n).search(t, i)):
        j, deep = m.end(), 1
        while deep: deep += {'(': 1, ')': -1}.get(t[j], 0); j += 1
        t = t[:m.end() - 1] + '{' + t[m.end():j - 1] + '}' + t[j:]; i = m.end()
(out / 'sun.gen.hpp').write_text(t); (out / 'run.cpp').write_text('#include "%s/tools/studies/stars/wgsl2cpp/rt.hpp"\n' % root + (here / 'run.cpp').read_text())
subprocess.run(['clang++', '-O2', '-std=c++17', '-w', str(out / 'run.cpp'), '-o', str(out / 'run')], check=True); (out / 'ours.txt').write_text(subprocess.run([str(out / 'run'), str(here / 'known.txt')], check=True, capture_output=True, text=True).stdout)
row = lambda f, k: np.array([[float(x) for x in l.split()[1:]] for l in open(f) if l.startswith(k + ' ')]); bad = []
def hold(name, off, most): print(f'{name:9s} worst {off:.3g}, may be {most:g}'); bad.extend([name] if not off <= most else [])
a, b = row(here / 'known.txt', 'noise')[:, 3:], row(out / 'ours.txt', 'noise'); hold('noise', np.abs(a - b).max(), 2e-5)
a, b = row(here / 'known.txt', 'surface')[:, 4:], row(out / 'ours.txt', 'surface'); assert a.shape == b.shape == (240, 10)
for i, (n, most) in enumerate((('Bx', .05), ('By', .05), ('Bz', .05), ('T, K', 1.), ('faculae', 1e-3), ('umbra', 1e-3), ('penumbra', 1e-3), ('granules', 3e-3), ('network', 1e-4), ('relief', 1e-3))): hold(n, np.abs(a[:, i] - b[:, i]).max(), most)
sys.exit('differs from the study: ' + ', '.join(bad) if bad else 0)
