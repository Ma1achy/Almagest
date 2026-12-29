import { sourceSeedIndex } from '../subsystems/points';
import { StellarUpload } from './stellar-upload';
import {
  cameraFocalPx,
  cameraFrame,
  cameraRotationMatrix,
  cameraViewKey,
  type CameraState,
} from '../../../core/camera';
import { MIN_VOLUME_SIGMA, SCENE_RD } from '../../../core/dynamics-units';
import { stellarBudget } from '../physics/galaxy-model';
import { f16BitsToF32, type GeneratedGalaxy } from '../procedural';
import {
  metaArchetype,
  metaFlags,
  VolumeKind,
  SourceArchetype,
  withArchetype,
  Word,
  SOURCE_FLOATS as stride,
} from '../types';
import { fieldLF, stellarBins, stellarSample } from './stellar-luminosity';
import { galaxyScale } from './units';
import { hash, StellarTree } from './stellar-tree';

function smooth(t: number) {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
}
export function projectedFraction(camera: CameraState) {
  // Aimed or not, the same stars: an aim only moves the numeric origin.
  return smooth(cameraFrame({ ...camera, aim: undefined }).shift / 12);
}

export const FIELD_CAP = 65536;
// A moving camera reuses one wider list per LF bin while its frustum stays
// inside: the half-widths widened by this share.
/** What a single star keeps in the words that a point has no use for: its place in colour, what single precision left out of its position, and a mark (2) that it does. */
const PointWord = { hot: Word.scale, rest: Word.quat, tag: Word.quat + 3 } as const;
const REUSE_MARGIN = 0.15;
const SUPERSET_CAP = 2 * FIELD_CAP;

// Affine map from the principal axes of a density packet into the scene.
// Same column convention and minimum dispersion as tile-cull-count.
function axes(s: Float32Array, o: number, floor: number) {
  const q = o + Word.quat;
  const inv = 1 / Math.hypot(s[q]!, s[q + 1]!, s[q + 2]!, s[q + 3]!);
  const x = s[q]! * inv,
    y = s[q + 1]! * inv,
    z = s[q + 2]! * inv,
    w = s[q + 3]! * inv;
  const a = Math.max(floor, s[o + Word.scale]!),
    b = Math.max(floor, s[o + Word.scale + 1]!),
    c = Math.max(floor, s[o + Word.scale + 2]!);
  return [
    (1 - 2 * (y * y + z * z)) * a,
    2 * (x * y - z * w) * b,
    2 * (x * z + y * w) * c,
    2 * (x * y + z * w) * a,
    (1 - 2 * (x * x + z * z)) * b,
    2 * (y * z - x * w) * c,
    2 * (x * z - y * w) * a,
    2 * (y * z + x * w) * b,
    (1 - 2 * (x * x + y * y)) * c,
  ];
}

export type StellarPackets = Pick<GeneratedGalaxy, 'sources' | 'count' | 'seedOffsets'> & {
  structureCtx: Pick<GeneratedGalaxy['structureCtx'], 'params'>;
};
// A cone's view frustum: the pivot, the apex distance in front of it along
// the third camera row, and the rotation (cameraFrame, cameraRotationMatrix).
type Frame = { origin: readonly number[]; shift: number; r: ArrayLike<number> };
type Cone = { wx: number; wy: number; records: Float32Array; frame: Frame; blocks?: Float64Array };
/** Lists built off thread. `full` marks one too crowded to finish: evidence, not a list. */
export type StellarCones = { reserved: number; cones: (Cone & { bin: number; full?: boolean })[] };
/** One LF bin's list to rebuild ahead of the view. */
export type StellarRefill = { bin: number; wx: number; wy: number; frame: Frame };

