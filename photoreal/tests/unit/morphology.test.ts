import { expect, it } from 'vitest';
import { fromVotesPhotometricFull } from '../../src/photometric/from-votes-photometric';
import { defaultParams } from '../../src/photometric/procedural';
import { mergerProgenitorInputs } from '../../src/photometric/sim/merger-sim';
import {
  buildGalaxyStructureContext, spiralArmAngleAtR,
} from '../../src/photometric/subsystems/galaxy-field';

it('preserves weak bars and four-arm winding through the raw GZ2 mapper', () => {
  const map = (bar: number) => fromVotesPhotometricFull({
    t03_bar_a06_bar_fraction: bar,
    t04_spiral_a08_spiral_fraction: .98,
    t10_arms_winding_a28_tight_fraction: .9,
    t10_arms_winding_a29_medium_fraction: .1,
    t10_arms_winding_a30_loose_fraction: 0,
    t11_arms_number_a32_2_fraction: .05,
    t11_arms_number_a34_4_fraction: .95,
  }).params;
  expect(map(0).bar).toBe(0);
  expect(map(.5).bar).toBeLessThan(.2);
  expect(map(.99).bar).toBeGreaterThan(.8);
  expect(map(.320001).bar - map(.319999).bar).toBeLessThan(.00001);
  expect(map(.5).arms).toBe(4);
  expect(map(.5).pitchDeg).toBe(11);
});

it('does not impose two arms on unresolved companions or the primary', () => {
  for (const arms of [0, 1, 3, 4]) {
    const p = defaultParams({ arms, bar: .8 });
    expect(mergerProgenitorInputs(p).map(x => x.arms)).toEqual([arms,arms]);
    expect(mergerProgenitorInputs({...p,mArms2: 5})[1]).toMatchObject({ arms:5, bar:0 });
  }
});

it('keeps independent arm crests as a weak bar grows', () => {
  for (const arms of [1, 3, 4, 5]) {
    const build = (bar: number) => buildGalaxyStructureContext(defaultParams({
      arms, bar, pitchDeg: 13, scaffoldOnly: true,
    }));
    const ctx = build(.18);
    expect(ctx.wBar).toBeLessThan(.25);
    for (let k=0; k<arms; ++k) {
      expect(spiralArmAngleAtR(ctx,k,1.3)-spiralArmAngleAtR(ctx,0,1.3))
        .toBeCloseTo(k*2*Math.PI/arms);
    }
    expect(spiralArmAngleAtR(build(.180001),0,1.3))
      .toBeCloseTo(spiralArmAngleAtR(ctx,0,1.3),3);
  }
});
