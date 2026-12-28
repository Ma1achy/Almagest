import { expect, it } from 'vitest';
import { positionAt } from '../../../../src/core/physics/frames/coordinates';
import { TailCells } from '../../../../src/engine/sound/room/cells';
import type { UnitVec3 } from '../../../../src/engine/sound/room/faces';
import { solveSound } from '../../../../src/engine/sound/room/solve';
import { boxes, box, ears, frame, R, source, worldOf } from './mix/ways-kit';

const world = worldOf({ groups: boxes(box('iron', [0, 60, 100], [200, 0.5, 90])) }), LATE = { rays: 8, horizonS: 0.1 };
const solvedAt = (t: number, v: UnitVec3) => solveSound(world, [{ ...source(0, 0, 0), velocity: v, place: positionAt(frame, [40 + v[0] * t, v[1] * t, 100 + R + v[2] * t]) }], ears(0, 0, 100), { cells: new TailCells(1), tail: LATE }).paths;

it.each<[string, UnitVec3]>([['comes', [-68, 0, 0]], ['goes', [120, 0, 0]], ['passes', [0, 90, 0]]])('each way grows as fast as its own shift says, for a source that %s', (_, v) => {
  const dt = 0.01, before = solvedAt(0, v), after = solvedAt(dt, v), ways = before.filter(p => p.order === 0);
  expect(ways.length).toBeGreaterThan(0);
  for (const p of ways) {
    const next = after.find(q => q.order === p.order && q.way === p.way)!;
    expect((next.delay - p.delay) / dt).toBeCloseTo(1 - (p.shift + next.shift) / 2, 2);
  }
});
