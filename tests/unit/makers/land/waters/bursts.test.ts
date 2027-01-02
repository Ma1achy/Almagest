import { expect, it } from 'vitest';
import { seaCore } from '../../../../../src/makers/land/sea/core';
import { burstsOf } from '../../../../../src/makers/land/waters/shore/bursts';
import { SHORE_NODES, shoreFrame, shoreLevel, shoreLine, shoreNodes } from '../../../../../src/makers/land/waters/shore/frame';
import { solveShore } from '../../../../../src/makers/land/waters/shore/solve';
import { cross, dot, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { eastNorthAt } from '../../../../../src/makers/land/waters/compass';
import { steps } from '../../../../../src/universe/time/clock';

const RADIUS_M = 6e6, HIGH_M = 2, PERIOD_S = 9;
const level = shoreLevel(RADIUS_M), tile = { face: 4, level, i: 2 ** level * 0.6 | 0, j: 2 ** level * 0.4 | 0 };
async function shore(wallM: number) {
  await seaCore.soon();
  const middle = shoreFrame(tile, RADIUS_M, () => 0).middle, [east] = eastNorthAt(middle);
  const bed = (way: Vector3) => { const x = dot(way, east) * RADIUS_M; return x < -40 ? wallM : -6; };
  const frame = shoreFrame(tile, RADIUS_M, bed), bedM = Float32Array.from([...shoreNodes(frame, RADIUS_M)], bed);
  const line = shoreLine(frame, RADIUS_M), hard = bedM.map(z => Number(z > 0)), sea = { heightM: HIGH_M, periodS: PERIOD_S, directionRad: Math.PI, windMS: 0, windRad: 0 };
  return { frame, east, map: solveShore(frame, RADIUS_M, sea, bedM, hard, line, Float32Array.from(line.ways, bed), 0, 9.8) };
}

it('looks out to sea from a cliff and brings its waves in', async () => {
  const { frame, east, map } = await shore(20);
  expect(dot(frame.out, east)).toBeGreaterThan(0.9);
  expect(unit(cross(frame.out, frame.along))).toEqual(frame.middle.map(x => expect.closeTo(x, 6)));
  expect(map.way[0]).toBeLessThan(-0.7);
  expect(map.rows).toHaveLength(32 * SHORE_NODES ** 2);
});

it('throws water off a wall when each wave meets it, the same for whoever asks', async () => {
  const { map, frame } = await shore(20), now = steps(5000), long = burstsOf(map, 9.8, now, 45, 45), late = burstsOf(map, 9.8, now + steps(3), 20, 20);
  expect(long.length).toBeGreaterThan(20);
  const same = new Map(long.map(burst => [burst.named, burst]));
  const shared = late.filter(burst => same.has(burst.named));
  expect(shared.length).toBeGreaterThan(5);
  for (const burst of shared) expect(Number(burst.begins - same.get(burst.named)!.begins) / Number(steps(1))).toBeCloseTo(0, 3);
  for (const { speedMS, waterM3, away } of long) {
    expect(speedMS ** 2 / 19.6).toBeLessThan(6 * 2 * HIGH_M);
    expect(waterM3).toBeGreaterThan(0);
    expect(dot(away, frame.out)).toBeGreaterThan(0.5);
  }
  const one = long.filter(({ named }) => named.startsWith('0 ')).length;
  expect(Math.abs(one - 90 / PERIOD_S)).toBeLessThanOrEqual(5);
});

it('throws nothing where a shore has no wall', async () => {
  const { map } = await shore(-5.5);
  expect(burstsOf(map, 9.8, steps(5000), 45, 45)).toEqual([]);
});
