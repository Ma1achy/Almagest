import { describe, expect, it } from 'vitest';
import { steps } from '../../../../src/universe/time/clock';
import { PHYSICS, planckRadiance } from '../../../../src/makers/star-life/constants';
import { findSolAt } from '../../../../src/makers/star-life/rules';
import { PcgGenerator } from '../../../../src/makers/star-life/random';
import { KEPT_ARC_FIELD, KEPT_STAR_INFO, keptSurfaceField, type Vec3 } from '../../../../src/makers/star-life/growth/surface-noise';
import {
  between,
  cutFor,
  cutOf,
  evenly,
  founders,
  growthAt,
  KEY,
  keyWindowAt,
  MAT,
  matDepth,
  matField,
  matNearField,
  matSample,
  meanOf,
  softAt,
  type MatStar,
} from '../../../../src/makers/star-life/growth/mat';
import {
  farStars,
  lineLight,
  lumpAt,
  makeArc,
  SHADOW,
  strands,
  type ArcAsk,
} from '../../../../src/makers/star-life/flight/arc';
import { POINTS, WAY } from '../../../../src/makers/star-life/growth/strand';
import { CLOTH, NET, rowsFor, VEIL, Waves } from '../../../../src/makers/star-life/growth/veil';
import { BOXES, insideAt, sparkStateAt } from '../../../../src/makers/star-life/flight/spark';
import {
  arcUniformFloats,
  CLOTH_LOOK,
  PETROVA_FILTER,
  spreadOf,
  spreads,
  UNIT_K,
  type PetrovaEye,
  type PetrovaScene,
} from '../../../../src/makers/star-life/growth/filter';
import { axesFor, cleanAt, cloudK, cloudLight, crowdAt, crowdDepth, crowdFace, LAND, tilesAsHalves } from '../../../../src/makers/star-life/flight/quarry';
import {
  broken,
  dividing,
  flake,
  relative,
  shellDesign,
  turnOf,
  whole,
  type Mesh,
} from '../../../../src/makers/star-life/cell/shell';
import { hunterDesign } from '../../../../src/makers/star-life/cell/hunter';
import { lay, type Laid } from '../../../../src/makers/star-life/cell/tree';
import { face, room, ROOMS, tryRoom } from '../../../../src/makers/star-life/cell/rooms';
import petrovaOld from './petrova.json';
import matOld from './mat.json';
import quarryOld from './quarry.json';
import cellsOld from '../../kinds/star/cells.json';

const APPROVED_EYE: Vec3 = [61.9159040913125, -28.13133688816295, 13.818132819102985];
const APPROVED_VIEW = {
  rows: [
    [-0.6000556106989933, -0.7999582889555293, 0] as Vec3,
    [0.1218103646101899, -0.09137100488210313, 0.9883387954241034] as Vec3,
    [0.7906298116958347, -0.5930582394657178, -0.15227089498532778] as Vec3,
  ] as [Vec3, Vec3, Vec3],
  focal: 640 / Math.tan(22 * Math.PI / 180),
  width: 1280,
  height: 720,
};

const bloom36Result = findSolAt('bloom', 0.36);
if (!bloom36Result.ok) throw new Error('Expected bloom 0.36 reference');
const bloom36 = bloom36Result.value;

const REFERENCE_ARC_ASK: ArcAsk = {
  field: KEPT_ARC_FIELD,
  radiusM: KEPT_STAR_INFO.radiusM,
  seed: 1,
  strands: 1500,
  planet: -0.55,
  au: 0.7233,
  planetM: 6.052e6,
  yearDays: 224.7,
  out: bloom36.arc.out,
  back: bloom36.arc.back,
  flight: bloom36.arc.flight,
  powerOut: bloom36.arc.powerOut,
  powerBack: bloom36.arc.powerBack,
};

const distance3 = (a: ArrayLike<number>, b: ArrayLike<number>): number =>
  Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

