import { expect, it } from 'vitest';
import { CELLS, faceOf, texelM } from '../../../../../src/core/math/geometry/cube';
import { madeWorld, oldWorld } from '../../../../../src/makers/land/planet-sites/made';
import { madeSheet } from '../../../../../src/makers/land/planet-sites/made/sheet';
import type { Vector3 } from '../../../../../src/core/math/vec';

const old = oldWorld('moon'), moon = madeWorld('moon', old.R, old.seed!);
const half = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1]!;

function steepness(at: Vector3, level: number, apart: number): number {
  const f = faceOf(at), n = 2 ** level, N = 2 * CELLS, x0 = Math.floor((f.u + 1) / 2 * n) * CELLS, y0 = Math.floor((f.v + 1) / 2 * n) * CELLS;
  const { h } = madeSheet(moon, f.face, level, x0, y0, N, N, true), away = apart * texelM(old.R, level), slopes: number[] = [];
  for (let y = 0; y < N - apart; y += 2) for (let x = 0; x < N - apart; x += 2) { const i = y * N + x; slopes.push(Math.hypot(h[i + apart]! - h[i]!, h[i + apart * N]! - h[i]!) / away); }
  return half(slopes);
}

it('is as steep between its craters as the highland of the Moon at every width, and its seas as flat', () => {
  const highland: Vector3[] = [[.3, .75, .6], [-.3, .2, -.9], [-.5, .8, .1], [-.7, .3, .5], [-.1, .9, -.4], [-.8, .1, -.2]], over = (level: number, apart: number) => highland.reduce((sum, at) => sum + steepness(at, level, apart), 0) / highland.length;
  // source: LOLA, ldem_64, measured over five pieces of highland: .05 at 30 km, .065 at 15, .084 at 7.6, .10 at 3.8 and .12 at 1.9 are the middles
  for (const [level, apart, real] of [[4, 9, .049], [4, 4, .067], [4, 2, .087], [6, 4, .102], [6, 2, .12]] as const) {
    const ours = over(level, apart); expect(ours / real, `${level}, ${apart}: ${ours}`).toBeGreaterThan(.65); expect(ours / real, `${level}, ${apart}: ${ours}`).toBeLessThan(1.35);
  }
  // source: LOLA, ldem_64, Oceanus Procellarum from 5 to 15 degrees north, .0051 at 3.8 km
  expect(steepness([.35, -.75, .5], 6, 4)).toBeGreaterThan(.0025); expect(steepness([.35, -.75, .5], 6, 4)).toBeLessThan(.01);
}, 60_000);
