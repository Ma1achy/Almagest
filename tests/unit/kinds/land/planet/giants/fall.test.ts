import { describe, expect, it } from 'vitest';
import { valueOf } from '../../../../names/value';
import { SOLAR_SYSTEM_PRESETS, solveInside } from '../../../../../../src/makers/cosmos/interiors/face';
import { cloudBaseBar, deckExtinctionPerM, giantStormsAt } from '../../../../../../src/makers/land/weather/giant/index';
import { AMMONIA_VAPOUR, WATER_VAPOUR } from '../../../../../../src/makers/land/weather/records';
import { saturationVapourPressurePa } from '../../../../../../src/core/physics/matter/vapour';
import { descent } from '../../../../../../src/kinds/land/planet/giants/fall/descent';
import { NEAR, piecesAt } from '../../../../../../src/kinds/land/planet/giants/look';
import { fallSampleAt, type Falling } from '../../../../../../src/kinds/land/planet/giants/fall/flow';
import { ringPasses } from '../../../../../../src/kinds/land/planet/giants/fall/rings';
import { SECOND } from '../../../../../../src/universe/time/clock';
import { JUPITER } from '../../weather/worlds';

const falling: Falling = { record: JUPITER.giant!, world: JUPITER, profile: valueOf(solveInside(SOLAR_SYSTEM_PRESETS.jupiter!)), ring: undefined };
const jupiterK = (bar: number) => 165 * bar ** (2 / 7);

describe('cloud decks by pressure', () => {
  it('puts ammonia near 0.7 bar and water some bars down, as on Jupiter', () => {
    const ammonia = cloudBaseBar(bar => 4e-4 * bar * 1e5 > saturationVapourPressurePa(AMMONIA_VAPOUR, jupiterK(bar)))!;
    const water = cloudBaseBar(bar => 2.5e-3 * bar * 1e5 > saturationVapourPressurePa(WATER_VAPOUR, jupiterK(bar)))!;
    expect(ammonia).toBeGreaterThan(0.4);
    expect(ammonia).toBeLessThan(1);
    expect(water).toBeGreaterThan(3);
    expect(water).toBeLessThan(9);
  });

  it('thins a deck upward and lets little hang under it', () => {
    const deck = { condensate: WATER_VAPOUR, cloudBasePressurePa: 6e5, cloudBaseAltitudeM: -50000, thicknessM: 10000, extinctionPerM: 1e-3, cover: 1, baseWarmthK: 290, scattering: [1, 1, 1] as const, forward: 0.87, grainM: 1e-5, warmingK: 1, riseMS: 10 };
    expect(deckExtinctionPerM(deck, -50000)).toBeGreaterThan(deckExtinctionPerM(deck, -40000));
    expect(deckExtinctionPerM(deck, -51000)).toBeLessThan(0.1 * deck.extinctionPerM);
  });
});

describe('a fall into a giant', () => {
  const fall = descent(falling, [1, 0, 0], 0n);

  it('goes down, warmer and denser, until no solid holds', () => {
    for (let i = 1; i < fall.length; i++) {
      expect(fall[i]!.altitudeM).toBeLessThan(fall[i - 1]!.altitudeM);
      expect(fall[i]!.densityKgM3).toBeGreaterThan(fall[i - 1]!.densityKgM3);
      expect(fall[i]!.afterS).toBeGreaterThan(fall[i - 1]!.afterS);
    }
    expect(fall.at(-1)!.holds).toEqual([]);
    expect(fall.at(-1)!.sunWm2).toBeLessThan(1e-6);
  });

  it('has the depth and warmth at 22 bar that the Galileo probe met, within a fifth', () => {
    const at = fallSampleAt(falling, [1, 0, 0], 22, 0n);
    expect(-at.altitudeM / 1000).toBeGreaterThan(110);
    expect(-at.altitudeM / 1000).toBeLessThan(175);
    expect(at.warmthK).toBeGreaterThan(340);
    expect(at.warmthK).toBeLessThan(510);
  });

  it('reddens and dims the star on the way down', () => {
    const high = fallSampleAt(falling, [1, 0, 0], 0.1, 0n), low = fallSampleAt(falling, [1, 0, 0], 30, 0n);
    expect(low.sunWm2).toBeLessThan(high.sunWm2);
  });

  it('keeps storms on the clock, the same in any order of asking', () => {
    const later = 40n * 86400n * SECOND;
    const first = giantStormsAt(falling.record, falling.world, 0n), then = giantStormsAt(falling.record, falling.world, later);
    expect(then).not.toEqual(first);
    expect(giantStormsAt(falling.record, falling.world, 0n)).toEqual(first);
  });

  it('carries the close pieces of weather round with the clock', () => {
    const at0 = piecesAt(falling.record, falling.world, 0n), later = piecesAt(falling.record, falling.world, 10n * 86400n * SECOND);
    expect(at0.map(piece => piece.at)).toEqual(NEAR.map(piece => piece.at));
    const spot = later.find(piece => piece.name === 'spot')!;
    expect(spot.at).not.toEqual(NEAR.find(piece => piece.name === 'spot')!.at);
    expect(Math.hypot(...spot.at)).toBeCloseTo(1, 4);
  });

  it('shades by a ring only where the ray to the star crosses it', () => {
    const ring = { inner: 2, outer: 3, depth: 1, ice: 1, seed: 1 };
    expect(ringPasses(ring, [1, 0, 1], [0.6, 0, -0.8])).toBe(1);
    expect(ringPasses(ring, [1, 0, 1.5], [0.8, 0, -0.6])).toBeLessThan(0.25);
  });
});
