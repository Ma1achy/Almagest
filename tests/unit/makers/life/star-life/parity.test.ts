import { describe, expect, it } from 'vitest';
import { steps } from '../../../../../src/universe/time/clock';
import { PHYSICS, planckRadiance } from '../../../../../src/makers/life/star-life/constants';
import { findSolAt } from '../../../../../src/makers/life/star-life/spread/infection';
import { PcgGenerator } from '../../../../../src/makers/life/star-life/random';
import { KEPT_ARC_FIELD, KEPT_STAR_INFO, type Vec3 } from '../../../../../src/makers/life/star-life/growth/surface-noise';
import {
  farStars,
  lineLight,
  lumpAt,
  makeArc,
  SHADOW,
  strands,
  type ArcAsk,
} from '../../../../../src/makers/life/star-life/flight/arc';
import { POINTS, WAY } from '../../../../../src/makers/life/star-life/growth/strand';
import { CLOTH, NET, rowsFor, VEIL, Waves } from '../../../../../src/makers/life/star-life/growth/veil';
import { BOXES, insideAt, sparkStateAt } from '../../../../../src/makers/life/star-life/flight/spark';
import {
  arcUniformFloats,
  CLOTH_LOOK,
  PETROVA_FILTER,
  spreadOf,
  spreads,
  UNIT_K,
  type PetrovaEye,
  type PetrovaScene,
} from '../../../../../src/makers/life/star-life/growth/filter';
import petrovaOld from './petrova.json';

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
});
