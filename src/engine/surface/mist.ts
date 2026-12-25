/**
 * Mist: bodies of drops that light goes into and comes back out of, thinner than a thing and thicker than the air: falling water, and cloud that hangs about one thing.
 * A kind says where its own are (`Kind.mist`); the march of the air takes them in (photometric/body/mist.wgsl), for the ground, the sky, the water's mirror and things alike.
 */
import { AIR_FLOATS, MOST_MIST, WATER_AT } from '../../photometric/body/air';
import type { V3 } from '../matter/types';
import type { Seen } from '../items';

/** On the thing's own axes, z up, m. `fall`: water that leaves a lip at `at`. `puff`: a cloud round `at`. */
export type Mist =
  | { is: 'fall'; at: V3; /** Way out, level. */ out: V3; /** Half the width of the lip; how far it falls. */ half: number; high: number; /** m2/s for each metre of lip; speed at the lip, m/s; pull, m/s2. */ flow: number; speed: number; pull: number; /** m/s */ wind: readonly [number, number]; seed: number }
  | { is: 'puff'; at: V3; half: V3; /** Light lost for each metre at its thickest. */ loss: number; /** Width of its lumps, m. */ lumps: number; seed: number; /** How much flatter it is below its middle than above; left out: 0.9. */ under?: number }
  /** Fog that lies level, thick below and torn above, to an oval edge. */
  | { is: 'layer'; at: V3; half: V3; loss: number; lumps: number; seed: number }
  /** The same everywhere in a ball; `g`: how much of what it throws goes on ahead, 0 to 1. */
  | { is: 'even'; at: V3; half: V3; loss: number; g: number };

export { MOST_MIST };
/** Behind the air's tables (body/mist.wgsl): the count and the clock, then six rows of four for each. */
export const MIST_FLOATS = WATER_AT - AIR_FLOATS;

const SORT: Record<Mist['is'], number> = { puff: 0, fall: 1, layer: 2, even: 3 };
/** How far a fall drifts and spreads to each side by its foot, m (mist.wgsl `mist_fall`; alien-lands more.rs `span`). */
const spread = (m: Extract<Mist, { is: 'fall' }>) => 1.4 * m.half + 0.16 * m.high + Math.hypot(...m.wind) * 0.55 * 60 + 2;
export interface MistSeen { seen: Seen; mist: Mist; /** Its middle from the eye on the view's axes, m, and a radius round it that holds it. */ mid: V3; reach: number; held: number }
/** Those that look largest, the nearest first. The last of a full list are thin, so that none is seen to enter or leave it. */
export function mistsOf(all: Iterable<Seen>, most = MOST_MIST): MistSeen[] {
  const out: (MistSeen & { size: number })[] = [];
  for (const seen of all) for (const mist of seen.entry.kind.mist?.(seen.entry.item.data) ?? []) {
    const own: V3 = mist.is === 'fall' ? [mist.at[0], mist.at[1], mist.at[2] - mist.high / 2] : mist.at, mid = on(seen, own), reach = mist.is === 'fall' ? Math.hypot(spread(mist) * Math.SQRT2, mist.high / 2 + 1) : mist.is === 'layer' ? Math.hypot(Math.max(mist.half[0], mist.half[1]), mist.half[2]) : Math.max(...mist.half);
    out.push({ seen, mist, mid, reach, held: 1, size: reach / Math.max(Math.hypot(...mid), reach) });
  }
  out.sort((a, b) => b.size - a.size || (a.seen.entry.key < b.seen.entry.key ? -1 : 1));
  const least = out[most]?.size, kept = out.slice(0, most).map(x => { if (least === undefined) return x; const t = Math.min(1, Math.max(0, (x.size / least - 1) / 0.3)); return { ...x, held: t * t * (3 - 2 * t) }; });
  return kept.sort((a, b) => Math.hypot(...a.mid) - Math.hypot(...b.mid));
}
const turned = (s: Seen, v: V3): V3 => [0, 1, 2].map(k => v[0] * s.axes[0][k]! + v[1] * s.axes[1][k]! + v[2] * s.axes[2][k]!) as unknown as V3;
const on = (s: Seen, v: V3): V3 => turned(s, v).map((x, k) => x + s.at[k]!) as unknown as V3;

/** `seconds`: of the clock, within the hour. */
export function mistRows(list: readonly MistSeen[], there: (s: Seen) => number, seconds: number): Float32Array<ArrayBuffer> {
  const f = new Float32Array(MIST_FLOATS);
  f.set([list.length, seconds]);
  list.forEach(({ seen, mist: m, reach, held }, i) => {
    const fall = m.is === 'fall', x: V3 = fall ? m.out : [1, 0, 0], y: V3 = [-x[1], x[0], 0];
    // A fall counts from its lip, its wind on its own way out and across.
    f.set([
      ...on(seen, m.at), SORT[m.is], ...(fall ? [m.half, spread(m), m.high] : m.half), fall ? m.flow : m.loss, ...turned(seen, x), fall ? m.speed : m.is === 'even' ? m.g : m.lumps, ...turned(seen, y), m.is === 'even' ? 0 : m.seed, ...turned(seen, [0, 0, 1]), reach,
      ...(fall ? [m.wind[0] * x[0] + m.wind[1] * x[1], m.wind[0] * y[0] + m.wind[1] * y[1]] : [m.is === 'puff' ? m.under ?? 0.9 : 0, 0]), fall ? m.pull : 1, there(seen) * held,
    ], 4 + 24 * i);
  });
  return f;
}
