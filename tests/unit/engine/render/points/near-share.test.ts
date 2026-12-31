import { expect, it } from 'vitest';
import { NearShare } from '../../../../../src/engine/render/points/stellar/near-share';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { MILKY_WAY_RECORD } from '../../../../../src/makers/cosmos/galaxy/laws/records';
import { withGenerator } from '../../../../../src/makers/cosmos/galaxy/presets/index';
import { STELLAR_POINT_FLOATS as STRIDE, Word } from '../../../../../src/makers/cosmos/galaxy/types';
import { madeGalaxy } from '../../../../../src/engine/render/web/galaxy-work';
import { draw, openGalaxy } from '../volume/galaxies/run';
import { able } from '../../../helpers/native';

const eye: [number, number, number] = [1.5, 0.3, 0.0044];
let made: ReturnType<typeof madeGalaxy>['data']['structureCtx'] | undefined;
const context = () => made ??= madeGalaxy(withGenerator(MILKY_WAY_RECORD.drawn!, 'measured')).data.structureCtx;

it('draws the stars near the eye one by one and tells their field what is left to it', () => {
  const near = new NearShare(context(), 'one', () => {}), camera = { ...defaultCamera(960, 600), mode: 'fly' as const, flyPos: eye, fovYDeg: 40 };
  near.select(camera);
  expect(near.kept, 'a page without workers waits until the eye rests').toBeUndefined();
  near.select(camera);
  const { kept } = near, records = near.stars!, count = records.length / STRIDE;
  expect(count).toBeGreaterThan(1000);
  expect(kept!.data[0]! * context().units.kpcPerUnit ** -1).toBeCloseTo(0.5, 5);
  const share = (row: number, column: number) => kept!.data[4 * (1 + row) + column]!;
  for (const column of [0, 1, 2, 3]) {
    for (let row = 1; row < 16; row++) expect(share(row, column)).toBeGreaterThanOrEqual(share(row - 1, column) - 1e-6);
    expect(share(15, column)).toBe(1);
  }
  expect(share(1, 0)).toBeLessThan(0.7);
  const furthest = Math.max(...Array.from({ length: count }, (_, i) => Math.hypot(...[0, 1, 2].map(c => records[i * STRIDE + Word.pos + c]! - eye[c]!))));
  expect(furthest * context().units.kpcPerUnit).toBeLessThan(2);
  near.select({ ...camera, flyPos: [0, 0, 6] });
  expect(near.stars).toBeNull();
  expect(near.kept).toBeUndefined();
}, 120000);

it.runIf(able)('takes the light of those stars out of the glow, and only near the eye', () => {
  const near = new NearShare(context(), 'one', () => {}), open = openGalaxy(context(), 64), up = { eye, at: [eye[0], 0.001, 5] as [number, number, number], fov: 20 };
  for (let i = 0; i < 2; i++) near.select({ ...defaultCamera(64, 40), mode: 'fly', flyPos: eye, fovYDeg: 40 });
  const rows = near.kept!.data, table = Array.from({ length: rows.length / 4 }, (_, i) => `vec4f(${[...rows.subarray(4 * i, 4 * i + 4)].map(x => x.toFixed(7)).join(', ')})`).join(', ');
  const given = (code: string) => `const NEAR_TABLE = array<vec4f, 17>(${table});\n` + code.replaceAll('volume_store[near', 'NEAR_TABLE[near').replace('ray.leastH = 0.02;', 'ray.leastH = 0.02;\n  ray.near = 1u;');
  const whole = draw(open, up, 32, 32).mean, left = draw(open, up, 32, 32, given).mean, far = { eye: [0, -11.5, 9.6] as [number, number, number], at: [0, 0, 0] as [number, number, number], fov: 40 };
  expect(left[1] / whole[1]).toBeLessThan(0.9);
  expect(draw(open, far, 32, 32, given).mean[1] / draw(open, far, 32, 32).mean[1]).toBeCloseTo(1, 5);
}, 120000);
