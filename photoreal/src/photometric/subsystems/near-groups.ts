/**
 * The stars near the eye, one by one: those of the young groups, and the
 * disc's older ones (near-field.ts). The groups are the
 * rows the face-on light map is made of (physics/young-stars.ts), so a knot of
 * the arm seen from outside is the same association from close by.
 *
 * One rule parts points from glow: at distance d every star brighter than l(d)
 * is a point, l(d) being what looks as bright as the limit there, through the mean
 * dust of the plane. The limit follows the angle of a pixel and the exposure, so
 * a telescope resolves more, and gives way where the view holds more stars than
 * the list. The march takes the same share out of the stars' light (`keep`),
 * so no light is drawn twice.
 *
 * The list holds the stars of a cone wider than the picture as seen from one
 * place. A worker makes it (near-groups-worker.ts); the
 * frame shows the last one until the next is ready, and copies it on the GPU.
 * Near the Sun the real stars stand in for those they own (scene/solar-neighbourhood.ts).
 * Dust itself is applied to the points in the raster, like to every other.
 */
import { ownedByCatalogue } from '../scene/solar-neighbourhood';
import { NEAR_ROWS } from '../stellar-volume';
import { randF32 } from '../../rosse-core/rng';
import { STREAM_PHOTO_KNOTS } from '../../rosse-core/streams';
import { GROUP_LIGHT, GROUP_MAX, GROUP_MIN } from '../physics/young-stars';
import { historyOf, KNOT_LIFE, lightPerFormed, youngPlace, YOUNG_LIFE } from '../physics/galaxy-model';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, SplatArchetype, SplatComponent, Word } from '../types';
import { clusterLuminosityFunction, memberRankStep } from './cluster-frame';
import { smoothstep01, type GalaxyStructureContext } from './galaxy-field';
import { brighter, drawnShares, fieldInput, fieldShare, lightOf, magnitudeOf, NearField, type FieldCell, type FieldInput } from './near-field';
import { SplatBufferWriter } from './writer';
import type { NearRequest } from './near-groups-worker';

export const NEAR_CAP = 131072;
/** Reach, kpc; it fades out over the last quarter. Mean dust of the plane, mag/kpc. */
const REACH = 2, DUST = 1.2;
/** Faintest point, r magnitude, where a pixel is PIXEL arcsec wide: as many stars a pixel at any zoom, were their number to rise tenfold in 2.5 mag. */
const LIMIT = 12, PIXEL = 47.6;
/** The limit the cells of the older stars are cut for: any will do, but the same for all. */
const CELLS = 11;
/** Stars the estimate may promise: it is good to some per cent, single groups are not. */
const BUDGET = .8 * NEAR_CAP;
/** Most of one group's light a single star may have (as in cluster-frame.ts). */
const ONE_STAR = .9;

/** Faintest point star at `kpc`, 1e6 Lsun in r. */
const DIM = .4 * Math.LN10 * DUST;
export const faintest = (kpc: number, limit = LIMIT) => 1e-6 * 10 ** (.4 * (14.65 - limit)) * Math.max(kpc * kpc, 1e-8) * Math.exp(DIM * kpc);
/** How far a star of light l is a point, kpc. */
function shownTo(l: number, limit: number): number {
  let a = 0, b = REACH;
  if (faintest(b, limit) < l) return b;
  for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (faintest(m, limit) < l) a = m; else b = m; }
  return b;
}
const inReach = (x: number) => 1 - smoothstep01(.75, 1, x);

/** Hand `use` the luminosities of one group's members, brightest first, until it returns false (cluster-frame.ts law: a small group often has no bright star). */
function members(seed: number, id: number, light: number, logAge: number, use: (l: number) => boolean) {
  const lf = clusterLuminosityFunction(light, logAge);
  let t = 0, left = ONE_STAR * light;
  for (let j = 0; ; j++) {
    t += memberRankStep(seed, id, j);
    const l = Math.min(lf.luminosity(t), left);
    if (!(l > 1e-9) || !use(l)) return;
    left -= l;
  }
}

/** Magnitudes the shares below are for: M_r of the faintest point, from -10 in halves. */
const SHARES = 45;
/**
 * Measured on the same draws the points come from: the share of the knots' and
 * of the skirt's light in stars over the hand-over, by the faintest point's M_r.
 * Slow; the result stands in SHARE and a test compares the two.
 */
