import { describe, expect, it } from 'vitest';
import {
  bowAngleDeg, circumzenithalElevationDeg, coronaRadiusDeg, ICE_INDEX, LIQUID_INDEX,
  parhelionAzimuthDeg, prismDeviationDeg, shadowHeightM,
} from '../../../../../../src/makers/land/local-ground/effects/air-optics';

// source: printed by cloud/planet-weather drops.rs Fluid::bow (compiled from that branch).
const OLD = {
  water: [[41.21354359467526, 41.8604781023796, 42.34058713149358], [52.45110179055064, 51.28316242139414, 50.417807770870866]],
  methane: [[49.780810399408665, 50.63747707818564, 51.15836632674623], [37.145034017630394, 35.63170155124402, 34.712883546717904]],
} as const;

describe('bows', () => {
  it('turn where the old Rust turns them, on water and on methane', () => {
    for (const fluid of ['water', 'methane'] as const) for (const k of [1, 2] as const) {
      LIQUID_INDEX[fluid]!.forEach((n, i) => expect(bowAngleDeg(k, n)).toBeCloseTo(OLD[fluid][k - 1]![i]!, 9));
    }
  });
});

describe('ice halos', () => {
  it('stand at 22 and 46 degrees in green, red inside', () => {
    expect(prismDeviationDeg(ICE_INDEX[1], 60)).toBeCloseTo(21.9, 0);
    expect(prismDeviationDeg(ICE_INDEX[1], 90)).toBeCloseTo(45.9, 0);
    expect(prismDeviationDeg(ICE_INDEX[2], 60)!).toBeLessThan(prismDeviationDeg(ICE_INDEX[0], 60)!);
  });
  it('set the sun dogs on the halo at the horizon and outside it as the sun climbs', () => {
    expect(parhelionAzimuthDeg(ICE_INDEX[1], 0)).toBeCloseTo(prismDeviationDeg(ICE_INDEX[1], 60)!, 9);
    expect(parhelionAzimuthDeg(ICE_INDEX[1], 40)!).toBeGreaterThan(28);
    expect(parhelionAzimuthDeg(ICE_INDEX[1], 70)).toBeUndefined();
  });
  it('lose the arc round the zenith above 32 degrees of sun', () => {
    expect(circumzenithalElevationDeg(ICE_INDEX[1], 22)).toBeCloseTo(68, 0);
    expect(circumzenithalElevationDeg(ICE_INDEX[1], 33)).toBeUndefined();
  });
});

describe('rings and shadow', () => {
  it('makes rings wider round smaller drops', () => expect(coronaRadiusDeg(5)).toBeGreaterThan(coronaRadiusDeg(15)));
  it('keeps cloud at 83 km lit only while the sun is less than some 9 degrees down', () => {
    expect(shadowHeightM(6371e3, -6)).toBeLessThan(83e3);
    expect(shadowHeightM(6371e3, -12)).toBeGreaterThan(83e3);
  });
});
