import { describe, expect, it } from 'vitest';
import { valueOf } from '../../../names/value';
import { SOLAR_SYSTEM_PRESETS, solveInside } from '../../../../../src/makers/cosmos/interiors/face';
import { bandOf, carbonDioxideFrostK, sideOf, stripOf, type RingSample } from '../../../../../src/makers/cosmos/interiors/locked/bands';
import { tidalFigure } from '../../../../../src/makers/cosmos/interiors/locked/figure';
import { holdersAt, nothingHolds } from '../../../../../src/makers/cosmos/interiors/places/holds';
import { placesInside } from '../../../../../src/makers/cosmos/interiors/places/places';

const sample = (kelvin: number, rainMYr: number): RingSample => ({
  kelvin, warmestMonthKelvin: kelvin + 2, coldestMonthKelvin: kelvin - 2, rainMYr, towardStarMS: 3, sea: false, seaIce: 0, snowCover: kelvin < 270 ? 1 : 0,
});

describe('places inside a world', () => {
  it('lists them from the outside in, with metallic hydrogen a long way down', () => {
    const places = valueOf(placesInside(valueOf(solveInside(SOLAR_SYSTEM_PRESETS.jupiter!))));
    expect(places.map(place => place.depthM)).toEqual(places.map(place => place.depthM).sort((a, b) => a - b));
    const metal = places.find(place => place.matter === 'metallic-hydrogen')!;
    expect(metal.pressurePa).toBeGreaterThan(1.4e11);
    expect(metal.glows).toBe(true);
    expect(metal.holds).toEqual([]);
  });

  it('keeps fewer holders the hotter and tighter it is, and none at last', () => {
    expect(holdersAt(1e5, 300)).toHaveLength(4);
    expect(holdersAt(1e9, 1200).map(h => h.name)).not.toContain('a crewed hull of titanium');
    expect(nothingHolds(1e9, 5000)).toBe(true);
    expect(nothingHolds(5e11, 300)).toBe(true);
  });
});

describe('a locked world whole', () => {
  it('bulges towards its star and is squeezed at the poles', () => {
    const figure = tidalFigure(valueOf(solveInside({ ...SOLAR_SYSTEM_PRESETS.earth!, spinPeriodS: 864000 })));
    expect(figure.faceM).toBeGreaterThan(0);
    expect(figure.poleM).toBeLessThan(figure.sideM);
    expect((figure.sideM - figure.poleM) / (figure.faceM - figure.poleM)).toBeCloseTo(0.25, 6);
  });

  it('finds the strip between the hot day and the frozen night', () => {
    const bands = [[0, 360, 1], [60, 310, 1], [90, 285, 0.5], [120, 260, 0.01], [180, 200, 0]]
      .map(([deg, kelvin, rain]) => bandOf(deg!, [sample(kelvin!, rain!)], 0.06, false));
    const strip = stripOf(bands)!;
    expect(strip).toEqual({ fromDeg: 60, toDeg: 90 });
    expect(bands.map(band => sideOf(band, strip.fromDeg, strip.toDeg))).toEqual(['day', 'strip', 'strip', 'night', 'night']);
    expect(bands.at(-1)!.lidM).toBeGreaterThan(bands[0]!.lidM);
    expect(carbonDioxideFrostK(600)).toBeCloseTo(146, 0);
  });
});