export function measureShare(draws = 24): [number, number][] {
  const light = [0, 0], point = Array.from({ length: SHARES }, () => [0, 0] as [number, number]), limits = point.map((_, i) => lightOf(i / 2 - 10));
  const masses = 8, ages = 12;
  let id = 1;
  for (const c of [0, 1]) for (let a = 0; a < ages; a++) for (let m = 0; m < masses; m++) for (let k = 0; k < draws; k++, id++) {
    const age = c ? KNOT_LIFE + (YOUNG_LIFE - KNOT_LIFE) * (a + .5) / ages : 1 + (KNOT_LIFE - 1) * (a + .5) / ages;
    // Equal light in equal steps of ln mass (dN/dM ~ M^-2); a skirt group is four rows.
    const mass = GROUP_MIN * (GROUP_MAX / GROUP_MIN) ** ((m + .5) / masses) / (c ? 4 : 1), l = 1e-6 * mass * lightPerFormed(age);
    const w = (1 - youngPlace(age).region) * lightPerFormed(age);
    light[c]! += w;
    members(77, id, l, 6 + Math.log10(age), x => {
      for (let i = SHARES - 1; i >= 0 && x > limits[i]!; i--) point[i]![c]! += w * x / l * smoothstep01(1, 2, x / limits[i]!);
      return x > limits[SHARES - 1]!;
    });
  }
  return point.map(p => [p[0] / light[0]!, p[1] / light[1]!]);
}
// measureShare(400).
const SHARE: readonly (readonly [number, number])[] = [[0,0], [0,0], [.0015,0], [.0359,.0001], [.1176,.0037], [.2134,.0152], [.3134,.0385], [.4101,.0721], [.5028,.115], [.585,.1659], [.6509,.2234], [.697,.2875], [.7278,.3512], [.7484,.4127], [.7623,.4676], [.772,.5117], [.7788,.5472], [.7836,.5751], [.787,.5953], [.7895,.6099], [.7913,.6204], [.7926,.628], [.7935,.6336], [.7942,.6377], [.7947,.6407], [.7951,.6429], [.7954,.6445], [.7956,.6456], [.7958,.6465], [.7959,.6472], [.7959,.6476], [.796,.648], [.796,.6482], [.7961,.6484], [.7961,.6485], [.7961,.6486], [.7961,.6487], [.7961,.6488], [.7961,.6488], [.7962,.6488], [.7962,.6489], [.7962,.6489], [.7962,.6489], [.7962,.6489], [.7962,.6489]];

/** Share of each population's light in points at `kpc`: over 1 Gyr, knots, skirt, .1-1 Gyr, as the march's `surf`. */
export function pointShare(kpc: number, limit: number): [number, number, number, number] {
  const l = faintest(kpc, limit), u = Math.min(SHARES - 1.001, Math.max(0, 2 * (magnitudeOf(l) + 10))), i = Math.floor(u), f = inReach(kpc / REACH);
  const young = (c: 0 | 1) => f * (SHARE[i]![c] + (u - i) * (SHARE[i + 1]![c] - SHARE[i]![c]));
  return [f * fieldShare(0, l), young(0), young(1), f * fieldShare(1, l)];
}

const rowKpc = (i: number) => (i / (NEAR_ROWS - 1)) ** 2 * REACH;

/** Share of the r light the field keeps, by the square root of distance over the reach: the share changes fastest near the eye. */
export function keep(limit = LIMIT): Float32Array {
  const out = new Float32Array(4 * NEAR_ROWS);
  for (let i = 0; i < NEAR_ROWS; i++) pointShare(rowKpc(i), limit).forEach((v, c) => { out[4 * i + c] = 1 - v; });
  return out;
}

/**
 * Place of a member in units of its group's sigma: a sum of ever smaller steps
 * down an uneven tree, so the stars lie in clumps of clumps with no edge. Each
 * step's share of the scatter lasts while stars of 1 km/s [assumed] have not
 * crossed it; the rest is smooth.
 */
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

interface Group { id: number; x: number; y: number; z: number; sigma: number; light: number; logAge: number; stars: number; raw: Float64Array; records: Float32Array; t: number; left: number; done: boolean; lf: ReturnType<typeof clusterLuminosityFunction> }

/** What a list is made from: the group rows of young-stars.ts, their light (1e6 Lsun) and the scene's scale. */
export interface NearInput { rows: Float32Array; stars: Float32Array; light: [number, number]; seed: number; kpcPerUnit: number; reach: number; real: boolean; field?: FieldInput }

