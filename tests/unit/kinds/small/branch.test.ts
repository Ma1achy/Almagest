import { expect, it } from 'vitest';
import { inFrame } from '../../../../src/engine/level/stand';
import { branch, stood } from '../../../../src/kinds/small/branch';
import { LEAF_HIGH_M, thingAt } from '../../../../src/kinds/small/scene-thing';

it('hangs the leaf at the rim of an oak, with the way to the eye and to the sun clear', () => {
  const b = branch({ highM: LEAF_HIGH_M }), t = thingAt('leaf'), unit = (v: readonly number[]) => { const l = Math.hypot(...v); return v.map(x => x / l) as [number, number, number]; }, up = unit(t.up), front = unit(t.front), leaf = up.map(x => x * 6.2e6) as [number, number, number];
  expect(b.clearM).toBeGreaterThan(-0.01); expect(Math.abs(b.tip[2] - LEAF_HIGH_M)).toBeLessThan(0.5);
  const it = stood(b, 'g', leaf, front, up), tip = inFrame(it.place.turn, b.tip), way = inFrame(it.place.turn, b.way);
  it.place.offset.forEach((x, i) => expect(Math.abs(x + tip[i]! - leaf[i]!)).toBeLessThan(1e-6));
  // The foot is as high as the land, give or take half a metre, and the eye's side of the leaf is the open one.
  expect(Math.abs((leaf[0] - it.place.offset[0]) * up[0] + (leaf[1] - it.place.offset[1]) * up[1] + (leaf[2] - it.place.offset[2]) * up[2] - LEAF_HIGH_M)).toBeLessThan(0.55);
  expect(way[0] * front[0] + way[1] * front[1] + way[2] * front[2]).toBeGreaterThan(0.99);
});