// Bounding spheres of each run of BLOCK records. A list keeps catalogue
// order, which follows the density tree, so runs are compact.
const BLOCK = 64;
function blocksOf(cone: Pick<Cone, 'records' | 'blocks'>): Float64Array {
  if (cone.blocks) return cone.blocks;
  const q = cone.records, n = q.length / stride;
  const out = new Float64Array(4 * Math.ceil(n / BLOCK));
  for (let k = 0, o = 0; k < n; k += BLOCK, o += 4) {
    const end = Math.min(n, k + BLOCK) * stride;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = k * stride; i < end; i += stride) {
      const x = q[i]! + q[i + 8]!, y = q[i + 1]! + q[i + 9]!, z = q[i + 2]! + q[i + 10]!;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    out[o] = (x0 + x1) / 2; out[o + 1] = (y0 + y1) / 2; out[o + 2] = (z0 + z1) / 2;
    out[o + 3] = Math.sqrt(dx * dx + dy * dy + dz * dz) / 2;
  }
  return cone.blocks = out;
}

type Listed = Pick<Cone, 'records' | 'blocks'>;
/** Whether a bounding sphere is outside a frustum (-1), inside it (1) or neither (0). */
function placer({ origin, shift, r }: Frame, wx: number, wy: number) {
  const [ox, oy, oz] = origin as [number, number, number];
  const [r0, r1, r2, r3, r4, r5, r6, r7, r8] = r as unknown as
    [number, number, number, number, number, number, number, number, number];
  // Each edge plane's distance function changes by at most these
  // factors per unit length: whole blocks are in, out, or undecided.
  const sx = Math.sqrt(1 + wx * wx) * (1 + 1e-9), sy = Math.sqrt(1 + wy * wy) * (1 + 1e-9);
  return (m: Float64Array, o: number) => {
    const x = m[o]! - ox, y = m[o + 1]! - oy, z = m[o + 2]! - oz, radius = m[o + 3]!;
    const distance = shift - x * r6 - y * r7 - z * r8;
    const slack = 1e-12 * (Math.abs(shift) + Math.abs(x) + Math.abs(y) + Math.abs(z));
    const ix = wx * distance - Math.abs(x * r0 + y * r1 + z * r2);
    const iy = wy * distance - Math.abs(x * r3 + y * r4 + z * r5);
    const ax = radius * sx + slack, ay = radius * sy + slack;
    return ix < -ax || iy < -ay ? -1 : ix > ax && iy > ay ? 1 : 0;
  };
}
// A list too long to draw is dropped whole. Prove that from any
// stars known to be in view, before copying or generating one.
function crowds(list: Listed | undefined, place: ReturnType<typeof placer>, room: number) {
  if (!list) return false;
  const m = blocksOf(list), n = list.records.length / stride;
  if (n < room) return false;
  let sure = 0;
  for (let k = 0, o = 0; k < n && sure < room; k += BLOCK, o += 4)
    if (place(m, o) > 0) sure += Math.min(BLOCK, n - k);
  return sure >= room;
}

function catalogue(data: StellarPackets, lf: ReturnType<typeof fieldLF>) {
  const s = data.sources,
    u = new Uint32Array(s.buffer, s.byteOffset, s.length);
  const roots = [];
  const pc = galaxyScale(data.structureCtx.params) * 1000;
  for (let i = 0; i < data.count; i++) {
    const o = i * stride,
      meta = u[o + Word.meta]!,
      arch = metaArchetype(meta);
    if (
      metaFlags(meta) & 7 ||
      arch !== VolumeKind.STELLAR
    )
      continue;
    const log = s[o + Word.log_amp]!,
      spec = u[o + Word.spec01]!;
    const lum = log > 20 ? log : Math.log1p(Math.exp(log));
    const age = f16BitsToF32(spec & 65535);
    const bins = stellarBins(lum, age, f16BitsToF32(spec >>> 16), lf);
    const id = u[o + Word.seed_id]!;
    const seed = hash(data.structureCtx.params.seed ^ id ^ Math.imul(sourceSeedIndex(i, data.seedOffsets), 0x9e3779b9));
    roots.push({
      association: {
        seed,
        radiusPc: 4 * pc * Math.max(s[o + Word.scale]!, s[o + Word.scale + 1]!, s[o + Word.scale + 2]!),
        strength: 0.29 + 0.49 * smooth((9.7 - age) / 2),
      },
      x: s[o + Word.pos]!,
      y: s[o + Word.pos + 1]!,
      z: s[o + Word.pos + 2]!,
      spec,
      bins,
      axes: axes(s, o, MIN_VOLUME_SIGMA),
      seed,
      meta: withArchetype(meta, SourceArchetype.POINT_STAR),
    });
  }
  return roots;
}

