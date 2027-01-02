import { add, dot, scale, unit, type Vector3 } from '../../../../core/math/vec';
import { smooth } from '../../../../makers/land/terrain/noise';
import { eastNorthAt } from '../../../../makers/land/waters/compass';

const WAYS = 64, LONGER_BY = 0.25;

// source: cloud/ocean-2 render.rs wet, above 12 m/s the wind draws the lace of foam out, 1.9 times at 20 m/s and 4.5 at 38; ours, the ways and lengths go in steps, so that a pattern laid from the middle of a world does not shear where the wind turns
export function drawnOut(pointM: Vector3, [eastMS, northMS]: readonly [number, number], levelUp?: Vector3): number {
  const speedMS = Math.hypot(eastMS, northMS);
  if (speedMS <= 12) return 0;
  const up = levelUp ?? unit(pointM), [east, north] = eastNorthAt(up), wind = add(scale(east, eastMS), scale(north, northMS));
  const [x, y, z] = up.map(Math.abs) as [number, number, number];
  const [first, second]: readonly [Vector3, Vector3] = y > Math.max(x, z) ? [[0, 0, 1], [1, 0, 0]] : x > z ? [[0, 1, 0], [0, 0, 1]] : [[1, 0, 0], [0, 1, 0]];
  const turn = Math.atan2(dot(wind, second), dot(wind, first)) / (2 * Math.PI);
  const longer = 0.9 * smooth(12, 20, speedMS) + 2.6 * smooth(24, 38, speedMS);
  return 1 + (Math.round(turn * WAYS) + WAYS) % WAYS + WAYS * Math.round(longer / LONGER_BY);
}
