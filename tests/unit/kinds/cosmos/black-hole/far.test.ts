import { expect, it } from 'vitest';
import type { Bands } from '../../../../../src/core/physics/light/emission/bands';
import { ABOVE, farAt, farLight } from '../../../../../src/kinds/cosmos/black-hole/disc/far';
import { thinDisc } from '../../../../../src/universe/systems/stars/feeding/hole-disc';
import { valueOf } from '../../../names/value';

const bands: Bands = { channels: [[[0.62, 1]], [[0.55, 1]], [[0.45, 1]]], z: 0 };
const still = thinDisc(10, 1e-4, 26, 1);

it('reads the shipped angular light for a still disc', () => {
  const light = valueOf(farLight(still, bands));
  expect(light).toHaveLength(3 * ABOVE.length);
  expect(light.every(value => Number.isFinite(value) && value > 0)).toBe(true);
  const angle = Math.sin(ABOVE[5] * Math.PI / 180);
  // source: shipped Schwarzschild histogram at 30 degrees for this record and band set.
  expect([...light.slice(15, 18)]).toEqual([2.85428002132266e26, 3.619863619165061e26, 5.386341171602917e26]);
  valueOf(farAt(still, bands, angle)).forEach((value, channel) => expect(value / light[15 + channel]!).toBeCloseTo(1, 12));
});

it.each([-0.95, 0.95, 0.998])('reports unavailable far light for a disc with spin %s', spin => {
  const disc = { ...still, spin };
  const fault = { ok: false, error: { kind: 'part-not-in-yet', what: 'far light from a spinning black hole disc' } };
  expect(farLight(disc, bands)).toEqual(fault);
  expect(farAt(disc, bands, 0.5)).toEqual(fault);
});
