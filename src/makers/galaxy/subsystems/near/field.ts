/**
 * The disc's stars over 100 Myr near the eye, one by one: a part of the list of
 * near-groups.ts, drawn by its rule. Space is cut into cells, coarse for bright
 * stars and fine for faint ones; a cell draws its stars from its own place, so
 * a star is the same from anywhere and in any order of travel. The density is
 * the march's own (stellar-field.wgsl disc_density).
 */
import { isAccepted } from '../../generator';
import { pcg4d } from '../../../../core/random/rng';
import { metaArchetype, metaComponent, RADIATIVE_SPLAT_3D_FLOATS as STRIDE, SplatArchetype, SplatComponent, VolumeKind, Word } from '../../types';
import { SCENE_RD } from '../../../../core/math/dynamics-units';
import { attenuationKLambda } from '../../spectrum/stellar-spectra';
import { BAND_LUT_HEADER_VEC4S, BAND_LUT_N_AGE, BAND_LUT_N_Z, LUT_AGE } from '../../spectrum/band-table';
import { youngHeight } from '../../physics/stellar/layers';
import { stellarPattern } from '../stars/stellar-pattern';
import { half, youngClass } from '../../scene/regions/young-map';
import { evalDiscWarpZ, smoothstep01, type GalaxyStructureContext } from '../galaxy-field';
import { SplatBufferWriter } from '../writer';

/**
 * Stars brighter than M_r (AB) per solar luminosity in r, for stars formed at a
 * steady rate 1-12.6 Gyr ago and .1-1 Gyr ago; from -6 in steps of .5, even in
 * between, and with those too faint for the list of unit light. FSPS 0.4 with
 * MIST isochrones, solar metals, Kroupa mass function. Seen from the Sun the
 * model's stars number 12.7k, 36k, 89k and 216k down to r = 7, 8, 9 and 10;
 * the sky holds about 16k, 43k, 121k and 330k to the same V, with stars under
 * 100 Myr and past 2 kpc among them.
 */
const FIRST = -6, STEP = .5, LAST = 8;
const COUNT = [
  [0, 0, 1.8447e-10, 1.1142e-8, 1.0617e-7, 1.7275e-7, 5.7908e-6, 4.4367e-5, .00015561, .00029619, .00051337, .00088132, .0013783, .0044546, .0053572, .0065487, .0090652, .014314, .024239, .041512, .068718, .10234, .1436, .19141, .24505, .30126, .36247, .43503, .52284],
  [4.1605e-10, 1.0529e-9, 1.5889e-8, 6.3764e-7, 3.0019e-6, 1.6285e-5, 4.6179e-5, 9.5043e-5, .00016907, .00028881, .00056565, .0010956, .0022553, .0043092, .006836, .010436, .01526, .021136, .02737, .033674, .040862, .048761, .057648, .067524, .078081, .089014, .10054, .11396, .13052],
] as const;
/** Their g - r in hundredths, eight stars even in number for each of those steps, from the same isochrones: giants red, the main sequence of the younger group blue. */
const SPREAD = 8;
const COLOUR = [
  [[90, 90, 90, 90, 90, 90, 90, 90], [50, 50, 50, 50, 50, 50, 50, 50], [-5, 49, 80, 91, 92, 94, 98, 113], [43, 66, 89, 89, 91, 92, 93, 108], [8, 78, 145, 146, 146, 147, 148, 148], [130, 138, 141, 143, 145, 149, 155, 155], [120, 126, 131, 137, 140, 142, 145, 154], [108, 117, 122, 128, 135, 140, 143, 152], [95, 101, 105, 109, 113, 118, 121, 127], [85, 90, 93, 97, 100, 103, 106, 112], [77, 81, 85, 87, 89, 91, 94, 100], [66, 69, 74, 76, 80, 83, 87, 90], [62, 66, 67, 68, 69, 69, 70, 78], [60, 68, 71, 74, 75, 75, 76, 77], [4, 11, 61, 65, 67, 69, 72, 74], [1, 6, 12, 18, 59, 63, 66, 69], [2, 8, 15, 19, 26, 50, 62, 66], [9, 14, 19, 22, 26, 33, 53, 63], [17, 20, 23, 26, 29, 32, 40, 59], [24, 26, 28, 30, 32, 35, 38, 44], [30, 32, 33, 35, 36, 37, 39, 41], [37, 38, 40, 41, 42, 43, 44, 45], [45, 46, 48, 49, 50, 51, 52, 53], [54, 56, 57, 58, 60, 61, 62, 64], [65, 67, 68, 70, 71, 73, 74, 77], [78, 80, 82, 83, 85, 88, 90, 91], [93, 94, 96, 98, 100, 101, 104, 106], [108, 109, 110, 110, 112, 113, 114, 115]],
  [[-3, 18, 40, 55, 79, 87, 91, 91], [94, 146, 148, 151, 154, 159, 161, 165], [127, 135, 142, 145, 147, 152, 159, 161], [113, 123, 129, 137, 144, 147, 154, 159], [15, 31, 99, 121, 138, 144, 148, 156], [29, 42, 63, 86, 91, 101, 121, 142], [45, 52, 62, 78, 83, 86, 91, 108], [54, 57, 60, 69, 76, 80, 83, 92], [-34, 58, 59, 62, 69, 76, 79, 86], [-35, -32, 58, 58, 60, 69, 75, 80], [-36, -33, -30, 58, 58, 59, 64, 75], [-35, -32, -29, -16, 57, 58, 59, 62], [-34, -32, -28, -22, 57, 58, 58, 59], [-32, -31, -29, -27, -23, -15, -5, 59], [-30, -28, -27, -25, -22, -19, -11, -2], [-26, -24, -22, -19, -17, -13, -9, -5], [-18, -14, -11, -9, -6, -5, -3, 0], [-4, -1, 1, 2, 4, 5, 7, 9], [9, 10, 11, 15, 15, 16, 17, 18], [19, 20, 21, 22, 23, 24, 25, 26], [27, 28, 29, 30, 31, 32, 32, 33], [34, 35, 37, 37, 38, 39, 40, 42], [43, 44, 45, 46, 47, 49, 50, 51], [52, 54, 55, 57, 58, 59, 61, 62], [63, 65, 67, 68, 70, 71, 73, 75], [77, 78, 80, 82, 84, 86, 88, 91], [93, 94, 95, 97, 99, 100, 102, 104], [106, 108, 109, 110, 111, 112, 114, 115]],
] as const;
const M_SUN = 4.65;
/** r light in 1e6 Lsun of absolute magnitude M_r, and back. */
export const lightOf = (m: number) => 1e-6 * 10 ** (.4 * (M_SUN - m)), magnitudeOf = (l: number) => M_SUN - 2.5 * Math.log10(l * 1e6);

