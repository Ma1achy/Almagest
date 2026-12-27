import { NearRows } from './limit';
import { nearStars } from '../../generator';
import { faintest, inReach, nearThreshold, NEAR_REACH_KPC as REACH, shownToKpc, NEAR_LIMIT as LIMIT } from '../../scene/stellar/near-light';
import { localShare, nearFraction } from './view';
import { NEAR_ROWS } from '../stars/stellar-pattern';
import { randF32 } from '../../../../core/random/rng';
import { STREAM_PHOTO_KNOTS } from '../../../../universe/stream/names';
import { GROUP_LIGHT } from '../../physics/stars/young';
import { historyOf, KNOT_LIFE, lightPerFormed, youngPlace, YOUNG_LIFE } from '../../physics/galaxy-model';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, SplatArchetype, SplatComponent } from '../../types';
import { clusterLuminosityFunction, memberRankStep } from '../stars/members';
import { smoothstep01, type GalaxyStructureContext } from '../galaxy-field';
import { brighter, fieldInput, fieldShare, lightOf, magnitudeOf, NearField, type FieldCell, type FieldInput } from './field';
import { SplatBufferWriter } from '../writer';

export const NEAR_CAP = 131072;
/** Faintest point, r magnitude, where a pixel is PIXEL arcsec wide: as many stars a pixel at any zoom, were their number to rise tenfold in 2.5 mag. */
const PIXEL = 47.6;
const CELLS = 11;
const BUDGET = .8 * NEAR_CAP;

const SHARES = 45;
const SHARE = (() => {
  const light = [0, 0], point = Array.from({ length: SHARES }, () => [0, 0] as [number, number]), ages = 24, steps = 400;
  for (const c of [0, 1] as const) for (let a = 0; a < ages; a++) {
    const age = c ? KNOT_LIFE + (YOUNG_LIFE - KNOT_LIFE) * (a + .5) / ages : 1 + (KNOT_LIFE - 1) * (a + .5) / ages;
    const w = (1 - youngPlace(age).region) * lightPerFormed(age), lf = clusterLuminosityFunction(1, 6 + Math.log10(age)), low = lightOf(SHARES / 2 - 10), f = (lf.top / low) ** (1 / steps);
    light[c]! += w;
    for (let j = 0, l = low; j < steps; j++, l *= f) {
      const mid = l * Math.sqrt(f), own = w * mid * (lf.brighterThan(l) - lf.brighterThan(l * f));
      for (let i = 0; i < SHARES; i++) point[i]![c]! += own * smoothstep01(1, 2, mid / lightOf(i / 2 - 10));
    }
  }
  return point.map(p => [Math.min(1, p[0] / light[0]!), Math.min(1, p[1] / light[1]!)] as const);
})();

/** Share of each population's light in points at `kpc`: over 1 Gyr, knots, skirt, .1-1 Gyr, as the march's `surf`. */
export function pointShare(kpc: number, limit: number): [number, number, number, number] {
  const l = nearThreshold(kpc, limit), u = Math.min(SHARES - 1.001, Math.max(0, 2 * (magnitudeOf(l) + 10))), i = Math.floor(u), f = inReach(kpc);
  const young = (c: 0 | 1) => f * (SHARE[i]![c] + (u - i) * (SHARE[i + 1]![c] - SHARE[i]![c]));
  return [f * fieldShare(0, l), young(0), young(1), f * fieldShare(1, l)];
}

export const rowKpc = (i: number) => (i / (NEAR_ROWS - 1)) ** 2 * REACH;

export function keep(limit = LIMIT): Float32Array {
  const out = new Float32Array(4 * NEAR_ROWS);
  for (let i = 0; i < NEAR_ROWS; i++) pointShare(rowKpc(i), limit).forEach((v, c) => { out[4 * i + c] = 1 - v; });
  return out;
}

