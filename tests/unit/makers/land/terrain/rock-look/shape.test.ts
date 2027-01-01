import { describe, expect, it } from 'vitest';
import { plane } from './plane';
import { blendRockProfiles, CRAG_PROFILES } from '../../../../../../src/makers/land/terrain/crags/rock-profiles';
import { sampleBlocks, type Cut } from '../../../../../../src/makers/land/terrain/rock-look/blocks';
import { sampleBoulders, type Heap } from '../../../../../../src/makers/land/terrain/rock-look/boulders';
import { sampleColumns, type Columns } from '../../../../../../src/makers/land/terrain/rock-look/columns';
import { proofLandformHistories, rockFaceFromHistory } from '../../../../../../src/makers/land/terrain/rock-look/records';
import { bankedSoilAt, screeApronAt, screeStonesIn } from '../../../../../../src/makers/land/terrain/rock-look/scree';
import { sides } from '../../../../../../src/makers/land/terrain/rock-look/sides';
import {
  evalRockSolid,
  packRockSolidRecord,
  rockStratHeightM,
} from '../../../../../../src/makers/land/terrain/rock-look/solid';
import { faultScarpAt, rockWallSurfaceSampleAt } from '../../../../../../src/makers/land/terrain/rock-look/weathering';

function march(sdf: (x: number, y: number, z: number) => number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxM = 60): number {
  let t = 0;
  for (let step = 0; step < 300 && t < maxM; step++) {
    const d = sdf(ox + dx * t, oy + dy * t, oz + dz * t);
    if (d < 0.002) return t;
    t += Math.max(0.003, d * 0.85);
  }
  return maxM;
}

