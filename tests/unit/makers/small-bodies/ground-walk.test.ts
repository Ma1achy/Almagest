/**
 * Ground patches on uneven small bodies (and balls through the same BodyShape path):
 * - Craters placed on the true uneven surface (bit-exact on balls).
 * - Zero seam across cube edges and between adjacent patch meshes.
 * - Far-vs-near agreement: coarse and fine levels describe the same body.
 * - Walking height (onGround and bodyWalkPositionM) is NEVER under the ground.
 */
import { describe, expect, it } from 'vitest';
import { childOf } from '../../../../src/core/chain';
import { CELLS, direction, nodeAt } from '../../../../src/core/math/cube';
import { at, childFrame, PC_PER_KM, type Vec3 } from '../../../../src/core/camera/frames';
import { sceneFrame } from '../../../../src/universe/time/scene-frames';
import { above, onGround } from '../../../../src/core/camera/ground-contact';
import type { V3 } from '../../../../src/core/light/sunlight';
import { FlatGround, patchMesh } from '../../../../src/session/bare/ground';
import { FlatScene } from '../../../../src/engine/debug-picture/scene';
import { SIDE } from '../../../../src/kinds/planet/land/ground/under';
import { systemFrames, type BodyScene } from '../../../../src/engine/worlds/scene';
import { reads, texelKm, type GroundView } from '../../../../src/kinds/planet/land/ground/ask';
import { boundsKm, choose } from '../../../../src/kinds/planet/land/ground/choose';
import { exposure, gather, type Crater } from '../../../../src/kinds/planet/land/craters';
import { samplePatch } from '../../../../src/kinds/planet/land/ground/patch';
import { endsOf, groundHeight, sheet, unevenOf, world, type Land } from '../../../../src/kinds/planet/land/ground/relief';
import { PageTable } from '../../../../src/kinds/planet/land/page/table';
import { formOf, reach, waysRound, type SmallBody } from '../../../../src/makers/small-bodies/form';
import { stuffOf } from '../../../../src/makers/small-bodies/stuff';

function findTwoLobeComet(): SmallBody {
  for (let i = 0; i < 50; i++) {
    const b: SmallBody = {
      seed: childOf(19, 'world', i),
      radiusM: 2200,
      massKg: (4 / 3) * Math.PI * 2200 ** 3 * 500,
      dayS: 14 * 3600,
      ageGyr: 4.0,
      from: 'comet',
      icy: true,
    };
    if (formOf(b).sort === 'two lobes') return b;
  }
  throw new Error('Expected a two-lobe comet within 50 seeds');
}

const breath = () => new Promise<void>(r => setImmediate(r));