/** Stars of population `pop` (0 over 1 Gyr, 1 of .1-1 Gyr) brighter than m, per Lsun. */
export function brighter(pop: number, m: number): number {
  const t = COUNT[pop]!, u = Math.min(t.length - 1, Math.max(0, (m - FIRST) / STEP)), i = Math.min(t.length - 2, Math.floor(u));
  return t[i]! + (u - i) * (t[i + 1]! - t[i]!);
}
/** The magnitude `n` stars per Lsun are brighter than. */
function rank(pop: number, n: number, from: number): number {
  const t = COUNT[pop]!;
  let i = Math.round((from - FIRST) / STEP);
  while (i < t.length - 2 && t[i + 1]! < n) i++;
  return FIRST + STEP * (i + (n - t[i]!) / Math.max(t[i + 1]! - t[i]!, 1e-300));
}

/** Share of a population's light that is in points where a star over the light `l` (1e6 Lsun) counts smoothly up to twice that. */
export function fieldShare(pop: number, l: number): number {
  const t = COUNT[pop]!, a = .4 * Math.LN10, light = (m: number) => 10 ** (.4 * (M_SUN - m)) / a, m = magnitudeOf(l);
  let s = 0;
  for (let i = 0; i < t.length - 1; i++) {
    const m0 = FIRST + STEP * i, m1 = m0 + STEP, slope = (t[i + 1]! - t[i]!) / STEP;
    // Whole above twice the limit; in eighths where it fades.
    const whole = Math.min(m1, Math.max(m0, m - 2.5 * Math.log10(2)));
    s += slope * (light(m0) - light(whole));
    const end = Math.min(m1, m), d = (end - whole) / 8;
    if (d > 0) for (let k = 0; k < 8; k++) s += slope * (light(whole + k * d) - light(whole + (k + 1) * d)) * smoothstep01(1, 2, 10 ** (.4 * (m - whole - (k + .5) * d)));
  }
  return s;
}

