import { expect, it } from 'vitest';
import { childFrame, PC_PER_KM, universeFrame } from '../../../src/core/physics/frames/coordinates';
import { dot } from '../../../src/core/math/vec';
import { gravityM3KgS2, solarLuminosityW } from '../../../src/core/physics/constants';
import { bornDiscs } from '../../../src/session/star-systems/disc';
import { placed } from '../../../src/session/star-systems/scene';
import { systemAt } from '../../../src/universe/births/face';
import { AU } from '../../../src/universe/systems/record';
import { youngSystem } from '../../../src/universe/systems/stars/young';
import { BIRTH_KINDS, birthOf } from '../../../src/makers/cosmos/discs/planet-forming-disc';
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
  expect((outflow!.lineLuminosityW + outflow!.root!.lineLuminosityW) / (disc.jet.lineLuminositySuns * solarLuminosityW)).toBeCloseTo(1, 9);
  expect(outflow!.lengthUnit * outflow!.unitM).toBeCloseTo(2 * disc.jet.lengthAu * AU, -8);
  for (const { distanceAu } of disc.jet.knots) expect(Math.abs(distanceAu)).toBeLessThanOrEqual(disc.jet.lengthAu);
});

it('keeps the length of a flow while one knot takes the place of another', () => {
  const lengths = [0, 20, 40, 60, 80, 100].map(years => bornAt(5e-4, years).star.outflow!.lengthUnit);
  expect(Math.max(...lengths) / Math.min(...lengths)).toBeLessThan(1.02);
});

it('shows the flow of every named disc whose record has a jet, by the law of the grown ones, and of no other', () => {
  const shown = BIRTH_KINDS.map(birth => { const system = youngSystem({ seed: 1, mass: 1, age: .001, metals: 0, birth }); return { birth, body: system.bodies[0]!, star: placed(system, frame, 0n, null).spheres[0]! }; });
  expect(shown.filter(({ star }) => star.outflow).map(({ birth }) => birth)).toEqual(BIRTH_KINDS.filter(kind => birthOf(kind).jet));
  for (const { birth, body, star: { outflow, birth: born } } of shown) {
    if (!outflow) continue;
    // source: tools/studies/birth/pack-root.py, .822 of the root shines within 300 au
    expect(.822 * outflow.root!.lineLuminosityW / (birthOf(birth).jet!.within300AuSuns * solarLuminosityW)).toBeCloseTo(1, 9);
    expect(Math.abs(dot(outflow.axis as [number, number, number], born!.axes.slice(6, 9) as [number, number, number]))).toBeCloseTo(1, 9);
    expect(outflow.speedMs! / Math.sqrt(2 * gravityM3KgS2 * body.mass / body.radius)).toBeCloseTo(.85, 6);
    // source: births/infall.ts, what left 297 years ago is the end of a flow
    expect(outflow.lengthUnit * outflow.unitM / 2 / (outflow.speedMs! * YEAR_S)).toBeCloseTo(297, 3);
  }
});
