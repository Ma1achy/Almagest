/**
 * Small lamps of things: glowing plants, midges, windows. A kind says where its own are (`Kind.lamps`); they light the ground and all things near, a face by how it is turned to each. Nothing throws a
 * shadow from them. Those that are far off stand together as one. The list lies behind that of the mist (mist.ts) in the air's buffer.
 */
import { AIR_FLOATS, MOST_LAMPS, AirRows } from '../../photometric/body/air';
import type { Bands } from '../../photometric/body/frame';
import { planckFloats, PLANCK, substanceFloats } from '../matter/table';
import { SUBSTANCES, substance } from '../matter/substances';
import type { V3 } from '../matter/types';
import type { Seen } from '../items';

/** On the thing's own axes, m: place, width, and the light it sends each way as W sr-1 at 610, 550 and 465 nm on the old makers' scale, where the Sun over the Earth is 19.6 on a face turned to it. */
export interface Lamp { p: V3; r: number; i: V3 }
interface Group { at: [number, number, number]; r2: number; i: [number, number, number]; w: number }
const OLD_SUN = 19.6, OLD_SUN_OMEGA = 6.794e-5 * 0.959;
/** Lamps in one box a seventh as wide as it is far off count as one. */
const TOGETHER = 7;
/** Rows of the list from the eye on the view's axes, those that give most light first; `at`: where lights of three colours go in the bands. */
export function lampsOf(all: Iterable<Seen>, most = MOST_LAMPS): Group[] {
  const boxes = new Map<string, Group>();
  for (const { entry, at, axes } of all) for (const l of entry.kind.lamps?.(entry.item.data) ?? []) {
    const p = [0, 1, 2].map(k => at[k]! + l.p[0] * axes[0][k]! + l.p[1] * axes[1][k]! + l.p[2] * axes[2][k]!) as Group['at'], d = Math.hypot(...p), wide = 2 ** Math.floor(Math.log2(Math.max(d, 0.5) / TOGETHER)), w = l.i[0] + l.i[1] + l.i[2];
    // Boxes lie still on the thing's axes, and do not swim with the view.
    const key = `${entry.key}|${wide}|${l.p.map(x => Math.floor(x / wide)).join()}`, g = boxes.get(key);
    if (w <= 0) continue;
    if (!g) { boxes.set(key, { at: p, r2: l.r * l.r, i: [...l.i], w }); continue; }
    const s = w / (g.w + w), off = Math.hypot(p[0] - g.at[0], p[1] - g.at[1], p[2] - g.at[2]);
    g.r2 = g.r2 * (1 - s) + l.r * l.r * s + s * (1 - s) * off * off; g.w += w;
    for (let k = 0; k < 3; k++) { g.at[k]! += s * (p[k]! - g.at[k]!); g.i[k]! += l.i[k]!; }
  }
  const worth = (g: Group) => g.w / (g.at[0] ** 2 + g.at[1] ** 2 + g.at[2] ** 2 + g.r2 + 1);
  return [...boxes.values()].sort((a, b) => worth(b) - worth(a)).slice(0, most);
}
const LAMPS = AirRows.float('lamps') - AIR_FLOATS, bandsOf = new WeakMap<Bands, number[][]>();
/** What one unit of each of the three colours is in the bands. */
function coloursIn(bands: Bands): number[][] {
  let c = bandsOf.get(bands);
  if (!c) {
    const p = planckFloats(bands), x = Math.log(5772 / PLANCK.from) / Math.log(PLANCK.to / PLANCK.from) * (PLANCK.steps - 1), i = Math.floor(x), sun = [0, 1, 2].map(k => Math.exp(p[4 * i + k]! + (p[4 * i + 4 + k]! - p[4 * i + k]!) * (x - i)) * OLD_SUN_OMEGA / OLD_SUN);
    bandsOf.set(bands, c = [1, 2, 3].map(n => substanceFloats(SUBSTANCES[substance(`maker colour ${n}`)]!, bands).slice(0, 3).map((s, k) => s * sun[k]!)));
  }
  return c;
}
/** Into the list that mist.ts `mistRows` began. */
export function lampRows(f: Float32Array, list: readonly Group[], bands: Bands): void {
  const c = coloursIn(bands);
  f[2] = list.length;
  list.forEach((g, n) => f.set([...g.at, Math.sqrt(g.r2), ...[0, 1, 2].map(k => g.i[0] * c[0]![k]! + g.i[1] * c[1]![k]! + g.i[2] * c[2]![k]!), 0], LAMPS + 8 * n));
}
