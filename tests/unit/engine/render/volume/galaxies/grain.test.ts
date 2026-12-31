import { expect, it } from 'vitest';
import { makeDefaultObs } from '../../../../../../src/engine/render/camera/defaults';
import { galaxyColour } from '../../../../../../src/engine/render/volume/galaxies/colour';
import { GalaxyColour } from '../../../../../../src/engine/render/volume/galaxies/layout';
import type { GalaxyMixture } from '../../../../../../src/engine/render/volume/galaxies/mixture';

const bands = { ...makeDefaultObs(), surveyPreset: 'custom_bands' as const, bandIds: ['hst.acs.f814w', 'hst.acs.f555w', 'hst.acs.f435w'] as [string, string, string], redshiftZ: 0 };
const old = (light: number): GalaxyMixture => ({ kpcPerUnit: 4, stars: [{ population: 3, light, logAge: 10, logZ: 0 }], hii: 0, dig: 0, scattered: 0, groups: [], columns: [] });
const grain = (light: number, distanceMpc: number, row: 'grainOld' | 'grainYoung' = 'grainOld') => {
  const rows = galaxyColour(old(light), { ...bands, distanceMpc }), at = GalaxyColour.float(row, 'r');
  return [rows[at]!, rows[at + 1]!, rows[at + 2]!];
};

it('scatters the light of a galaxy by the giants of its age, the less the more stars it has, at any distance', () => {
  const [red, green, blue] = grain(1e4, 1);
  // source: a million suns in R are of magnitude -10.8 in I at 10 Gyr, so that a star of -1.7 is 1 / 4400 of them
  expect(red! * 1e4 * 4400).toBeGreaterThan(.8);
  expect(red! * 1e4 * 4400).toBeLessThan(1.25);
  expect(red!).toBeGreaterThan(green!);
  expect(green!).toBeGreaterThan(blue!);
  expect(grain(1e5, 1)[0]! / red!).toBeCloseTo(.1, 5);
  expect(grain(1e4, 20)[0]! / red!).toBeCloseTo(1, 4);
  expect(grain(1e4, 1, 'grainYoung')[2]!).toBeGreaterThan(50 * blue!);
});
