import { expect, it } from 'vitest';
import { cosmologyOf, defaultCosmology, today } from '../../../../src/core/physics/cosmology';

// source: Astropy Planck18 parameters from the camera. Independent SciPy quad in a (Hogg 1999) and DOP853 in a (Mészáros 1974 growing mode, ρ − 3p source).
const reference = [
  [0.01, 13.64342325365, 44.20505557662, 0.99477576422],
  [0.1, 12.44168715111, 432.56569773835, 0.94870176671],
  [1, 5.85134329993, 3395.63447115151, 0.60809400824],
  [3, 2.14375383733, 6504.00398894951, 0.31639990351],
  [10, 0.471414782799, 9636.28507945733, 0.115875987005],
  [1100, 0.000366524724958, 13886.32795743116, 0.00140366075006],
] as const;

it('agrees with the Planck18 clock, light cone and integrated growth', () => {
  const law = defaultCosmology();
  expect(law.expansion(0)).toBeCloseTo(1, 14);
  expect(law.growth(0)).toBe(1);
  for (const [z, ageGyr, distanceMpc, growth] of reference) {
    expect(law.ageGyr(z) / ageGyr).toBeCloseTo(1, 9);
    expect(law.comovingMpc(z)).toBeCloseTo(distanceMpc, 6);
    expect(law.growth(z) / growth).toBeCloseTo(1, 9);
    expect(law.angularDiameterMpc(z) * (1 + z)).toBeCloseTo(distanceMpc, 6);
    expect(law.luminosityDistanceMpc(z) / (1 + z)).toBeCloseTo(distanceMpc, 6);
  }
});

it('inverts each branch from the radiation era through another hundred billion years', () => {
  const law = defaultCosmology();
  const endGyr = law.ageGyr(0) + 100;
  const end = law.redshiftAtAgeGyr(endGyr);
  expect(law.ageGyr(end)).toBeCloseTo(endGyr, 9);
  for (const z of [end, -.2, 0, .01, .1, 1, 3, 10, 1100, 1e8]) {
    const near = (q: number) => expect(Math.abs((q - z) / (1 + z))).toBeLessThan(1e-8);
    near(law.redshiftAtAgeGyr(law.ageGyr(z)));
    near(law.redshiftAtEtaMpc(law.etaMpc(z)));
    near(law.redshiftAtComovingMpc(law.comovingMpc(z)));
    near(law.redshiftAtLuminosityMpc(law.luminosityDistanceMpc(z), z < -.5 ? 'far' : 'near'));
    near(law.redshiftAtAngularMpc(law.angularDiameterMpc(z), z > 2 ? 'far' : 'near'));
    near(law.redshiftAtGrowth(law.growth(z)));
  }
});

it('keeps the histories and normalized spectra of two universes independent', () => {
  const law = defaultCosmology(), mass = 1e12;
  const sigma = law.sigmaMassSolar(mass);
  const other = cosmologyOf({ ...today, hubbleOver100: .74, matterShare: .25, rippleStrength: .7, neutrinoMassEv: 0 });
  expect(other.ageGyr(0)).not.toBe(law.ageGyr(0));
  expect(other.comovingMpc(1)).not.toBe(law.comovingMpc(1));
  expect(other.growth(1)).not.toBe(law.growth(1));
  expect(other.transfer(.1)).not.toBe(law.transfer(.1));
  expect(other.sigmaMassSolar(mass)).not.toBe(sigma);
  expect(other.haloBias(mass, 1)).not.toBe(law.haloBias(mass, 1));
  for (const universe of [law, other]) {
    expect(universe.sigmaRadiusMpc(8 / universe.numbers.hubbleOver100)).toBeCloseTo(universe.numbers.rippleStrength, 3);
    expect(universe.haloesPerDexMpc3(12, 1)).toBeCloseTo(Math.LN10 * universe.haloesPerLnMassMpc3(mass, universe.growth(1)), 12);
  }
  expect(defaultCosmology()).toBe(law);
  expect(law.sigmaMassSolar(mass)).toBe(sigma);
});

it('gets Eulerian halo bias from the logarithmic response of the same counts', () => {
  const law = defaultCosmology();
  for (const mass of [1e9, 1e12, 1e15]) {
    const step = 1e-5;
    const count = (delta: number) => law.haloesPerLnMassMpc3(mass, 1 / (1 - delta / law.collapseThreshold));
    const response = Math.log(count(step) / count(-step)) / (2 * step);
    expect(law.haloBias(mass, 1)).toBeCloseTo(1 + response, 8);
  }
});

it('assigns ranks to the integrated number of haloes in the given volume', () => {
  const law = defaultCosmology(), volumeMpc3 = 100000;
  const masses = law.rankedMassesSolar(volumeMpc3, 1e12, 1e15);
  let expected = 0;
  for (let i = 0; i < 3000; i++) expected += law.haloesPerDexMpc3(12 + (i + .5) / 1000, 0) * volumeMpc3 / 1000;
  expect(masses.length).toBe(Math.floor(expected));
  expect(masses.every((mass, i) => mass > 1e12 && mass < (masses[i - 1] ?? 1e15))).toBe(true);
});

it('uses the slopes of the integrated displacements for peculiar velocities', () => {
  const law = defaultCosmology();
  for (const z of [-.5, 0, .124, 3, 1100]) {
    const step = 1e-5;
    const slope = (f: (z: number) => number) =>
      (f((1 + z) * Math.exp(-step) - 1) - f((1 + z) * Math.exp(step) - 1)) / (2 * step);
    expect(law.growthSlope(z) / slope(law.growth)).toBeCloseTo(1, 7);
    expect(law.growth2Slope(z) / slope(law.growth2)).toBeCloseTo(1, 7);
    expect(law.growthRate(z) * law.growth(z)).toBeCloseTo(law.growthSlope(z), 12);
  }
});

it('reproduces the published Mészáros solution for a flat mixture of matter and radiation', () => {
  // source: Mészáros 1974, A&A 37, 225. For ΩΛ = 0 the regular solution is proportional to 1 + 3a/(2 a_eq).
  const photons = defaultCosmology().photons;
  const law = cosmologyOf({ ...today, matterShare: 1 - photons, neutrinoMassEv: 0, effectiveNeutrinos: 0 });
  const equalityScale = photons / law.numbers.matterShare;
  const initial = 2 * equalityScale / 3;
  for (const [z] of reference) {
    const expected = (initial + 1 / (1 + z)) / (initial + 1);
    expect(law.growth(z) / expected).toBeCloseTo(1, 9);
  }
});
