import { expect, it } from 'vitest';
import { readAt, readKnownAt } from '../../../../../../src/makers/land/planet-sites/living/globe';
import { livingMatter, LIVE, type LivingMatter } from '../../../../../../src/makers/land/planet-sites/living/ground/soils';
import type { Forming, LivingSheet } from '../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { WORLDS } from '../../../../../../src/makers/land/planet-sites/living/record';
import { direction } from '../../../../../../src/core/math/geometry/cube';

const n = 4, side = n + 1, floorAge = new Float32Array(6 * side * side).fill(100);
for (let j = 0; j < side; j++) floorAge[j * side + 1] = -1;
const between = direction(0, 2 * 1.01 / n - 1, 0);
const sea: Forming = { planet: WORLDS.wet, radiusM: 6.2e6, globe: { shore: 0, crust: { n, floorAge } as NonNullable<Forming['globe']['crust']> } };
const deepFloor = { x0: 0, y0: 0, nx: 1, ny: 1, h: Float64Array.of(-3000), lost: Float32Array.of(0), rubble: Float32Array.of(0), water: Float32Array.of(0) } as unknown as LivingSheet;

it('reads the age of a sea floor beside land from the floor alone, and not from the mark that land has none', () => {
  expect(readAt(floorAge, n, between)).toBeLessThan(1);
  expect(readKnownAt(floorAge, n, between)).toBeCloseTo(100, 6);
  expect(readKnownAt(new Float32Array(6 * side * side).fill(-1), n, between)).toBeNaN();
});

it('shows no young basalt along the edge of the land, where the floor is old', () => {
  const out: LivingMatter = { share: new Float64Array(LIVE.length), loose: 0, cover: [0, 0, 0, 0] };
  livingMatter(sea, between, deepFloor, 0, [0, 0, 0], 1000, out);
  expect(out.share[LIVE.indexOf('basalt')]).toBeLessThan(0.01);
});

it('keeps the plate dates and the known ages beside a land column together on the crust maps', async () => {
  const { belowMaps, crustAgesMyr } = await import('../../../../../../src/kinds/land/planet/maps/below');
  const { PLATE_ROW } = await import('../../../../../../src/makers/land/planet-sites/living/crust');
  const crust = { ...sea.globe.crust!, plates: new Float32Array(2 * PLATE_ROW), upliftIndex: new Float32Array(floorAge.length), ages: { n, list: [] } };
  expect(crustAgesMyr(crust).length).toBe(1);
  const maps = belowMaps({ planet: sea.planet, radiusM: sea.radiusM, crust });
  const nearShore = direction(0, 2 * 1.6 / n - 1, 0);
  expect(maps.find(map => map.id === 'floor-age')!.read(nearShore)).toBeCloseTo(100, 6);
});

it('shares marine sediment between shells and clay by the water column and conserves the bed', () => {
  const sediment = (depthM: number, pH: number) => {
    const out: LivingMatter = { share: new Float64Array(LIVE.length), loose: 0, cover: [0, 0, 0, 0] };
    const solution = { ...sea.planet.solution!, pH };
    const floor = { ...deepFloor, h: Float64Array.of(-depthM) };
    livingMatter({ ...sea, planet: { ...sea.planet, solution } }, between, floor, 0, [0, 0, 0], 1000, out);
    expect(out.share.reduce((sum, v) => sum + v, 0)).toBeCloseTo(1, 10);
    return out.share[LIVE.indexOf('dust')]!;
  };
  expect(sediment(4000, 8.1)).toBeCloseTo(sediment(5000, 8.1), 6);
  expect(sediment(1000, 8.1)).toBeGreaterThan(sediment(3500, 8.1));
  expect(sediment(1000, 7.3)).toBeLessThan(sediment(1000, 8.1));
});
