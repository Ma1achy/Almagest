import { expect, it } from 'vitest';
import { scale } from '../../../../../../src/core/math/vec';
import type { Vec3 } from '../../../../../../src/core/physics/frames/coordinates';
import { DrawnGround } from '../../../../../../src/engine/render/views/ground/drawn.dev';
import { groundTruth } from '../../../../../../src/engine/render/views/ground/truth.dev';
import type { Land } from '../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { able } from '../../../../helpers/native';
import { cast, groundOf, pageFrom, standAt } from './cast';

const W = 64, H = 40, PLAIN: Land = { seed: 1, gravity: 9.81, oldestGyr: 4 };
const hills = ([x, y, z]: Vec3) => 6000 * Math.sin(5 * x + 1) * Math.sin(5 * y + 2) * Math.sin(5 * z + 3);
const GROUNDS: Readonly<Record<string, (way: Vec3) => number>> = {
  'flat at the zero height': () => 0, 'flat and high': () => 3000, 'flat and low': () => -4000,
  'flat with hills on it': way => Math.max(0, hills(way)), 'hills cut flat': way => Math.min(0, hills(way)), 'hills alone': hills,
};

it.runIf(able).each(Object.entries(GROUNDS))('meets the ground of a whole world from space where it is %s', (_, heightM) => {
  const stand = { ...standAt('fault-ladder-0', W, H), land: PLAIN }, { scene, late } = groundOf(stand, job => pageFrom(heightM, stand.radiusM, job));
  const seen = cast(scene, stand.view, stand.sun), truth = groundTruth(seen, new DrawnGround(scene.soil, scene.relief), { eyeM: scale(stand.view.eye, 1000), axes: stand.view.axes });
  let met = 0, through = 0, off = 0;
  for (let n = 0; n < W * H; n++) {
    if (truth.through(n)) through++;
    if (seen.page[n]! < 0) continue;
    met++;
    if (truth.offM(n)) off++;
  }
  expect({ late, through, off }).toEqual({ late: 0, through: 0, off: 0 });
  expect(met).toBeGreaterThan(W * H / 5);
}, 300_000);
