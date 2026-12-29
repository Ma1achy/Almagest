// source: cloud/rings-ice-2 ringrecord.py (bands)
import type { Ring } from '../../../universe/systems/record';
import type { RingOriginRecord } from '../../../universe/births/gives';
import { interp } from '../../../core/math/table';
import { LAM } from '../../../engine/simulate/light/visible-bands';
import { neptune, noise, rock, saturn, step, uranus, wide, young, type Rings } from './systems';

const KNOWN = { saturn, uranus, neptune, rock, young, wide } as const;
const AT = [.40, .46, .52, .58, .64, .70], tint = (v: readonly number[]) => LAM.map(l => interp(l, AT, v));
const CLEAN = tint([.60, .76, .87, .95, 1, 1.02]), STAINED = tint([.92, .95, .98, 1, 1.02, 1.03]), STONE = tint([.50, .64, .78, .90, 1, 1.05]);

function made(r: Ring, radiusM: number, origin?: RingOriginRecord, n = 8192): Rings {
  const a0 = (origin?.innerM ?? r.inner) / radiusM, a1 = (origin?.outerM ?? r.outer) / radiusM;
  const depth = origin?.opticalDepth ?? r.depth, ice = origin?.matter.waterIceShare ?? r.ice;
  const wide = a1 - a0, dr = wide / (n - 1), e = .012 * wide, tau = new Float64Array(n), w = new Float64Array(n * LAM.length);
  const thin = depth < .01, bright = ice >= .5, colour = bright ? CLEAN : ice > 0 ? STAINED : STONE;
  const sent = bright ? .1 + .78 * ice : ice > 0 ? .06 : .4;
  const gaps = (origin?.features ?? []).filter(feature => feature.kind === 'gap').map(feature => ({
    inner: (feature.radiusM - feature.widthM / 2) / radiusM,
    outer: (feature.radiusM + feature.widthM / 2) / radiusM,
    amplitude: feature.amplitude,
  }));
  for (let i = 0; i < n; i++) {
    const x = a0 + dr * i, broad = noise((x - a0) / (wide / 9), r.seed, 7, .72), fine = noise((x - a0) / (wide / 60), r.seed + 7, 7, .8);
    let t = depth * Math.exp(.5 * broad + .16 * fine) * step(x, a0 + 3 * e, e) * step(-x, -a1 + 3 * e, e);
    for (const { inner, outer, amplitude } of gaps) t *= 1 - amplitude * step(x, inner, dr) * step(-x, -outer, dr);
    tau[i] = t;
    const own = 1 - (1 - sent) * Math.exp(-.3 * (.6 * broad + .4 * fine));
    for (let l = 0; l < LAM.length; l++) w[i * LAM.length + l] = Math.min(Math.max(own * colour[l]!, .01), .97);
  }
  return { name: 'made', km: radiusM / 1e3, sheets: [{ r0: a0, dr, tau, w, dust: new Float64Array(n).fill(thin ? .6 : .04), thick: 0, wDust: tint([.7, .8, .88, .94, 1, 1.02]) }], kind: 0, par: [0, 0, 0, 0], power: bright ? 3.09 : 2.6, surge: .5 };
}
export const ringsOf = (r: Ring & { readonly origin?: RingOriginRecord }, radiusM: number, origin = r.origin): Rings => r.like ? KNOWN[r.like]() : made(r, radiusM, origin);
