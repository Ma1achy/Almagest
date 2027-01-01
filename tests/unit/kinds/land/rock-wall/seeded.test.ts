import { describe, expect, it } from 'vitest';
import { TWELVE_BANDS } from '../../../../../src/core/physics/light/spectrum/bands';
import { substance } from '../../../../../src/core/physics/matter/substances';
import { failed, succeeded } from '../../../../../src/core/result';
import type { Cell, PlaceContext } from '../../../../../src/engine/run/things/kind';
import { isSeededTile, mesh, rockWall, tilesOf } from '../../../../../src/kinds/land/rock-wall';
import {
  rockWallFromFaces,
  screeMaterialFor,
  wallFrameOnSphere,
  wallPointsForPicture,
  wallSurfaceForPicture,
  wallVolumeForPicture,
} from '../../../../../src/kinds/land/rock-wall/adapter';
import { seededWallTilesFromRecord } from '../../../../../src/kinds/land/rock-wall/seeded';
import { proofLandformHistories, rockFaceFromHistory } from '../../../../../src/makers/land/terrain/rock-look/records';
import { emitterGives, emitterTakes } from '../../../../../src/makers/shared/light/adapters/emit/law';
import { groundEmitter } from '../../../../../src/makers/shared/light/adapters/emit/surface';
import type { Take } from '../../../../../src/universe/address/faces';

function makeMockTake(missingFace?: string): Take {
  return (async (face: string) => {
    if (face === missingFace) {
      return failed({ kind: 'not-in-yet', face, asker: 'rock-wall' });
    }
    const wrap = <T>(value: T) => succeeded({ of: async () => succeeded(value) });
    if (face === 'ground') {
      return wrap({
        radiusM: 6_371_000,
        at: () => succeeded({
          heightM: 120,
          normal: [0.65, 0.25, 0.7176] as [number, number, number],
          rockId: 'sandstone',
          looseM: 0.4,
          incisionM: 180,
          flowM3S: 12,
        }),
      });
    }
    if (face === 'crust') {
      return wrap({
        at: () => succeeded({
          edge: 'meeting',
          edgeM: 25_000,
          heatWm2: 0.075,
          crustMyr: 220,
          continental: true,
          driftMS: [0.01, 0, 0] as [number, number, number],
          nearVent: false,
        }),
      });
    }
    if (face === 'substances') {
      return wrap({
        at: () => succeeded({
          recipe: {} as never,
          sound: {} as never,
          wet: 0.35,
          kelvin: 282,
          age: 0.4,
          why: 'exposed cliff bedrock',
          minerals: { sandstone: 0.7, quartz: 0.2, haematite: 0.1 },
        }),
      });
    }
    if (face === 'climate') {
      return wrap({
        sky: {} as never,
        forcing: {} as never,
        at: () => succeeded({
          kelvin: 282,
          annualRainMYr: 0.95,
          snowCover: 0.1,
          isSea: false,
          windSpeedMS: 7,
          soilWetness: 0.3,
        }),
      });
    }
    if (face === 'weather') {
      return wrap({
        at: () => succeeded({
          relativeHumidity: 0.65,
          sky: { precipitation: { groundRateMmH: 0.5, kind: 'rain' } },
        }),
      });
    }
    return failed({ kind: 'not-in-yet', face, asker: 'rock-wall' });
  }) as unknown as Take;
}