describe('uneven-body craters, patches, and seams', () => {
  it('keeps craters bit-exact on a ball and places them on the true 3D surface of an elongated body', () => {
    const c: V3 = [6000, 5000, Math.sqrt(9000 ** 2 - 6000 ** 2 - 5000 ** 2)];
    const law = { g: 0.5, mars: false, wear: 0.6, dmin: 0 };
    const run = (far?: (d: V3) => number) => {
      const out: Crater[] = [];
      gather(c, 700, 9000, exposure(3.6), law, 904, 60, out, 3, far);
      return out;
    };
    const ball = run();
    const same = run(() => 9000);
    expect(ball.length).toBeGreaterThan(20);
    expect(same).toEqual(ball);

    const long = (d: V3) => 9000 / Math.hypot(d[0] / 1.7, d[1] / 0.8, d[2] / 0.75);
    const tip: V3 = [long([1, 0, 0]), 0, 0];
    const uneven: Crater[] = [];
    gather(tip, 700, 9000, exposure(3.6), law, 904, 60, uneven, 3, long);
    expect(uneven.length).toBeGreaterThan(10);
    for (const k of uneven) {
      const l = Math.hypot(k.c[0], k.c[1], k.c[2]);
      expect(l / long([k.c[0] / l, k.c[1] / l, k.c[2] / l])).toBeCloseTo(1, 9);
    }
  });

  it('has no seams between patches or faces, and the bare engine draws them all', async () => {
    const comet = findTwoLobeComet();
    const land: Land = {
      seed: comet.seed % 1e6 | 0,
      gravity: 6.6743e-11 * comet.massKg / comet.radiusM ** 2,
      oldestGyr: comet.ageGyr,
      small: { body: comet, stuff: stuffOf(comet, 110) },
    };

    expect(unevenOf(land, comet.radiusM)).toBe(true);
    const ballLand: Land = { seed: 1, gravity: 3.7, oldestGyr: 3.8 };
    expect(unevenOf(ballLand, 3.4e6)).toBe(false);
    const w = world(land, comet.radiusM);
    // Adjacent level-1 patches on face 0 share identical vertex positions along their seam.
    const leftJob = { land, radiusM: comet.radiusM, face: 0, level: 1, i: 0, j: 0 };
    const rightJob = { land, radiusM: comet.radiusM, face: 0, level: 1, i: 1, j: 0 };
    const leftPatch = samplePatch(w, leftJob, SIDE);
    const rightPatch = samplePatch(w, rightJob, SIDE);
    const leftMesh = patchMesh(comet.radiusM, { ball: 0, ...leftJob }, leftPatch);
    const rightMesh = patchMesh(comet.radiusM, { ball: 0, ...rightJob }, rightPatch);

    const stride = SIDE + 1;
    for (let y = 0; y <= SIDE; y++) {
      const a = leftMesh[y * stride + SIDE]!;
      const b = rightMesh[y * stride + 0]!;
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(1e-6);
    }

    // Cube-face seam: face 0 (+x, u=1 -> [1, 1, v]) meets face 2 (+y, u=1 -> [1, 1, v]) at corner/edge.
    const f0 = sheet(w, 0, 1, 2 * CELLS, 0, 1, CELLS + 1);
    const f2 = sheet(w, 2, 1, 2 * CELLS, 0, 1, CELLS + 1);
    for (let k = 0; k <= CELLS; k++) {
      const d0 = direction(0, nodeAt(1, 2 * CELLS), nodeAt(1, k));
      const d2 = direction(2, nodeAt(1, 2 * CELLS), nodeAt(1, k));
      if (Math.hypot(d0[0] - d2[0], d0[1] - d2[1], d0[2] - d2[2]) < 1e-9) {
        expect(Math.abs(f0.h[k]! - f2.h[k]!)).toBeLessThan(1e-5);
      }
    }

    // choose() and reads() produce finite valid selections for a 2.2 km uneven comet (no NaN horizon bug).
    const table = new PageTable(64);
    const heights = { low: new Float32Array(64), high: new Float32Array(64), uneven: true };
    for (let face = 0; face < 6; face++) {
      const name = { ball: 0, face, level: 0, i: 0, j: 0 };
      const p = samplePatch(w, { land, radiusM: comet.radiusM, ...name }, SIDE);
      const slot = table.take(name, 1, true);
      const b = boundsKm(p);
      heights.low[slot] = b.low;
      heights.high[slot] = b.high;
    }
    const view: GroundView = {
      eye: [0, -8, 1.5],
      axes: [[1, 0, 0], [0, 0, -1], [0, -1, 0]],
      focalPx: 800,
      widthPx: 1280,
      heightPx: 720,
    };
    const chosen = choose(table, heights, 0, comet.radiusM / 1000, [view], 1.2, 64);
    expect(chosen.length).toBeGreaterThan(6);
    expect(chosen.some(r => r.name.level === 1)).toBe(true);
    expect(reads(view, comet.radiusM / 1000, -1.5, 1.2, { mid: [0, -1, 0], reach: 2, low: -1, high: 1.5 }, texelKm(comet.radiusM / 1000)(1), true)).toBe(true);

    const ground = new FlatGround(land, comet.radiusM, () => {}, { stop() {}, ask: (job, done) => { done(samplePatch(w, job as never, SIDE), 0); } }), out = new FlatScene();
    for (let k = 0; k < 5; k++) { ground.draw(out, 0, { ...view, focalPx: 200, widthPx: 320, heightPx: 180 }); ground.end(); await breath(); }
    expect(ground.count).toBeGreaterThan(6);
    expect(ground.faults).toEqual([]);
    ground.close();
  });

  it('agrees between far (level 0 / macroscopic form) and near (level 4 ground) on the same body', () => {
    const comet = findTwoLobeComet();
    const form = formOf(comet);
    const land: Land = {
      seed: comet.seed % 1e6 | 0,
      gravity: 6.6743e-11 * comet.massKg / comet.radiusM ** 2,
      oldestGyr: comet.ageGyr,
      small: { body: comet, stuff: stuffOf(comet, 110) },
    };
    const w = world(land, comet.radiusM);
    const hFar = groundHeight(w, 0);
    const hNear = groundHeight(w, 4);
    const diffs: number[] = [];
    for (const d of waysRound(80)) {
      const formH = comet.radiusM * (reach(form, d) - 1);
      const nearH = hNear(d);
      const farH = hFar(d);
      // Both far and near stay tightly anchored to the same macroscopic 3D body shape.
      diffs.push(Math.abs(nearH - farH) / comet.radiusM);
      expect(Math.abs(nearH - formH) / comet.radiusM).toBeLessThan(0.12);
    }
    const meanDiff = diffs.reduce((a, b) => a + b, 0) / diffs.length;
    expect(meanDiff).toBeLessThan(0.03);
  });
});