/**
 * Whether every star a frustum can see is in the cone's list: the frustum
 * {|r0·(p-E)| <= wx·d, |r1·(p-E)| <= wy·d, d = -r2·(p-E)}, apex E =
 * origin + shift·r2, cut to the depths of `box` (the catalogue's extent),
 * is a convex hull of eight points; all must lie in the cone's frustum.
 */
function covers(cone: Cone, origin: readonly number[], shift: number, r: ArrayLike<number>, wx: number, wy: number,
  box: readonly number[]) {
  const { origin: o, shift: sc, r: c } = cone.frame;
  const ex = origin[0]! + shift * r[6]!, ey = origin[1]! + shift * r[7]!, ez = origin[2]! + shift * r[8]!;
  let near = Infinity, far = -Infinity;
  for (let i = 0; i < 8; i++) {
    const d = r[6]! * (ex - box[i & 1 ? 3 : 0]!) + r[7]! * (ey - box[i & 2 ? 4 : 1]!) + r[8]! * (ez - box[i & 4 ? 5 : 2]!);
    near = Math.min(near, d);
    far = Math.max(far, d);
  }
  if (far <= 0) return true;
  near = Math.max(near, 0);
  for (const t of [near, far]) for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const ax = sx * wx * t, ay = sy * wy * t;
    const x = ex + ax * r[0]! + ay * r[3]! - t * r[6]! - o[0]!,
      y = ey + ax * r[1]! + ay * r[4]! - t * r[7]! - o[1]!,
      z = ez + ax * r[2]! + ay * r[5]! - t * r[8]! - o[2]!;
    const d = sc - (c[6]! * x + c[7]! * y + c[8]! * z);
    if (d < 0 || Math.abs(c[0]! * x + c[1]! * y + c[2]! * z) > cone.wx * d ||
      Math.abs(c[3]! * x + c[4]! * y + c[5]! * z) > cone.wy * d) return false;
  }
  return true;
}

/** World box around every star a catalogue can place (each root spans +/-4 dispersions). */
function extent(roots: ReturnType<typeof catalogue>) {
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const { x, y, z, axes: m } of roots) {
    [x, y, z].forEach((p, i) => {
      const reach = 4 * (Math.abs(m[3 * i]!) + Math.abs(m[3 * i + 1]!) + Math.abs(m[3 * i + 2]!));
      box[i] = Math.min(box[i]!, p - reach);
      box[i + 3] = Math.max(box[i + 3]!, p + reach);
    });
  }
  return box;
}

/** Each LF bin's frustum and how far it has resolved, or nothing where no field star is drawn. */
function populations(data: StellarPackets, camera: CameraState, reserved: number, prefetch = false) {
  const distant = projectedFraction(camera);
  const params = data.structureCtx.params;
  if (
    !distant ||
    !(reserved >= 0 && reserved < 1) ||
    params.enableCameraStars === false ||
    params.scaffoldOnly ||
    params.nStellar < 1000 ||
    !(params.intrinsicLum1e6LsunR > 0)
  )
    return undefined;
  const { origin, shift, axial } = cameraFrame(camera);
  const focal = cameraFocalPx(camera);
  const frame: Frame = { origin: [...origin], shift, r: Array.from(cameraRotationMatrix(camera)) };
  const pitch = axial / focal;
  const reference = (params.intrinsicLum1e6LsunR * 1e6 * Math.exp(-2)) / (2 * Math.PI * SCENE_RD ** 2);
  const lf = fieldLF(reserved);
  const ml = stellarBudget(params).stellarMass / (params.intrinsicLum1e6LsunR * 1e6);
  return { frame, bins: lf.map(({ share, power: l }, b) => {
    // Resolve the sparse giant tail before the much more numerous dwarfs.
    const density = reference * (b === lf.length - 1 ? ml / 0.4 : share / (100 * l));
    const onset = b === lf.length - 1 ? 4 : 6;
    const focus = prefetch ? onset * axial * Math.sqrt(density) : focal;
    const spacing = 1 / (pitch * Math.sqrt(density));
    return { share, wx: (camera.width / 2 + 12) / focus, wy: (camera.height / 2 + 12) / focus,
      fade: distant * smooth((spacing - onset) / (onset === 4 ? 2 : 10)) };
  }) };
}

