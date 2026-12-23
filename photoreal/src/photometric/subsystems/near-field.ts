/**
 * The disc's stars over 100 Myr near the eye, one by one: a part of the list of
 * near-groups.ts, drawn by its rule. Space is cut into cells, coarse for bright
 * stars and fine for faint ones; a cell draws its stars from its own place, so
 * a star is the same from anywhere and in any order of travel. The density is
 * the march's own (stellar-field.wgsl disc_density).
 */
import { pcg4d } from '../../rosse-core/rng';
import { metaArchetype, metaComponent, RADIATIVE_SPLAT_3D_FLOATS as STRIDE, SplatArchetype, SplatComponent, VolumeKind, Word } from '../types';
import { SCENE_RD } from '../physics/units';
import { youngHeight } from '../physics/stellar-layers';
import { stellarPattern } from '../stellar-volume';
import { half, youngClass } from '../volume/young-map';
import { evalDiscWarpZ, smoothstep01, type GalaxyStructureContext } from './galaxy-field';
import { SplatBufferWriter } from './writer';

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

/** Ages and metals the stars of a population are drawn with, each of the same light. */
const KINDS = 512;
export interface FieldInput {
  /** Rows of the star pattern (stellar-volume.ts): head of 20, then 12 a radius. */
  pattern: Float32Array;
  /** r light of the stars over 1 Gyr and of .1-1 Gyr, 1e6 Lsun, and what they are: log age and log metals. */
  light: [number, number]; kinds: [Float32Array, Float32Array];
  /** sech^2 height of the younger group at radii i / 64. */
  height: Float32Array;
  warp: Pick<GalaxyStructureContext, 'warpStart' | 'warpLimit' | 'warpAngleRad'> & { params: { warpStrength?: number } };
  seed: number;
}

/** What the field's stars are drawn from: the same rows the march's light comes from. */
export function fieldInput(ctx: GalaxyStructureContext, splats: Float32Array, count: number): FieldInput {
  const words = new Uint32Array(splats.buffer, splats.byteOffset, splats.length), rows: [number[], number[]] = [[], []], light: [number, number] = [0, 0];
  for (let o = 0; o < count * STRIDE; o += STRIDE) {
    const amp = splats[o + Word.log_amp]!, meta = words[o + Word.meta]!, id = words[o + Word.seed_id]! & 0xffffff;
    if (amp < -16 || metaArchetype(meta) !== VolumeKind.STELLAR || metaComponent(meta) !== SplatComponent.DISC || id >= 500000 || id % 5 === 0) continue;
    const spec = words[o + Word.spec01]!, age = half(spec & 0xffff), p = youngClass(3, id, age) === 3 ? 0 : youngClass(3, id, age) === 6 ? 1 : -1;
    if (p < 0) continue;
    const l = amp > 20 ? amp : Math.log1p(Math.exp(amp));
    light[p as 0 | 1] += l;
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
  return { pattern: stellarPattern(ctx).slice(0, 20 + 256 * 12), light, kinds, height: Float32Array.from({ length: 257 }, (_, i) => h(i / 64)[1]),
    warp: { warpStart: ctx.warpStart, warpLimit: ctx.warpLimit, warpAngleRad: ctx.warpAngleRad, params: { warpStrength: ctx.params.warpStrength } }, seed: ctx.params.seed };
}

/** Stars of one cell, brightest anyhow: catalogue records and lights. */
export interface FieldCell { records: Float32Array; raw: Float32Array; seen: number }

/** Magnitude steps, each with its own cells. */
const BINS = LAST - FIRST;
/** Most cells kept, most stars in one. */
const KEPT = 40000, FULL = 20000;
// stellar-field.wgsl.
const ARM_K = 1.5, ARM_MEAN = .367425, OLD_HEIGHT = .68 / Math.LN2;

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
    let ridge = 0;
    for (let a = 0; a < Math.ceil(n); a++) {
      const w = (t[q + a]! * (1 - g) + t[q + 12 + a]! * g - angle) / (2 * Math.PI) + .5, s = Math.min(Math.abs(w - Math.floor(w) - .5) * Math.max(n, 1), .5);
      ridge = Math.max(ridge, Math.exp(ARM_K * (Math.cos(2 * Math.PI * s) - 1)) * smoothstep01(a, a + 1, n));
    }
    const start = .12 + (t[2]! - .12) * t[12]!, on = Math.min(1, n) * smoothstep01(.7 * start, start + .22, r) * (ridge / ARM_MEAN - 1);
    const u = Math.max(0, v - .5), i = Math.floor(u), f = u - i, o = 28 + 12 * i, e = Math.exp(-r / SCENE_RD);
    for (let p = 0; p < 2; p++) {
      const h = p ? height[j]! * (1 - g) + height[j + 1]! * g : OLD_HEIGHT * Math.max(.01, t[11]!), c = Math.cosh(Math.min(30, Math.abs(z / h)));
      const row = (k: number) => t[o + k + p]! * (1 - f) + t[o + 12 + k + p]! * f;
      out[p] = light[p]! * e * row(0) * (1 + row(2) * on) / (2 * h * c * c);
    }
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
        const l = lightOf(rank(p, n0 + uni(r[1]!) * (n1 - n0), m0)), kind = 2 * Math.floor(uni(r[2]!) * KINDS);
        w.count = 0;
        w.emit({ x, y, z, sx: 1e-4, sy: 1e-4, sz: 1e-4, qx: 0, qy: 0, qz: 0, qw: 1, lum1e6Lsun: l, u0: this.n.kinds[p]![kind]!, u1: this.n.kinds[p]![kind + 1]!,
          tauV0: 0, microDetail: 0, dustOrNeb: 0, clsId: 1, component: SplatComponent.CLUMP, archetype: SplatArchetype.POINT_STAR, seedId: r[3]! >>> 0 });
        if ((n + 1) * STRIDE > records.length) { const more = new Float32Array(Math.max(4 * STRIDE, 2 * records.length)); new Uint32Array(more.buffer).set(new Uint32Array(records.buffer)); records = more; }
        new Uint32Array(records.buffer).set(w.words.subarray(0, STRIDE), STRIDE * n++);
        raw.push(l);
      }
    }
    return { records, raw: Float32Array.from(raw), seen: 0 };
  }
}
