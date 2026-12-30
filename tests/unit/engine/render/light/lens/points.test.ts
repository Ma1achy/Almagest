import { expect, it } from 'vitest';
import { lensPoints } from '../../../../../../src/engine/render/light/lens/points';
import { RayTable } from '../../../../../../src/engine/simulate/light/lens/mass/table';
import { paths } from '../../../../../../src/engine/simulate/light/lens/path/paths';
import type { PointGiver } from '../../../../../../src/engine/render/picture/contract';

const star = (x: number, z: number): PointGiver => ({ kind: 'point', address: 's', centreM: [x, 0, z], radiusM: 0, irradianceWm2: [1, 1, 1] });
const eyeRg = 2000, hole = [0, 0, eyeRg] as [number, number, number];
const rays = new RayTable(Float32Array.from(paths(eyeRg, 256, 128).all), eyeRg);

it('leaves what stands before the hole where it is', () => {
  expect(lensPoints([star(10, 1000)], hole, rays)).toEqual([star(10, 1000)]);
});

it('splits a far star behind the hole into the two images of the weak lens', () => {
  const beta = .02, far = 1e9, ring = Math.sqrt(4 / eyeRg), q = Math.sqrt(beta * beta + 4 * ring * ring);
  const [first, second] = lensPoints([star(far * Math.sin(beta), far * Math.cos(beta))], hole, rays);
  const angle = (p: PointGiver) => Math.atan2(p.centreM[0]!, p.centreM[2]!);
  expect(angle(first!) / ((beta + q) / 2)).toBeCloseTo(1, 1);
  expect(angle(second!) / ((beta - q) / 2)).toBeCloseTo(1, 1);
  // source: point lens magnification (u^2 + 2) / (2 u sqrt(u^2 + 4)) +- 1/2, u = beta / theta_E.
  const u = beta / ring, sum = (u * u + 2) / (u * Math.sqrt(u * u + 4));
  expect((first!.irradianceWm2[0] + second!.irradianceWm2[0]) / sum).toBeCloseTo(1, 1);
});

it('hardly moves a star far from the line of the hole', () => {
  const [only] = lensPoints([star(1e9, 1e9)], hole, rays);
  expect(Math.atan2(only!.centreM[0]!, only!.centreM[2]!)).toBeCloseTo(Math.PI / 4, 2);
  expect(only!.irradianceWm2[0]).toBeCloseTo(1, 1);
});
