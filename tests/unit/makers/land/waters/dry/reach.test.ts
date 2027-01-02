import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../../src/core/result';
import type { Vector3 } from '../../../../../../src/core/physics/light/sunlight';
import { watersWorldOf } from '../../../../../../src/kinds/land/planet/living/sea/waters-of';
import { globeOf } from '../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { WORLDS } from '../../../../../../src/makers/land/planet-sites/living/record';
import { add, scale, unit } from '../../../../../../src/makers/land/terrain/noise';
import { openWaters, type WatersWorld } from '../../../../../../src/makers/land/waters/face';
import { waterOn } from '../../../../../../src/core/physics/matter/weather/wet';
import type { Waters } from '../../../../../../src/makers/land/waters/gives';
import { directionOfRiver, riverHalfWidthM, RIVER_STRIDE } from '../../../../../../src/makers/land/waters/rivers/inland';
import { eastNorthAt } from '../../../../../../src/makers/land/waters/compass';

const PLACES = 200, WIDE_M = [2, 40, 1000], GALE_MS = 60;
let state = 7;
const rand = () => (state = (state * 1103515245 + 12345) % 0x80000000) / 0x80000000;
const anywhere = (): Vector3 => {
  const z = 2 * rand() - 1, a = 2 * Math.PI * rand(), r = Math.sqrt(1 - z * z);
  return [r * Math.cos(a), r * Math.sin(a), z];
};
const beside = (world: WatersWorld, dir: Vector3, mostM: number): Vector3 => {
  const [east, north] = eastNorthAt(dir), a = 2 * Math.PI * rand(), away = mostM * rand() / world.radiusM;
  return unit(add(dir, scale(add(scale(east, Math.cos(a)), scale(north, Math.sin(a))), away)));
};
const byRiver = (world: WatersWorld): Vector3 | undefined => {
  const r = world.rivers;
  if (!r?.length) return undefined;
  const o = RIVER_STRIDE * Math.floor(rand() * r.length / RIVER_STRIDE), t = rand();
  const on = scale(unit([0, 1, 2].map(k => r[o + k]! * (1 - t) + r[o + 3 + k]! * t) as unknown as Vector3), world.radiusM);
  return beside(world, directionOfRiver(on, 2, world.radiusM, world.seed, 1), 3 * riverHalfWidthM(r[o + 8]!));
};
const byShore = (world: WatersWorld): Vector3 | undefined => {
  let under = anywhere(), above = anywhere();
  if (!(world.bedHeightM(under) < 0 && world.bedHeightM(above) > 0)) return undefined;
  for (let k = 0; k < 24; k++) {
    const middle = unit(add(under, above));
    if (world.bedHeightM(middle) < 0) under = middle; else above = middle;
  }
  return beside(world, above, 3000);
};

it.each(['wet', 'dry', 'thick'] as const)('never calls ground dry on the %s world where the whole reading finds water, in a gale too', name => {
  const planet = WORLDS[name], radiusM = 6.2e6, still = watersWorldOf({ planet, globe: globeOf(planet, radiusM), radiusM });
  const world: WatersWorld = { ...still, surfaceAt: dir => succeeded({ ...still.climateAt(dir), windEastMS: GALE_MS, pressureAnomalyPa: -9000 }) };
  const opened = openWaters(world);
  if (!opened.ok) throw new Error(opened.error.kind);
  let sure = 0, dry = 0;
  for (const place of [anywhere, byRiver, byShore]) {
    for (let n = 0, tries = 0; n < PLACES && tries < 20 * PLACES; tries++) {
      const dir = place(world);
      if (!dir) continue;
      const asked = { dir, footprintM: WIDE_M[n++ % WIDE_M.length]! }, read = opened.value.at(asked, 0n), said = opened.value.dryAt(asked, 0n);
      if (!read.ok) throw new Error(read.error.kind);
      if (said && read.value.surfacePresent) throw new Error(`${read.value.bodyKind} at ${dir.join()} across ${asked.footprintM} m was called dry`);
      dry += Number(!read.value.surfacePresent);
      sure += Number(said);
    }
  }
  expect(dry).toBeGreaterThan(0);
  expect(sure / dry).toBeGreaterThan(0.3);
});

it('works out a whole reading only where the ground is not surely dry', () => {
  let read = 0;
  const waters = (sure: boolean, surfacePresent: boolean) => ({ dryAt: () => sure, at: () => { read++; return succeeded({ surfacePresent }); } }) as unknown as Waters;
  const spot = { direction: [1, 0, 0] as [number, number, number], cellM: 10 };
  expect(waterOn(waters(true, false), spot)).toEqual(succeeded(undefined));
  expect(read).toBe(0);
  expect(waterOn(waters(false, false), spot)).toEqual(succeeded(undefined));
  expect(waterOn(waters(false, true), spot)).toEqual(succeeded({ surfacePresent: true }));
  const fault = failed({ kind: 'part-not-in-yet', what: 'storms' } as const);
  expect(waterOn({ at: () => fault }, spot)).toEqual(fault);
});
