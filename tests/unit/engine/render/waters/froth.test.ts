import { expect, it } from 'vitest';
import { cross, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { able, drawNative } from '../../../helpers/native';
import { seaCode, seaTables, seaWorld, triangleAt } from './sea';

const SIDE = 72;
const middle = unit([0.3, 0.5, Math.sqrt(0.66)]), along: Vector3 = unit(cross([0, 0, 1], middle));

it.runIf(able).each([[8, 0.01], [16, 0.05], [28, 0.25]])('breaks on the crests of a %d m/s sea and covers the share asked for, %d', (windMS, share) => {
  const made = seaTables(seaWorld(windMS), [triangleAt(middle, 1500, [along, cross(middle, along)])], 0n), rows = made.drives[0]!.rows.length;
  const code = seaCode(`@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (spots[0].x < 0.0) { return; }
  let at = vec2f(f32((id.x * 7919u) % 9973u) / 9973.0, f32((id.x * 6101u) % 9967u) / 9967.0) * 0.5;
  sea_place(0u, vec3u(0u, ${rows}u, ${2 * rows}u), vec3f(1.0 - at.x - at.y, at), vec2f(0.0));
  let broken = sea_broken(0u, vec2f(0.0), 0.05);
  let level = froth_level(${share});
  let near = froth_of(broken.recent, broken.recent.xxyz, BROKE_RECENT_S, BROKE_RECENT_S.xxyz, level);
  let far = froth_of(broken.older, vec4f(broken.recent.w, broken.older.xyz), BROKE_OLDER_S, vec4f(BROKE_RECENT_S.w, BROKE_OLDER_S.xyz), level);
  answer[id.x] = vec4f(max(near.life, far.life), broken.recent.x, broken.drawn, max(near.plume, far.plume));
  answer[id.x + ${SIDE * SIDE}u] = vec4f(near.fresh);
}`);
  const count = SIDE * SIDE, answer = drawNative(code, [made.rows, made.tiles, new Float32Array(4), new Float32Array(8 * count)], [count, 1], 2);
  let life = 0, folded = 0, foamed = 0;
  for (let i = 0; i < count; i++) {
    life += answer[4 * i]! / count;
    if (answer[4 * (i + count)]! > 0.8) { folded += answer[4 * i + 1]!; foamed++; }
    expect(answer[4 * i + 2]).toBeCloseTo(1, 3);
    expect(answer[4 * i + 3]!).toBeLessThanOrEqual(1);
  }
  console.log('foam covers', (life / share).toFixed(2), 'of', share);
  expect(life / share).toBeGreaterThan(0.6);
  expect(life / share).toBeLessThan(1.5);
  expect(folded / foamed).toBeGreaterThan(0.75);
});