/** Where the list is seen from: a cone about `ahead` of half-angle `half` (pi: the whole sky), and the faintest point. */
export interface NearView { eye: number[]; ahead: number[]; half: number; limit: number }
export const wholeSky = (eye: readonly number[], limit = LIMIT): NearView => ({ eye: [...eye], ahead: [1, 0, 0], half: Math.PI, limit });

/** The faintest point the picture itself asks for: by the solid angle of a pixel (arcsec^2) and the faintest star the exposure can show (nanomaggies). */
export const pictureLimit = (pixel: number, detected: number) => Math.min(LIMIT - 2.5 * Math.log10(pixel / PIXEL ** 2), 22.5 - 2.5 * Math.log10(Math.max(detected, 1e-30)));

export function nearInput(ctx?: GalaxyStructureContext, splats?: Float32Array, count = 0): NearInput | undefined {
  const t = ctx?.gas?.tables;
  if (!ctx?.young || !ctx.youngStars || !t || ctx.params.scaffoldOnly) return undefined;
  const rate = t.mH2 / t.depletion / 1e6, { births } = historyOf(ctx.params);
  return { rows: ctx.young, stars: ctx.youngStars, light: [rate * births[0] * GROUP_LIGHT[0], rate * births[1] * GROUP_LIGHT[1]],
    seed: ctx.params.seed, kpcPerUnit: ctx.gas!.kpcPerUnit, reach: REACH / ctx.gas!.kpcPerUnit, real: !!ctx.params.solarNeighbourhood,
    field: splats && fieldInput(ctx, splats, count) };
}

export interface NearList { records: Float32Array<ArrayBuffer>; count: number; limit: number }

/** The stars themselves. Groups that stay in reach keep those already drawn. */
export class NearStars {
  near: Group[] = [];
  private held = new Map<number, Group>();
  private centre?: [number, number, number];
  private readonly writer = new SplatBufferWriter(1);
  /** Light (1e6 Lsun) of the last list's stars that real ones stand in for, and of those there was no room for. */
  owned = 0; lost = 0;

  /** Stars of the older populations in the last list, and the limit it holds to. */
  older = 0; limit = LIMIT;
  readonly field?: NearField;
  constructor(private readonly n: NearInput) {
    if (n.field) this.field = new NearField(n.field, l => shownTo(l, CELLS) / n.kpcPerUnit);
  }