/** Ages and metals that stand for a population's light, equal parts of it. */
const KINDS = 512;
export interface FieldInput {
  /** Rows of the star pattern (stellar-volume.ts): head of 20, then 12 a radius. */
  pattern: Float32Array;
  /** r light of the stars over 1 Gyr and of .1-1 Gyr, 1e6 Lsun, and what makes it up: log age and log metals of equal parts. */
  light: [number, number]; kinds: [Float32Array, Float32Array];
  /** The accepted look: share of the older stars' light in its inner spectrum (stellar-spectra.wgsl). */
  inner?: number;
  /** sech^2 height of the younger group at radii i / 64. */
  height: Float32Array;
  warp: Pick<GalaxyStructureContext, 'warpStart' | 'warpLimit' | 'warpAngleRad'> & { params: { warpStrength?: number } };
  seed: number;
}

/** What the field's stars are drawn from: the same rows the march's light comes from. */
export function fieldInput(ctx: GalaxyStructureContext, splats: Float32Array, count: number): FieldInput {
  const words = new Uint32Array(splats.buffer, splats.byteOffset, splats.length), rows: [number[], number[]] = [[], []], light: [number, number] = [0, 0], accepted = isAccepted(ctx.params);
  let inner = 0;
  for (let o = 0; o < count * STRIDE; o += STRIDE) {
    const amp = splats[o + Word.log_amp]!, meta = words[o + Word.meta]!, id = words[o + Word.seed_id]! & 0xffffff;
    if (amp < -16 || metaArchetype(meta) !== VolumeKind.STELLAR || metaComponent(meta) !== SplatComponent.DISC || id >= 500000 || id % 5 === 0) continue;
    const spec = words[o + Word.spec01]!, age = half(spec & 0xffff), p = accepted || youngClass(3, id, age) === 3 ? 0 : youngClass(3, id, age) === 6 ? 1 : -1;
    if (p < 0) continue;
    const l = amp > 20 ? amp : Math.log1p(Math.exp(amp));
    light[p as 0 | 1] += l;
    if (accepted) inner += l * (1 - smoothstep01(.33, .73, Math.hypot(splats[o]!, splats[o + 1]!)));
    rows[p as 0 | 1].push(age, half(spec >>> 16), l);
  }
  // By age, then metals: every KINDS-th of the light picks the row it falls in.
  const kinds = rows.map((r, p) => {
    const order = Array.from({ length: r.length / 3 }, (_, i) => 3 * i).sort((a, b) => r[a]! - r[b]! || r[a + 1]! - r[b + 1]!), out = new Float32Array(2 * KINDS);
    let sum = 0, i = -1;
    for (let k = 0; k < KINDS && order.length; k++) {
      while (i < 0 || (sum < (k + .5) / KINDS * light[p]! && i < order.length - 1)) sum += r[order[++i]! + 2]!;
      out.set([r[order[i]!]!, r[order[i]! + 1]!], 2 * k);
    }
    return out;
  }) as [Float32Array, Float32Array];
  const h = youngHeight(ctx);
  return { pattern: stellarPattern(ctx).slice(0, 20 + 256 * 12), light, kinds, ...accepted && { inner: inner / (light[0] || 1) }, height: Float32Array.from({ length: 257 }, (_, i) => h(i / 64)[1]),
    warp: { warpStart: ctx.warpStart, warpLimit: ctx.warpLimit, warpAngleRad: ctx.warpAngleRad, params: { warpStrength: ctx.params.warpStrength } }, seed: ctx.params.seed };
}

/** Light of a source in the three bands of a table (spectra.ts), per unit in r. */
export function bandLight(lut: Float32Array, age: number, metals: number): [number, number, number] {
  const on = (first: number, n: number, v: number) => { let i = 0; while (i < n - 2 && lut[first + i + 1]! <= v) i++; const a = lut[first + i]!; return [i, Math.min(1, Math.max(0, (v - a) / Math.max(lut[first + i + 1]! - a, 1e-8)))] as const; };
  const [i, f] = on(LUT_AGE, BAND_LUT_N_AGE, age), [j, g] = on(0, BAND_LUT_N_Z, metals), at = (z: number, a: number, c: number) => lut[4 * (BAND_LUT_HEADER_VEC4S + z * BAND_LUT_N_AGE + a) + c]!;
  return [0, 1, 2].map(c => (1 - g) * ((1 - f) * at(j, i, c) + f * at(j, i + 1, c)) + g * ((1 - f) * at(j + 1, i, c) + f * at(j + 1, i + 1, c))) as [number, number, number];
}
/** Extinction at r over V's. */
export const K_R = attenuationKLambda(.6166);
/**
 * One star's spectrum. A population's will not do: a blue one has red
 * supergiants in its infrared. The hottest continuum of the table (5 Myr, log Z
 * -.5: g - r of -.27) under an extinction curve of the depth its colour asks
 * for, its r light left alone (tile-cull-count.wgsl), follows the isochrones'
 * stars from g to K within .2 mag to g - r = .5 and .6 mag for the reddest,
 * always on the bright side in the infrared.
 */