export class StellarField {
  private tree = new StellarTree();
  private data?: StellarPackets;
  private roots?: ReturnType<typeof catalogue>;
  private reserved = -1;
  private pose = '';
  private cones: Cone[] = [];
  // Built off thread for where the view is heading.
  private next: (Cone | undefined)[] = [];
  private key = '';
  length = 0;
  private readonly uploaded = new StellarUpload();
  get version() { return this.uploaded.version; }
  private records = new Float32Array(0);
  private superset = new Float32Array(0);
  // Frames left before an LF bin too crowded for a wider list tries again.
  private crowded = new Int32Array(fieldLF(0).length);
  // Part of such a bin: enough of it in view proves the rest cannot be drawn.
  private crowd: (Listed[] | undefined)[] = [];
  // Remaining first moment and RMS in units of the original SSP.
  residual = 1;
  readonly fades = new Float64Array(fieldLF(0).length);
  /** The stars of the last upload, a record each. */
  get list(): Float32Array { return this.records; }
  invalidateUpload(): void { this.uploaded.invalidate(); }
  upload(
    device: GPUDevice,
    buffer: GPUBuffer,
    start: number,
    weights: Float32Array,
    data: GeneratedGalaxy,
    camera: CameraState,
    reserved: number, fieldCount = 0,
  ) {
    const key = cameraViewKey(camera) + '/' + reserved;
    const projected = this.data !== data || this.key !== key;
    if (projected) {
      this.length = this.project(data, camera, reserved);
      this.key = key;
    }
    weights.fill(1, start, start + this.length);
    this.uploaded.write(device.queue, buffer, start - fieldCount, this.records, this.length, projected);
    return this.length;
  }

  // Prefetch only the cone in which each population starts to resolve.
  // Use exactly the synchronous traversal. A late or obsolete answer
  // cannot change which stars are drawn.
  prefetch(data: StellarPackets, camera: CameraState, reserved: number): StellarCones {
    this.adopt(data, reserved);
    // Lists already sent have left this thread.
    this.cones = [];
    this.project(data, camera, reserved, true);
    return { reserved, cones: this.cones.flatMap((cone, bin) => cone ? [{ ...cone, bin }] : []) };
  }

  /** Build the wider lists a moving view asked for. */
  refill(data: StellarPackets, wants: readonly StellarRefill[], reserved: number): StellarCones {
    this.adopt(data, reserved);
    const lf = fieldLF(reserved);
    if (wants.length && !this.superset.length) this.superset = new Float32Array(SUPERSET_CAP * stride);
    return { reserved, cones: wants.map(({ bin, wx, wy, frame }) => {
      const n = this.generate(data, lf, bin, frame.origin, frame.shift, frame.r, wx, wy, this.superset, 0, SUPERSET_CAP);
      const cone = { bin, wx, wy, frame, records: this.superset.slice(0, n * stride), full: n === SUPERSET_CAP };
      blocksOf(cone);
      return cone;
    }) };
  }

  // Each list carries its own frustum, so a late one is still a true one.
  ingest({ reserved, cones }: StellarCones) {
    if (reserved !== this.reserved) return;
    for (const { bin, full, ...cone } of cones) {
      if (full) this.crowd[bin] = [...this.crowd[bin]?.slice(-1) ?? [], cone];
      else this.next[bin] = cone;
    }
  }

