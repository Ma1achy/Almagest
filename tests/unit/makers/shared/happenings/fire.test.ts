import { describe, expect, it } from 'vitest';
import { FUEL_PROFILES } from '../../../../../src/makers/shared/fire/fuels';
import { cellStateAt, grassSpreadKmH, spreadFire, type FireHour, type FireGround } from '../../../../../src/makers/shared/happenings/fire';
const n = 61, middle = (n * n - 1) / 2;
const ground: FireGround = { across: n, cellM: 30, seed: 7, fuel: FUEL_PROFILES.grass, fuelKgM2: 0.5 };
const dry: FireHour = { eastMS: 6, northMS: 0, airK: 303, relativeHumidity: 0.2, rainMmH: 0, poreShare: 0, snowCover: 0 };
const reach = (arrival: Float64Array, dx: number, dy: number) => {
  let far = 0;
  for (let k = 1; k <= 30; k++) if (!Number.isNaN(arrival[middle + k * dx + k * dy * n]!)) far = k;
  return far;
};
describe('fire', () => {
  it('runs faster in wind and drier grass', () => {
    expect(grassSpreadKmH(20, 5)).toBeGreaterThan(grassSpreadKmH(10, 5));
    expect(grassSpreadKmH(20, 5)).toBeGreaterThan(grassSpreadKmH(20, 10));
    expect(grassSpreadKmH(20, 30)).toBe(0);
  });
  const burn = spreadFire(ground, () => dry, middle, 1);
  it('goes farther with the wind than against it', () => expect(reach(burn.arrivalS, 1, 0)).toBeGreaterThan(2 * reach(burn.arrivalS, -1, 0)));
  it('is put out by rain and held back by wet ground', () => {
    expect(spreadFire(ground, () => ({ ...dry, rainMmH: 6 }), middle, 5).burntM2).toBe(900);

    expect(spreadFire(ground, () => ({ ...dry, poreShare: 1 }), middle, 1).burntM2).toBeLessThan(burn.burntM2 / 2);
  });
  it('leaves flame, then ash, then grass again', () => {
    const lit = burn.arrivalS[middle]!;
    expect(cellStateAt(burn, ground.fuel, middle, lit + 1)).toBe('flaming');
    expect(cellStateAt(burn, ground.fuel, middle, burn.endS + 86400)).toBe('ash');
    expect(cellStateAt(burn, ground.fuel, middle, 120 * 86400)).toBe('regrowing');
    expect(cellStateAt(burn, ground.fuel, middle, 5 * 365 * 86400)).toBe('grown');
  });
  it('is the same fire however often it is asked', () => expect([...spreadFire(ground, () => dry, middle, 1).arrivalS]).toEqual([...burn.arrivalS]));
});
