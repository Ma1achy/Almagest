import { expect, it } from 'vitest';
import { childFrame, PC_PER_KM, universeFrame } from '../../../src/core/physics/frames/coordinates';
import { dot } from '../../../src/core/math/vec';
import { solarLuminosityW } from '../../../src/core/physics/constants';
import { bornDiscs } from '../../../src/session/star-systems/disc';
import { placed } from '../../../src/session/star-systems/scene';
import { systemAt } from '../../../src/universe/births/face';
import { AU } from '../../../src/universe/systems/record';
import { steps, YEAR_S } from '../../../src/universe/time/clock';
import { valueOf } from '../names/value';

const frame = childFrame(universeFrame(), { id: 'born', kind: 'system', unitPc: PC_PER_KM / 1000 });
function bornAt(age: number, years = 0) {
  const moment = steps(years * YEAR_S), born = valueOf(systemAt({ seed: 23, mass: 1, age, metals: 0, stars: 1 }, moment)), { spheres } = placed(born.system, frame, moment, null);
  bornDiscs(spheres, born, born.system);
  const disc = born.discs.find(({ alive, hasDisc }) => alive && hasDisc)!;
  return { disc, star: spheres.find(({ id }) => id === disc.hostId)! };
}

it('gives a star that still takes in gas its flow in the picture, straight out of its disc and with the light of its shocks', () => {
  const { disc, star } = bornAt(5e-4), { outflow, birth } = star;
  expect(disc.jet.active).toBe(true);
  expect(Math.abs(dot(outflow!.axis as [number, number, number], birth!.axes.slice(6, 9) as [number, number, number]))).toBeCloseTo(1, 9);
  expect(outflow!.lineLuminosityW).toBeCloseTo(disc.jet.lineLuminositySuns * solarLuminosityW, -20);
  expect(outflow!.lengthUnit * outflow!.unitM).toBeCloseTo(2 * disc.jet.lengthAu * AU, -8);
  for (const { distanceAu } of disc.jet.knots) expect(Math.abs(distanceAu)).toBeLessThanOrEqual(disc.jet.lengthAu);
});

it('keeps the length of a flow while one knot takes the place of another', () => {
  const lengths = [0, 20, 40, 60, 80, 100].map(years => bornAt(5e-4, years).star.outflow!.lengthUnit);
  expect(Math.max(...lengths) / Math.min(...lengths)).toBeLessThan(1.02);
});