const HOT = { age: 6.7, metals: -.5, gr: -.274 };
const starDepth = (gr: number) => Math.max(0, (gr - HOT.gr) / (2.5 / Math.LN10 * (attenuationKLambda(.4686) - K_R)));

/**
 * Share of each population's light that is drawn star by star, in each of three
 * bands: giants go first, so the glow left behind them is bluer than the whole.
 * `limits`: the faintest point (1e6 Lsun) and the weight, row by row. Out: per
 * row three bands of the stars over 1 Gyr, a pad, three of .1-1 Gyr, a pad.
 */
export function drawnShares(kinds: FieldInput['kinds'], lut: Float32Array, k: readonly number[], limits: readonly (readonly [number, number])[]): Float32Array {
  const out = new Float32Array(8 * limits.length), a = .4 * Math.LN10, light = (m: number) => 10 ** (.4 * (M_SUN - m)) / a;
  for (let p = 0; p < 2; p++) {
    const whole = [0, 0, 0], own = kinds[p]!, n = own.length / 2, t = COUNT[p]!;
    for (let i = 0; i < n; i++) bandLight(lut, own[2 * i]!, own[2 * i + 1]!).forEach((v, c) => { whole[c]! += v / n; });
    const looks = COLOUR[p]!.map(row => { const s = [0, 0, 0]; for (const g of row) { const d = starDepth(g / 100); bandLight(lut, HOT.age, HOT.metals).forEach((v, c) => { s[c]! += v * Math.exp(-d * (k[c]! - K_R)) / SPREAD; }); } return s; });
    limits.forEach(([l, weight], row) => {
      const m = magnitudeOf(l);
      for (let i = 0; i < t.length - 1; i++) {
        const m0 = FIRST + STEP * i, m1 = m0 + STEP, solid = Math.min(m1, Math.max(m0, m - 2.5 * Math.log10(2))), d = (Math.min(m1, m) - solid) / 8;
        let s = light(m0) - light(solid);
        if (d > 0) for (let j = 0; j < 8; j++) s += (light(solid + j * d) - light(solid + (j + 1) * d)) * smoothstep01(1, 2, 10 ** (.4 * (m - solid - (j + .5) * d)));
        s *= weight * (t[i + 1]! - t[i]!) / STEP;
        for (let c = 0; c < 3; c++) if (whole[c]! > 0) out[8 * row + 4 * p + c]! += s * looks[i]![c]! / whole[c]!;
      }
      for (let c = 0; c < 3; c++) out[8 * row + 4 * p + c] = Math.min(1, out[8 * row + 4 * p + c]!);
    });
  }
  return out;
}

/** Stars of one cell, brightest anyhow: catalogue records and lights. */
export interface FieldCell { records: Float32Array; raw: Float32Array; seen: number }

/** Magnitude steps, each with its own cells. */
const BINS = LAST - FIRST;
/** Most cells kept, most stars in one. */
const KEPT = 40000, FULL = 20000;
// stellar-field.wgsl.
const ARM_K = 1.5, ARM_MEAN = .367425, OLD_HEIGHT = .68;

export class NearField {
  private readonly cells = new Map<string, FieldCell>();
  private stamp = 0;
  /** Cell side of each step, scene units. */
  private readonly size: number[];
  private readonly writer = new SplatBufferWriter(1);
  /** Draws, and those where the density stood over the bound they were drawn from. */
  draws = 0; over = 0;

  /** `far(l)`: how far a star of light l shows at the common limit. Only the size of the cells comes from it. */
  constructor(readonly n: FieldInput, far: (l: number) => number) {
    this.size = Array.from({ length: BINS }, (_, b) => far(lightOf(FIRST + b)) / 6);
  }

  private warp(x: number, y: number) { return evalDiscWarpZ(this.n.warp as unknown as GalaxyStructureContext, Math.hypot(x, y), Math.atan2(y, x)); }