// source: ESTIMATE, 1 km/s crossing
export function memberPlace(seed: number, id: number, j: number, sigmaPc: number, ageMyr: number, out: [number, number, number]) {
  const draw = (k: number) => randF32(seed, STREAM_PHOTO_KNOTS, id, 200 + 16 * j + k);
  const normal = (key: number, k: number) => {
    const u = Math.max(1e-9, randF32(seed, STREAM_PHOTO_KNOTS, key, 100 + 2 * k)), v = randF32(seed, STREAM_PHOTO_KNOTS, key, 101 + 2 * k);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  out[0] = out[1] = out[2] = 0;
  let key = id, smooth = 1;
  for (let level = 0; level < 5; level++) {
    const u = draw(level), branch = u < .45 ? 0 : u < .75 ? 1 : u < .92 ? 2 : 3;
    key = (Math.imul(key ^ 0x5bd1e995, 0x9e3779b1) + 97 * level + branch + 1) >>> 0;
    // Three even branches' worth a level (1 / sum of squared shares = 3.05) and sizes falling by 1.62
    // give the dimension 2.3 of star-forming gas (Elmegreen & Falgarone 1996).
    const own = .621 * .379 ** level, last = own * Math.exp(-ageMyr / (1.02 * sigmaPc * Math.sqrt(own)));
    smooth -= last;
    for (let k = 0; k < 3; k++) out[k]! += Math.sqrt(last) * normal(key, k);
  }
  const s = Math.sqrt(Math.max(0, smooth));
  for (let k = 0; k < 3; k++) {
    const u = Math.max(1e-9, draw(5 + 2 * k));
    out[k]! += s * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * draw(6 + 2 * k));
  }
}

interface Group { id: number; x: number; y: number; z: number; sigma: number; light: number; logAge: number; stars: number; raw: Float64Array; records: Float32Array; t: number; done: boolean; lf: ReturnType<typeof clusterLuminosityFunction> }

/** What a list is made from: the group rows of young-stars.ts, their light (1e6 Lsun) and the scene's scale. */
export interface NearInput { rows: Float32Array; stars: Float32Array; light: [number, number]; seed: number; kpcPerUnit: number; reach: number; real: boolean; field?: FieldInput;   short?: number }

export interface NearView { eye: number[]; ahead: number[]; half: number; limit: number }
export const wholeSky = (eye: readonly number[], limit = LIMIT): NearView => ({ eye: [...eye], ahead: [1, 0, 0], half: Math.PI, limit });

/** The faintest point the picture itself asks for: by the solid angle of a pixel (arcsec^2) and the faintest star the exposure can show (nanomaggies). */
export const pictureLimit = (pixel: number, detected: number) => Math.min(LIMIT - 2.5 * Math.log10(pixel / PIXEL ** 2), 22.5 - 2.5 * Math.log10(Math.max(detected, 1e-30)));

export function nearInput(ctx?: GalaxyStructureContext, splats?: Float32Array, count = 0): NearInput | undefined {
  const t = ctx?.gas?.tables;
  if (!ctx?.young || !ctx.youngStars || !t || ctx.params.scaffoldOnly) return undefined;
  const rate = t.mH2 / t.depletion / 1e6, { births } = historyOf(ctx.params);
  const how = nearStars(ctx.params);
  return { rows: ctx.young, stars: ctx.youngStars, light: [rate * births[0] * GROUP_LIGHT[0], rate * births[1] * GROUP_LIGHT[1]],
    seed: ctx.params.seed, kpcPerUnit: ctx.gas!.kpcPerUnit, reach: REACH / ctx.gas!.kpcPerUnit, real: !!ctx.params.solarNeighbourhood,
    short: how.short, field: how.older && splats ? fieldInput(ctx, splats, count) : undefined };
}

export interface NearList { omitted: number; records: Float32Array<ArrayBuffer>; count: number; limit: number;   deep: number }

export class NearStars {
  near: Group[] = [];
  private held = new Map<number, Group>();
  private previous = new Set<number>();
  private centre?: [number, number, number];
  private readonly writer = new SplatBufferWriter(1);
  /** Light (1e6 Lsun) of the last list's stars that real ones stand in for, and of those there was no room for. */
  owned = 0; lost = 0;
  /** Light (1e6 Lsun) of the members in the last view that the look leaves out: neither points nor glow. */
  left = 0;

  older = 0; limit = LIMIT;
  readonly field?: NearField;
  constructor(private readonly n: NearInput) {
    if (n.field) this.field = new NearField(n.field, l => shownToKpc(l, CELLS) / n.kpcPerUnit);
  }

