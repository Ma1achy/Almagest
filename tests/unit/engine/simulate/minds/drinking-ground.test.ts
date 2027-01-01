import { expect, it } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { HORSE_MIND } from '../../../../../src/makers/life/minds/bases';
import { herdGround, OPEN_M, tileFrame, type HerdLand } from '../../../../../src/engine/simulate/minds/living/ground';
import type { Waters } from '../../../../../src/makers/land/waters/gives';
import { openPlace, plainPlace } from '../../../makers/life/minds/plain-place';
import type { Spot } from '../../../../../src/universe/address/faces';

const R = 6e6, SIDE = 2000, frame = tileFrame([1, 0, 0], R), [east, north] = frame.axes;
const flat = { radiusM: R, at: () => succeeded({ figureRiseM: 0, reliefM: 0 }) } as unknown as HerdLand;
const along = (axis: readonly number[], { direction }: Spot) => axis.reduce((sum, a, k) => sum + a * direction[k]!, 0) * R;

/** A stream east of 300 m, no wider than two cells, and a salt lake west of -100 m. */
const waters = (stream: object = {}) => ({
  at: (spot: Spot) => {
    const x = along(east, spot), y = along(north, spot), salt = x < -100, wet = salt || x > 300 && x < 380 && y < 500;
    return succeeded({ surfacePresent: wet, liquid: 'water', saltGKg: salt ? 35 : 0.1, iceCoverShare: 0, ...!salt && stream });
  },
}) as unknown as Waters;

it('leads herds to the nearest open bank of fresh water, never to the nearer salt lake', () => {
  const { place, fault } = herdGround(flat, waters(), frame, SIDE);
  const banks = place.drinkingPlaces!([0, 0, 0], 900, 0n);
  expect(fault).toBeUndefined();
  expect(banks.length).toBeGreaterThan(0);
  for (const { bankM: [x, y] } of banks) {
    expect(x).toBeGreaterThan(200);
    expect(place.openAt(x, y)).toBe(true);
  }
  expect(Math.min(...banks.map(({ bankM }) => Math.hypot(...bankM)))).toBeLessThan(320);
});

it('finds none beyond the reach of a herd, under whole ice, or in another liquid', () => {
  const reached = (stream?: object, reachM = 900) => herdGround(flat, waters(stream), frame, SIDE).place.drinkingPlaces!([0, 0, 0], reachM, 0n);
  expect(reached({}, 120)).toEqual([]);
  expect(reached({ iceCoverShare: 1 })).toEqual([]);
  expect(reached({ liquid: 'methane' })).toEqual([]);
});

it('keeps the day of a herd whole where it finds no water to drink', () => {
  const { place, fault } = herdGround(flat, waters({ surfacePresent: false }), frame, SIDE), faces = { ...plainPlace(), ground: place };
  const { pieces } = openPlace({ faces, records: [HORSE_MIND] }).dayLineOfGroup(HORSE_MIND.id, 0, 0n);
  expect(fault).toBeUndefined();
  expect(place.drinkingPlaces!([0, 0, 0], 900, 0n)).toEqual([]);
  expect(pieces.some(piece => piece.activity === 'feed')).toBe(true);
  expect(pieces.some(piece => piece.waterStop)).toBe(false);
  for (let k = 1; k < pieces.length; k++) expect(pieces[k]!.start).toBe(pieces[k - 1]!.end);
});

it('reads the water of a dry tile once for each cell, however often and far a herd looks', () => {
  let asked = 0;
  const dry = { at: () => { asked++; return succeeded({ surfacePresent: false }); } } as unknown as Waters, { place } = herdGround(flat, dry, frame, SIDE);
  place.drinkingPlaces!([0, 0, 0], 1e5, 0n);
  const first = asked;
  place.drinkingPlaces!([200, 120, 0], 1e5, 0n);
  const across = 2 * Math.floor(SIDE / 2 / OPEN_M) + 1;
  expect(first).toBe(across ** 2 + 4 * across);
  expect(asked).toBe(first);
});
