/**
 * The stars of the young groups near the eye, one by one. The groups are the
 * rows the face-on light map is made of (physics/young-stars.ts), so a knot of
 * the arm seen from outside is the same association from close by.
 *
 * One rule parts points from glow: at distance d every star brighter than l(d)
 * is a point, l(d) being what looks as bright as LIMIT there, through the mean
 * dust of the plane. The march takes the same share out of the groups' light
 * (`keep`), so no light is drawn twice and none depends on where the camera looks.
 * Near the Sun the real stars stand in for those they own (scene/solar-neighbourhood.ts).
 * Dust itself is applied to the points in the raster, like to every other.
 */
import { ownedByCatalogue } from '../scene/solar-neighbourhood';
import { NEAR_ROWS } from '../stellar-volume';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, cameraViewKey, type CameraState } from '../../rosse-core/camera';
import { randF32 } from '../../rosse-core/rng';
import { STREAM_PHOTO_KNOTS } from '../../rosse-core/streams';
import { GROUP_LIGHT, GROUP_MAX, GROUP_MIN } from '../physics/young-stars';
import { historyOf, KNOT_LIFE, lightPerFormed, youngPlace, YOUNG_LIFE } from '../physics/galaxy-model';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, SplatArchetype, SplatComponent, Word } from '../types';
import { clusterLuminosityFunction, memberRankStep } from './cluster-frame';
import { evalDiscWarpZ, smoothstep01, type GalaxyStructureContext } from './galaxy-field';
import { SplatBufferWriter } from './writer';

export const NEAR_CAP = 32768;
/** Reach, kpc; it fades out over the last quarter. Faintest point, r magnitude. Mean dust of the plane, mag/kpc. */
const REACH = 2, LIMIT = 11, DUST = 1.2;
/** Most of one group's light a single star may have (as in cluster-frame.ts). */
const ONE_STAR = .9;

/** Faintest point star at `kpc`, 1e6 Lsun in r. */
const FAINT = 1e-6 * 10 ** (.4 * (14.65 - LIMIT)), DIM = .4 * Math.LN10 * DUST;
export const faintest = (kpc: number) => FAINT * Math.max(kpc * kpc, 1e-8) * Math.exp(DIM * kpc);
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

/**
 * Measured on the same draws the points come from: the share of the knots' and
 * of the skirt's light over the hand-over at NEAR_ROWS steps of the reach.
 * Slow; the result stands in SHARE and a test compares the two.
 */
export function measureShare(draws = 24): [number, number][] {
  const light = [0, 0], point = Array.from({ length: NEAR_ROWS }, () => [0, 0] as [number, number]), limits = point.map((_, i) => faintest(i / (NEAR_ROWS - 1) * REACH));
  const masses = 8, ages = 12;
  let id = 1;
  for (const c of [0, 1]) for (let a = 0; a < ages; a++) for (let m = 0; m < masses; m++) for (let k = 0; k < draws; k++, id++) {
    const age = c ? KNOT_LIFE + (YOUNG_LIFE - KNOT_LIFE) * (a + .5) / ages : 1 + (KNOT_LIFE - 1) * (a + .5) / ages;
    // Equal light in equal steps of ln mass (dN/dM ~ M^-2); a skirt group is four rows.
    const mass = GROUP_MIN * (GROUP_MAX / GROUP_MIN) ** ((m + .5) / masses) / (c ? 4 : 1), l = 1e-6 * mass * lightPerFormed(age);
    const w = (1 - youngPlace(age).region) * lightPerFormed(age);
    light[c]! += w;
    members(77, id, l, 6 + Math.log10(age), x => {
      for (let i = NEAR_ROWS - 1; i > 0; i--) if (x > limits[i]!) point[i]![c]! += w * x / l * smoothstep01(1, 2, x / limits[i]!);
      return x > limits[1]!;
    });
  }
  point[0] = point[1]!;
  return point.map(p => [p[0] / light[0]!, p[1] / light[1]!]);
}
// measureShare(400).
const SHARE: readonly (readonly [number, number])[] = [[.796,.6478], [.796,.6478], [.7956,.6457], [.7951,.6429], [.7945,.6392], [.7937,.6344], [.7926,.6283], [.7914,.6209], [.7898,.6118], [.7879,.6006], [.7856,.587], [.7828,.5706], [.7794,.5509], [.7754,.5286], [.7704,.5041], [.7644,.4769]];

