import type { Tally } from '../../../engine/run/things/kind';
import { PLANT } from '../../../makers/life/flora/herbs/records';
import { WANTS } from '../../../makers/life/flora/places/place';
import { canopyOf } from '../../../makers/life/flora/sites/wood/canopy';
import { type Ground, stands, thrown } from '../../../makers/life/flora/sites/grown';

const LOOKS = 4;
export function* herbTally(ground: Ground, [x0, y0, x1, y1]: readonly [number, number, number, number], band: number, amount: number): Generator<undefined, Tally | null> {
  const { of, face } = ground, square = (x1 - x0) * (y1 - y0) / (LOOKS * LOOKS), counts = new Map<number, number>();
  if (of.causes.deep(face, x0, y0, x1, y1)) return null;
  yield* of.causes.ready(face, x0, y0, x1, y1);
  for (let i = 0; i < LOOKS * LOOKS; i++) {
    yield;
    const x = x0 + (i % LOOKS + 0.5) / LOOKS * (x1 - x0), y = y0 + (Math.floor(i / LOOKS) + 0.5) / LOOKS * (y1 - y0), spot = of.spot(face, x, y);
    if (spot.bank < -5) continue;
    const closed = of.steps(face, x, y, of.causes.at(face, x, y)).reduce((sum, part) => sum + part.share * canopyOf(part.step, ground).crowd, 0);
    // source: the field `cover`: light = 1 - 0.93 * share of the ground under crowns.
    const light = 1 - 0.93 * closed, held = of.held(face, spot, light), deepM = spot.bank < 12 ? ground.deep(x, y) : 0;
    for (const [q, name] of ground.herbs.entries()) {
      const thrive = of.thrive(name, spot, light, q);
      if (thrive <= 0 || !stands(name, deepM)) continue;
      const share = Math.min(1, held(thrive) * of.patch(q, x, y) * amount * of.causes.crowds(face, x, y));
      counts.set(q, (counts.get(q) ?? 0) + thrown(name, band).per * share * square);
    }
  }
  const all = [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0]), count = all.reduce((sum, [, n]) => sum + n, 0);
  if (!count) return null;
  const tallM = all.reduce((sum, [q, n]) => { const name = ground.herbs[q]!; return sum + n * PLANT[name as keyof typeof PLANT].high * (WANTS[name]!.s ?? 1) * thrown(name, band).fat; }, 0) / count;
  return { count, what: ground.herbs[all[0]![0]]!, tallM };
}
