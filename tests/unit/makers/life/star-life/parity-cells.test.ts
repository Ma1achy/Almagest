import { describe, expect, it } from 'vitest';
import { steps } from '../../../../../src/universe/time/clock';
import { PHYSICS } from '../../../../../src/makers/life/star-life/constants';
import { findSolAt } from '../../../../../src/makers/life/star-life/spread/infection';
import { keptSurfaceField, type Vec3 } from '../../../../../src/makers/life/star-life/growth/surface-noise';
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
} from '../../../../../src/makers/life/star-life/growth/mat';
import { axesFor, cleanAt, cloudK, cloudLight, crowdAt, crowdDepth, crowdFace, LAND, tilesAsHalves } from '../../../../../src/makers/life/star-life/flight/quarry';
import { turnOf } from '../../../../../src/makers/life/star-life/cell/ico';
import {
  broken,
  dividing,
  flake,
  relative,
  shellDesign,
  whole,
  type Mesh,
} from '../../../../../src/makers/life/star-life/cell/shell';
import { hunterDesign } from '../../../../../src/makers/life/star-life/cell/hunter';
import { lay, type Laid } from '../../../../../src/makers/life/star-life/cell/tree';
import { ROOMS } from '../../../../../src/makers/life/star-life/cell/room-views';
import { face, room, tryRoom } from '../../../../../src/makers/life/star-life/cell/rooms';
import matOld from './mat.json';
import quarryOld from './quarry.json';
import cellsOld from '../../../kinds/cosmos/star/cells.json';

const bloom36Result = findSolAt('bloom', 0.36);
if (!bloom36Result.ok) throw new Error('Expected bloom 0.36 reference');
const bloom36 = bloom36Result.value;

describe('first-pass numerical parity: mat, quarry and cells (exp/star-life b8a19e14a)', () => {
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
