/**
 * The day a stone fell (cloud/dinosaurs, impact.py `cloud`, `orbit`, `ground`): what is thrown out flies as free balls round the round world without air. A third goes up hot from the middle, the rest in
 * forty rays at some 51 degrees. The old program threw two million balls for each picture; here the same throws, evenly spread, give how many hang at each height and distance, and the forty ways are a law of
 * bearing over that. thrown.wgsl draws them, from orbit as `orbit` had them and from the ground as `ground` had them.
 */
import type { V3 } from '../../core/sunlight';

/** `seconds` since it fell; `at`: way to the place on the world's own axes, or as seen from the world's place of old land: bearing there from its first axis to its second, degrees, and how far, m. */
export interface Fell { seconds: number; at: V3 | { azimuthDeg: number; farM: number } }
/** Cells by height and by angle from the place, by bearing. In fall.wgsl by the same names. */
export const HEIGHTS = 112, ANGLES = 160, BEARINGS = 256, FAR = 14;
const R = 6371e3, GM = 3.986e14, RAD = Math.PI / 180;
/** The first forty numbers of numpy's default_rng(66), in turns: the rays of the old pictures. */
export const RAYS = [5.80399, 4.3531, 0.45826, 3.9223, 2.96893, 5.33454, 0.64609, 2.74905, 2.89055, 5.71009, 4.97488, 3.32835, 0.86733, 4.59717, 1.44256, 2.09794, 0.89777, 1.5941, 2.94841, 1.65334, 1.54682, 4.02737, 3.52263, 0.58208, 4.17927, 5.88807, 4.19197, 4.71041, 1.43707, 2.87868, 4.75127, 6.064, 5.22667, 5.2449, 4.04309, 3.09166, 4.62151, 5.49859, 5.43747, 3.11924];
/** Warmth of what goes up in the middle and of the rays, K. */
export const warmth = (t: number): readonly [number, number] => [3400 * (1 + t / 150) ** -0.42, 2300 * (1 + t / 90) ** -0.55];
export const rowOf = (r: number): number => Math.log(1 + 8 * (r - 1)) / Math.log(1 + 8 * (FAR - 1)) * (HEIGHTS - 1), rowAt = (i: number): number => 1 + (Math.exp(i / (HEIGHTS - 1) * Math.log(1 + 8 * (FAR - 1))) - 1) / 8;
export const angleAt = (j: number): number => Math.PI * (j / (ANGLES - 1)) ** 2;
/** The normal law upside down (Acklam 2003), good to 1e-9 of itself. */
function quantile(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239], b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572], c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783], d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const tail = (q: number) => (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) / ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1);
  if (p < 0.02425) return tail(Math.sqrt(-2 * Math.log(p))); if (p > 0.97575) return -tail(Math.sqrt(-2 * Math.log(1 - p)));
  const q = p - 0.5, r = q * q; return (((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q / (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1);
}
export interface Hanging {
  /** For each cell: hot and rays, how much of all that was thrown hangs in a piece of space of the world's radius cubed, all bearings alike. */ cells: Float32Array;
  /** By angle: how much came down in the last seven minutes on each square of that radius; hot and rays. */ down: Float32Array;
  /** Share by bearing of the rays, 1 in the mean. */ round: Float32Array;
  /** Shares still flying; heights of the middle one of each. For the test. */ told: { up: readonly [number, number]; r: readonly [number, number]; theta: readonly [number, number] };
}
/** `n`: throws of each sort. */
export function hanging(t: number, n = 24000): Hanging {
  const cells = new Float32Array(2 * HEIGHTS * ANGLES), down = new Float32Array(2 * ANGLES), dt = t / 240, up = [0, 0], rs: number[][] = [[], []], ths: number[][] = [[], []];
  for (let s = 0; s < 2; s++) for (let i = 0; i < n; i++) {
    // Even spread in the plane (Roberts 2018), so that few throws do for many.
    const a = (0.5 + i * 0.7548776662466927) % 1, b = Math.min(1 - 1e-6, Math.max(1e-6, (0.5 + i * 0.5698402909980532) % 1)), g = quantile(b), v = s ? 2200 + 7800 * a ** 1.9 : 3500 + 8200 * a ** 0.75, e = Math.min(Math.PI / 2, Math.max(0.3, (s ? 51 + 6 * g : 90 - Math.abs(21 * g)) * RAD));
    let x = 0, y = R, vx = v * Math.cos(e), vy = v * Math.sin(e), fell = 0;
    for (let k = 0; k < 240; k++) {
      const p = x * x + y * y, c = p * Math.sqrt(p), hx = vx - GM * x / c * dt / 2, hy = vy - GM * y / c * dt / 2, nx = x + hx * dt, ny = y + hy * dt, w = nx * nx + ny * ny, q = w * Math.sqrt(w); x = nx; y = ny; vx = hx - GM * nx / q * dt / 2; vy = hy - GM * ny / q * dt / 2;
      if (k > 0 && w < R * R) { fell = (k + 1) * dt; break; }
    }
    const r = Math.hypot(x, y) / R, th = Math.abs(Math.atan2(x, y)), at = Math.sqrt(th / Math.PI) * (ANGLES - 1), j = Math.min(ANGLES - 2, Math.floor(at)), fj = at - j;
    if (fell) { if (t - fell < 420 && r * Math.cos(th) < Math.cos(0.12)) { down[2 * j + s]! += (1 - fj) / n; down[2 * j + 2 + s]! += fj / n; } continue; }
    up[s]! += 1 / n; rs[s]!.push(r); ths[s]!.push(th); if (r >= FAR) continue;
    const h = Math.max(0, rowOf(r)), k = Math.min(HEIGHTS - 2, Math.floor(h)), fk = h - k;
    for (const [dj, wj] of [[0, 1 - fj], [1, fj]] as const) for (const [dk, wk] of [[0, 1 - fk], [1, fk]] as const) cells[2 * ((j + dj) * HEIGHTS + k + dk) + s]! += wj * wk / n;
  }
  // From how much lies in a cell to how thick: a cell reaches half way to its neighbours.
  const ring = (j: number) => { const a = angleAt(Math.max(0, j - 0.5)), b = angleAt(Math.min(ANGLES - 1, j + 0.5)); return 2 * Math.PI * (Math.cos(a) - Math.cos(b)); };
  for (let j = 0; j < ANGLES; j++) {
    const w = ring(j); for (let s = 0; s < 2; s++) down[2 * j + s]! /= w;
    for (let k = 0; k < HEIGHTS; k++) { const a = rowAt(Math.max(0, k - 0.5)), b = rowAt(Math.min(HEIGHTS - 1, k + 0.5)); for (let s = 0; s < 2; s++) cells[2 * (j * HEIGHTS + k) + s]! /= w * (b ** 3 - a ** 3) / 3; }
  }
  const round = Float32Array.from({ length: BEARINGS }, (_, i) => { const a = 2 * Math.PI * i / BEARINGS; let s = 0; for (const r of RAYS) { let d = Math.abs(a - r) % (2 * Math.PI); d = Math.min(d, 2 * Math.PI - d); s += Math.exp(-0.5 * (d / 0.045) ** 2); } return s / RAYS.length * 2 * Math.PI / (0.045 * Math.sqrt(2 * Math.PI)); });
  const mid = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1] ?? 0; return { cells, down, round, told: { up: [up[0]!, up[1]!], r: [mid(rs[0]!), mid(rs[1]!)], theta: [mid(ths[0]!), mid(ths[1]!)] } };
}
/** How thick a share of 1 of all that was thrown is, over the world's radius squared: measured from the old pictures, whose makers set their first picture's thickness by hand (percentiles in `orbit` and `ground`). */
export const THICK = { orbit: 0.5604, ground: 0.7769 } as const;
/** Its shares: a third hot, whose balls count whole; the rays' count 0.55. Over the 0.7 of all. */
export const SHARE: readonly [number, number] = [1 / 3 / 0.7, 0.55 * 2 / 3 / 0.7];