  private fit(view: NearView, inside: (x: number, y: number, z: number, radius: number) => boolean): number {
    const { kpcPerUnit: kpc, reach } = this.n, { eye, ahead, half } = view, rays = 48, steps = 16;
    const [a, b, c] = ahead as [number, number, number], s = Math.hypot(a, b), e1 = s > 1e-6 ? [-b / s, a / s, 0] : [1, 0, 0], e2 = [-c * e1[1]!, c * e1[0]!, a * e1[1]! - b * e1[0]!];
    const seen: [number, number, number][] = [], cap = 1 - Math.cos(half);
    if (this.field) for (let i = 0; i < rays; i++) {
      const u = 1 - cap * (i + .5) / rays, v = Math.sqrt(Math.max(0, 1 - u * u)), t = 2.399963 * i, x = v * Math.cos(t), y = v * Math.sin(t);
      const d = [0, 1, 2].map(k => u * ahead[k]! + x * e1[k]! + y * e2[k]!);
      for (let j = 0; j < steps; j++) {
        const q = (j + .5) / steps, r = q * q * reach, w = 2 * Math.PI * cap / rays * r * r * 2 * q / steps * reach * 1e6;
        const [old, middle] = this.field.density(eye[0]! + r * d[0]!, eye[1]! + r * d[1]!, eye[2]! + r * d[2]!);
        seen.push([r * kpc, w * old, w * middle]);
      }
    }
    const groups = this.near.map(g => [g, Math.hypot(g.x - eye[0]!, g.y - eye[1]!, g.z - eye[2]!)] as const).filter(([g, d]) => d < reach && inside(g.x - eye[0]!, g.y - eye[1]!, g.z - eye[2]!, 4 * g.sigma));
    const count = (limit: number) => seen.reduce((n, [d, old, middle]) => { const m = magnitudeOf(faintest(d, limit)); return n + old * brighter(0, m) + middle * brighter(1, m); },
      groups.reduce((n, [g, d]) => n + g.lf.brighterThan(faintest(Math.max(d, .5 * g.sigma) * kpc, limit)), 0));
    if (count(view.limit) <= BUDGET) return view.limit;
    let low = -10, high = view.limit;
    for (let i = 0; i < 24; i++) { const m = (low + high) / 2; if (count(m) > BUDGET) high = m; else low = m; }
    return low;
  }

  private select(eye: readonly number[]) {
    const { rows, stars, light, reach } = this.n;
    const moved = this.centre ? Math.hypot(...this.centre.map((c, i) => c - eye[i]!)) : Infinity;
    if (moved < .05 * reach) return;
    this.centre = [eye[0]!, eye[1]!, eye[2]!];
    const far = 1.05 * reach, held = new Map<number, Group>();
    if (Math.abs(eye[2]!) < 2 * far) for (let i = 0, o = 0; o < rows.length; i++, o += 5) {
      const x = rows[o]! - eye[0]!, y = rows[o + 1]! - eye[1]!;
      if (x * x + y * y > far * far) continue;
      let g = this.held.get(i);
      if (!g) {
        const l = rows[o + 3]! * light[0] + rows[o + 4]! * light[1], logAge = stars[2 * i]!;
        g = { id: i, x: rows[o]!, y: rows[o + 1]!, z: stars[2 * i + 1]!, sigma: rows[o + 2]!, light: l, logAge, stars: 0, raw: new Float64Array(8), records: new Float32Array(8 * STRIDE), t: 0, done: false, lf: clusterLuminosityFunction(l, logAge) };
      }
      held.set(i, g);
    }
    this.held = held;
    this.near = [...held.values()].sort((a, b) => Math.hypot(a.x - eye[0]!, a.y - eye[1]!) - Math.hypot(b.x - eye[0]!, b.y - eye[1]!));
  }

