import { type Mist, aside, ahead, spread } from '../../core/mist';
import { Places } from '../visible';
/**
 * Mist: bodies of drops that light goes into and comes back out of, thinner than a thing and thicker than the air: falling water, and cloud that hangs about one thing.
 * A kind says where its own are (`Kind.mist`); the march of the air takes them in (engine/body/shaders/mist.wgsl), for the ground, the sky, the water's mirror and things alike.
 */
import { AIR_FLOATS, MOST_MIST, WATER_AT } from '../body/air';
import type { V3 } from '../../core/matter-types';
import type { Seen } from '../items';

export { MOST_MIST };
/** Behind the air's tables (engine/body/shaders/mist.wgsl): the count and the clock, then six rows of four for each. */
export const MIST_FLOATS = WATER_AT - AIR_FLOATS;

const SORT: Record<Mist['is'], number> = { puff: 0, fall: 1, layer: 2, even: 3, low: 5, drop: 6, deck: 7 };
/** The lip's place out (from 48 m back to 16 m out) and up (under 32 m) to a sixty-fourth of a metre and one yes or no, in a number that 32 bits hold (mist.wgsl, drop_lip). */
const lipOf = (m: { lip: V3; one: boolean }) => 2 * (Math.round(64 * m.lip[2]) * 4096 + Math.round(64 * m.lip[0]) + 3072) + Number(m.one);
export interface MistSeen { seen: Seen; mist: Mist; /** Its middle from the eye on the view's axes, m, and a radius round it that holds it. */ mid: V3; reach: number; held: number }
/** Those that look largest, the nearest first. The last of a full list are thin, so that none is seen to enter or leave it. */
export function mistsOf(all: Iterable<Seen>, most = MOST_MIST, places = new Places(), focalPx = Infinity): MistSeen[] {
  const out: (MistSeen & { size: number; key: string })[] = [];
  for (const seen of all) for (const [index, mist] of (seen.entry.kind.mist?.(seen.entry.item.data) ?? []).entries()) {
    const own: V3 = mist.is === 'fall' || mist.is === 'drop' ? [mist.at[0], mist.at[1], mist.at[2] - mist.high / 2] : mist.at, mid = on(seen, own), reach = mist.is === 'drop' ? Math.hypot(aside(mist), Math.max(ahead(mist), 1.2), mist.high / 2 + 2) : mist.is === 'fall' ? Math.hypot(spread(mist) * Math.SQRT2, mist.high / 2 + 1) : mist.is === 'layer' || mist.is === 'low' || mist.is === 'deck' ? Math.hypot(Math.max(mist.half[0], mist.half[1]), mist.half[2]) : Math.max(...mist.half);
    out.push({ seen, mist, mid, reach, key: seen.entry.key + '/' + index, held: 1, size: reach / Math.max(Math.hypot(...mid), reach) });
  }
  const kept = places.take(out, most, x => ({ key: x.key, radiusPx: Number.isFinite(focalPx) ? x.size * focalPx : x.size }));
  if (places.dropped && kept.length) {
    const chosen = new Set(kept);
    const least = out.reduce((r, x) => chosen.has(x) ? r : Math.max(r, x.size), 0);
    const edge = .5 / focalPx, width = Math.min(.3 * least, Math.max(...kept.map(x => x.size)) - least);
    for (const x of kept) {
      if (width <= 0) continue;
      const t = Math.min(1, Math.max(0, (x.size - least + edge) / width));
      x.held = t * t * (3 - 2 * t);
    }
  }
  return kept.sort((a, b) => Math.hypot(...a.mid) - Math.hypot(...b.mid));
}
const turned = (s: Seen, v: V3): V3 => [0, 1, 2].map(k => v[0] * s.axes[0][k]! + v[1] * s.axes[1][k]! + v[2] * s.axes[2][k]!) as unknown as V3;
const on = (s: Seen, v: V3): V3 => turned(s, v).map((x, k) => x + s.at[k]!) as unknown as V3;

/** `seconds`: of the clock, within the hour. */
export function mistRows(list: readonly MistSeen[], there: (s: Seen) => number, seconds: number): Float32Array<ArrayBuffer> {
  const f = new Float32Array(MIST_FLOATS);
  f.set([list.length, seconds]);
  list.forEach(({ seen, mist: m, reach, held }, i) => {
    if (m.is === 'drop') { const x = m.out, y: V3 = [-x[1], x[0], 0]; f.set([...on(seen, m.at), SORT.drop, m.half, aside(m), m.high, m.flow, ...turned(seen, x), m.speed, ...turned(seen, y), m.noise + 1000 * m.nth, ...turned(seen, [0, 0, 1]), reach, m.lip[1], lipOf(m), m.pull, there(seen) * held], 4 + 24 * i); return; }
    const fall = m.is === 'fall', x: V3 = fall ? m.out : [1, 0, 0], y: V3 = [-x[1], x[0], 0];
    // A fall counts from its lip, its wind on its own way out and across.
    f.set([
      ...on(seen, m.at), SORT[m.is], ...(fall ? [m.half, spread(m), m.high] : m.half), fall ? m.flow : m.loss, ...turned(seen, x), fall ? m.speed : m.is === 'even' ? m.g : m.is === 'low' ? m.falls : m.lumps, ...turned(seen, y), m.is === 'even' || m.is === 'low' ? 0 : m.seed, ...turned(seen, [0, 0, 1]), reach,
      ...(fall ? [m.wind[0] * x[0] + m.wind[1] * x[1], m.wind[0] * y[0] + m.wind[1] * y[1]] : m.is === 'deck' ? [m.cover, 0.5 / m.radiusM] : [m.is === 'puff' ? m.under ?? 0.9 : 0, 0]), fall ? m.pull : 1, there(seen) * held,
    ], 4 + 24 * i);
  });
  return f;
}
