import { expect, it } from 'vitest';
import { succeeded } from '../../../../../../../src/core/result';
import { discRadiusPx, inSteps } from '../../../../../../../src/engine/render/level/disc';
import { skyBandsUm } from '../../../../../../../src/engine/render/light/sky/bands';
import { airMaterial } from '../../../../../../../src/engine/render/volume/air/profile';
import { clearCells } from '../../../../../../../src/kinds/land/planet/living/air/cells';
import { airOver, meanState } from '../../../../../../../src/kinds/land/planet/living/air/face';
import { isWhole, wholeSpot } from '../../../../../../../src/kinds/land/planet/living/air/jobs';
import { WORLDS } from '../../../../../../../src/makers/land/planet-sites/living/record';
import { valueOf } from '../../../../../names/value';

const radiusM = 6.371e6, focalPx = 1500;
const sizeAt = (away: number) => discRadiusPx(radiusM, away * radiusM, focalPx);

it.each(['wet', 'dry'] as const)('gives the whole of a %s world one air without clouds, whose light goes through it as its gas and dust let it', async name => {
  const recipe = WORLDS[name], air = airMaterial(recipe)!;
  const field = valueOf(await airOver({ recipe, seed: 1, state: () => meanState(recipe, air, radiusM), cells: () => clearCells(1e5),
    lighting: () => succeeded({ lamps: [{ id: 'sun', eastNorthUp: [0, .8, .6], radiusRad: .00465, reflected: false, fluxWm2Um: skyBandsUm.map(() => 1500) }], albedo: [.1, .1, .1, .1], oxygenCdM2: 0, nightWm2SrUm: [0, 0, 0, 0] }) }));
  const column = valueOf(field.at(wholeSpot(radiusM)));
  expect(column).toMatchObject({ pressurePa: recipe.pressure, radiusM });
  const view = valueOf(column.open()), rays = valueOf(view.rays(Float32Array.of(0, 0, 1, 0, .6, .8), .002));
  expect(view.volume.cells).toMatchObject({ sea: false, ice: false, rain: false });
  const bands = skyBandsUm.map((um, i) => [um, rays.transmission![i]!] as const).sort(([a], [b]) => a - b);
  expect(bands.every(([, through]) => through > .5 && through < 1)).toBe(true);
  if (name === 'wet') expect(bands[0]![1]).toBeLessThan(bands.at(-1)![1]);
}, 120_000);

it('keeps to the air of the whole world, or to that of a place, while an eye goes to and fro', () => {
  let step = inSteps(sizeAt(20));
  expect(isWhole(step)).toBe(true);
  const walk = (aways: readonly number[]) => aways.map(away => isWhole(step = inSteps(sizeAt(away), step)));
  expect(walk([6, 5, 2])).toEqual([true, false, false]);
  expect(walk([4, 5, 4])).toEqual([false, false, false]);
  expect(walk([6.5, 5, 4, 5, 6.5, 2])).toEqual([true, true, true, true, true, false]);
});
