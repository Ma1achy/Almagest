import { describe, expect, it } from 'vitest';
import { homeSkyAt } from '../../../src/observe/sky/blended';
import { fromUnixMs } from '../../../src/universe/time/clock';

const GREENWICH = { latDeg: 51.4779, lonDeg: 0, heightM: 45 };
const ORION = { raDeg: 83.8, decDeg: -5.4 };
const WINTER_NIGHT = fromUnixMs(Date.UTC(2026, 0, 15, 22, 0, 0));

describe('home sky blend in observe/sky', () => {
  it('combines real Hipparcos stars with fainter procedural stars without doubling any star', () => {
    const sky = homeSkyAt({
      place: GREENWICH,
      moment: WINTER_NIGHT,
      centre: ORION,
      radiusDeg: 18,
      limitV: 8.5,
      seed: 7,
    });
    expect(sky.ok).toBe(true);
    if (!sky.ok) return;
    expect(sky.value.realCount).toBeGreaterThan(20);
    expect(sky.value.proceduralCount).toBeGreaterThan(50);
    const hipparcos = sky.value.stars.filter(s => s.origin === 'hipparcos');
    const procedural = sky.value.stars.filter(s => s.origin === 'procedural');
    expect(hipparcos.every(s => s.v <= sky.value.handoverV)).toBe(true);
    expect(procedural.every(s => s.v >= sky.value.handoverV)).toBe(true);
    expect(sky.value.bodies.map(b => b.id)).toEqual([
      'sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune',
    ]);
  });

  it('produces procedural-only stars when includeReal is false and refuses bad queries', () => {
    const off = homeSkyAt({
      place: GREENWICH,
      moment: WINTER_NIGHT,
      centre: ORION,
      radiusDeg: 12,
      limitV: 7.5,
      seed: 7,
      includeReal: false,
    });
    expect(off.ok).toBe(true);
    if (!off.ok) return;
    expect(off.value.realCount).toBe(0);
    expect(off.value.proceduralCount).toBeGreaterThan(0);

    expect(homeSkyAt({ place: GREENWICH, moment: WINTER_NIGHT, centre: ORION, radiusDeg: 0, limitV: 7, seed: 7 }).ok).toBe(false);
    expect(homeSkyAt({ place: GREENWICH, moment: WINTER_NIGHT, centre: ORION, radiusDeg: 10, limitV: 25, seed: 7 }).ok).toBe(false);
  });
});