  /** Light per volume of the two populations, 1e6 Lsun a cubic scene unit. `z` from the older disc's plane. */
  private light(x: number, y: number, z: number, out: Float64Array) {
    const { pattern: t, light, height } = this.n, r = Math.hypot(x, y);
    out[0] = out[1] = 0;
    if (r >= 3.98) return;
    const v = r * 64, j = Math.floor(v), g = v - j, q = 20 + 12 * j, n = t[8]!, angle = Math.atan2(y, x);
    if (this.n.inner !== undefined) { out[0] = this.accepted(r, angle, z); return; }
    let ridge = 0;
    for (let a = 0; a < Math.ceil(n); a++) {
      const w = (t[q + a]! * (1 - g) + t[q + 12 + a]! * g - angle) / (2 * Math.PI) + .5, s = Math.min(Math.abs(w - Math.floor(w) - .5) * Math.max(n, 1), .5);
      ridge = Math.max(ridge, Math.exp(ARM_K * (Math.cos(2 * Math.PI * s) - 1)) * smoothstep01(a, a + 1, n));
    }
    const start = .12 + (t[2]! - .12) * t[12]!, on = Math.min(1, n) * smoothstep01(.7 * start, start + .22, r) * (ridge / ARM_MEAN - 1);
    const u = Math.max(0, v - .5), i = Math.floor(u), f = u - i, o = 28 + 12 * i, e = Math.exp(-r / SCENE_RD);
    for (let p = 0; p < 2; p++) {
      const h = p ? height[j]! * (1 - g) + height[j + 1]! * g : OLD_HEIGHT * Math.max(.01, t[11]!), lift = Math.min(30, Math.abs(z / h));
      const row = (k: number) => t[o + k + p]! * (1 - f) + t[o + 12 + k + p]! * f;
      out[p] = light[p]! * e * row(0) * (1 + row(2) * on) / (2 * h) * (p ? 1 / Math.cosh(lift) ** 2 : Math.exp(-lift));
    }
  }

  /** The accepted look's older stars, all one population: stellar-field.wgsl al_surface and al_disc, its patches at their mean. */
  private accepted(r: number, angle: number, z: number): number {
    const { pattern: t, light, inner = 0 } = this.n, v = Math.min(254.999, r * 64), i = Math.floor(v), f = v - i, q = 20 + 12 * i, n = t[8]!, power = 1.6 / Math.max(t[10]!, .06);
    let ridge = 0;
    for (let a = 0; a < Math.ceil(n); a++) {
      const w = (t[q + a]! * (1 - f) + t[q + 12 + a]! * f - angle) / (2 * Math.PI) + .5;
      ridge = Math.max(ridge, Math.max(0, 1 - 2 * Math.abs(w - Math.floor(w) - .5)) ** power * smoothstep01(a, a + 1, n));
    }
    const m = Math.max(n, 1), mean = m * (1 - (1 - 1 / m) ** (power + 1)) / (power + 1), start = .12 + (t[2]! - .12) * t[12]!;
    const on = Math.min(1, n) * (t[9]! - (t[9]! < 8 ? 1 : t[9]! < 16 ? 8 : 16)) * smoothstep01(.7 * start, start + .22, r) * .9, e = Math.exp(-r / SCENE_RD), h = OLD_HEIGHT * Math.max(.01, t[11]!);
    return light[0] * e / (2 * Math.PI * SCENE_RD * SCENE_RD) * (1 + on * (ridge / mean - 1)) * (inner * 4 * e + (1 - inner) * (1 - e) / .75) / (2 * h * Math.cosh(Math.min(30, z / h)) ** 2);
  }

  density(x: number, y: number, z: number): [number, number] {
    const d = new Float64Array(2);
    this.light(x, y, z - this.warp(x, y), d);
    return [d[0]!, d[1]!];
  }

