import { expect, it } from 'vitest';
import { fromVotesPhotometricFull, votedBar } from '../../../../../src/makers/cosmos/galaxy/presets/from-votes-photometric';
import { defaultParams } from '../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { mergerProgenitorInputs } from '../../../../../src/makers/cosmos/galaxy/sim/merger/inputs';
import {
  buildGalaxyStructureContext, spiralArmAngleAtR,
} from '../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';

it('maps joint star/artefact votes without turning on overlays', () => {
  for (let seed = 1; seed <= 64; seed++) {
    const result = fromVotesPhotometricFull({t01_smooth_or_features_a03_star_or_artifact_fraction: 1}, seed);
    expect(result.params.subjectMode).toBe('star');
    expect(result.obsPatch.artefactMode).toBe('none');
  }
});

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
  expect(map(.5).bar).toBeGreaterThan(.35);
  expect(map(.5).bar).toBeLessThan(.6);
  expect(map(.5).armStrength).toBe(map(0).armStrength);
  expect(map(.99).barLen).toBeGreaterThan(map(.5).barLen);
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

it('conditions bar length and trapping on stellar mass with stable scatter', () => {
  const row = { t03_bar_a06_bar_fraction: .8 };
  const low = fromVotesPhotometricFull(row, 42, 500).params;
  const high = fromVotesPhotometricFull(row, 42, 80000).params;
  expect(high.barLen).toBeGreaterThan(low.barLen);
  expect(high.bar).toBeGreaterThan(low.bar);
  expect(high.barLen).not.toEqual(fromVotesPhotometricFull(row, 43, 80000).params.barLen);
});

it('uses physical size to temper bar growth in extended discs', () => {
  const p = defaultParams({ seed: 21, kpcPerUnit: 7 });
  const normal = votedBar(p, .82);
  const extended = votedBar({ ...p, kpcPerUnit: 16 }, .82);
  expect(extended.barLen).toBeLessThan(normal.barLen);
  expect(extended.bar).toBe(normal.bar);
  expect(votedBar(p, .82, .2, .9).barLen).toBeGreaterThan(votedBar(p, .82, .2, .5).barLen);
});

it('shears opposite arms continuously without detaching the bar tips', () => {
  const separation = (lopsidedM1: number, r: number) => {
    const ctx = buildGalaxyStructureContext(defaultParams({
      bar: .95, barLen: .9, arms: 2, barAngleDeg: 15, lopsidedM1,
    }));
    return spiralArmAngleAtR(ctx, 1, r) - spiralArmAngleAtR(ctx, 0, r);
  };
  expect(separation(.6, .9)).toBeCloseTo(separation(0, .9), 7);
  const shift = (step: number) => separation(step, 2) - separation(0, 2);
  expect(Math.abs(shift(.6))).toBeGreaterThan(.4);
  expect(shift(.01)).toBeCloseTo(2 * shift(.005), 7);
});

it('keeps image-conditioned bar dimensions continuous through the vote gate', () => {
  const p = defaultParams({ seed: 58, kpcPerUnit: 8 });
  for (const v of [.31, .45, .51, .74]) {
    const a = votedBar(p, v, .16, .65);
    const b = votedBar(p, v + .001, .161, .651);
    expect(Math.abs(b.bar - a.bar)).toBeLessThan(.01);
    expect(Math.abs(b.barLen - a.barLen)).toBeLessThan(.01);
  }
});