describe('first-pass numerical parity (exp/star-life b8a19e14a)', () => {
  const waySets = [strands(REFERENCE_ARC_ASK, true), strands(REFERENCE_ARC_ASK, false)] as const;
  const madeArc = makeArc(REFERENCE_ARC_ASK);

  it('matches NumPy PCG64 integers and first-pass Sol bloom record', () => {
    const gen = new PcgGenerator([1, 1]);
    const draws = Array.from({ length: 3000 }, () => gen.integer(44));
    expect(Math.min(...draws)).toBe(0);
    expect(Math.max(...draws)).toBe(43);

    expect(bloom36.cover).toBeCloseTo(0.3601907935683094, 9);
    expect(bloom36.arc.flight).toBeCloseTo(207999.28895657312, 3);
    expect(bloom36.arc.powerOut / 4.623100187657585e23).toBeCloseTo(1, 9);

    const impossible = findSolAt('bloom', 0.99);
    expect(impossible.ok).toBe(false);
  });

  it.each([0, 1] as const)('matches every sampled Petrova strand of the old program, way %i', wayIdx => {
    const expected = petrovaOld.sets[wayIdx]!;
    const actual = waySets[wayIdx];
    expect(actual.length).toBe(wayIdx ? 750 : 1500);
    expected.W.forEach((expectedW, sampleStrand) => {
      const strand = actual[50 * sampleStrand]!;
      petrovaOld.places.forEach((placeIdx, j) => {
        expect(distance3(strand.W[placeIdx]!, expectedW[j]!), `strand ${50 * sampleStrand}, place ${placeIdx}`).toBeLessThan(3e-5);
        expect(distance3(strand.face[placeIdx]!, expected.face[sampleStrand]![j]!)).toBeLessThan(1e-3);
        expect(strand.wide[placeIdx]! / expected.wide[sampleStrand]![j]!).toBeCloseTo(1, 4);
        expect(
          strand.dens[placeIdx]! * lumpAt(WAY[placeIdx]!, !wayIdx, REFERENCE_ARC_ASK.flight, 0, strand.phase) /
            expected.dens[sampleStrand]![j]!,
        ).toBeCloseTo(1, 4);
        const cellWatt =
          strand.push[placeIdx]! *
          (wayIdx ? REFERENCE_ARC_ASK.powerBack / REFERENCE_ARC_ASK.back : REFERENCE_ARC_ASK.powerOut / REFERENCE_ARC_ASK.out) /
          REFERENCE_ARC_ASK.flight;
        expect(cellWatt / Math.max(expected.watt[sampleStrand]![j]!, 1e-30)).toBeCloseTo(
          expected.watt[sampleStrand]![j]! ? 1 : 0,
          4,
        );
      });
    });
  });

  it('projects the old frame-148 line light, far stars, halo spreads, veils and sparks', () => {
    const fovYRad = 2 * Math.atan(Math.tan(22 * Math.PI / 180) * 9 / 16);
    const eye: PetrovaEye = {
      eye: APPROVED_EYE,
      rows: APPROVED_VIEW.rows,
      focal: 180 / Math.tan(fovYRad / 2),
      width: 640,
      height: 360,
    };
    const worldDistRadii = REFERENCE_ARC_ASK.au * PHYSICS.astronomicalUnitM / KEPT_STAR_INFO.radiusM;
    const petrovaScene: PetrovaScene = {
      cover: bloom36.cover,
      kelvin: KEPT_STAR_INFO.kelvin,
      world: [worldDistRadii * Math.cos(-0.55), worldDistRadii * Math.sin(-0.55), 0],
      worldRadius: 6.052e6 / KEPT_STAR_INFO.radiusM,
      days: bloom36.arc.flight / PHYSICS.dayS,
    };

    const gridW = petrovaOld.line148.width;
    const gridH = petrovaOld.line148.height;
    const grid = petrovaOld.line148.cells.map(row => row.map(() => 0));
    const unitRad = planckRadiance(26e-6, UNIT_K) * 0.5e-6;
    const pts = madeArc.points;

    for (let s = 0; s < madeArc.strands.length / 4; s++) {
      for (let i = 0; i < POINTS - 1; i++) {
        const base = (s * POINTS + i) * 8;
        const pointLight = (offset: number, ptIdx: number): number => {
          const at: Vec3 = [pts[offset]!, pts[offset + 1]!, pts[offset + 2]!];
          const toEye: Vec3 = [eye.eye[0] - at[0], eye.eye[1] - at[1], eye.eye[2] - at[2]];
          const dist = Math.hypot(...toEye);
          const isOut = madeArc.strands[4 * s + 3]! > 0.5;
          const lump = lumpAt(
            WAY[3 * ptIdx]!,
            isOut,
            REFERENCE_ARC_ASK.flight,
            0,
            Array.from(madeArc.strands.subarray(4 * s, 4 * s + 3)),
          );
          return (
            lineLight(
              pts[offset + 7]! * lump,
              madeArc.shine[isOut ? 0 : 1]!,
              [pts[offset + 4]!, pts[offset + 5]!, pts[offset + 6]!],
              [toEye[0] / dist, toEye[1] / dist, toEye[2] / dist],
            ) / unitRad
          );
        };
        const lightA = pointLight(base, i);
        const lightB = pointLight(base + 8, i + 1);
        const segLen = Math.hypot(pts[base + 8]! - pts[base]!, pts[base + 9]! - pts[base + 1]!, pts[base + 10]! - pts[base + 2]!);
        for (let sub = 0; sub < 16; sub++) {
          const t = (sub + 0.5) / 16;
          const rel: Vec3 = [
            pts[base]! + (pts[base + 8]! - pts[base]!) * t - eye.eye[0],
            pts[base + 1]! + (pts[base + 9]! - pts[base + 1]!) * t - eye.eye[1],
            pts[base + 2]! + (pts[base + 10]! - pts[base + 2]!) * t - eye.eye[2],
          ];
          const proj = (axis: Vec3): number => axis[0] * rel[0] + axis[1] * rel[1] + axis[2] * rel[2];
          const depth = proj(eye.rows[2]);
          if (depth < 1e-4) continue;
          const halfWide = pts[base + 3]! + (pts[base + 11]! - pts[base + 3]!) * t;
          const flux = Math.PI * halfWide * halfWide * (lightA + (lightB - lightA) * t) * segLen / 16 * (eye.focal / depth) ** 2;
          const gx = Math.floor((gridW / 2 + proj(eye.rows[0]) / depth * eye.focal) / 40);
          const gy = Math.floor((gridH / 2 - proj(eye.rows[1]) / depth * eye.focal) / 40);
          const row = grid[gy];
          if (row && gx >= 0 && gx < row.length) row[gx]! += flux;
        }
      }
    }
    const totalFlux = grid.flat().reduce((a, b) => a + b, 0);
    expect(totalFlux / petrovaOld.line148.sum).toBeGreaterThan(0.8);
    expect(totalFlux / petrovaOld.line148.sum).toBeLessThan(1.25);

    const stars = farStars(APPROVED_VIEW);
    const seenStars: [number, number, number][] = [];
    for (let i = 0; i < stars.length; i += 4) {
      const proj = (v: Vec3): number => stars[i]! * v[0] + stars[i + 1]! * v[1] + stars[i + 2]! * v[2];
      const z = proj(APPROVED_VIEW.rows[2]);
      if (z > 0.2) {
        seenStars.push([
          Math.round(APPROVED_VIEW.width / 2 + proj(APPROVED_VIEW.rows[0]) / z * APPROVED_VIEW.focal),
          Math.round(APPROVED_VIEW.height / 2 - proj(APPROVED_VIEW.rows[1]) / z * APPROVED_VIEW.focal),
          stars[i + 3]!,
        ]);
      }
    }
    for (const [sx, sy] of petrovaOld.stars148) {
      expect(seenStars.some(q => Math.abs(q[0] - sx!) <= 1 && Math.abs(q[1] - sy!) <= 1 && q[2] > 0.05)).toBe(true);
    }

    // source: cloud/star-life, petrova.ts PETROVA
    expect(PETROVA_FILTER).toMatchObject({ core: 0.40, hue: { thin: [0.010, 0.085], thick: [0.018, 0.138], from: 0.22 }, rest: [0.030, 0.040, 0.062], glow: 0.62, exposure: 1.5, grain: 0.004, key: 0.55, share: 0.015, heat: 0.35, blurs: [[4, 0.30], [14, 0.26], [42, 0.22], [120, 0.16]], glare: 0.8, wide: 0.5e-6 });
    const sp = spreads(1280, 720, 640 / Math.tan(22 * Math.PI / 180), PETROVA_FILTER);
    expect(sp.glow.reduce((a, b) => a + b, 0)).toBeCloseTo(0.94, 5);
    expect(sp.core + sp.glare.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
    expect(spreadOf(1)).toBeGreaterThan(spreadOf(0));
    expect(SHADOW).toBeCloseTo(7.854e-11, 14);

    const arcUniform = arcUniformFloats(eye, petrovaScene, { shine: Float32Array.of(1, 1) }, steps(0.08 * PHYSICS.dayS), 0n);
    expect(arcUniform[10]).toBeCloseTo(0.5, 6);

    const clothCount = madeArc.cloths.length / 4 / CLOTH.rows;
    expect(clothCount).toBeGreaterThan(10);
    const waves = new Waves(madeArc.cloths);
    const atHour = [...waves.at(steps(3600))];
    waves.at(steps(3.15576e10));
    expect([...waves.at(steps(3600))]).toEqual(atHour);

    const rowSample = rowsFor(madeArc.middle, [61.9, -28.1, 13.8]);
    expect(rowSample.at.length).toBe(NET.rows);
    expect(insideAt(0.1, 0.5)).toBeGreaterThan(0.9);
    expect(VEIL.blaze).toBe(5);
    expect(CLOTH_LOOK.key).toBeGreaterThan(1);

    const spark = sparkStateAt([1, 2, 3], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], 900, 1280, 720, [1, 0, 0], 1, steps(900), 0);
    expect(spark.hourPhase01).toBeCloseTo(0.25, 6);
    expect(spark.boxes.length).toBe(4 * BOXES.many);
  });

  it('matches the first-pass surface mat field, close eddies and coverage cuts (mat-old.json)', () => {
    const matStar: MatStar = {
      field: keptSurfaceField(),
      seed: matOld.star.seed,
      super: matOld.star.super,
      hours: matOld.star.t,
    };
    for (const fieldCase of matOld.fields) {
      for (const [foot, expected] of [[0.001, fieldCase.fine], [0.02, fieldCase.coarse]] as const) {
        const diffs = matOld.points.map((pt, i) =>
          Math.abs(matField(matStar, { seed: MAT.seed, days: fieldCase.days, rot: fieldCase.rot }, pt as Vec3, foot) - expected[i]!),
        );
        expect(Math.max(...diffs)).toBeLessThan(0.04);
        expect(diffs.reduce((a, b) => a + b, 0) / diffs.length).toBeLessThan(0.001);
      }
    }

    const { near } = matOld;
    const nearDiffs = near.places.map(([x, y, expected]) => {
      const u = ((x! + 0.5) * 2 / near.side - 1) * near.half;
      const v = ((y! + 0.5) * 2 / near.side - 1) * near.half;
      const q = [0, 1, 2].map(axis => near.m[axis]! + near.e[axis]! * u + near.f[axis]! * v);
      const len = Math.hypot(...q);
      const depth = matDepth(
        matNearField(matStar, { seed: MAT.seed, days: 0, rot: 0 }, [q[0]! / len, q[1]! / len, q[2]! / len], near.foot, matOld.star.mm),
        near.cut,
        MAT.soft,
      );
      return Math.abs(1.25 * depth - expected!);
    });
    expect(nearDiffs.reduce((a, b) => a + b, 0) / nearDiffs.length).toBeLessThan(0.02);

    const wholeSample = matSample(matStar, { seed: MAT.seed, days: 0, rot: 0 }, 0, 5000, 5000);
    const brokenSample = matSample(matStar, { seed: MAT.seed, days: 0, rot: 1 }, 0, 5000, 5000);
    for (const st of matOld.stages) {
      const sample = st.name.startsWith('collapse') ? brokenSample : wholeSample;
      const cut = cutFor(sample, st.cover, st.soft);
      expect(Math.abs(cut - st.cut)).toBeLessThan(0.06);
    }

    const bins = new Uint32Array(4096);
    for (const v of wholeSample) bins[Math.floor((v + 5) * 409.6)]!++;
    expect(cutOf(bins, 0.36, MAT.soft)).toBeCloseTo(cutFor(wholeSample, 0.36, MAT.soft), 2);
    expect(between(cutOf(bins, 0.36, MAT.soft), MAT.soft, meanOf(bins), 0.5).soft).toBeLessThan(MAT.soft);
    expect(evenly(5).length).toBe(5);
    expect(founders(77, 0)).toBe(0);
    expect(growthAt(MAT.seed, 2).days).toBeCloseTo(2 * KEY, 9);
    expect(keyWindowAt(steps(2.5 * KEY * PHYSICS.dayS), 0n).key).toBe(2);
    expect(softAt(1)).toBeCloseTo(MAT.foundering, 9);
  }, 60000);

  it('matches the quarry world super-rotating cloud crowd and Hapke scattering (quarry-old.json)', () => {
    const crowdDiffs = quarryOld.crowd.map(([x, y, z, expected]) => Math.abs(crowdAt([x!, y!, z!], LAND, 0) - expected!));
    expect(crowdDiffs.reduce((a, b) => a + b, 0) / crowdDiffs.length / quarryOld.mean).toBeLessThan(2e-3);
    expect(Math.max(...crowdDiffs) / quarryOld.mean).toBeLessThan(0.05);

    for (const [mu, m0, tau, ...expectedRgb] of quarryOld.light) {
      cloudLight(mu!, m0!, tau!).forEach((val, idx) => expect(Math.abs(val / expectedRgb[idx]! - 1)).toBeLessThan(2e-4));
    }
    expect(crowdDepth(bloom36.arc)).toBeGreaterThan(0);
    expect(cloudK(0)).toBe(235);
    expect(crowdFace({ key: 0, face: 0, n: 8 }).map.length).toBe(64);
    expect(tilesAsHalves().tile.length).toBe(2 * 128 ** 3);
    expect(axesFor([1, 0, 0]).length).toBe(3);
    expect(cleanAt(0.55)).toBeCloseTo(0.06, 6);
  });

  it('matches shells, Taumoeba rooms and BVH ray hits (cells-old.json)', () => {
    const maxMeshError = (mesh: Mesh, rows: number[][]): number =>
      Math.max(
        ...rows.flatMap(([idx, x, y, z, ...w]) => [
          ...[x!, y!, z!].map((v, k) => Math.abs(mesh.p[3 * idx! + k]! - v)),
          ...w.map((v, k) => Math.abs(mesh.w[4 * idx! + k]! - v)),
        ]),
      );

    const astro = shellDesign('astrophage');
    turnOf(41).flat().forEach((val, i) => expect(val).toBeCloseTo(cellsOld.rot.flat()[i]!, 7));
    expect(maxMeshError(whole(astro, 4), cellsOld.whole)).toBeLessThan(2e-5);
    expect(maxMeshError(whole(shellDesign('old'), 4), cellsOld.old)).toBeLessThan(2e-5);
    expect(maxMeshError(whole(shellDesign('lantern'), 4), cellsOld.lantern)).toBeLessThan(2e-5);
    expect(maxMeshError(whole(relative(astro, 102), 4), cellsOld.relative)).toBeLessThan(2e-5);
    expect(maxMeshError(dividing(shellDesign('young'), 4), cellsOld.dividing)).toBeLessThan(2e-5);
    expect(hunterDesign('taumoeba').arms).toBe(6);

    const burstMesh = broken(astro, 4, 5, 1.15, [0.42, -1, 0.62]);
    const flakeMesh = flake(3, 5);
    expect([burstMesh.t.length / 3, flakeMesh.t.length / 3]).toEqual([cellsOld.brokenTris, cellsOld.flakeTris]);
    const keptVerts = new Set(burstMesh.t);
    expect(maxMeshError(burstMesh, cellsOld.broken.filter(([idx]) => keptVerts.has(idx!)))).toBeLessThan(5e-5);
    expect(maxMeshError(flakeMesh, cellsOld.flake)).toBeLessThan(5e-5);

    for (const roomId of ['portrait', 'two', 'burst', 'thousands'] as const) {
      const built = room(roomId, 3, 3);
      const ref = cellsOld.rooms[roomId];
      expect([built.copies.length, built.glows.length, built.kinds.length], roomId).toEqual([ref.n, ref.nglow, ref.kinds]);
      for (const [idx, ...expectedRow] of ref.rows) {
        const c = built.copies[idx!]!;
        [...c.at, c.r, ...c.turn.flat(), c.kind, c.stuff].forEach((val, k) =>
          expect(Math.abs(val - expectedRow[k]!)).toBeLessThan(1e-5),
        );
      }
    }

    expect(tryRoom('swarm').ok).toBe(false);
    expect(tryRoom('four', 3, 3).ok).toBe(true);

    const traceBvh = (laid: Laid, origin: Vec3, dir: Vec3) => {
      const nodes = laid.nodes;
      const words = new Uint32Array(nodes.buffer);
      const corners = laid.corners;
      const hit = { t: 1e9, copy: -1, tri: -1 };
      const hitBox = (node: number, o: number[], d: number[], maxT: number): boolean => {
        let tMin = 0;
        let tMax = Infinity;
        for (let k = 0; k < 3; k++) {
          const t0 = (nodes[8 * node + k]! - o[k]!) / d[k]!;
          const t1 = (nodes[8 * node + 4 + k]! - o[k]!) / d[k]!;
          tMin = Math.max(tMin, Math.min(t0, t1));
          tMax = Math.min(tMax, Math.max(t0, t1));
        }
        return tMax >= tMin && tMin < maxT;
      };
      const traverse = (root: number, o: number[], d: number[], maxT: () => number, onLeaf: (item: number) => void): void => {
        const stack = [root];
        while (stack.length) {
          const q = stack.pop()!;
          if (!hitBox(q, o, d, maxT())) continue;
          const first = words[8 * q + 3]!;
          const count = words[8 * q + 7]!;
          if (count) {
            for (let i = first; i < first + count; i++) onLeaf(i);
          } else {
            stack.push(first, first + 1);
          }
        }
      };
      traverse(0, origin, dir, () => hit.t, copyIdx => {
        const row = laid.rows.subarray(16 * copyIdx, 16 * copyIdx + 16);
        const toLocal = (v: readonly number[]): number[] =>
          [0, 1, 2].map(k => row[4 + 4 * k]! * v[0]! + row[5 + 4 * k]! * v[1]! + row[6 + 4 * k]! * v[2]!);
        const localO = toLocal(origin.map((c, k) => (c - row[k]!) / row[3]!));
        const localD = toLocal(dir);
        traverse(row[7]!, localO, localD, () => hit.t / row[3]!, triIdx => {
          const [a, b, e] = [0, 1, 2].map(k => {
            const v = 8 * laid.tris[3 * triIdx + k]!;
            return [corners[v]!, corners[v + 1]!, corners[v + 2]!, corners[v + 3]!];
          }) as [number[], number[], number[]];
          const sub = (p: number[], q: number[]): number[] => [p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!];
          const cr = (p: number[], q: number[]): number[] => [
            p[1]! * q[2]! - p[2]! * q[1]!,
            p[2]! * q[0]! - p[0]! * q[2]!,
            p[0]! * q[1]! - p[1]! * q[0]!,
          ];
          const dt = (p: number[], q: number[]): number => p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]!;
          const edge1 = sub(b, a);
          const edge2 = sub(e, a);
          const pVec = cr(localD, edge2);
          const det = dt(edge1, pVec);
          const tVec = sub(localO, a);
          const u = dt(tVec, pVec) / det;
          const qVec = cr(tVec, edge1);
          const v = dt(localD, qVec) / det;
          const dist = dt(edge2, qVec) / det * row[3]!;
          if (u >= 0 && v >= 0 && u + v <= 1 && dist > 2e-5 && dist < hit.t && (1 - u - v) * a[3]! + u * b[3]! + v * e[3]! > 0) {
            hit.t = dist;
            hit.copy = copyIdx;
            hit.tri = triIdx;
          }
        });
      });
      return hit;
    };

    const laidPortrait = lay(room('portrait', 4, 3));
    const { eye: roomEye, at: roomAt } = ROOMS.portrait;
    const look = face([roomAt[0] - roomEye[0], roomAt[1] - roomEye[1], roomAt[2] - roomEye[2]]);
    let hits = 0;
    for (let i = 0; i < 20; i++) {
      const rayDir: Vec3 = [
        look[0][0] + (i % 5 - 2) * 0.05 * look[1][0],
        look[0][1] + (i % 5 - 2) * 0.05 * look[1][1],
        look[0][2] + (i % 5 - 2) * 0.05 * look[1][2],
      ];
      if (traceBvh(laidPortrait, roomEye, rayDir).copy >= 0) hits++;
    }
    expect(hits).toBeGreaterThan(4);
  }, 60000);
});
