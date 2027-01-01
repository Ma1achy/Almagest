import { expect, it } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { landHeightM, type GroundSurface } from '../../../../../src/engine/simulate/motion/contact-ground';
import { figureOfBody } from '../../../../../src/makers/cosmos/strange/of-body';
import { figureRiseM } from '../../../../../src/makers/land/planet-sites/land/ground/datum-radius';
import { makeSystem } from '../../../../../src/universe/systems/make';

const SYSTEMS = 60;
const [{ radiusM, datum }] = Array.from({ length: SYSTEMS }, (_, i) => makeSystem({ seed: i + 1, mass: 1, age: 4.6, metals: 0 })).flatMap(system => system.bodies.flatMap(body => {
  const datum = figureOfBody(system, body);
  return datum ? [{ radiusM: body.radius, datum }] : [];
})) as [{ readonly radiusM: number; readonly datum: NonNullable<ReturnType<typeof figureOfBody>> }];
const whole: GroundSurface = { radiusM, land: { datum }, at: ({ direction }) => succeeded({ reliefM: 120, figureRiseM: figureRiseM(datum, radiusM, direction) }) };

it('tells one height by the short way and by the whole one, the flattening of the world with it', () => {
  for (const direction of [[1, 0, 0], [0, 0.6, 0.8], [0, 0, 1]] as const) {
    const spot = { direction: [...direction] as [number, number, number], cellM: 1 }, long = landHeightM(whole, spot), short = landHeightM({ ...whole, reliefAt: () => succeeded(120) }, spot);
    if (!long.ok || !short.ok) expect.fail('no height');
    expect(short.value).toBeCloseTo(long.value, 6);
    expect(Math.abs(long.value - 120)).toBeGreaterThan(1);
  }
});