describe('walking height never under the ground on uneven small bodies', () => {
  it('keeps the walker over the true surface', async () => {
    const comet = findTwoLobeComet();
    const land: Land = {
      seed: comet.seed % 1e6 | 0,
      gravity: 6.6743e-11 * comet.massKg / comet.radiusM ** 2,
      oldestGyr: comet.ageGyr,
      small: { body: comet, stuff: stuffOf(comet, 110) },
    };

    const root = sceneFrame(3);
    const sysFrame = childFrame(root, { id: 'sys-small', kind: 'system', unitPc: PC_PER_KM / 1e3, offset: [0, 0, 0], radius: 1e10 });
    const scene: BodyScene = {
      frame: sysFrame,
      time: 0n,
      detailed: 1,
      spheres: [{
        id: 'comet-1',
        position: [0, 0, 0],
        radiusM: comet.radiusM,
        temperatureK: 0,
        albedo: 0.05,
        gravity: land.gravity,
        land,
        spin: { pole: [0, 0, 1], periodS: comet.dayS },
      }],
    };
    const built = systemFrames(scene);
    const frames = { scene: sysFrame, known: built.known, solid: built.solid };
    const solid = built.solid[0]!;
    expect(solid.top).toBeGreaterThan(0.2 * comet.radiusM);
    expect(solid.ground.radius).toBeGreaterThan(comet.radiusM + endsOf(land, comet.radiusM).top);

    // Walk and step directly toward the surface at lobe tips, mid-flanks, and neck: never penetrate!
    const exactH = solid.height!;
    for (const d of waysRound(20)) {
      await breath();
      const surfR = comet.radiusM + exactH(d);
      const startR = surfR + 12;
      const start = at(solid.ground, [d[0] * startR, d[1] * startR, d[2] * startR]);
      // Step 30 m straight inward toward the centre (would penetrate 18 m without contact).
      const stepIn: Vec3 = [-d[0] * 30, -d[1] * 30, -d[2] * 30];
      const landed = onGround(start, stepIn, frames);
      expect(above(solid, landed)).toBeGreaterThanOrEqual(0);

      // Step tangentially across uneven relief near the surface (50 m stride at 2 m height).
      const perp: Vec3 = Math.abs(d[2]) < 0.9 ? [-d[1], d[0], 0] : [0, -d[2], d[1]];
      const pl = Math.hypot(...perp);
      const stepAlong: Vec3 = [perp[0] / pl * 50, perp[1] / pl * 50, perp[2] / pl * 50];
      const walked = onGround(at(solid.ground, [d[0] * (surfR + 2), d[1] * (surfR + 2), d[2] * (surfR + 2)]), stepAlong, frames);
      expect(above(solid, walked)).toBeGreaterThanOrEqual(0);
    }

    const away = at(solid.ground, [0, 40 * comet.radiusM, 3]), through: Vec3 = [0, -80 * comet.radiusM, 0];
    expect(above(solid, onGround(away, through, frames))).toBeLessThan(1);
  }, 240000);
});
