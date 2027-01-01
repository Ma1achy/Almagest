import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import froth from '../../../../../src/engine/render/waters/foam/froth.wgsl?raw';
import harmonic from '../../../../../src/engine/render/clear/harmonic.wgsl?raw';
import waves from '../../../../../src/engine/render/waters/surface/waves.wgsl?raw';
import { scale, type Vector3 } from '../../../../../src/core/math/vec';
import { pageWaves } from '../../../../../src/engine/render/waters/record';
import type { WaterTile } from '../../../../../src/engine/render/waters/tile';
import { openWaters } from '../../../../../src/makers/land/waters/face';
import type { Waters } from '../../../../../src/makers/land/waters/gives';
import { valueOf } from '../../../names/value';

const SIDE = 72;
const radiusM = 6.371e6;

function table(windMS: number) {
  const face = valueOf(openWaters({
    seed: 23, radiusM, gravityMS2: 9.8, ageGyr: 4.5, dayS: 86400, tiltRad: 0, waterShare: 0.7,
    warmthK: 288, pressurePa: 101325, airMolarMassKgMol: 0.029, bedHeightM: () => -100,
    climateAt: () => ({ warmthK: 288, windEastMS: windMS, windNorthMS: 0, rainMYr: 1, currentWarmingK: 0, inlandShare: 0 }),
  }));
  const originM: Vector3 = scale([0.3, 0.5, Math.sqrt(0.66)], radiusM);
  const water = { at: ({ direction, cellM }) => face.at({ dir: direction, footprintM: cellM }, 0n) } as Pick<Waters, 'at'> as Waters;
  const tile = { pointsM: [originM], corners: [{ clearanceM: 1 }] } as unknown as WaterTile;
  return new Float32Array(valueOf(pageWaves(water, 0n, tile)).rows.flat());
}

it.each([[8, 0.01], [16, 0.05], [28, 0.25]])('breaks on the crests of a %d m/s sea and covers the share asked for, %d', (windMS, share) => {
  const code = `@group(0) @binding(0) var<storage, read> seaModes: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> answer: array<vec4f>;
fn sea_row(row: u32) -> vec4f { return seaModes[row]; }
${harmonic}
${waves}
${froth}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let at = vec2f(f32((id.x * 7919u) % 9973u), f32((id.x * 6101u) % 9967u)) * 0.31;
  let broken = sea_broken(0u, at, water_round_foot(0.05));
  let level = froth_level(${share});
  let near = froth_of(broken.recent, broken.recent.xxyz, BROKE_RECENT_S, BROKE_RECENT_S.xxyz, level);
  let far = froth_of(broken.older, vec4f(broken.recent.w, broken.older.xyz), BROKE_OLDER_S, vec4f(BROKE_RECENT_S.w, BROKE_OLDER_S.xyz), level);
  answer[id.x] = vec4f(max(near.life, far.life), broken.recent.x, broken.drawn, max(near.plume, far.plume));
  answer[id.x + arrayLength(&answer) / 2u] = vec4f(near.fresh);
}`;
  const count = SIDE * SIDE, answer = new Float32Array(8 * count);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [count, 1, 1], { 0: { 0: table(windMS), 1: answer } });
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