/** By distance over the reach: share of the knots' and of the skirt's light the field keeps. */
export function keep(): Float32Array {
  const out = new Float32Array(4 * NEAR_ROWS).fill(1);
  SHARE.forEach((share, i) => share.forEach((v, c) => { out[4 * i + c] = 1 - inReach(i / (NEAR_ROWS - 1)) * v; }));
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

export class NearGroups {
  private readonly light: [number, number] = [0, 0];
  private readonly reach: number = 0;
  readonly keep = keep();
  private near: Group[] = [];
  private held = new Map<number, Group>();
  private centre?: [number, number, number];
  private out = new Float32Array(0);
  private view = '';
  private count = 0;
  /** Light (1e6 Lsun) of this view's stars that real ones stand in for. */
  owned = 0;
  private readonly writer = new SplatBufferWriter(1);

  constructor(private ctx?: GalaxyStructureContext) {
    const t = ctx?.gas?.tables;
    if (!ctx?.young || !ctx.youngAges || !t || ctx.params.scaffoldOnly) return;
    const rate = t.mH2 / t.depletion / 1e6, { births } = historyOf(ctx.params);
    this.light = [rate * births[0] * GROUP_LIGHT[0], rate * births[1] * GROUP_LIGHT[1]];
    this.reach = REACH / ctx.gas!.kpcPerUnit;
  }

  /** 1 / reach in scene units; 0 where no group is near. */
  get inverseReach() { return this.near.length ? 1 / this.reach : 0; }

  private select(eye: readonly number[]) {
    const { young, youngAges } = this.ctx!, thick = this.ctx!.params.thick, seed = this.ctx!.params.seed;
    const moved = this.centre ? Math.hypot(...this.centre.map((c, i) => c - eye[i]!)) : Infinity;
    if (moved < .05 * this.reach) return;
    this.centre = [eye[0]!, eye[1]!, eye[2]!];
    const far = 1.05 * this.reach, held = new Map<number, Group>();
    if (Math.abs(eye[2]!) < far) for (let i = 0, o = 0; o < young!.length; i++, o += 5) {
      const x = young![o]! - eye[0]!, y = young![o + 1]! - eye[1]!;
      if (x * x + y * y > far * far) continue;
      let g = this.held.get(i);
      if (!g) {
        // The young layer's own height (stellar-field.wgsl disc_density: sech^2 of .25).
        const u = randF32(seed, STREAM_PHOTO_KNOTS, i, 90), r = Math.hypot(young![o]!, young![o + 1]!);
        const z = evalDiscWarpZ(this.ctx!, r, Math.atan2(young![o + 1]!, young![o]!)) + .25 * Math.max(.01, thick) * Math.atanh(Math.max(-.999, Math.min(.999, 2 * u - 1)));
        const light = young![o + 3]! * this.light[0] + young![o + 4]! * this.light[1];
        g = { id: i, x: young![o]!, y: young![o + 1]!, z, sigma: young![o + 2]!, light, logAge: youngAges![i]!, stars: 0, raw: new Float64Array(8), records: new Float32Array(8 * STRIDE), t: 0, left: ONE_STAR * light, done: false, lf: clusterLuminosityFunction(light, youngAges![i]!) };
      }
      held.set(i, g);
    }
    this.held = held;
    this.near = [...held.values()];
  }

  /** Draw the group's next star. Ranks run from the brightest down. */
  private next(g: Group) {
    const seed = this.ctx!.params.seed, id = 60000 + g.id, j = g.stars;
    g.t += memberRankStep(seed, id, j);
    const raw = Math.min(g.lf.luminosity(g.t), g.left);
    if (!(raw > 1e-9)) { g.done = true; return 0; }
    g.left -= raw;
    if (j === g.raw.length) {
      const a = new Float64Array(2 * j), b = new Float32Array(2 * j * STRIDE);
      a.set(g.raw); b.set(g.records); g.raw = a; g.records = b;
    }
    const at: [number, number, number] = [0, 0, 0], w = this.writer;
    memberPlace(seed, id, j, g.sigma * 1000 * this.ctx!.gas!.kpcPerUnit, 10 ** (g.logAge - 6), at);
    w.count = 0;
    w.emit({ x: g.x + g.sigma * at[0], y: g.y + g.sigma * at[1], z: g.z + .7 * g.sigma * at[2], sx: 1e-4, sy: 1e-4, sz: 1e-4,
      qx: 0, qy: 0, qz: 0, qw: 1, lum1e6Lsun: raw, u0: g.logAge, u1: 0, tauV0: 0, microDetail: 0, dustOrNeb: 0, clsId: 1,
      component: SplatComponent.CLUMP, archetype: SplatArchetype.POINT_STAR, seedId: (Math.imul(id, 0x9e3779b1) + j) >>> 0 });
    g.records.set(w.buf.subarray(0, STRIDE), j * STRIDE);
    g.raw[j] = raw;
    g.stars++;
    return raw;
  }

  /** The points of this view, as catalogue records. */
  project(camera: CameraState): Float32Array {
    if (!this.reach) return this.out;
    const view = cameraViewKey(camera);
    if (view === this.view) return this.out.subarray(0, this.count * STRIDE);
    this.view = view;
    const eye = cameraEye(camera), rot = cameraRotationMatrix(camera), focal = cameraFocalPx(camera);
    this.select(eye);
    this.count = this.owned = 0;
    if (this.near.length && !this.out.length) this.out = new Float32Array(NEAR_CAP * STRIDE);
    const wx = (camera.width / 2 + 12) / focal, wy = (camera.height / 2 + 12) / focal;
    const kpc = this.ctx!.gas!.kpcPerUnit, real = !!this.ctx!.params.solarNeighbourhood;
    // Copied as words: packed fields need not be valid floats.
    const to = new Uint32Array(this.out.buffer);
    for (const g of this.near) {
      const x = g.x - eye[0], y = g.y - eye[1], z = g.z - eye[2], d = Math.hypot(x, y, z), size = 4 * g.sigma;
      if (d - size > this.reach) continue;
      const depth = -(rot[6]! * x + rot[7]! * y + rot[8]! * z);
      if (depth < -size) continue;
      const reachX = size * 1.5 + (Math.max(0, depth) + size) * wx, reachY = size * 1.5 + (Math.max(0, depth) + size) * wy;
      if (Math.abs(rot[0]! * x + rot[1]! * y + rot[2]! * z) > reachX || Math.abs(rot[3]! * x + rot[4]! * y + rot[5]! * z) > reachY) continue;
      let from = new Uint32Array(g.records.buffer);
      const nearest = faintest(Math.max(0, d - size) * kpc);
      for (let j = 0; this.count < NEAR_CAP; j++) {
        if (j === g.stars && (g.done || !this.next(g))) break;
        const raw = g.raw[j]!;
        if (from.buffer !== g.records.buffer) from = new Uint32Array(g.records.buffer);
        if (raw <= nearest) break;
        const o = j * STRIDE, r = g.records, sx = r[o]! - eye[0], sy = r[o + 1]! - eye[1], sz = r[o + 2]! - eye[2];
        const front = -(rot[6]! * sx + rot[7]! * sy + rot[8]! * sz);
        if (Math.abs(rot[0]! * sx + rot[1]! * sy + rot[2]! * sz) > front * wx || Math.abs(rot[3]! * sx + rot[4]! * sy + rot[5]! * sz) > front * wy) continue;
        const own = Math.sqrt(sx * sx + sy * sy + sz * sz);
        const light = raw * smoothstep01(1, 2, raw / faintest(own * kpc)) * inReach(own / this.reach);
        if (!(light > 1e-9)) continue;
        if (real && ownedByCatalogue(r[o]!, r[o + 1]!, r[o + 2]!, raw, kpc)) { this.owned += light; continue; }
        const at = this.count++ * STRIDE;
        for (let w = 0; w < STRIDE; w++) to[at + w] = from[o + w]!;
        this.out[at + Word.log_amp] = light < 1e-8 ? Math.log(light) : Math.log(Math.expm1(light));
      }
    }
    return this.out.subarray(0, this.count * STRIDE);
  }

  /** Append this view's points to the frame's stars from slot `start`. */
  upload(device: GPUDevice, buffer: GPUBuffer, start: number, weights: Float32Array, camera: CameraState): number {
    const records = this.project(camera), n = records.length / STRIDE;
    if (n) {
      weights.fill(1, start, start + n);
      device.queue.writeBuffer(buffer, start * STRIDE * 4, records.buffer as ArrayBuffer, records.byteOffset, records.byteLength);
    }
    return n;
  }
}
