import { expect, it } from 'vitest';
import { add, cross, dot, scale, sub, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { looksIn, LOOKS_PER_PASS, surfLooks, waterPasses, wetCells, type WaterCorners } from '../../../../../src/engine/render/waters/surface/pieces';

const width = 640, height = 360, focalPx = 500, EYE_M = 2, CELL_PX = 16, ROWS = 32;
let seed = 5;
const chance = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const corners = (points: readonly Vector3[], frame = 0): WaterCorners => {
  const floats = new Float32Array(8 * points.length), frames = new Uint32Array(floats.buffer);
  points.forEach((point, i) => { floats.set(point, 8 * i); frames[8 * i + 7] = frame; });
  return { floats, frames, stride: 8, count: points.length };
};
// source: OURS, an eye over a flat sea, looking along it and down by so much
function sightDown(rad: number) {
  const right: Vector3 = [1, 0, 0], ahead: Vector3 = [0, Math.cos(rad), -Math.sin(rad)], down = cross(ahead, right);
  const camera = (p: Vector3): Vector3 => [dot(p, right), dot(p, down), dot(p, ahead)];
  const ray = (x: number, y: number) => unit(add(ahead, add(scale(right, (x + 0.5 - width / 2) / focalPx), scale(down, (y + 0.5 - height / 2) / focalPx))));
  return { camera, eye: [0, 0, EYE_M] as [number, number, number], ray };
}
const meets = (from: Vector3, ray: Vector3, [a, b, c]: readonly Vector3[]) => {
  const u = sub(b!, a!), v = sub(c!, a!), p = cross(ray, v), turn = dot(u, p);
  if (Math.abs(turn) < 1e-12) return false;
  const off = sub(from, a!), s = dot(off, p) / turn, q = cross(off, u), t = dot(ray, q) / turn;
  return s >= 0 && t >= 0 && s + t <= 1 && dot(v, q) / turn > 0;
};
const SEA: Vector3[] = [[-1e5, -1e5, 0], [3e5, -1e5, 0], [-1e5, 3e5, 0]];

it('looks for water in every cell where a ray of a pixel meets a triangle of it', () => {
  for (let n = 0; n < 120; n++) {
    const sight = sightDown(chance() * 0.8 - 0.2), far = 10 ** (4 * chance()), points = [0, 1, 2].map((): Vector3 => [far * (chance() - 0.5) * 2, far * (chance() * 2 - 0.5), far * (chance() - 0.5) * 0.3]);
    const wet = wetCells(corners(points), 0, sight, { width, height, focalPx }, () => 1);
    for (let y = 0; y < height; y += 5) for (let x = 0; x < width; x += 5) {
      if (meets(sight.eye, sight.ray(x, y), points)) expect(wet.looks[Math.floor(y / ROWS) * wet.across + Math.floor(x / CELL_PX)], `view ${n}, pixel ${x}, ${y}`).toBe(1);
    }
  }
});

it('sends each wet cell once, and no pass more looks than it may hold', () => {
  const sight = sightDown(0.05), wet = wetCells(corners(SEA), 0, sight, { width: 1920, height: 1080, focalPx: 1662 }, surfLooks), passes = waterPasses(wet, 1920, 1080), sent = new Uint8Array(wet.looks.length);
  for (const together of passes) {
    expect(together.reduce((sum, piece) => sum + looksIn(wet, piece), 0), JSON.stringify(together)).toBeLessThanOrEqual(LOOKS_PER_PASS);
    for (const { rowStart, left, wide } of together) for (let x = left / CELL_PX; x < (left + wide) / CELL_PX; x++) sent[rowStart / ROWS * wet.across + x]!++;
  }
  wet.looks.forEach((much, i) => { expect(sent[i]).toBe(Number(much > 0)); });
  expect(wet.looks[0]).toBe(0);
});

it('sends nothing for a picture without water, for water behind the eye, or for that of another world', () => {
  const size = { width, height, focalPx }, behind: Vector3[] = [[-9, -50, 0], [9, -50, 0], [0, -90, 0]];
  for (const [given, frame, rad] of [[corners([]), 0, 0], [corners(behind), 0, 0.1], [corners(SEA), 1, 0.1], [corners(SEA), 0, -1.2]] as const)
    expect(waterPasses(wetCells(given, frame, sightDown(rad), size, surfLooks), width, height)).toEqual([]);
});
