import { crustOf } from '../../../../makers/land/history/crust';
/** What the ground's history leaves at a place, from a table over slope, height and the sand that comes by: 640 histories a world, read between. */
import { SPOT } from '../../../../makers/land/history/conditions.ts';
import { historyOf, live } from '../../../../makers/land/history/index.ts';
import { palette } from '../../../../makers/land/history/operators.ts';
import { get } from '../../../../makers/land/history/state.ts';
import { STONES } from '../../../../makers/land/history/stone.ts';
import { WORLDS, type World as Climate } from '../../../../makers/land/history/world.ts';
import { clamp } from '../../../../makers/land/noise';

export const ROCKS = ['basalt', 'sandstone'] as const;
/** Tangent of the slope; sand the wind brings, 0 to 1; height, m. */
const SLOPE = [0, 0.1, 0.2, 0.35, 0.5, 0.7, 1, 1.5], SAND = [0, 0.01, 0.03, 0.06, 0.12, 0.25, 0.5, 1], HEIGHT = [-8000, 0, 8000, 16000, 24000];
/** Shares of the ground: bare rock, dust, moving sand; the rest is soil. Then the share under stones. */
const FIELDS = 4;
export type Weathered = Float64Array;

/** A dry world with thin air, as the ground's history knows it. The land says its gravity and age. */
export const climateOf = (land: { gravity: number; oldestGyr: number; crust?: Climate['crust'] }): Climate => ({ ...WORLDS.mars!, ...land.crust && { crust: land.crust }, g: land.gravity, age: land.oldestGyr * 1e9 });

export function weathered(w: Climate, years = 1e8): Weathered {
  const out = new Float64Array(ROCKS.length * HEIGHT.length * SAND.length * SLOPE.length * FIELDS);
  let i = 0;
  const crust = w.crust && crustOf(w.crust);
  for (const name of ROCKS) {
    const rock = crust ? { ...STONES[name], iron: crust.shares.Fe } : STONES[name];
    const past = historyOf(w, rock, years), colours = palette(w, rock);
    for (const z of HEIGHT) for (const sand of SAND) for (const slope of SLOPE) {
      const s = live(w, rock, { ...SPOT, z, sand, slope, gx: 0, gy: 0 }, past, colours), loose = 1 - Math.exp(-get(s, 'cover') / 0.03), moving = loose * get(s, 'ripH'), dust = (1 - moving) * get(s, 'dust');
      out[i++] = (1 - loose) * (1 - dust); out[i++] = dust; out[i++] = moving; out[i++] = get(s, 'stones');
    }
  }
  // Sand comes unevenly to the places in a texel, by a factor of 3 either way: each row is a mean over such places, so cover goes over from one to the other by degrees.
  const mean = new Float64Array(out.length);
  for (let rock = 0; rock < ROCKS.length; rock++) for (let c = 0; c < HEIGHT.length; c++) for (let b = 0; b < SAND.length; b++) for (let a = 0; a < SLOPE.length; a++)
    SPREAD.forEach(([k, q]) => lies(out, rock, SLOPE[a]!, SAND[b]! * k, HEIGHT[c]!, q, mean.subarray((((rock * HEIGHT.length + c) * SAND.length + b) * SLOPE.length + a) * FIELDS)));
  return mean;
}
/** Of a lognormal spread of e^1.1: factors of the mean, and their shares. */
const SPREAD = [[0.12, 0.12], [0.3, 0.23], [0.6, 0.3], [1.3, 0.23], [3.6, 0.12]] as const;

const place = (at: readonly number[], x: number): number => {
  const v = clamp(x, at[0]!, at[at.length - 1]!);
  let i = 0;
  while (i < at.length - 2 && v > at[i + 1]!) i++;
  return i + (v - at[i]!) / (at[i + 1]! - at[i]!);
};
/** Adds `weight` times what lies there to `out`. */
export function lies(t: Weathered, rock: number, slope: number, sand: number, z: number, weight: number, out: Float64Array): void {
  const a = place(SLOPE, slope), b = place(SAND, sand), c = place(HEIGHT, z), ia = Math.min(Math.floor(a), SLOPE.length - 2), ib = Math.min(Math.floor(b), SAND.length - 2), ic = Math.min(Math.floor(c), HEIGHT.length - 2), fa = a - ia, fb = b - ib, fc = c - ic;
  for (let k = 0; k < 8; k++) {
    const q = weight * (k & 1 ? fa : 1 - fa) * (k & 2 ? fb : 1 - fb) * (k & 4 ? fc : 1 - fc), o = (((rock * HEIGHT.length + ic + (k >> 2)) * SAND.length + ib + (k >> 1 & 1)) * SLOPE.length + ia + (k & 1)) * FIELDS;
    if (q) for (let f = 0; f < FIELDS; f++) out[f]! += q * t[o + f]!;
  }
}