  /** The lists a view at `camera` would have to build. */
  wants(camera: CameraState): StellarRefill[] {
    const { data, reserved } = this;
    if (!data) return [];
    const view = populations(data, camera, reserved);
    if (!view) return [];
    const { frame, bins } = view, out: StellarRefill[] = [];
    bins.forEach(({ wx, wy, fade, share }, bin) => {
      if (!fade || !share) return;
      const place = placer(frame, wx, wy), cone = this.cones[bin], next = this.next[bin];
      const held = (c?: Cone) => c && covers(c, frame.origin, frame.shift, frame.r, wx, wy, this.box());
      if (held(cone) || held(next) || crowds(cone, place, FIELD_CAP) || crowds(next, place, FIELD_CAP) ||
        this.crowd[bin]?.some(c => crowds(c, place, FIELD_CAP))) return;
      out.push({ bin, wx: wx * (1 + REUSE_MARGIN), wy: wy * (1 + REUSE_MARGIN), frame });
    });
    return out;
  }

  /** Append the stars of LF bin `b` inside a frustum to `s` from index `count`, up to `cap`, in catalogue order. */
  private generate(data: StellarPackets, lf: ReturnType<typeof fieldLF>, b: number, origin: readonly number[], shift: number,
    r: ArrayLike<number>, wx: number, wy: number, s: Float32Array, count: number, cap: number) {
    const u = new Uint32Array(s.buffer, s.byteOffset, s.length);
    this.roots ??= catalogue(data, lf);
    for (const root of this.roots) {
      const { axes: m, meta, spec, seed } = root;
      const { n, lum } = root.bins[b]!;
      const dx = root.x - origin[0]!,
        dy = root.y - origin[1]!,
        dz = root.z - origin[2]!;
      const vx = r[0]! * dx + r[1]! * dy + r[2]! * dz,
        vy = r[3]! * dx + r[4]! * dy + r[5]! * dz;
      const depth = shift - r[6]! * dx - r[7]! * dy - r[8]! * dz;
      const project = (i: number, j: number) =>
        r[i]! * m[j]! + r[i + 1]! * m[j + 3]! + r[i + 2]! * m[j + 6]!;
      const a = project(0, 0),
        b1 = project(0, 1),
        c = project(0, 2);
      const d = project(3, 0),
        e = project(3, 1),
        f = project(3, 2);
      const g = project(6, 0),
        h = project(6, 1),
        k = project(6, 2);
      const tz = Math.abs(g) + Math.abs(h) + Math.abs(k);
      const tx = Math.abs(a) + Math.abs(b1) + Math.abs(c) + tz * wx;
      const ty = Math.abs(d) + Math.abs(e) + Math.abs(f) + tz * wy;
      if (Math.abs(vx) > depth * wx + 4 * tx || Math.abs(vy) > depth * wy + 4 * ty) continue;
      // The projected box is a zonotope. Test its three remaining
      // separating axes (perpendicular to each projected edge).
      const ux = b1 * f - e * c,
        uy = c * d - f * a,
        uz = a * e - d * b1;
      const ra = Math.abs(uy) + Math.abs(uz),
        rb = Math.abs(ux) + Math.abs(uz),
        rc = Math.abs(ux) + Math.abs(uy);
      const wa = Math.abs(a) * wy + Math.abs(d) * wx,
        wb = Math.abs(b1) * wy + Math.abs(e) * wx,
        wc = Math.abs(c) * wy + Math.abs(f) * wx;
      const visible = (x: number, y: number, z: number, radius: number) => {
        const distance = depth - g * x - h * y - k * z;
        const px = vx + a * x + b1 * y + c * z,
          py = vy + d * x + e * y + f * z;
        if (Math.abs(px) > distance * wx + radius * tx || Math.abs(py) > distance * wy + radius * ty)
          return false;
        const far = distance + radius * tz;
        return (
          !radius ||
          (Math.abs(a * py - d * px) <= far * wa + radius * ra &&
            Math.abs(b1 * py - e * px) <= far * wb + radius * rb &&
            Math.abs(c * py - f * px) <= far * wc + radius * rc)
        );
      };
      this.tree.visit(
        n,
        hash(seed + b),
        visible,
        (x, y, z, index) => {
          if (count >= cap || !visible(x, y, z, 0)) return;
          const o = count++ * stride;
          const px = root.x + m[0]! * x + m[1]! * y + m[2]! * z;
          const py = root.y + m[3]! * x + m[4]! * y + m[5]! * z;
          const pz = root.z + m[6]! * x + m[7]! * y + m[8]! * z;
          s[o + Word.pos] = px;
          s[o + Word.pos + 1] = py;
          s[o + Word.pos + 2] = pz;
          // Points have no orientation. Preserve the sub-f32 position
          // in the unused quaternion with a non-unit tag.
          s[o + PointWord.rest] = px - s[o + Word.pos]!;
          s[o + PointWord.rest + 1] = py - s[o + Word.pos + 1]!;
          s[o + PointWord.rest + 2] = pz - s[o + Word.pos + 2]!;
          u[o + Word.meta] = meta;
          s[o + Word.scale] = s[o + Word.scale + 1] = s[o + Word.scale + 2] = 0.0001;
          s[o + PointWord.tag] = 2;
          const star = stellarSample(b, n, index, seed);
          s[o + Word.log_amp] = lum * star.weight;
          // Point records use the spare scale lane for the centred
          // spectral coordinate. Their PSF is wholly instrumental.
          s[o + PointWord.hot] = star.hot;
          u[o + Word.spec01] = spec;
          u[o + Word.seed_id] = seed;
        },
        root.association,
      );
      if (count >= cap) break;
    }
    return count;
  }

