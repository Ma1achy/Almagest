/** The rings of a planet's record as sheets. A record that names one of the known systems is that system; any other is made from its edges, depth, ice and seed (ringrecord.py `bands` of cloud/rings-ice-2, in the light of the same law). */
import type { Ring } from '../../../universe/systems/record';
import { banded, ERID } from './matter';
import { LAM, interp, neptune, noise, rock, saturn, step, uranus, wide, young, type Rings } from './systems';

const KNOWN = { saturn, uranus, neptune, rock, young, wide } as const;
/** Told as bands of matter (matter.ts). */
const BANDED = { erid: ERID } as const;
const hash = (n: number, seed: number) => { let x = Math.imul(n, 374761393) + Math.imul(seed, 668265263) >>> 0; x = Math.imul(x ^ x >>> 13, 1274126177) >>> 0; return ((x ^ x >>> 16) >>> 0) / 4294967295; };
const AT = [.40, .46, .52, .58, .64, .70], tint = (v: readonly number[]) => LAM.map(l => interp(l, AT, v));
/** Clean ice, ice stained as dark as charcoal, rock. */
const CLEAN = tint([.60, .76, .87, .95, 1, 1.02]), STAINED = tint([.92, .95, .98, 1, 1.02, 1.03]), STONE = tint([.50, .64, .78, .90, 1, 1.05]);

/** Depth against radius: ringlets of every size, soft ends, gaps cleared by small moons. */
function made(r: Ring, a0: number, a1: number, km: number, n = 8192): Rings {
  const wide = a1 - a0, e = .012 * wide, tau = new Float64Array(n), w = new Float64Array(n * LAM.length), thin = r.depth < .01, bright = r.ice >= .5, thick = Math.min(1, 4 * r.depth);
  const gaps = Array.from({ length: 1 + Math.floor(3 * hash(1, r.seed)) }, (_, k) => [a0 + wide * (.15 + .75 * hash(10 + k, r.seed)), wide * (.004 + .025 * hash(20 + k, r.seed) ** 2)] as const), colour = bright ? CLEAN : r.ice > 0 ? STAINED : STONE, sent = bright ? .1 + .78 * r.ice : r.ice > 0 ? .06 : .4;
  for (let i = 0; i < n; i++) {
    const x = a0 + wide * i / (n - 1), broad = noise((x - a0) / (wide / 9), r.seed, 7, .72), fine = noise((x - a0) / (wide / 60), r.seed + 7, 7, .8);
    let t = r.depth * Math.exp(.5 * broad + .16 * fine) * step(x, a0 + 3 * e, e) * step(-x, -a1 + 3 * e, e);
    for (const [at, h] of gaps) t *= 1 - .995 * thick * step(x, at - h, .0015 * wide) * step(-x, -at - h, .0015 * wide);
    tau[i] = t;
    const own = 1 - (1 - sent) * Math.exp(-.3 * (.6 * broad + .4 * fine));
    for (let l = 0; l < LAM.length; l++) w[i * LAM.length + l] = Math.min(Math.max(own * colour[l]!, .01), .97);
  }
  return { name: 'made', km, sheets: [{ r0: a0, dr: wide / (n - 1), tau, w, dust: new Float64Array(n).fill(thin ? .6 : .04), thick: 0, wDust: tint([.7, .8, .88, .94, 1, 1.02]) }], kind: 0, par: [0, 0, 0, 0], power: bright ? 3.09 : 2.6, surge: .5 };
}
export const ringsOf = (r: Ring, radiusM: number): Rings => r.like === 'erid' ? banded(BANDED[r.like], radiusM / 1e3) : r.like ? KNOWN[r.like]() : made(r, r.inner / radiusM, r.outer / radiusM, radiusM / 1e3);
