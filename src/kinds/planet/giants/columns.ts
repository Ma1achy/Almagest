/**
 * Light of solved columns of air for every direction of star and eye: numbers of columns.py and globe.py `light` on cloud/ringed-giants, whose solver (every order of
 * scattering in a sphere of gas, cloud and dyed haze) ran once for each pair of cloud and dye at eight wavelengths. The file columns.bin holds them for each angle as
 * sums of six products, by wavelength and column on one side and place on the disc on the other; tests/unit/kinds/planet/giants/columns.test.ts says how near they are.
 */
import { LAM } from '../../ring/systems';

/** Angles between star and eye, deg. A place on the disc: ACROSS steps toward the star and DOWN away from the line to it, both by the angle of the normal. */
export const PHASES = [0, 6, 16, 30, 48, 66, 84, 102, 120, 135, 150, 162, 171, 177, 180] as const, ACROSS = 80, DOWN = 32, PLACES = ACROSS * DOWN;
interface Part { rank: number; depths: number; dyes: number; at: number; left: number[]; right: number[] }
export type Columns = Record<string, { rank: number; depths: number; dyes: number; /** by angle, wavelength, depth, dye, term */ left: Float32Array; /** by angle, term, down, across */ right: Float32Array }>;
export function readColumns(file: ArrayBuffer): Columns {
  const n = new Uint32Array(file, 0, 1)[0]!, head = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, n))) as Record<string, Part>, data = new Int16Array(file, 4 + n);
  return Object.fromEntries(Object.entries(head).map(([k, p]) => {
    const rows = LAM.length * p.depths * p.dyes, r = p.rank, A = PHASES.length, left = new Float32Array(A * rows * r), right = new Float32Array(A * r * PLACES); let at = p.at;
    for (let a = 0; a < A; a++) {
      for (let i = 0; i < rows * r; i++) left[a * rows * r + i] = data[at++]! / 32767 * p.left[a * r + i % r]!;
      for (let i = 0; i < r * PLACES; i++) right[a * r * PLACES + i] = data[at++]! / 32767 * p.right[a * r + Math.floor(i / PLACES)]!;
    }
    return [k, { rank: r, depths: p.depths, dyes: p.dyes, left, right }];
  }));
}
/** X, Y and Z of sunlight sent back, by LAM: white has Y 1 (globe.py `xyz`). */
export const EYE = [[0.015365995, 0.10639385, 0.052920907, 0.045979583, 0.22687853, 0.33977652, 0.16445181, 0.017192626], [0.00076838575, 0.010573084, 0.073367388, 0.25936153, 0.35459785, 0.22444468, 0.069096317, 0.0077907642], [0.074444839, 0.55206956, 0.37669592, 0.049847427, 0.0032077799, 7.0734446e-05, 4.9083006e-07, 8.4410253e-10]] as const;
/** Last small steps to the measured albedos, as views.py GAIN has them: on X, Y and Z. A picture may have other channels, so each place gets the curve over LAM nearest to `plain` that does just that to its X, Y and Z. */
export type Gain = readonly [x: number, y: number, z: number];
const plain = (g: Gain) => LAM.map(l => l <= .49 ? g[2] : l < .60 ? g[1] + (g[0] - g[1]) * Math.max(l - .52, 0) / .08 : g[0]);
/** One tile: three channels, each a sum over LAM, for an angle and a column. Over a white face turned to the star, and over the share of its light that is `soft`. */
export function tile(c: Columns[string], channels: readonly (readonly number[])[], phase: number, column: number, gain?: Gain): Float32Array {
  const out = new Float32Array(3 * PLACES), N = LAM.length, n = c.depths * c.dyes, R = c.rank, first = phase * N * n * R, from = phase * R * PLACES, s = new Float64Array(N * PLACES);
  for (let l = 0; l < N; l++) for (let r = 0; r < R; r++) { const m = c.left[first + (l * n + column) * R + r]!; for (let i = 0; i < PLACES; i++) s[i * N + l]! += m * c.right[from + r * PLACES + i]!; }
  const base = gain && plain(gain);
  for (let i = 0, o = 0; i < PLACES; i++, o += N) {
    for (let l = 0; l < N; l++) s[o + l] = Math.max(s[o + l]!, 0);
    if (base && gain) {
      // Least change d of the curve with EYE (s d) = gain EYE s - EYE (s base): d = A' x, where A A' x is that.
      let aa = 0, ab = 0, ac = 0, bb = 0, bc = 0, cc = 0, p = 0, q = 0, r = 0;
      for (let l = 0; l < N; l++) { const v = s[o + l]!, X = EYE[0][l]! * v, Y = EYE[1][l]! * v, Z = EYE[2][l]! * v; aa += X * X; ab += X * Y; ac += X * Z; bb += Y * Y; bc += Y * Z; cc += Z * Z; p += X * (gain[0] - base[l]!); q += Y * (gain[1] - base[l]!); r += Z * (gain[2] - base[l]!); }
      const A = bb * cc - bc * bc, B = ac * bc - ab * cc, C = ab * bc - ac * bb, det = aa * A + ab * B + ac * C, k = det > 1e-7 * aa * bb * cc ? 1 / det : 0;
      const x = k * (A * p + B * q + C * r), y = k * (B * p + (aa * cc - ac * ac) * q + (ab * ac - aa * bc) * r), z = k * (C * p + (ab * ac - aa * bc) * q + (aa * bb - ab * ab) * r);
      for (let l = 0; l < N; l++) { const v = s[o + l]!; s[o + l] = v * Math.max(base[l]! + v * (EYE[0][l]! * x + EYE[1][l]! * y + EYE[2][l]! * z), 0); }
    }
    for (let k = 0; k < 3; k++) { let m = 0; for (let l = 0; l < N; l++) m += channels[k]![l]! * s[o + l]!; out[3 * i + k] = m; }
  }
  return out;
}
export const soft = (mu: number) => { const x = mu / .025; return .025 * (Math.log1p(Math.exp(-Math.abs(x))) + Math.max(x, 0)); };
/** Where star and eye put a point on the tiles: row and part, and place across and down. `star`, `eye`: cosines to its normal; `between`: cosine between them. */
export function place(star: number, eye: number, between: number): { row: number; part: number; x: number; y: number } {
  const c = Math.min(Math.max(between, -1), 1), u = (star - eye * c) / Math.sqrt(Math.max(1 - c * c, 1e-12)), v = Math.sqrt(Math.max(1 - u * u - eye * eye, 0)), a = Math.acos(c) * 180 / Math.PI; let row = 0;
  while (row < PHASES.length - 2 && PHASES[row + 1]! < a) row++;
  return { row, part: (a - PHASES[row]!) / (PHASES[row + 1]! - PHASES[row]!), x: (Math.asin(Math.min(Math.max(u, -1), 1)) / Math.PI + .5) * (ACROSS - 1), y: Math.asin(Math.min(v, 1)) / (Math.PI / 2) * (DOWN - 1) };
}
/** Light of a point from tiles by angle and column, as giant.wgsl `giant_column` reads them, times `soft`. */
export function seen(tiles: (phase: number, column: number) => Float32Array, c: Pick<Columns[string], 'depths' | 'dyes'>, cloud: number, dye: number, star: number, eye: number, between: number): [number, number, number] {
  const p = place(star, eye, between), i = Math.min(Math.floor(cloud), c.depths - 2), j = Math.min(Math.floor(dye), c.dyes - 2), x = Math.min(Math.floor(p.x), ACROSS - 2), y = Math.min(Math.floor(p.y), DOWN - 2), o: [number, number, number] = [0, 0, 0], s = soft(star);
  for (let e = 0; e < 32; e++) {
    const w = (e & 1 ? p.part : 1 - p.part) * (e & 2 ? cloud - i : 1 - cloud + i) * (e & 4 ? dye - j : 1 - dye + j) * (e & 8 ? p.y - y : 1 - p.y + y) * (e & 16 ? p.x - x : 1 - p.x + x) * s;
    if (!w) continue;
    const t = tiles(p.row + (e & 1), (i + (e >> 1 & 1)) * c.dyes + j + (e >> 2 & 1)), q = 3 * ((y + (e >> 3 & 1)) * ACROSS + x + (e >> 4 & 1));
    for (let k = 0; k < 3; k++) o[k]! += w * t[q + k]!;
  }
  return o;
}

export const TILES = 24, LIGHT = [TILES * ACROSS, PHASES.length * DOWN] as const;
