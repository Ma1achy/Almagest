import { describe, expect, it } from 'vitest';
import { BARE, lieOver, MEMORY, seenOn, slideExcess, stepLying, type GroundHour } from '../../../../../../src/makers/land/local-ground/effects/lying';

const dry: GroundHour = { rainMmH: 0, snowMmH: 0, airK: 283, groundK: 283, freezeK: 273.15, windMS: 3, dustDepth: 0, frost: 0, dew: 0 };

describe('wet ground', () => {
  // source: printed by cloud/planet-weather wet.rs after (compiled from that branch).
  it('remembers rain as the old closed form does', () => {
    const soil = seenOn(lieOver([{ ...dry, rainMmH: 6 }, dry]));
    expect(soil.poreShare).toBeCloseTo(0.9245324, 6);
    expect(soil.filmShare).toBeCloseTo(1.2236081e-6, 10);
    expect(soil.runM).toBeCloseTo(0.00082539144, 9);
    const rock = seenOn(stepLying(BARE, { ...dry, rainMmH: 2 }, MEMORY.rock, 1800));
    expect(rock.filmShare).toBeCloseTo(0.8998632, 6);
    expect(rock.poreShare).toBeCloseTo(0.35576683, 6);
    expect(rock.runM).toBeCloseTo(0.0006344424, 9);
  });
});

describe('snow', () => {
  const cold: GroundHour = { ...dry, airK: 265, groundK: 265 };
  const fallen = lieOver(Array.from({ length: 24 }, () => ({ ...cold, snowMmH: 1 })));
  it('lies where it fell and settles', () => {
    expect(fallen.snowSweMm).toBeCloseTo(24, 6);
    expect(seenOn(fallen).snowDepthM).toBeGreaterThan(0.15);
    const later = lieOver(Array.from({ length: 48 }, () => cold), MEMORY.soil, fallen);
    expect(seenOn(later).snowDepthM).toBeLessThan(seenOn(fallen).snowDepthM);
    expect(later.snowSweMm).toBeCloseTo(24, 6);
  });
  it('melts over three warm days into the ground', () => {
    const warm = (from: typeof fallen) => lieOver(Array.from({ length: 24 }, () => ({ ...dry, airK: 276, groundK: 277 })), MEMORY.soil, from);
    const one = warm(fallen), two = warm(one), three = warm(two);
    expect(one.snowSweMm).toBeLessThan(fallen.snowSweMm);
    expect(two.snowSweMm).toBeLessThan(one.snowSweMm);
    expect(three.snowSweMm).toBe(0);
    expect(seenOn(one).poreShare).toBeGreaterThan(seenOn(fallen).poreShare);
  });
  it('slides off a cliff', () => expect(seenOn(fallen, 2).snowDepthM).toBe(0));
});

describe('slopes', () => {
  const rain = (mmH: number, h: number) => Array.from({ length: h }, () => ({ ...dry, rainMmH: mmH }));
  it('give way after heavy rain and not after a shower, and never flat ground', () => {
    expect(slideExcess(rain(20, 6), 0.8)).toBeGreaterThan(0);
    expect(slideExcess(rain(2, 1), 0.8)).toBe(0);
    expect(slideExcess(rain(50, 24), 0.1)).toBe(0);
  });
});
