import { expect, it } from 'vitest';
import type { Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import { elevation } from '../../../../../src/kinds/land/planet/land/ground/weathering';
import { momentAtElapsedYears } from '../../../../../src/makers/built/settlements/units';
import { localToSphereDir } from '../../../../../src/makers/built/settlements/world';
import { world } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import { datedScene } from '../../../../../src/session/star-systems/births/dated';
import { systemFrame } from '../../../../../src/session/star-systems/placement';
import { pictureSphere } from '../../../../../src/session/surface/sphere';
import { placeParts } from '../../../../../src/universe/address/place-key';
import { seconds, YEAR_S } from '../../../../../src/universe/time/clock';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { settlementReaders } from './catalogue';

it('keeps the same ground under a town through its lifetime and across page levels', async () => {
  const take = settlementReaders(14, 1);
  const address = '10/-6/-17/16/0>10/-2/2/0/35>A1';
  const parts = valueOf(placeParts(address));
  // source: issue 288, two visits as far apart as the reported ones, the first in the middle of this people's time
  const early = -60660453571515550997301040n, late = early + 3589750791663496724480n;
  const people = valueOf(await atPlace(take, 'peoples', { address, moment: early }));
  const survey = valueOf(await people.world!());
  const region = survey.regions.find(row => row.settlements.sites.some(site => site.foundedMoment < early));
  const town = region?.settlements.sites.find(row => row.foundedMoment < early);
  if (!region || !town) expect.fail('The seed 14 survey must place an occupied town at the first visit');
  const direction: Vec3 = [...localToSphereDir(region.centreDir, ...town.centre, survey.causes.radiusM)];
  const founded = town.foundedMoment, abandoned = momentAtElapsedYears(people.people.originMoment, people.people.fall.years);
  expect(founded).toBeLessThan(early);
  expect(late).toBeLessThan(abandoned);
  const times = [founded, early, (early + late) / 2n, late, abandoned];
  const levelsM = [8, 64, 512, 4096];
  let prior: { moment: bigint; heightsM: number[] } | undefined;
  for (const moment of times) {
    const asked = { address, moment };
    const ground = valueOf(await atPlace(take, 'ground', asked));
    const dated = valueOf(await atPlace(take, 'ages', asked));
    const system = dated.system!;
    const frame = systemFrame(system.system, sceneFrame(1), [0, 0, 0]);
    const scene = datedScene({ ...system, phase: dated.phase, stage: dated.stage, born: dated.born }, frame, null);
    const body = scene.spheres.find(sphere => sphere.id === dated.body!.id)!;
    expect(body.land?.planet?.tectonics).toEqual(ground.land?.planet?.tectonics);
    const picture = valueOf(await pictureSphere(take, asked, parts));
    expect(picture.sphere.land).toEqual(body.land);
    const terrain = world(body.land!, body.radiusM);
    const heightsM = levelsM.map(cellM => {
      const addressedM = valueOf(ground.reliefAt!({ direction, cellM }));
      const { heightM, page } = elevation(terrain, direction, cellM), pageM = page.reliefM?.[4] ?? heightM;
      if (cellM >= 512) expect(pageM).toBeCloseTo(addressedM, 3);
      return addressedM;
    });
    if (prior) {
      // source: upper rift speed (7 mm/yr) in geology/rust/src/globe/blocks.rs bounds vertical change at this site.
      const movementM = 0.007 * seconds(moment - prior.moment) / YEAR_S;
      for (const [i, heightM] of heightsM.entries()) expect(Math.abs(heightM - prior.heightsM[i]!)).toBeLessThan(movementM);
    }
    prior = { moment, heightsM };
  }
}, 240000);