  private next(g: Group) {
    const seed = this.n.seed, id = 60000 + g.id, j = g.stars;
    g.t += memberRankStep(seed, id, j);
    const raw = g.lf.luminosity(g.t);
    if (!(raw > 1e-9)) { g.done = true; return 0; }
    if (j === g.raw.length) {
      const a = new Float64Array(2 * j), b = new Float32Array(2 * j * STRIDE);
      a.set(g.raw); b.set(g.records); g.raw = a; g.records = b;
    }
    const at: [number, number, number] = [0, 0, 0], w = this.writer;
    memberPlace(seed, id, j, g.sigma * 1000 * this.n.kpcPerUnit, 10 ** (g.logAge - 6), at);
    w.count = 0;
    w.emit({ x: g.x + g.sigma * at[0], y: g.y + g.sigma * at[1], z: g.z + .7 * g.sigma * at[2], sx: 1e-4, sy: 1e-4, sz: 1e-4,
      qx: 0, qy: 0, qz: 0, qw: 1, lum1e6Lsun: raw, u0: g.logAge, u1: 0, tauV0: 0, microDetail: 0, dustOrNeb: 0, clsId: 1,
      component: SplatComponent.CLUMP, archetype: SplatArchetype.POINT_STAR, seedId: (Math.imul(id, 0x9e3779b1) + j) >>> 0 });
    g.records.set(w.buf.subarray(0, STRIDE), j * STRIDE);
    g.raw[j] = raw;
    g.stars++;
    return raw;
  }

  list(view: NearView, out?: Float32Array<ArrayBuffer>): NearList {
    const { eye, ahead, half } = view;
    this.select(eye);
    const inside = (x: number, y: number, z: number, radius: number) => {
      const d = Math.sqrt(x * x + y * y + z * z);
      return half >= Math.PI || d <= radius || Math.acos(Math.max(-1, Math.min(1, (x * ahead[0]! + y * ahead[1]! + z * ahead[2]!) / d))) - Math.asin(radius / d) <= half;
    };
    const deep = this.fit(view, inside), limit = this.limit = deep - (this.n.short ?? 0);
    const { kpcPerUnit: kpc, reach } = this.n;
    const selected = new NearRows(NEAR_CAP, this.previous, eye, d => faintest(d * kpc, limit), out);
    this.owned = this.lost = this.left = 0;
    const put = (from: Uint32Array, r: Float32Array, o: number, raw: number) => {
      const sx = r[o]! - eye[0]!, sy = r[o + 1]! - eye[1]!, sz = r[o + 2]! - eye[2]!, own = Math.sqrt(sx * sx + sy * sy + sz * sz);
      const fraction = nearFraction(own * kpc, limit, raw);
      if (!fraction || !inside(sx, sy, sz, 0)) return;
      const share = localShare(this.n, r, o, raw, own * kpc, sz * kpc);
      this.owned += raw * fraction * (1 - share);
      const listed = fraction * share;
      if (listed > 1e-4) selected.put(from, o, raw, listed);
    };
    for (const g of this.near) {
      const d = Math.hypot(g.x - eye[0]!, g.y - eye[1]!, g.z - eye[2]!), size = 4 * g.sigma;
      if (d - size > reach || !inside(g.x - eye[0]!, g.y - eye[1]!, g.z - eye[2]!, size)) continue;
      if (limit < deep) { const c = g.logAge < Math.log10(KNOT_LIFE) + 6 ? 1 : 2; this.left += g.light * (pointShare(d * kpc, deep)[c] - pointShare(d * kpc, limit)[c]); }
      let from = new Uint32Array(g.records.buffer);
      const nearest = faintest(Math.max(0, d - size) * kpc, limit);
      for (let j = 0; ; j++) {
        if (j === g.stars && (g.done || !this.next(g))) break;
        const raw = g.raw[j]!;
        if (from.buffer !== g.records.buffer) from = new Uint32Array(g.records.buffer);
        if (raw <= nearest) break;
        put(from, g.records, j * STRIDE, raw);
      }
    }
    selected.startField();
    this.field?.visit(eye, l => shownToKpc(l, limit) / kpc, inside, (c: FieldCell) => {
      const from = new Uint32Array(c.records.buffer);
      for (let j = 0; j < c.raw.length; j++) put(from, c.records, j * STRIDE, c.raw[j]!);
    });
    const list = selected.finish();
    this.older = selected.older;
    this.lost = selected.lost;
    return { ...list, limit, deep };
  }
}
