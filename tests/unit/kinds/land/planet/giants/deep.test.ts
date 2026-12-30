import { describe, expect, it } from 'vitest';
import { valueOf } from '../../../../names/value';
import { SOLAR_SYSTEM_PRESETS, solveInside } from '../../../../../../src/makers/cosmos/interiors/face';
import { giantPlaceAt, giantMedium, type Seeing } from '../../../../../../src/kinds/land/planet/giants/deep/medium';
import { seenOnMap } from '../../../../../../src/kinds/land/planet/giants/deep/amounts';
import { KINDS } from '../../../../../../src/kinds/land/planet/giants/kinds';
import { mapSoon } from '../../../../../../src/kinds/land/planet/giants/look';
import { directionOf } from '../../../../../../src/kinds/land/planet/giants/fall/verb';
import { JUPITER } from '../../weather/worlds';

const RADIUS_M = JUPITER.radiusM;
const map = valueOf(await mapSoon('jupiter', RADIUS_M));
const seeing: Seeing = { falling: { record: JUPITER.giant!, world: JUPITER, profile: valueOf(solveInside(SOLAR_SYSTEM_PRESETS.jupiter!)), ring: undefined }, map, kind: KINDS.jupiter };

// The optical depth of all the cloud over one place, as a camera far above meets it.
function depthOver(latitude: number, longitude: number, footprintM: number): number {
  const at = giantPlaceAt(seeing, directionOf(latitude, longitude), footprintM, 0n);
  const top = at.place.decks[0]!.baseKm + 3 * at.place.decks[0]!.thickKm, floor = at.place.decks.at(-1)!.baseKm - at.place.decks.at(-1)!.thickKm;
  let depth = 0;
  for (let i = 0, step = (top - floor) / 300; i < 300; i++) depth += at.sample((floor + (i + 0.5) * step) * 1000, step * 500).cloudPerM * step * 1000;
  return depth;
}

describe('the deep of a giant', () => {
  const at = giantPlaceAt(seeing, directionOf(10, 40), 100, 0n);

  it('has ammonia, sulphide and water by pressure, the highest first', () => {
    expect(at.stack.decks.map(d => d.condensate.name)).toEqual(['ammonia', 'ammonium hydrosulphide', 'water']);
  });

  it('stands the levels of the fall on the same air', () => {
    expect(at.stack.barAt(at.stack.altitudeAtBar(22))).toBeCloseTo(22, 0);
  });

  it('thickens the cloud where the map seen from orbit shows cloud', () => {
    const places: [number, number][] = [];
    for (let lat = -40; lat <= 40; lat += 8) for (let lon = 0; lon < 360; lon += 45) places.push([lat, lon]);
    const rows = places.map(([lat, lon]) => ({ seen: seenOnMap(map, KINDS.jupiter, directionOf(lat, lon), 3e5 / RADIUS_M).cloud, depth: depthOver(lat, lon, 3e5) }));
    rows.sort((a, b) => a.seen - b.seen);
    const mean = (part: typeof rows) => part.reduce((a, r) => a + r.depth, 0) / part.length, third = Math.floor(rows.length / 3);
    console.log('cloud depth over places dim, middling and bright on the map', mean(rows.slice(0, third)), mean(rows.slice(third, 2 * third)), mean(rows.slice(-third)));
    expect(mean(rows.slice(-third))).toBeGreaterThan(1.3 * mean(rows.slice(0, third)));
  });

  it('answers the same whatever was asked before, and keeps its mean depth within two times over footprints', () => {
    const z = at.stack.altitudeAtBar(0.6), first = at.sample(z, 50);
    giantPlaceAt(seeing, directionOf(-30, 200), 100, 0n).sample(z, 50);
    expect(at.sample(z, 50)).toEqual(first);
    const over = (footprintM: number) => {
      let sum = 0, many = 0;
      for (let lat = -30; lat <= 30; lat += 10) for (let lon = 0; lon < 360; lon += 30) { sum += depthOver(lat, lon, footprintM); many++; }
      return sum / many;
    };
    // The carried law holds most cloud near a footprint of 2 km, where its boost for dropped waves is ahead of their softening.
    const depths = [2e2, 2e3, 6e3, 2e4, 4e4, 2e5].map(over);
    console.log('mean depth at footprints from 200 m to 200 km', depths);
    expect(Math.max(...depths) / Math.min(...depths)).toBeLessThan(2);
  });

  it('lets rain hang under a deck and never reach the deep', () => {
    let fallingAt = 0;
    for (let lon = 0; lon < 360 && !fallingAt; lon += 3) {
      const place = giantPlaceAt(seeing, directionOf(12, lon), 2000, 0n);
      for (let bar = 0.8; bar < 12; bar *= 1.15) if (place.sample(place.stack.altitudeAtBar(bar), 1000).fallingPerM > 0) { fallingAt = bar; break; }
    }
    expect(fallingAt).toBeGreaterThan(0);
    for (let lon = 0; lon < 360; lon += 30) expect(at.sample(at.stack.altitudeAtBar(100), 1000).fallingPerM).toBe(0);
  });

  it('answers the march with a medium between two heights', () => {
    const z = at.stack.altitudeAtBar(0.7), medium = giantMedium(at)(z - 3000, z + 3000);
    for (const value of Object.values(medium)) expect(Number.isFinite(value)).toBe(true);
    expect(medium.extinctionPerKm).toBeGreaterThanOrEqual(0);
  });

  it('gives off its own heat far down, and none to speak of at the tops', () => {
    const high = at.sample(at.stack.altitudeAtBar(0.5)), low = at.sample(at.stack.altitudeAtBar(300));
    expect(low.givenPerM[0]).toBeGreaterThan(1e6 * high.givenPerM[0]);
  });
});
