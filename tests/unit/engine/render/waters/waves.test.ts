import { expect, it } from 'vitest';
import { direction } from '../../../../../src/core/math/geometry/cube';
import { cross, dot, len, sub, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { able } from '../../../helpers/native';
import { valueOf } from '../../../names/value';
import { radiusM, readSea, seaTables, seaWorld, triangleAt } from './sea';

const middle = unit([0.61, 0.32, 0.41]);
const ways = (at: Vector3): [Vector3, Vector3] => { const a = unit(cross([0, 0, 1], at)); return [a, cross(at, a)]; };
const chance = (i: number, k: number) => ((i + 1) * [0.754877666, 0.569840296][k]!) % 1;
const inTriangle = (i: number): [number, number] => { const u = chance(i, 0), v = chance(i, 1); return u + v < 1 ? [u, v] : [1 - u, 1 - v]; };

it.runIf(able).each([4, 7.5, 20])('stands as high and as steep as a wind of %d m/s makes its sea, and what a pixel does not draw goes into its roughness', windMS => {
  const world = seaWorld(windMS), made = seaTables(world, [triangleAt(middle, 3000, ways(middle))], 0n);
  const { wave } = valueOf(world.at({ dir: middle, footprintM: 800 }, 0n));
  const totals = [0.01, 0.2, 2, 20].map(footM => {
    const seen = readSea(made, Array.from({ length: 6000 }, (_, i) => [0, ...inTriangle(i), footM] as const));
    const mean = (f: (s: typeof seen[number]) => number) => seen.reduce((sum, s) => sum + f(s), 0) / seen.length;
    return { all: mean(s => s.slope[0] ** 2 + s.slope[1] ** 2 + s.slope[2] ** 2 + s.spread), highM: 4 * Math.sqrt(mean(s => s.heightM ** 2)) };
  });
  console.log(windMS, 'm/s: slope', totals.map(t => (t.all / wave.totalSlopeVariance).toFixed(2)).join(' '), 'height', (totals[0]!.highM / wave.significantHeightM).toFixed(2), 'of', wave.significantHeightM.toFixed(2));
  for (const { all } of totals) { expect(all / wave.totalSlopeVariance).toBeGreaterThan(0.8); expect(all / wave.totalSlopeVariance).toBeLessThan(1.25); }
  expect(totals[0]!.highM / wave.significantHeightM).toBeGreaterThan(0.8);
  expect(totals[0]!.highM / wave.significantHeightM).toBeLessThan(1.2);
}, 120_000);

it.runIf(able)('is the same water on both sides of an edge, between tiles, between levels and between faces of the world', () => {
  const world = seaWorld(9), [a, b] = ways(middle), stepM = 0.002;
  const near = (from: Vector3, x: number, y: number): Vector3 => unit(from.map((v, i) => v + (a[i]! * x + b[i]! * y) / radiusM) as Vector3).map(v => v * radiusM) as unknown as Vector3;
  const left = triangleAt(middle, 400, [a, b]);
  const [, top, side] = left.corners, over = { face: left.face, corners: [near(middle, 400, 400), side, top] as const };
  const wide = 400, half: Vector3 = unit(top.map((x, i) => x + side[i]!) as Vector3).map(v => v * radiusM) as unknown as Vector3;
  const small = { face: left.face, corners: [near(middle, 250, 250), half, top] as const };
  const edge = direction(0, 1, 0.2), [c, d] = ways(edge), eastOf = triangleAt(unit(edge.map((x, i) => x - (i === 1 ? wide / radiusM : 0)) as Vector3), wide, [c, d]);
  const on = (t: number, face: number) => direction(face === 0 ? 0 : 2, face === 0 ? 1 : 0.2 + t, face === 0 ? 0.2 + t : 1);
  void eastOf;
  const faces = [0, 1].map(k => {
    const inward = (t: number, awayM: number) => k === 0 ? direction(0, 1 - awayM / radiusM, 0.2 + t) : direction(2, 0.2 + t, 1 - awayM / radiusM);
    void on;
    return { face: 2 * k, corners: [inward(0, 0), inward(400 / radiusM, 0), inward(0, 400)].map(v => v.map(x => x * radiusM)) as unknown as [Vector3, Vector3, Vector3] };
  });
  const pairs = [[left, over], [left, small], faces] as const;
  pairs.forEach((triangles, n) => {
    const made = seaTables(world, triangles as never, 0n), count = 400;
    const weights = (t: number, side_: number): readonly [number, number] => n === 2 ? [t, 0] : n === 0 ? side_ ? [t, 1 - t] : [1 - t, t] : side_ ? [t, 1 - t] : [0.5 + 0.5 * (1 - t), 0.5 * t];
    const spots = [0, 1].flatMap(k => Array.from({ length: count }, (_, i) => [k, ...weights((i + 0.5) / count, k), 0.02] as const));
    const seen = readSea(made, spots);
    const at = (k: number, i: number) => seen[k * count + i]!;
    let worst = 0, slopes = 0, height = 0, heights = 0;
    for (let i = 0; i < count; i++) {
      const p = at(0, i), q = at(1, n === 1 ? i : i);
      worst = Math.max(worst, len(sub(p.slope, q.slope)));
      slopes = Math.max(slopes, len(p.slope));
      height = Math.max(height, Math.abs(p.heightM - q.heightM));
      heights = Math.max(heights, Math.abs(p.heightM));
    }
    console.log(['tiles', 'levels', 'faces'][n], 'slopes differ by', worst.toFixed(4), 'of', slopes.toFixed(3), 'heights by', height.toFixed(4), 'of', heights.toFixed(2), 'm', stepM);
    expect(slopes).toBeGreaterThan(0.1);
    expect(worst).toBeLessThan(0.05 * slopes);
    expect(height).toBeLessThan(0.01 * heights);
  });
}, 120_000);

it.runIf(able)('is the same water whether a place is asked where it lies or from hundreds of metres off, as a level ray carries it', () => {
  const sizeM = 1200, [a, b] = ways(middle), made = seaTables(seaWorld(9), [triangleAt(middle, sizeM, [a, b])], 0n), [along, across] = made.drives[0]!.axes;
  const spots = Array.from({ length: 900 }, (_, i) => [0.05 + 0.2 * chance(i, 0), 0.05 + 0.2 * chance(i, 1)] as const), footM = 0.5;
  for (const farM of [1, 40, 300]) {
    const moved = [0.8 * farM, 0.6 * farM] as const, over = (way: Vector3) => (moved[0] * dot(along, way) + moved[1] * dot(across, way)) / (2 * sizeM);
    const there = readSea(made, spots.map(([u, v]) => [0, u + over(a), v + over(b), footM] as const), 'WAVE_HEIGHTS');
    const carried = readSea(made, spots.map(([u, v]) => [0, u, v, footM] as const), 'WAVE_HEIGHTS', moved);
    const rms = (f: (i: number) => number) => Math.sqrt(spots.reduce((sum, _, i) => sum + f(i) ** 2, 0) / spots.length);
    const share = rms(i => there[i]!.heightM - carried[i]!.heightM) / rms(i => there[i]!.heightM);
    console.log(farM, 'm off: heights differ by', share.toFixed(4), 'of their own');
    expect(share).toBeLessThan(0.05);
  }
}, 120_000);

it.runIf(able)('does not repeat itself: two places of one sea are alike no more than chance has it', () => {
  const made = seaTables(seaWorld(9), [triangleAt(middle, 4000, ways(middle))], 0n), side = 96, stepM = 6;
  const line = (shift: number) => Array.from({ length: side * side }, (_, n) => [0, 0.02 + (n % side * stepM + shift) / 8000, 0.02 + Math.floor(n / side) * stepM / 8000, 1] as const);
  const patch = (shift: number) => readSea(made, line(shift), 'WAVE_HEIGHTS').map(s => s.heightM);
  const first = patch(0), power = first.reduce((s, x) => s + x * x, 0);
  // source: OURS, tiles of the octaves of this sea are 1024, 512, 256 and 128 m wide, their patches half as far apart
  for (const shift of [512, 768, 1024, 1536, 2048, 3072, 4096]) {
    const other = patch(shift), both = first.reduce((s, x, i) => s + x * other[i]!, 0) / Math.sqrt(power * other.reduce((s, x) => s + x * x, 0));
    console.log(shift, 'm on, alike by', both.toFixed(3));
    expect(Math.abs(both)).toBeLessThan(0.3);
  }
}, 240_000);
