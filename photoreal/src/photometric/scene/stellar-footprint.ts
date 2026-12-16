import {
  cameraFocalPx,
  cameraFrame,
  cameraRotationMatrix,
  cameraViewKey,
  type CameraState,
} from '../../rosse-core/camera';
import { MIN_VOLUME_SIGMA, SCENE_RD } from '../physics/units';
import { stellarBudget } from '../physics/galaxy-model';
import { f16BitsToF32, type GeneratedSplatBuffers } from '../procedural';
import {
  metaArchetype,
  metaFlags,
  SplatArchetype,
  withArchetype,
  Word,
  RADIATIVE_SPLAT_3D_FLOATS as stride,
} from '../types';
import { fieldLF, stellarBins, stellarSample, unresolvedMoment } from './stellar-luminosity';
import { galaxyScale } from './units';
import { hash, StellarTree, splitCounts, SIDE } from './stellar-tree';

function smooth(t: number) {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
}
export function projectedFraction(camera: CameraState) {
  return smooth(cameraFrame(camera).shift / 12);
}

export const FIELD_CAP = 65536;

// Affine map from the principal axes of a density packet into the scene.
// Same column convention and minimum dispersion as tile-cull-count.
function axes(s: Float32Array, o: number, floor: number) {
  const q = o + Word.quat;
  const inv = 1 / Math.hypot(s[q]!, s[q + 1]!, s[q + 2]!, s[q + 3]!);
  const x = s[q]! * inv,
    y = s[q + 1]! * inv,
    z = s[q + 2]! * inv,
    w = s[q + 3]! * inv;
  const a = Math.max(floor, s[o + 4]!),
    b = Math.max(floor, s[o + 5]!),
    c = Math.max(floor, s[o + 6]!);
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

export type StellarPackets = Pick<GeneratedSplatBuffers, 'splats' | 'count'> & {
  structureCtx: Pick<GeneratedSplatBuffers['structureCtx'], 'params'>;
};
type Cone = { wx: number; wy: number; records: Float32Array };
export type StellarCones = { pose: string; cones: Cone[] };

function catalogue(data: StellarPackets, lf: ReturnType<typeof fieldLF>) {
  const s = data.splats,
    u = new Uint32Array(s.buffer, s.byteOffset, s.length);
  const roots = [];
  const pc = galaxyScale(data.structureCtx.params) * 1000;
  for (let i = 0; i < data.count; i++) {
    const o = i * stride,
      meta = u[o + Word.meta]!,
      arch = metaArchetype(meta);
    if (
      metaFlags(meta) & 7 ||
      (arch !== SplatArchetype.DIFFUSE_STELLAR && arch !== SplatArchetype.STAR_CLUSTER)
    )
      continue;
    const log = s[o + Word.log_amp]!,
      spec = u[o + Word.spec01]!;
    const lum = log > 20 ? log : Math.log1p(Math.exp(log));
    const age = f16BitsToF32(spec & 65535);
    const bins = stellarBins(lum, age, f16BitsToF32(spec >>> 16), lf);
    const seed = hash(data.structureCtx.params.seed ^ u[o + Word.seed_id]! ^ Math.imul(i, 0x9e3779b9));
    // The fluid and point paths share the first conditional draw.
    // Keep the bin counts, so changing the footprint never redraws
    // the unresolved mixture or subtracts a mean-luminosity star.
    const children = bins.map(({ n }, b) => {
      const counts = new Float64Array(8);
      splitCounts(counts, n, SIDE / 2, SIDE / 2, SIDE / 2, hash(seed + b));
      return counts;
    });
    roots.push({
      index: i,
      association: {
        seed,
        radiusPc: 4 * pc * Math.max(s[o + 4]!, s[o + 5]!, s[o + 6]!),
        strength: 0.29 + 0.49 * smooth((9.7 - age) / 2),
      },
      children,
      x: s[o]!,
      y: s[o + 1]!,
      z: s[o + 2]!,
      spec,
      bins,
      axes: axes(s, o, arch === SplatArchetype.STAR_CLUSTER ? 0.0001 : MIN_VOLUME_SIGMA),
      seed,
      meta: withArchetype(meta, SplatArchetype.POINT_STAR),
    });
  }
  return roots;
}

export class StellarField {
  private tree = new StellarTree();
  private data?: StellarPackets;
  private roots?: ReturnType<typeof catalogue>;
  private leafData = new Float32Array(0);
  private leafKey = '';
  private leafTexture?: GPUTexture;
  leafCount = 0;
  private reserved = -1;
  private pose = '';
  private cones: Cone[] = [];
  private key = '';
  private length = 0;
  private records = new Float32Array(0);
  // Remaining first moment and RMS in units of the original SSP.
  residual = 1;
  readonly fades = new Float64Array(fieldLF(0).length);
  private fullPower = 1;

  private writeLeaves(device: GPUDevice, texture: GPUTexture) {
    this.leafCount = 0;
    if (!this.roots || !this.data || !this.residual || !this.data.count) return;
    this.leafCount = this.data.count;
    const key = this.fades.join('/');
    if (this.leafTexture === texture && this.leafKey === key) return;
    this.leafKey = key;
    this.leafTexture = texture;
    const height = Math.ceil(this.leafCount / 128);
    if (this.leafData.length < height * 1024) this.leafData = new Float32Array(height * 1024);
    // Each octant has one eighth of the smooth Gaussian integral.
    // Transport only deviations, with an exact zero sum per packet.
    for (const root of this.roots) {
      const offset = root.index * 8;
      this.leafData.fill(0, offset, offset + 8);
      let variance = 0;
      for (let i = 0; i < root.bins.length; i++) {
        const n = root.bins[i]!.n,
          children = root.children[i]!;
        const gain = this.shares[i]! * (1 - this.fades[i]!);
        // Independent spatial bands add in power during the fade.
        variance += gain * (1 + this.fades[i]!) * root.bins[i]!.relativePower;
        for (let j = 0; j < 7; j++) this.leafData[offset + j]! += gain * ((8 * children[j]!) / n - 1);
      }
      // The eighth residual is minus the sum of the first seven.
      // Use the spare lane for the actual remaining LF second moment.
      this.leafData[offset + 7] = variance / this.fullPower;
    }
    device.queue.writeTexture({ texture }, this.leafData.buffer, { bytesPerRow: 4096 }, [256, height]);
  }

  private shares: number[] = [];
  upload(
    device: GPUDevice,
    texture: GPUTexture,
    buffer: GPUBuffer,
    start: number,
    weights: Float32Array,
    data: GeneratedSplatBuffers,
    camera: CameraState,
    reserved: number,
  ) {
    const key = cameraViewKey(camera) + '/' + reserved;
    if (this.data !== data || this.key !== key) {
      this.key = key;
      this.length = this.project(data, camera, reserved);
    }
    if (reserved >= 0 && projectedFraction(camera) > 0) this.writeLeaves(device, texture);
    else this.leafCount = 0;
    if (this.length) {
      weights.fill(1, start, start + this.length);
      device.queue.writeBuffer(buffer, start * stride * 4, this.records.buffer, 0, this.length * stride * 4);
    }
    return this.length;
  }

  // Prefetch only the cone in which each population starts to resolve.
  // Use exactly the synchronous traversal. A late or obsolete answer
  // cannot change which stars are drawn.
  prefetch(data: StellarPackets, camera: CameraState, reserved: number): StellarCones {
    this.project(data, camera, reserved, true);
    return { pose: this.pose, cones: this.cones };
  }

  ingest({ pose, cones }: StellarCones) {
    if (pose !== this.pose) return;
    cones.forEach((cone, b) => {
      if (!this.cones[b] || this.cones[b]!.wx < cone.wx) this.cones[b] = cone;
    });
  }

  get pointing() {
    return this.pose;
  }

  project(data: StellarPackets, camera: CameraState, reserved: number, prefetch = false) {
    if (this.data !== data || (reserved >= 0 && reserved !== this.reserved)) {
      this.reserved = reserved;
      this.roots = undefined;
      this.leafTexture = undefined;
      this.cones = [];
      this.data = data;
    }
    this.residual = 1;
    this.fades.fill(0);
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
      return 0;
    const { origin, shift, axial } = cameraFrame(camera);
    const focal = cameraFocalPx(camera),
      r = cameraRotationMatrix(camera);
    const pose = [...origin, shift, ...r, reserved].join('/');
    if (pose !== this.pose) {
      this.pose = pose;
      this.cones = [];
    }
    const pitch = axial / focal;
    const reference = (params.intrinsicLum1e6LsunR * 1e6 * Math.exp(-2)) / (2 * Math.PI * SCENE_RD ** 2);
    const lf = fieldLF(reserved);
    this.shares = lf.map((bin) => bin.share);
    this.fullPower = unresolvedMoment(reserved) / unresolvedMoment(0);
    this.roots ??= catalogue(data, lf);
    const ml = stellarBudget(params).stellarMass / (params.intrinsicLum1e6LsunR * 1e6);
    let count = 0,
      remaining = 0;
    for (let b = 0; b < lf.length; b++) {
      const { share, power: l } = lf[b]!;
      // Resolve the sparse giant tail before the much more numerous dwarfs.
      const density = reference * (b === lf.length - 1 ? ml / 0.4 : share / (100 * l));
      if (prefetch) count = 0;
      const onset = b === lf.length - 1 ? 4 : 6;
      const focus = prefetch ? onset * axial * Math.sqrt(density) : focal;
      const wx = (camera.width / 2 + 12) / focus,
        wy = (camera.height / 2 + 12) / focus;
      const spacing = 1 / (pitch * Math.sqrt(density));
      let fade = distant * smooth((spacing - onset) / (onset === 4 ? 2 : 10));
      const begin = count;
      if ((prefetch || fade) && share) {
        if (!this.records.length) this.records = new Float32Array(FIELD_CAP * stride);
        const s = this.records,
          u = new Uint32Array(s.buffer);
        // Optical changes only shrink or expand a cone. Cache the
        // widest complete list per LF bin, before applying its fade.
        const cone = this.cones[b];
        if (cone && wx <= cone.wx && wy <= cone.wy) {
          const q = cone.records,
            words = new Uint32Array(q.buffer);
          for (let i = 0; i < q.length && count < FIELD_CAP; i += stride) {
            const x = q[i]! + q[i + 8]! - origin[0],
              y = q[i + 1]! + q[i + 9]! - origin[1],
              z = q[i + 2]! + q[i + 10]! - origin[2];
            const distance = shift - x * r[6]! - y * r[7]! - z * r[8]!;
            if (
              Math.abs(x * r[0]! + y * r[1]! + z * r[2]!) > wx * distance ||
              Math.abs(x * r[3]! + y * r[4]! + z * r[5]!) > wy * distance
            )
              continue;
            const offset = count++ * stride;
            for (let j = 0; j < stride; j++) u[offset + j] = words[i + j]!;
          }
        } else {
          for (const root of this.roots) {
            const { axes: m, meta, spec, seed } = root;
            const { n, lum } = root.bins[b]!;
            const dx = root.x - origin[0],
              dy = root.y - origin[1],
              dz = root.z - origin[2];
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
                if (count >= FIELD_CAP || !visible(x, y, z, 0)) return;
                const o = count++ * stride;
                const px = root.x + m[0]! * x + m[1]! * y + m[2]! * z;
                const py = root.y + m[3]! * x + m[4]! * y + m[5]! * z;
                const pz = root.z + m[6]! * x + m[7]! * y + m[8]! * z;
                s[o] = px;
                s[o + 1] = py;
                s[o + 2] = pz;
                // Points have no orientation. Preserve the sub-f32 position
                // in the unused quaternion with a non-unit tag.
                s[o + 8] = px - s[o]!;
                s[o + 9] = py - s[o + 1]!;
                s[o + 10] = pz - s[o + 2]!;
                u[o + Word.meta] = meta;
                s[o + 4] = s[o + 5] = s[o + 6] = 0.0001;
                s[o + 11] = 2;
                const star = stellarSample(b, n, index, seed);
                s[o + Word.log_amp] = lum * star.weight;
                // Point records use the spare scale lane for the centred
                // spectral coordinate. Their PSF is wholly instrumental.
                s[o + 4] = star.hot;
                u[o + Word.spec01] = spec;
                u[o + Word.seed_id] = seed;
              },
              root.association,
            );
            if (count >= FIELD_CAP) break;
          }
          if (count < FIELD_CAP) this.cones[b] = { wx, wy, records: s.slice(begin * stride, count * stride) };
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
    this.residual = remaining;

    return count;
  }
}
