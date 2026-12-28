"""far.f32 -> far-table.ts. python pack.py far.f32 ../../far-table.ts (needs numpy)"""
import base64, sys
import numpy as np
a = np.fromfile(sys.argv[1], '<f4').reshape(-1, 10, 128); lo = a.max() * 2**-24
q = np.clip(np.round((np.log2(np.maximum(a, lo)) - np.log2(lo)) / 24 * 65534) + 1, 1, 65535).astype('<u2'); q[a <= lo] = 0
open(sys.argv[2], 'w').write("/** Made by kinds/cosmos/black-hole/rust/examples/far.rs and pack.py: ln2 of the share of pi r_out^2 covered, 16 bits each over 24 octaves above LOW (0: none). [rate][angle][temperature], mean of 8 seeds. */\nexport const LOW = %r;\nexport const TABLE = '%s';\n" % (float(lo), base64.b64encode(q.tobytes()).decode()))
print('last bin in use', max(int(np.nonzero(a[r, g] > 1e-6)[0].max()) for r in range(len(a)) for g in range(10)), 'first bin holds', (a[..., 0] / a.sum(-1)).max())
