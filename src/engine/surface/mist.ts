/**
 * Mist: bodies of drops that light goes into and comes back out of, thinner than a thing and thicker than the air: falling water, and cloud that hangs about one thing.
 * A kind says where its own are (`Kind.mist`); one pass lays them over the joined picture (mist.wgsl), each before or behind what stands there by its distance.
 */
import type { V3 } from '../matter/types';
import type { Seen } from '../items';
import { RowLayout } from '../rows';

/** On the thing's own axes, z up, m. `fall`: water that leaves a lip at `at`. `puff`: a cloud round `at`. */
export type Mist =
  | { is: 'fall'; at: V3; /** Way out, level. */ out: V3; /** Half the width of the lip; how far it falls. */ half: number; high: number; /** m2/s for each metre of lip; speed at the lip, m/s; pull, m/s2. */ flow: number; speed: number; pull: number; /** m/s */ wind: readonly [number, number]; seed: number }
  | { is: 'puff'; at: V3; half: V3; /** Light lost for each metre at its thickest. */ loss: number; /** Width of its lumps, m. */ lumps: number; seed: number };

export const MIST_ROW = new RowLayout({ fixed: { at: 'vec3f', sort: 'u32', half: 'vec3f', loss: 'f32', x: 'vec3f', size: 'f32', y: 'vec3f', seed: 'f32', z: 'vec3f', body: 'u32', wind: 'vec2f', pull: 'f32', there: 'f32', reach: 'f32' } });
export const MOST_MIST = 64;
export const mistRowCode = (): string => `const MIST_WORDS = ${MIST_ROW.words}u;\n${MIST_ROW.wgsl('mist', 'MistRow')}`;

/** How far a fall drifts and spreads to each side by its foot, m (mist.wgsl `mist_fall`; alien-lands more.rs `span`). */
const spread = (m: Extract<Mist, { is: 'fall' }>) => 1.4 * m.half + 0.16 * m.high + Math.hypot(...m.wind) * 0.55 * 60 + 2;
export interface MistSeen { seen: Seen; mist: Mist; /** Its middle from the eye on the view's axes, m, and a radius round it that holds it. */ mid: V3; reach: number; held: number }
/** Those that look largest, the nearest first. The last of a full list are thin, so that none is seen to enter or leave it. */
export function mistsOf(all: Iterable<Seen>, most = MOST_MIST): MistSeen[] {
  const out: (MistSeen & { size: number })[] = [];
  for (const seen of all) for (const mist of seen.entry.kind.mist?.(seen.entry.item.data) ?? []) {
    const own: V3 = mist.is === 'fall' ? [mist.at[0], mist.at[1], mist.at[2] - mist.high / 2] : mist.at, mid = on(seen, own), reach = mist.is === 'fall' ? Math.hypot(spread(mist) * Math.SQRT2, mist.high / 2 + 1) : Math.max(...mist.half);
    out.push({ seen, mist, mid, reach, held: 1, size: reach / Math.max(Math.hypot(...mid), reach) });
  }
  out.sort((a, b) => b.size - a.size || (a.seen.entry.key < b.seen.entry.key ? -1 : 1));
  const least = out[most]?.size, kept = out.slice(0, most).map(x => { if (least === undefined) return x; const t = Math.min(1, Math.max(0, (x.size / least - 1) / 0.3)); return { ...x, held: t * t * (3 - 2 * t) }; });
  return kept.sort((a, b) => Math.hypot(...a.mid) - Math.hypot(...b.mid));
}
const turned = (s: Seen, v: V3): V3 => [0, 1, 2].map(k => v[0] * s.axes[0][k]! + v[1] * s.axes[1][k]! + v[2] * s.axes[2][k]!) as unknown as V3;
const on = (s: Seen, v: V3): V3 => turned(s, v).map((x, k) => x + s.at[k]!) as unknown as V3;

export function mistRows(list: readonly MistSeen[], bodyOf: (s: Seen) => number, there: (s: Seen) => number): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(MOST_MIST * MIST_ROW.words);
  list.forEach(({ seen, mist: m, reach, held }, i) => {
    const fall = m.is === 'fall', x: V3 = fall ? m.out : [1, 0, 0], y: V3 = [-x[1], x[0], 0];
    // A fall counts from its lip, its wind on its own way out and across.
    MIST_ROW.write({
      at: on(seen, m.at), sort: fall ? 1 : 0, half: fall ? [m.half, spread(m), m.high] : m.half, loss: fall ? m.flow : m.loss, size: fall ? m.speed : m.lumps, seed: m.seed, x: turned(seen, x), y: turned(seen, y), z: turned(seen, [0, 0, 1]),
      body: bodyOf(seen), wind: fall ? [m.wind[0] * x[0] + m.wind[1] * x[1], m.wind[0] * y[0] + m.wind[1] * y[1]] : [0, 0], pull: fall ? m.pull : 1, there: there(seen) * held, reach,
    }, words, i * MIST_ROW.words, () => 0);
  });
  return words;
}
