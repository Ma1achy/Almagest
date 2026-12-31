import { expect, it } from 'vitest';
import { dot, len, scale, unit, type Vector3 } from '../../../../src/core/math/vec';
import { rec709Luma } from '../../../../src/core/physics/light/srgb.twin';
import { failed, succeeded } from '../../../../src/core/result';
import { NONE } from '../../../../src/universe/common';
import { steps } from '../../../../src/universe/time/clock';
import { SEEN } from '../../../../src/makers/built/made/bright';
import { openLight } from '../../../../src/makers/shared/light/sources/open';
import { lightHere } from '../../../../src/session/surface/sphere';
import { designNamed } from '../../../../src/session/worlds/design';

const light = openLight(async face => failed({ kind: 'not-in-yet', face, asker: 'the test' }) as never, { seed: 21, how: NONE });

// source: engine/render/matter/surface/shaft.wgsl `shaftAt`, what lands on level ground by source, in klm/m2 of the original's 133 of bare sun
async function landing(name: string) {
  const design = designNamed(name)!, world = design.scene.spheres.find(s => s.id === 'world')!, lit = await lightHere(async () => succeeded(light) as never, { address: design.address, moment: steps(0) });
  const day = lit.ok ? lit.value.daylight?.(SEEN) : undefined;
  if (!day?.ok) throw new Error('no light');
  const { radiusM, scaleM, angles, lamps: [lamp] } = day.value, floor = scale(world.position, -1), up = unit(floor as Vector3), toSun = unit([0, 1, 2].map(i => lamp!.disc.positionM[i]! - floor[i]!) as unknown as Vector3);
  const sine = dot(unit(toSun), up), at = Math.min(Math.max((Math.sign(sine) * Math.sqrt(Math.abs(sine)) + 0.6) / 1.6, 0), 1) * (angles - 1), i = Math.min(Math.floor(at), angles - 2), f = at - i;
  const { air } = lamp!, mixed = (k: number) => [0, 1, 2].map(c => air[8 * i + k + c]! * (1 - f) + air[8 * (i + 1) + k + c]! * f), altitudeM = Math.max(0, len(floor as Vector3) - radiusM), density = Math.exp(-altitudeM / scaleM);
  const beam = mixed(0).map(x => Math.min(x, 0.9999)), through = beam.map(x => x ** density), sky = mixed(4).map((x, c) => x * (1 - through[c]!) / (1 - beam[c]!));
  return { altitudeM, sun: 133 * sine * rec709Luma(through), sky: 133 * rec709Luma(sky) };
}

it('lets the light of the sky reach the ground of the ring', async () => {
  const { altitudeM, sun, sky } = await landing('made-ring');
  // source: rust far.rs `Ring`, 19.3 klm/m2 of sun and 9.0 of sky
  expect(altitudeM).toBeLessThan(1);
  expect(Math.abs(sun / 19.3 - 1)).toBeLessThan(0.02);
  expect(Math.abs(sky / 9.0 - 1)).toBeLessThan(0.02);
});