  /** Hand over the cells that may hold a star seen from `eye` nearer than far(its light), in the parts of space `inside` lets through (centre from the eye, radius). */
  visit(eye: readonly number[], far: (l: number) => number, inside: (x: number, y: number, z: number, radius: number) => boolean, use: (c: FieldCell) => void) {
    this.stamp++;
    for (let b = 0; b < BINS; b++) {
      const s = this.size[b]!, reach = far(lightOf(FIRST + b));
      // Down a tree of blocks, so that empty space costs little.
      const down = (level: number, x: number, y: number, z: number) => {
        const w = s * 2 ** level, cx = (x + .5) * w - eye[0]!, cy = (y + .5) * w - eye[1]!, cz = (z + .5) * w - eye[2]!, ball = .8661 * w;
        if (Math.sqrt(cx * cx + cy * cy + cz * cz) - ball > reach || !inside(cx, cy, cz, ball)) return;
        if (level) { for (let k = 0; k < 8; k++) down(level - 1, 2 * x + (k & 1), 2 * y + (k >> 1 & 1), 2 * z + (k >> 2)); return; }
        const key = `${b},${x},${y},${z}`;
        let cell = this.cells.get(key);
        if (!cell) this.cells.set(key, cell = this.fill(b, x, y, z));
        cell.seen = this.stamp;
        if (cell.raw.length) use(cell);
      };
      const top = Math.max(0, Math.ceil(Math.log2(reach / s))), w = s * 2 ** top, at = eye.map(e => Math.floor(e / w));
      for (let k = 0; k < 27; k++) down(top, at[0]! + k % 3 - 1, at[1]! + Math.floor(k / 3) % 3 - 1, at[2]! + Math.floor(k / 9) - 1);
    }
    if (this.cells.size > KEPT) for (const [k, c] of this.cells) if (c.seen < this.stamp) this.cells.delete(k);
  }

  private fill(b: number, ix: number, iy: number, iz: number): FieldCell {
    const s = this.size[b]!, x0 = ix * s, y0 = iy * s, z0 = iz * s, d = new Float64Array(2), max = [0, 0], raw: number[] = [], w = this.writer;
    // Bound: at the height nearest the plane the density changes little across a cell but for the arms' ridge.
    let low = Infinity, high = -Infinity;
    for (let k = 0; k < 9; k++) { const p = this.warp(x0 + (k % 3) * s / 2, y0 + Math.floor(k / 3) * s / 2); low = Math.min(low, p); high = Math.max(high, p); }
    const near = Math.max(0, z0 - high, low - z0 - s);
    for (let k = 0; k < 9; k++) {
      this.light(x0 + (k % 3) * s / 2, y0 + Math.floor(k / 3) * s / 2, near, d);
      for (let p = 0; p < 2; p++) max[p] = Math.max(max[p]!, d[p]!);
    }
    let records = new Float32Array(0), n = 0;
    const m0 = FIRST + b, place = pcg4d(ix, iy, iz, b), uni = (u: number) => (u >>> 0) / 4294967296;
    for (let p = 0; p < 2; p++) {
      const bound = 1.15 * max[p]!, n0 = brighter(p, m0), n1 = brighter(p, m0 + 1), mean = bound * s ** 3 * 1e6 * (n1 - n0);
      if (!(mean > 0)) continue;
      for (let j = 0, at = 0; j < FULL; j++) {
        const q = pcg4d(place[0]!, place[1]! ^ this.n.seed, j, 2 * p), r = pcg4d(place[2]!, place[3]! ^ this.n.seed, j, 2 * p + 1);
        at -= Math.log(1 - uni(q[3]!));
        if (at > mean) break;
        const x = x0 + uni(q[0]!) * s, y = y0 + uni(q[1]!) * s, z = z0 + uni(q[2]!) * s;
        this.light(x, y, z - this.warp(x, y), d);
        this.draws++; if (d[p]! > bound) this.over++;
        if (uni(r[0]!) * bound > d[p]!) continue;
        const m = rank(p, n0 + uni(r[1]!) * (n1 - n0), m0), l = lightOf(m), g = COLOUR[p]![Math.min(COLOUR[p]!.length - 1, Math.floor((m - FIRST) / STEP))]![Math.floor(uni(r[2]!) * SPREAD)]! / 100;
        w.count = 0;
        w.emit({ x, y, z, sx: 1e-4, sy: 1e-4, sz: 1e-4, qx: 0, qy: 0, qz: 0, qw: 1, lum1e6Lsun: l, u0: HOT.age, u1: HOT.metals,
          tauV0: 0, microDetail: -.125 * starDepth(g), dustOrNeb: 0, clsId: 1, component: SplatComponent.CLUMP, archetype: SplatArchetype.POINT_STAR, seedId: r[3]! >>> 0 });
        if ((n + 1) * STRIDE > records.length) { const more = new Float32Array(Math.max(4 * STRIDE, 2 * records.length)); new Uint32Array(more.buffer).set(new Uint32Array(records.buffer)); records = more; }
        new Uint32Array(records.buffer).set(w.words.subarray(0, STRIDE), STRIDE * n++);
        raw.push(l);
      }
    }
    return { records, raw: Float32Array.from(raw), seen: 0 };
  }
}