  /** The limit that keeps the list within its room: smooth in place, pointing and width. */
  private fit(view: NearView, inside: (x: number, y: number, z: number, radius: number) => boolean): number {
    const { kpcPerUnit: kpc, reach } = this.n, { eye, ahead, half } = view, rays = 48, steps = 16;
    // Even spots over the cone, and even steps in the root of distance.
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
        g = { id: i, x: rows[o]!, y: rows[o + 1]!, z: stars[2 * i + 1]!, sigma: rows[o + 2]!, light: l, logAge, stars: 0, raw: new Float64Array(8), records: new Float32Array(8 * STRIDE), t: 0, left: ONE_STAR * l, done: false, lf: clusterLuminosityFunction(l, logAge) };
      }
      held.set(i, g);
    }
    this.held = held;
    // Nearest first: were there ever no room, the farthest go without.
    this.near = [...held.values()].sort((a, b) => Math.hypot(a.x - eye[0]!, a.y - eye[1]!) - Math.hypot(b.x - eye[0]!, b.y - eye[1]!));
  }

  /** Draw the group's next star. Ranks run from the brightest down. */
  private next(g: Group) {
    const seed = this.n.seed, id = 60000 + g.id, j = g.stars;
    g.t += memberRankStep(seed, id, j);
    const raw = Math.min(g.lf.luminosity(g.t), g.left);
    if (!(raw > 1e-9)) { g.done = true; return 0; }
    g.left -= raw;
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

  /** The points of a view, as catalogue records, into `out` if it is large enough; `limit` is what the list holds to. */
  list(view: NearView, out?: Float32Array<ArrayBuffer>): NearList {
    const { eye, ahead, half } = view;
    this.select(eye);
    const inside = (x: number, y: number, z: number, radius: number) => {
      const d = Math.sqrt(x * x + y * y + z * z);
      return half >= Math.PI || d <= radius || Math.acos(Math.max(-1, Math.min(1, (x * ahead[0]! + y * ahead[1]! + z * ahead[2]!) / d))) - Math.asin(radius / d) <= half;
    };
    const limit = this.limit = this.fit(view, inside);
    const { kpcPerUnit: kpc, reach, real } = this.n;
    let records = out?.length ? out : new Float32Array(16384 * STRIDE), count = 0;
    // Copied as words: packed fields need not be valid floats.
    let to = new Uint32Array(records.buffer);
    this.owned = this.lost = 0;
    // One star, if it shows: light over the limit, less what fades at the edge of the reach.
    const put = (from: Uint32Array, r: Float32Array, o: number, raw: number) => {
      const sx = r[o]! - eye[0]!, sy = r[o + 1]! - eye[1]!, sz = r[o + 2]! - eye[2]!, own = Math.sqrt(sx * sx + sy * sy + sz * sz);
      const light = raw * smoothstep01(1, 2, raw / faintest(own * kpc, limit)) * inReach(own / reach);
      if (!(light > 1e-4 * raw) || !inside(sx, sy, sz, 0)) return;
      if (real && ownedByCatalogue(r[o]!, r[o + 1]!, r[o + 2]!, raw, kpc)) { this.owned += light; return; }
      if (count === NEAR_CAP) { this.lost += light; return; }
      const at = count++ * STRIDE;
      if (at === records.length) {
        const more = new Float32Array(2 * at);
        new Uint32Array(more.buffer).set(to); records = more; to = new Uint32Array(more.buffer);
      }
      for (let w = 0; w < STRIDE; w++) to[at + w] = from[o + w]!;
      records[at + Word.log_amp] = light < 1e-8 ? Math.log(light) : Math.log(Math.expm1(light));
    };
    for (const g of this.near) {
      const d = Math.hypot(g.x - eye[0]!, g.y - eye[1]!, g.z - eye[2]!), size = 4 * g.sigma;
      if (d - size > reach || !inside(g.x - eye[0]!, g.y - eye[1]!, g.z - eye[2]!, size)) continue;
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
    const young = count;
    this.field?.visit(eye, l => shownTo(l, limit) / kpc, inside, (c: FieldCell) => {
      const from = new Uint32Array(c.records.buffer);
      for (let j = 0; j < c.raw.length; j++) put(from, c.records, j * STRIDE, c.raw[j]!);
    });
    this.older = count - young;
    return { records, count, limit };
  }
}

type Shown = { count: number; view: NearView; keep: Float32Array; limit: number; drawn?: { key: string; tables: Float32Array[] } };
const turn = (a: readonly number[], b: readonly number[]) => Math.acos(Math.max(-1, Math.min(1, a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!)));

/** The renderer's side: asks for lists and keeps the last one on the GPU. */
export class NearGroups {
  private readonly input?: NearInput;
  private worker?: Worker;
  private here?: NearStars;
  private asked?: NearView;
  private spare?: Float32Array<ArrayBuffer>;
  private fresh?: Shown & { records: Float32Array<ArrayBuffer> };
  private shown?: Shown;
  private buffer?: GPUBuffer;
  private slot = -1;
  private on?: { device: GPUDevice; target: GPUBuffer };

  constructor(ctx?: GalaxyStructureContext, splats?: Float32Array, count = 0) { this.input = nearInput(ctx, splats, count); }

  /** 1 / reach in scene units while the stars stand in for the glow; 0 while they do not. */
  get inverseReach() { return this.shown?.count ? 1 / this.input!.reach : 0; }
  /** Changes with the stars shown. */
  key = '';
  /** What the glow keeps beside the stars shown. */
  get keep() { return this.shown?.keep; }
  /** What the stars over 100 Myr take from the glow, for each table of bands (near-field.ts drawnShares). */
  drawn(luts: readonly Float32Array[], k: readonly number[], key: string): Float32Array[] {
    const field = this.input?.field, s = this.shown;
    if (!field || !s) return [];
    if (s.drawn?.key !== key) {
      const limits = Array.from({ length: NEAR_ROWS }, (_, i) => [faintest(rowKpc(i), s.limit), inReach(rowKpc(i) / REACH)] as const);
      s.drawn = { key, tables: luts.map(lut => drawnShares(field.kinds, lut, k, limits)) };
    }
    return s.drawn.tables;
  }
  /** A list for the present view is still to come. */
  pending = false;

  /** Ask for the list of a picture that reaches `half` from `ahead`, or make it now if the frame may not wait. */
  update(picture: NearView, now: boolean) {
    const n = this.input;
    if (!n) return;
    const { eye, ahead, half } = picture, from = (v?: NearView) => v ? Math.hypot(...v.eye.map((e, i) => e - eye[i]!)) / n.reach : Infinity;
    // The cone's room for turning; how much of it is left.
    const room = Math.min(.25 * half + .07, 2 * half), wide = half + room > 1.6 ? Math.PI : half + room;
    const left = (v: NearView) => v.half >= Math.PI ? 1 : (v.half - half - turn(v.ahead, ahead)) / room;
    if (this.fresh) { const { records: _, ...rest } = this.fresh; this.shown = rest; this.slot = -1; }
    const was = this.shown?.view;
    // The faintest stars drawn are the nearest, and a step may be only a small part of their distance.
    const step = Math.min(1e-3, .05 * shownTo(lightOf(8), picture.limit) / REACH);
    const stale = !was || from(was) > step || left(was) < .5 || was.half > 1.5 * wide || Math.abs(was.limit - picture.limit) > .05;
    this.pending = stale;
    if (stale && !this.asked) {
      const view = { eye: [...eye], ahead: [...ahead], half: wide, limit: picture.limit };
      if (now || !this.start()) this.take(view, (this.here ??= new NearStars(n)).list(view));
      else {
        const request: NearRequest = { view: this.asked = view, out: this.spare };
        this.worker!.postMessage(request, this.spare ? [this.spare.buffer] : []);
        this.spare = undefined;
      }
    }
    // After a jump the old list belongs to another view: glow alone until the new one is there.
    if (this.shown && (from(this.shown.view) > .1 || left(this.shown.view) < 0)) this.shown = undefined;
    this.key = this.shown ? `${this.shown.view.eye},${this.shown.limit},${this.shown.count}` : '';
  }

  private receive(view: NearView, list: NearList) {
    if (this.fresh) this.spare = this.fresh.records;
    this.fresh = { records: list.records, count: list.count, view, keep: keep(list.limit), limit: list.limit };
  }

  private take(view: NearView, list: NearList) {
    this.receive(view, list);
    const { records: _, ...rest } = this.fresh!;
    this.shown = rest; this.slot = -1; this.pending = false;
  }

  private start(): boolean {
    if (this.worker) return true;
    if (typeof Worker === 'undefined' || this.here) return false;
    try {
      const worker = this.worker = new Worker(new URL('./near-groups-worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<NearList>) => {
        this.receive(this.asked!, data);
        this.asked = undefined;
      };
      worker.onerror = worker.onmessageerror = (e: Event) => { e.preventDefault(); this.stop(); this.here = new NearStars(this.input!); };
      worker.postMessage(this.input);
      return true;
    } catch { return false; }
  }

  /** Put the stars into the frame's list from slot `start`. */
  upload(device: GPUDevice, target: GPUBuffer, start: number, weights: Float32Array): number {
    const n = this.shown?.count ?? 0, bytes = STRIDE * 4;
    if (!n) return 0;
    const fresh = this.fresh;
    if (this.on?.target !== target) this.slot = -1;
    if (this.on && this.on.device !== device) {
      this.buffer = undefined;
      if (!fresh) { this.shown = undefined; return 0; }  // a new device: ask again
    }
    this.on = { device, target };
    if (fresh) {
      if (!this.buffer || this.buffer.size < n * bytes) {
        this.buffer?.destroy();
        this.buffer = device.createBuffer({ label: 'near stars', size: Math.min(NEAR_CAP, Math.ceil(n * 1.25)) * bytes, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
      }
      device.queue.writeBuffer(this.buffer, 0, fresh.records.buffer, 0, n * bytes);
      this.spare = fresh.records;
      this.fresh = undefined;
    }
    weights.fill(1, start, start + n);
    if (this.slot !== start) {
      const encoder = device.createCommandEncoder();
      encoder.copyBufferToBuffer(this.buffer!, 0, target, start * bytes, n * bytes);
      device.queue.submit([encoder.finish()]);
      this.slot = start;
    }
    return n;
  }

  stop() { this.worker?.terminate(); this.worker = undefined; this.asked = undefined; }
  destroy() { this.stop(); this.buffer?.destroy(); this.buffer = undefined; }
}