describe('rock-look structural laws and records', () => {
  it('blends calibrated crag profiles continuously without losing physical bounds', () => {
    const mixed = blendRockProfiles(CRAG_PROFILES.sandstone!, CRAG_PROFILES.schist!, 0.5);
    expect(mixed.bedThicknessM).toBeGreaterThan(CRAG_PROFILES.schist!.bedThicknessM);
    expect(mixed.bedThicknessM).toBeLessThan(CRAG_PROFILES.sandstone!.bedThicknessM);
    expect(mixed.foldAmpM).toBeCloseTo(CRAG_PROFILES.schist!.foldAmpM * 0.5, 5);
  });

  it('rejects non-physical history inputs with a named outside-law fault', () => {
    const bad = rockFaceFromHistory(7, '10/0/0/0/0>1/0/0/0/0>A1', {
      ...proofLandformHistories()[0]!.history,
      wallHeightM: -4,
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.kind).toBe('outside-law');
  });

  it('builds distinct deterministic records for sea cliff, basalt wall, canyon side, folded mountain, and granite face', () => {
    const cases = proofLandformHistories();
    const built = cases.map(entry => {
      const res = rockFaceFromHistory(42, `10/1/2/3/0>4/5/6/0/1>A1`, entry.history);
      expect(res.ok).toBe(true);
      return res.ok ? res.value : null!;
    });
    const [seaCliff, basaltWall, canyonSide, foldedWall, graniteFace] = built;
    expect(seaCliff!.weathering.shoreActive).toBe(true);
    expect(seaCliff!.weathering.notchDepthM).toBeGreaterThan(0.4);
    expect(basaltWall!.columns.enabled).toBe(true);
    expect(basaltWall!.columns.widthM).toBeGreaterThan(0.28);
    expect(basaltWall!.columns.bandSpacingM).toBeCloseTo(0.17 * basaltWall!.columns.widthM, 5);
    expect(canyonSide!.strata.eatenShare).toBeGreaterThan(0.5);
    expect(foldedWall!.strata.foldAmpM).toBeGreaterThan(15);
    expect(foldedWall!.crag.share).toBe(1);
    expect(foldedWall!.scarp.active).toBe(true);
    expect(graniteFace!.joints.standVertical).toBe(true);
    expect(graniteFace!.causes.length).toBeGreaterThanOrEqual(6);

    const repeat = rockFaceFromHistory(42, `10/1/2/3/0>4/5/6/0/1>A1`, cases[3]!.history);
    expect(repeat).toEqual({ ok: true, value: foldedWall });
  });

  it('produces varied bed thicknesses and leaning 3D folds for folded schist', () => {
    const foldedHistory = proofLandformHistories().find(c => c.id === 'folded-mountain')!.history;
    const record = rockFaceFromHistory(19, '10/2/3/4/0>1/2/3/0/1>A1', foldedHistory);
    expect(record.ok).toBe(true);
    if (!record.ok) return;
    const packed = packRockSolidRecord(record.value);

    const thicknesses = new Set<number>();
    const stratValues: number[] = [];
    for (let i = 0; i < 60; i++) {
      const alongM = i * 9;
      const heightM = 20 + i * 2.5;
      const hit = evalRockSolid([alongM, 0, heightM], plane([alongM, 0, heightM], 0.1, [0, 1, 0]), 0.15, packed);
      thicknesses.add(Math.round(hit.bedThicknessM * 100));
      const st = rockStratHeightM(
        [alongM, 0, 100],
        record.value.strata.dipSlope,
        record.value.strata.dipAzimuthRad,
        record.value.strata.foldAmpM,
        record.value.strata.foldWaveM,
        record.value.seed & 0xffffff,
      );
      stratValues.push(st - 100 - record.value.strata.dipSlope * alongM * Math.cos(record.value.strata.dipAzimuthRad));
    }
    expect(thicknesses.size).toBeGreaterThan(4);
    const foldSpanM = Math.max(...stratValues) - Math.min(...stratValues);
    expect(foldSpanM).toBeGreaterThan(record.value.strata.foldAmpM);
  });

  it('creates overhangs, coastal wave notches, and dry ochre shelter that blocks rain streaks', () => {
    const seaHistory = proofLandformHistories().find(c => c.id === 'sea-cliff')!.history;
    const seaRec = rockFaceFromHistory(11, '10/3/4/5/0>1/2/3/0/1>A1', seaHistory);
    expect(seaRec.ok).toBe(true);
    if (!seaRec.ok) return;

    let maxOverhangM = 0;
    let maxOchre = 0;
    let maxStreak = 0;
    let sawNotchUndercut = false;
    const zones = new Set<string>();

    for (let a = 0; a < 90; a += 5) {
      const atNotch = rockWallSurfaceSampleAt(seaRec.value, a, 0.9, 0.1);
      const aboveNotch = rockWallSurfaceSampleAt(seaRec.value, a, 5.0, 0.1);
      if (aboveNotch.outM - atNotch.outM > 0.2) sawNotchUndercut = true;
      for (const h of [0.3, 1.0, 2.2, 6.0, 16, 32]) {
        const sample = rockWallSurfaceSampleAt(seaRec.value, a, h, 0.12);
        maxOverhangM = Math.max(maxOverhangM, sample.weathering.overhangM);
        maxOchre = Math.max(maxOchre, sample.weathering.ochreRoofShare);
        maxStreak = Math.max(maxStreak, sample.weathering.waterStreakShare);
        zones.add(sample.weathering.shoreZone);
        if (sample.weathering.ochreRoofShare > 0.4) {
          expect(sample.weathering.waterStreakShare).toBeLessThan(0.65);
        }
      }
    }
    expect(sawNotchUndercut).toBe(true);
    expect(maxOverhangM).toBeGreaterThan(0.1);
    expect(maxOchre).toBeGreaterThan(0.1);
    expect(maxStreak).toBeGreaterThan(0.05);
    expect(zones.has('kelp') || zones.has('black-tar')).toBe(true);
    expect(zones.has('upland')).toBe(true);
  });

  it('enforces coarse-under-fine error bounds across 1 cm to 5 km and safe stepping', () => {
    const canyonHistory = proofLandformHistories().find(c => c.id === 'canyon-side')!.history;
    const rec = rockFaceFromHistory(73, '10/4/5/6/0>2/3/4/0/1>A1', canyonHistory);
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;
    const packed = packRockSolidRecord(rec.value);

    const scales = [5000, 1000, 100, 10, 1, 0.1, 0.01];
    const bounds = scales.map(cellM => evalRockSolid([45, 0.5, 80], plane([45, 0.5, 80], 0.5, [0, 1, 0]), cellM, packed).errorBoundM);
    for (let i = 1; i < bounds.length; i++) {
      expect(bounds[i]!).toBeLessThanOrEqual(bounds[i - 1]! + 1e-4);
    }

    const coarse = evalRockSolid([45, 0.5, 80], plane([45, 0.5, 80], 0.5, [0, 1, 0]), 100, packed);
    const fine = evalRockSolid([45, 0.5, 80], plane([45, 0.5, 80], 0.5, [0, 1, 0]), 0.05, packed);
    expect(coarse.coarseLoweredDistanceM).toBeGreaterThanOrEqual(coarse.distanceM);
    expect(fine.safeStepM).toBeLessThanOrEqual(Math.abs(fine.distanceM) + 1e-5);
  });

  it('produces columnar basalt faces and cross joints plus fault scarp throw and diffusion', () => {
    const basaltHistory = proofLandformHistories().find(c => c.id === 'basalt-wall')!.history;
    const basaltRec = rockFaceFromHistory(88, '10/5/6/7/0>3/4/5/0/1>A1', basaltHistory);
    expect(basaltRec.ok).toBe(true);
    if (!basaltRec.ok) return;
    const packed = packRockSolidRecord(basaltRec.value);

    const faces = new Set<number>();
    let jointNear = 0;
    for (let x = 0; x < 16; x += 0.25) {
      const hit = evalRockSolid([x, 0.2, 12], plane([x, 0.2, 12], 0.15, [0, 0.9, 0.4359]), 0.03, packed);
      faces.add(hit.columnFace);
      if (hit.edgeM < 0.08) jointNear++;
    }
    expect(faces.size).toBeGreaterThan(2);
    expect(jointNear).toBeGreaterThan(3);

    const youngScarp = faultScarpAt(basaltRec.value, 0, 2, 0.2);
    const olderRecord = rockFaceFromHistory(88, '10/5/6/7/0>3/4/5/0/1>A1', { ...basaltHistory, ageKyr: 400 });
    expect(olderRecord.ok).toBe(true);
    if (!olderRecord.ok) return;
    const oldScarp = faultScarpAt(olderRecord.value, 0, 2, 0.2);
    expect(youngScarp.highM - youngScarp.lowM).toBeGreaterThan(0.5);
    expect(youngScarp.damageShare).toBeGreaterThan(0.1);
    expect(oldScarp.lean).toBeGreaterThanOrEqual(youngScarp.lean);
  });

  it('lays coalescing scree cones at ~35 deg angle of repose with downslope coarsening and lee-biased banked soil', () => {
    const canyonHistory = proofLandformHistories().find(c => c.id === 'canyon-side')!.history;
    const rec = rockFaceFromHistory(55, '10/6/7/8/0>1/1/1/0/1>A1', canyonHistory);
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const foot = screeApronAt(rec.value, 20, 1, 0.1);
    const mid = screeApronAt(rec.value, 20, 15, 0.1);
    const toe = screeApronAt(rec.value, 20, rec.value.scree.apronReachM * 0.9, 0.1);
    expect(foot.heightM).toBeGreaterThan(mid.heightM);
    expect(mid.heightM).toBeGreaterThan(toe.heightM);
    expect(toe.meanStoneSizeM).toBeGreaterThan(foot.meanStoneSizeM);

    const stones = screeStonesIn(rec.value, 0, 35, 1, 25, 0.08);
    expect(stones.length).toBeGreaterThan(10);
    for (const st of stones) {
      expect(st.sinkM).toBeGreaterThan(0);
      expect(st.sinkM).toBeLessThan(st.halfM[2] * 2);
    }

    const chosen = stones[0]!;
    const planR = Math.hypot(chosen.halfM[0], chosen.halfM[1]) * 0.75;
    const upslope = bankedSoilAt([chosen], chosen.alongM, chosen.awayM - planR * 0.85, [0, 1], 0.8);
    const downslope = bankedSoilAt([chosen], chosen.alongM, chosen.awayM + planR * 0.85, [0, 1], 0.8);
    expect(upslope.riseM).toBeGreaterThan(downslope.riseM);
    expect(upslope.finesShare).toBeGreaterThan(downslope.finesShare);
  });

  it('preserves stateless wrappers for blocks, columns, boulders, and heightmap sides', () => {
    const cut: Cut = {
      seed: 101, bed: 0.6, uneven: 0.9, massive: 0.3, wide: 1.8, long: 2.0, way: 0.8, angle: 1.4,
      dip: 0.08, dipWay: 0.4, back: 0.8, ragged: 1.1, open: 0.03, worn: 0.04, rough: 0.02,
      outline: (_x, y, z) => Math.max(8 - y, z - 14),
    };
    const tHit = march((x, y, z) => sampleBlocks(cut, x, y, z, 0.05).distanceM, 1, 0, 4, 0, 1, 0, 25);
    expect(tHit).toBeLessThan(20);
    const hit = sampleBlocks(cut, 1, tHit, 4, 0.05);
    expect(Number.isFinite(hit.hardness)).toBe(true);

    const colSpec: Columns = { seed: 202, width: 0.52, uneven: 0.35, piece: 1.1, open: 0.015, worn: 0.02, reach: () => 6 };
    const colIds = new Set<number>();
    for (let x = 0; x < 6; x += 0.3) colIds.add(sampleColumns(colSpec, x, 0.2, 3, 0.04).id);
    expect(colIds.size).toBeGreaterThan(4);

    const heap: Heap = { seed: 303, sizes: [1.0, 0.45], cover: () => 0.45, ground: () => 0, worn: 0.05, rough: 0.015 };
    const bHit = sampleBoulders(heap, 0.5, 0.5, 0.4, 0.4, 0.04);
    expect(Number.isFinite(bHit.distanceM)).toBe(true);

    const sideCliff = sides({
      high: (_x, y) => (y > 4 ? 12 : 0),
      stone: { beds: { L: 0.7, vary: 0.6, dip: [0.06, 0.2] }, of: { calcite: 1 }, rough: 0.02, dark: 0.3, rust: 0.1, lichen: 0.2, mottle: 0.1 } as never,
      block: () => 0,
      seed: 404,
    });
    expect(sideCliff.roof(0, 4)).toBeGreaterThan(10);
    expect(sideCliff.roof(0, 40)).toBeLessThan(-1e6);
  });
});
