import { expect, it } from 'vitest';
import { HORSE_MIND } from '../../../../../src/makers/life/minds/bases';
import type { DrinkingPlace, PlaceFaces } from '../../../../../src/makers/life/minds/faces';
import { openPlace, plainPlace } from './plain-place';

it('visits an accessible fresh-water bank after feeding and rebuilds the same route after a year jump', () => {
  const plain = plainPlace();
  const drySeason = plain.climate.yearSteps / 2n;
  const faces: PlaceFaces = { ...plain, ground: {
    ...plain.ground,
    drinkingPlaces([xM, yM], reachM, time) {
      const withinYear = (time % plain.climate.yearSteps + plain.climate.yearSteps) % plain.climate.yearSteps;
      if (withinYear >= drySeason) return [];
      const banks: DrinkingPlace[] = [
        { name: 'distant lake', bankM: [xM + reachM + 1, yM] },
        { name: 'river', bankM: [xM, yM + 40] },
        { name: 'pond', bankM: [xM, yM + 20] },
      ];
      return banks;
    },
  } };
  const region = openPlace({ faces, records: [HORSE_MIND] });
  const day = () => region.dayLineOfGroup(HORSE_MIND.id, 0, 0n);
  const first = day();
  const pieces = first.pieces;
  const water = pieces.find(piece => piece.waterStop);
  expect(water).toMatchObject({ reason: 'drinking at pond', waterStop: { name: 'pond' } });
  expect(water?.toM.slice(0, 2)).toEqual(water?.waterStop?.bankM);
  expect(pieces.some(piece => piece.activity === 'feed' && piece.end < water!.start)).toBe(true);
  expect(pieces.some(piece => piece.activity === 'travel')).toBe(true);
  expect(pieces.some(piece => piece.activity === 'rest' && !piece.waterStop)).toBe(true);
  expect(region.dayLineOfGroup(HORSE_MIND.id, 0, drySeason + plain.climate.daySteps).pieces.some(piece => piece.waterStop)).toBe(false);
  region.dayLineOfGroup(HORSE_MIND.id, 0, plain.climate.yearSteps);
  region.forgetCaches();
  expect(day()).toEqual(first);
});
