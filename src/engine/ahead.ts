/**
 * Work that will be wanted soon. A level that takes seconds to make is asked for while its thing is still far, by how fast the eye comes nearer and how long the work
 * takes. It decides only what is made early, never what is drawn, so its memory of the last picture cannot be seen in one.
 */
import type { AnyKind, Level } from './kind';
import { wanted, type LevelChoice } from './choose';

/** Jobs of all meshes of a level. */
const jobsOf = (l: Level<any>): string[] => [l, ...l.more ?? []].flatMap(m => m.needs?.job ? [m.needs.job] : []);
/** The jobs of the next better level, if the eye at `closing` m/s will want it before they could be done: half as long again as they say, and half a second. */
export function soon(kind: AnyKind, data: unknown, distM: number, closing: number, off: (distM: number) => LevelChoice): string[] {
  const now = wanted(kind.levels, data, off(distM)), next = kind.levels[now + 1];
  if (!next || !(closing > 0)) return [];
  const jobs = jobsOf(next), s = 0.5 + 1.5e-3 * jobs.reduce((a, j) => a + kind.jobs![j]!.estimateMs, 0);
  return jobs.length && wanted(kind.levels, data, off(Math.max(distM - closing * s, 0.1))) > now ? jobs : [];
}
/** How fast each thing comes nearer, from one picture to the next. */
export class Closing {
  private readonly last = new WeakMap<object, { distM: number; at: number; speed: number }>();
  /** m/s, 0 when it does not. `at`: the page's clock, s. */
  of(thing: object, distM: number, at: number): number {
    const l = this.last.get(thing), dt = l ? at - l.at : 0;
    if (l && dt < 0.02) return l.speed;
    // After a pause, or a leap, nothing is known.
    const v = l && dt < 1 ? (l.distM - distM) / dt : 0, speed = Math.max(0, l && dt < 1 ? 0.5 * (l.speed + v) : 0);
    this.last.set(thing, { distM, at, speed });
    return speed;
  }
}
