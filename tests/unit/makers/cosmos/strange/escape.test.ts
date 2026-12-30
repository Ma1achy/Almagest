import { expect, it } from 'vitest';
import { STRANGE_WORLDS } from '../../../../../src/makers/cosmos/strange/catalogue';
import { crumblingTailRateKgS } from '../../../../../src/makers/cosmos/strange/laws';
import { buildWorldReading } from '../../../../../src/makers/cosmos/strange/face';
import { SILICATE_VAPOUR } from '../../../../../src/core/physics/matter/vapour';
import { len } from '../../../../../src/core/math/vec';

it('limits escape to available power and uses the shared dust dynamics for silicate grains', () => {
  const world = STRANGE_WORLDS.find(w => w.story === 'crumbling-tail')!;
  const { tail } = buildWorldReading(world);
  expect(crumblingTailRateKgS({ ...world, stars: [] })).toBe(0);
  const interceptedW = Math.PI * world.shape.meanRadiusM ** 2 * world.stars[0]!.fluxWm2;
  expect(tail!.massKgS * SILICATE_VAPOUR.latentHeatJKg).toBeLessThan(interceptedW);
  expect(tail!.temperatureK).toBeGreaterThan(SILICATE_VAPOUR.triplePointK);
  const [fine, coarse] = tail!.grains;
  expect(len(fine!.offsetM)).toBeGreaterThan(len(coarse!.offsetM));
  expect(fine!.offsetM[0]).toBeGreaterThan(0);
  expect(fine!.offsetM[1]).toBeLessThan(0);
});

it('takes the escaping substance from the melt and keeps a missing dated orbit missing', () => {
  const world = STRANGE_WORLDS.find(w => w.story === 'crumbling-tail')!;
  const exposed = { ...world, story: 'quiet' as const };
  expect(crumblingTailRateKgS(exposed)).toBeGreaterThan(0);
  expect(crumblingTailRateKgS({ ...world, surface: { ...world.surface, dustSource: undefined } })).toBe(0);
  const missing = buildWorldReading(exposed, null, [], [], () => undefined);
  expect(missing.tail).toBeUndefined();
  expect(missing.crumblingRateKgS).toBe(crumblingTailRateKgS(exposed));
  expect(missing.missing).toContainEqual({ kind: 'part-not-in-yet', what: 'dust orbit' });
});