  private extentOf?: number[];
  /** The catalogue's star extent (built with the roots). */
  private box(data = this.data!, lf = fieldLF(this.reserved)) {
    this.roots ??= catalogue(data, lf);
    return this.extentOf ??= extent(this.roots);
  }

  get pointing() {
    return this.pose;
  }

  private adopt(data: StellarPackets, reserved: number) {
    if (this.data === data && (reserved < 0 || reserved === this.reserved)) return;
    this.reserved = reserved;
    this.roots = undefined;
    this.extentOf = undefined;
    this.cones = [];
    this.next = [];
    this.crowded.fill(0);
    this.crowd = [];
    this.data = data;
  }

  project(data: StellarPackets, camera: CameraState, reserved: number, prefetch = false) {
    this.key = '';
    this.adopt(data, reserved);
    this.residual = 1;
    this.fades.fill(0);
    const view = populations(data, camera, reserved, prefetch);
    if (!view) return 0;
    const { frame, bins } = view, { origin, shift, r } = frame;
    // Cones stay valid across poses: each carries its own frustum.
    this.pose = [...origin, shift, ...Array.from(r), reserved].join('/');
    const lf = fieldLF(reserved);
    let count = 0,
      remaining = 0;
    for (let b = 0; b < bins.length; b++) {
      const { share, wx, wy } = bins[b]!;
      let { fade } = bins[b]!;
      if (prefetch) count = 0;
      const begin = count;
      if ((prefetch || fade) && share) {
        if (!this.records.length) this.records = new Float32Array(FIELD_CAP * stride);
        const s = this.records,
          u = new Uint32Array(s.buffer);
        // Filter a complete cached list by this frustum, in its order.
        const [ox, oy, oz] = origin as [number, number, number];
        const [r0, r1, r2, r3, r4, r5, r6, r7, r8] = r as unknown as
          [number, number, number, number, number, number, number, number, number];
        const place = placer(frame, wx, wy);
        const full = (list: Listed | undefined) => crowds(list, place, FIELD_CAP - count);
        const filter = (list: Cone) => {
          const q = list.records, m = blocksOf(list);
          const words = new Uint32Array(q.buffer, q.byteOffset, q.length);
          const room = FIELD_CAP * stride, last = q.length;
          let to = count * stride;
          for (let start = 0, o = 0; start < last && to < room; start += BLOCK * stride, o += 4) {
          const end = Math.min(last, start + BLOCK * stride), where = place(m, o);
          if (where < 0) continue;
          if (where > 0) {
            const stop = Math.min(end, start + room - to);
            u.set(words.subarray(start, stop), to);
            to += stop - start;
            continue;
          }
          for (let i = start; i < end && to < room; i += stride) {
            const x = q[i]! + q[i + 8]! - ox,
              y = q[i + 1]! + q[i + 9]! - oy,
              z = q[i + 2]! + q[i + 10]! - oz;
            const distance = shift - x * r6 - y * r7 - z * r8;
            const px = x * r0 + y * r1 + z * r2, lx = wx * distance;
            if (px > lx || -px > lx) continue;
            const py = x * r3 + y * r4 + z * r5, ly = wy * distance;
            if (py > ly || -py > ly) continue;
            for (let j = i, stop = i + stride; j < stop; j += 4, to += 4) {
              u[to] = words[j]!;
              u[to + 1] = words[j + 1]!;
              u[to + 2] = words[j + 2]!;
              u[to + 3] = words[j + 3]!;
            }
          }
          }
          count = to / stride;
        };
        // A cached list covers any frustum inside its own: an optical
        // change or a small camera move filters it instead of a traversal.
        let cone = this.cones[b];
        const next = this.next[b];
        if (next && !(cone && covers(cone, origin, shift, r, wx, wy, this.box(data, lf))) &&
          covers(next, origin, shift, r, wx, wy, this.box(data, lf))) {
          cone = this.cones[b] = next;
          this.next[b] = undefined;
        }
        if (!prefetch && (full(cone) || this.crowd[b]?.some(full))) count = FIELD_CAP;
        else if (cone && covers(cone, origin, shift, r, wx, wy, this.box(data, lf))) filter(cone);
        else if (prefetch || this.crowded[b]! > 0) {
          if (!prefetch) this.crowded[b]!--;
          count = this.generate(data, lf, b, origin, shift, r, wx, wy, s, count, FIELD_CAP);
          if (count < FIELD_CAP) this.cones[b] = { wx, wy, frame, records: s.slice(begin * stride, count * stride) };
          else if (!prefetch) this.crowd[b] = [{ records: s.slice(begin * stride, count * stride) }];
        } else {
          // Build one wider list for this and the next few poses.
          const gx = wx * (1 + REUSE_MARGIN),
            gy = wy * (1 + REUSE_MARGIN);
          if (!this.superset.length) this.superset = new Float32Array(SUPERSET_CAP * stride);
          const n = this.generate(data, lf, b, origin, shift, r, gx, gy, this.superset, 0, SUPERSET_CAP);
          if (n < SUPERSET_CAP) {
            cone = this.cones[b] = { wx: gx, wy: gy, frame, records: this.superset.slice(0, n * stride) };
            this.crowd[b] = undefined;
            filter(cone);
          } else {
            // Too crowded to widen: traverse this frustum for a while.
            this.crowded[b] = 30;
            this.crowd[b] = [{ records: this.superset.slice() }];
            count = this.generate(data, lf, b, origin, shift, r, wx, wy, s, count, FIELD_CAP);
            if (count < FIELD_CAP) this.cones[b] = { wx, wy, frame, records: s.slice(begin * stride, count * stride) };
          }
        }
        if (prefetch) continue;
        // A crowded population stays in the fluid as a whole. Never
        // truncate a list of sources or draw only the first N packets.
        fade *= smooth((FIELD_CAP - count) / (FIELD_CAP * 0.35));
        if (!fade) count = begin;
        for (let j = begin * stride + Word.log_amp; j < count * stride; j += stride)
          s[j] = Math.log(Math.expm1(s[j]! * fade));
      }
      this.fades[b] = fade;
      remaining += share * (1 - fade);
    }
    this.residual = Math.min(1, remaining);

    return count;
  }
}
