import { describe, expect, it } from 'vitest';
import { valueOf } from '../../../names/value';
import { SOLAR_SYSTEM_PRESETS, solveInside } from '../../../../../src/makers/cosmos/interiors/face';
import { iceAt, iceSevenMeltingK } from '../../../../../src/makers/cosmos/interiors/ices';
import { carbonRadiusM, diamondFromPa } from '../../../../../src/makers/cosmos/interiors/planets/carbon';
import { carbonShares, carbonToOxygen } from '../../../../../src/makers/cosmos/interiors/planets/carbon-mix';
import { inventory } from '../../../../../src/universe/elements';
import { EARTH_KG, EARTH_M } from '../../../../../src/universe/systems/record';

const carbide = inventory(e => e === 'C' ? 0.45 : e === 'Si' ? 0.33 : e === 'O' ? 0.14 : e === 'Mg' ? 0.08 : 0);
const carbonWorld = (earths: number) => ({
  ...SOLAR_SYSTEM_PRESETS.earth!, massKg: earths * EARTH_KG, radiusM: undefined, ironShare: 0.3, waterShare: 0,
  elements: carbide, layerInventories: undefined,
});

describe('carbon worlds', () => {
  it('counts carbon and oxygen atoms and shares carbon between carbide and the free element', () => {
    expect(carbonToOxygen(carbide)).toBeGreaterThan(1);
    const { silicate, carbide: bound, free } = carbonShares(carbide);
    expect(silicate + bound + free).toBeCloseTo(1, 12);
    expect(free).toBeGreaterThan(0.2);
  });

  it('has a size near that of a rock world of the same mass and carbon layers in order of depth', () => {
    for (const earths of [0.1, 1, 5]) {
      const radius = carbonRadiusM(carbonWorld(earths), carbide) / EARTH_M;
      const rock = earths ** 0.27;
      expect(radius / rock).toBeGreaterThan(0.9);
      expect(radius / rock).toBeLessThan(1.15);
    }
    const inside = valueOf(solveInside(carbonWorld(1)));
    const minerals = inside.zones.map(zone => zone.mineral).filter(Boolean);
    expect(minerals).toEqual(['silicon-carbide', 'diamond', 'graphite']);
    expect(inside.heat.tectonicRegime).toBe('stagnant-lid');
    expect(inside.heat.plateSpeedMmYr).toBe(0);
    expect(diamondFromPa(1273.15)).toBeCloseTo(4.44e9, -7);
  });
});

describe('ices under pressure', () => {
  it('names the phase from pressure and warmth', () => {
    expect([iceAt(3e8, 250), iceAt(1e9, 250), iceAt(5e9, 300), iceAt(8e10, 300), iceAt(8e10, 2500)])
      .toEqual(['ice-iii-v', 'ice-vi', 'ice-vii', 'ice-x', 'superionic-ice']);
    expect(iceAt(3e9, iceSevenMeltingK(3e9) + 1)).toBe('ionic-water');
  });

  it('splits the deep ice of a water world and keeps its mass', () => {
    const inside = valueOf(solveInside({
      ...SOLAR_SYSTEM_PRESETS.earth!, massKg: 2 * EARTH_KG, radiusM: undefined, ironShare: 0.1, waterShare: 0.5,
      elements: undefined, layerInventories: undefined,
    }));
    const ices = inside.zones.filter(zone => zone.matter === 'high-pressure-ice');
    expect(ices.map(zone => zone.mineral)).toEqual(['ice-x', 'ice-vii']);
    expect(ices.reduce((sum, zone) => sum + zone.massShare, 0)).toBeGreaterThan(0.2);
  });
});

describe('the warmth of a young carbon world', () => {
  it('stays below what would run, however fast the heat comes out', () => {
    const inside = valueOf(solveInside({ ...carbonWorld(1), ageGyr: 0.1 }));
    expect(inside.heat.surfaceFluxWm2).toBeGreaterThan(0.5);
    expect(Math.max(...inside.grid.warmthK)).toBeLessThan(12000);
  });
});
