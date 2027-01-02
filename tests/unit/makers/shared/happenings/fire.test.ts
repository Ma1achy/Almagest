import { describe, expect, it } from 'vitest';
import { FUEL_PROFILES } from '../../../../../src/makers/shared/fire/fuels';
import { cellStateAt, grassSpreadKmH, spreadFire, type FireHour, type FireGround } from '../../../../../src/makers/shared/happenings/fire';
import { fireLaws, lights } from '../../../../../src/makers/shared/happenings/laws/burning';
import { HOUR, type PlaceHours } from '../../../../../src/makers/shared/happenings/laws/place-hours';
import { MOST_FLASHES_PER_KM2_H, MOST_STORM_RAIN_MMH } from '../../../../../src/core/physics/matter/weather/storm-flashes';
import { flashesPerKm2H } from '../../../../../src/makers/land/weather/sky/storms/lightning';
import type { WeatherWorld } from '../../../../../src/makers/land/weather/records';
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

it('asks what grows at a place only for an hour whose lightning could light it', () => {
  const asked: number[] = [], struck = (flashes: number): PlaceHours => ({
    at: () => ({ sample: { wind: { eastMS: 3, northMS: 0 }, surfaceTemperatureK: 303, relativeHumidity: 0.2, sky: { precipitation: { groundRateMmH: 0 }, storm: { flashRatePerKm2H: flashes } } } }),
    groundAt: () => ({ lying: { snowSweMm: 0, snowKgM3: 100, filmMm: 0, poresMm: 0, poolMm: 0 } }),
  }) as unknown as PlaceHours;
  const between = (flashes: number) => {
    asked.length = 0;
    const [law] = fireLaws('a world', 7, () => { asked.push(1); return { profile: FUEL_PROFILES.grass, kgM2: 0.5 }; }, () => struck(flashes));
    const { happenings } = law!.between({ from: 0n, to: HOUR, area: { middle: [1, 0, 0], radiusM: 1000 } });
    return { lit: happenings.length > 0, asked: asked.length };
  };
  expect(between(0)).toEqual({ lit: false, asked: 0 });
  expect(between(1e3).asked).toBeGreaterThan(0);
});

it('no world has more lightning than the most, so an hour no storm could light is never read', () => {
  const worlds = [[9.8, 288, 0.029], [3.7, 210, 0.044], [1.35, 94, 0.028], [25, 165, 0.0023]].map(([gravityMS2, meanTemperatureK, molarMassKg]) => ({ gravityMS2, meanTemperatureK, molarMassKg }) as unknown as WeatherWorld);
  for (const world of worlds) for (const land of [0, 0.5, 1]) for (const tropics of [0, 1]) {
    const most = flashesPerKm2H(world, 1, MOST_STORM_RAIN_MMH, land, tropics);
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(MOST_FLASHES_PER_KM2_H);
  }
  let read = 0;
  const place = { at: () => { read++; return null; } } as unknown as PlaceHours;
  for (let hour = 0; hour < 1000; hour++) expect(lights(7, place, hour)).toBe(false);
  expect(read).toBeGreaterThan(0);
  expect(read).toBeLessThan(300);
});