describe('seeded rock-wall kind and light-picture adapter', () => {
  it('activates on generated rocky planets while skipping small bodies', () => {
    const rockyScene = { spheres: [{ land: { seed: 7, gravity: 9.8, oldestGyr: 4.0, planet: {} as never } }] } as never;
    const smallScene = { spheres: [{ land: { seed: 7, gravity: 0.01, oldestGyr: 4.0, small: {} as never } }] } as never;
    expect(rockWall.wanted!(rockyScene)).toEqual({});
    expect(rockWall.wanted!(smallScene)).toBeNull();
  });

  it('places vertical-sheet tiles on steep seeded cells and none on flat plains', () => {
    const cell: Cell = { frame: 'body:A1', level: 13, at: [0, 12, 19], layer: 0 };
    const makeCtx = (heightFn: (dir: readonly [number, number, number]) => number): PlaceContext<Record<never, never>> => ({
      seed: 42,
      settings: {},
      body: { id: '10/1/2/3/0>1/2/3/0/1>A1', radiusM: 6_371_000, gravity: 9.81, land: { seed: 42, gravity: 9.81, oldestGyr: 4.2, planet: {} as never } },
      fields: { at: (_id: string, q: { dir: readonly [number, number, number] }) => heightFn(q.dir) } as never,
      chance: () => 0.5,
      chanceIn: () => () => 0.5,
    });

    const flatItems = [...rockWall.place!.items(makeCtx(() => 100), cell)];
    expect(flatItems.length).toBe(0);

    const steepItems = [...rockWall.place!.items(makeCtx(dir => 120 + dir[1] * 6_000_000), cell)];
    expect(steepItems.length).toBeGreaterThan(0);
    const first = steepItems[0]!.data;
    expect(isSeededTile(first)).toBe(true);

    const coarse = mesh(first, 10);
    const fine = mesh(first, 40);
    expect(coarse.index.length).toBe((10 + 1) * (10 + 1) * 6);
    expect(fine.index.length).toBe((40 + 1) * (40 + 1) * 6);
    expect(coarse.words.length).toBe((10 + 2) * (10 + 2) * 5);

    const fixed = rockWall.fixed(first);
    expect(fixed.mat.share[0]).toBeGreaterThan(0);
    const solidFaces = rockWall.solid!.faces(first);
    expect(solidFaces.f.length).toBeGreaterThan(0);
  });

  it('stitches adjacent seeded tiles along shared edges and preserves approved original gneiss', () => {
    const canyon = proofLandformHistories().find(entry => entry.id === 'canyon-side')!.history;
    const rec = rockFaceFromHistory(101, '10/2/3/4/0>1/2/3/0/1>A1', canyon);
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const tiles = seededWallTilesFromRecord(rec.value, 0, [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], 120);
    expect(tiles.length).toBeGreaterThan(2);
    const left = tiles[0]!;
    const right = tiles[1]!;
    expect(right.s0).toBeCloseTo(left.s0 + left.sideM, 6);

    const leftMesh = mesh(left, 10);
    const rightMesh = mesh(right, 10);
    const gridM = 12;
    const fLeft = new Float32Array(leftMesh.words.buffer);
    const fRight = new Float32Array(rightMesh.words.buffer);
    for (let j = 1; j < gridM - 1; j++) {
      const lo = (j * gridM + (gridM - 1)) * 5;
      const ro = (j * gridM + 1) * 5;
      const lx = fLeft[lo]! + left.mid[0];
      const ly = fLeft[lo + 1]! + left.mid[1];
      const lz = fLeft[lo + 2]! + left.mid[2];
      const rx = fRight[ro]! + right.mid[0];
      const ry = fRight[ro + 1]! + right.mid[1];
      const rz = fRight[ro + 2]! + right.mid[2];
      expect(Math.hypot(lx - rx, ly - ry, lz - rz)).toBeLessThan(1e-3);
    }

    const snowy = tilesOf('valley').find(tile => tile.snow > 0.01)!;
    const gneiss = rockWall.fixed({ ...snowy, maker: 'falls curtain' });
    expect(gneiss.mat.sub).toEqual(['quartz', 'albite', 'orthoclase', 'biotite'].map(substance));
    expect(gneiss.mat.share).toEqual([0.3, 0.3, 0.2, 0.2]);
    expect(gneiss.mat.rough).toBe(0.7);
    expect(gneiss.mat.reliefM).toBe(0.011);

    const valleyMesh = mesh(snowy, 10);
    const nonZeroRgb = Array.from(valleyMesh.words).filter((word, idx) => idx % 5 === 4 && (word & 0xffffff) !== 0);
    expect(nonZeroRgb.length).toBe(0);
  });

  it('supplies light-picture surfaces, volumes, and banked scree points across 1 cm to 5 km', () => {
    const cases = proofLandformHistories();
    const visibleBand = TWELVE_BANDS.find(band => band.id === 'visible')!;
    for (const item of cases) {
      const built = rockFaceFromHistory(313, `10/1/1/1/0>1/1/1/0/1>A1`, item.history);
      expect(built.ok).toBe(true);
      if (!built.ok) continue;
      const frame = wallFrameOnSphere([0, 0, 1], [0.6, 0, 0.8], 6_371_000, item.history.heightM);
      for (const cellM of [0.01, 0.5, 25, 5000]) {
        const surf = wallSurfaceForPicture(built.value, 18, 12, cellM, frame);
        expect(surf.surface.recipe?.share[0]).toBeGreaterThan(0);
        expect(Number.isFinite(surf.surface.roughness)).toBe(true);
        const emitter = groundEmitter({ ...surf.patch, incidentIrradianceWm2: 800 });
        const gives = emitterGives(emitter, 0n, visibleBand);
        const takes = emitterTakes(emitter, visibleBand);
        expect(gives).toMatchObject({ ok: true, value: { address: built.value.address, family: 'ground', status: 'shining' } });
        expect(takes).toMatchObject({ ok: true, value: { address: built.value.address, family: 'ground' } });
        if (takes.ok) {
          const { reflected, letThrough, swallowed } = takes.value;
          expect(reflected + letThrough + swallowed).toBeCloseTo(1, 12);
        }

        const vol = wallVolumeForPicture(built.value, 18, surf.sample.outM + 0.5, 12, cellM);
        expect(vol.coarseLoweredSignedM).toBeGreaterThanOrEqual(vol.signedDistanceM);
      }
      const points = wallPointsForPicture(built.value, 0, 20, 0.5, 12, 0.1, frame);
      expect(points.length).toBeGreaterThan(0);
      expect(points[0]!.bank.riseM).toBeGreaterThanOrEqual(0);
      const screeMat = screeMaterialFor(built.value);
      expect(screeMat.ok).toBe(true);
    }
  });

  it('reads ground, crust, substances, climate, and weather strictly via faces and surfaces not-in-yet', async () => {
    const asked = { address: '10/2/3/4/0>5/6/7/0/1>A1', moment: 0n };
    const spot = { direction: [0, 0, 1] as [number, number, number], cellM: 0.5 };

    const okRes = await rockWallFromFaces(makeMockTake(), asked, spot);
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.value.record.wallHeightM).toBeGreaterThan(10);
      expect(okRes.value.record.causes.length).toBeGreaterThanOrEqual(6);
    }

    for (const missing of ['ground', 'crust', 'substances', 'climate', 'weather']) {
      const missingRes = await rockWallFromFaces(makeMockTake(missing), asked, spot);
      expect(missingRes.ok).toBe(false);
      if (!missingRes.ok) {
        expect(missingRes.error.kind).toBe('not-in-yet');
      }
    }
  });

  it('bundles shipping rock-wall WGSL with resolved rock-look and skin-noise imports for the live page', () => {
    const wgsl = rockWall.gpu!.wgsl;
    expect(wgsl).toContain('fn rock_wall_pose(');
    expect(wgsl).toContain('fn rock_wall_matter(');
    expect(wgsl).toContain('fn rock_f3_oct(');
    expect(wgsl).toContain('fn rock_c3_cell(');
    expect(wgsl).not.toContain('// #import');
    expect(wgsl).not.toContain('@group(');
    expect(wgsl).not.toContain('@binding(');
  });
});
