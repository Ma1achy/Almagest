import { StellarUpload } from './upload.gpu';
import { cameraViewKey, type CameraState } from '../../camera/flight/state';
import { type GeneratedSplatBuffers } from '../../../../makers/cosmos/galaxy/presets/procedural/index';
import { Word, RADIATIVE_SPLAT_3D_FLOATS as stride } from '../../../../makers/cosmos/galaxy/types';
import { fieldLF, stellarSample } from '../../../../makers/cosmos/galaxy/scene/stellar/luminosity';
import { hash, StellarTree } from '../../../../makers/cosmos/galaxy/scene/stellar/tree';
import { smooth, FIELD_CAP } from '../../../../makers/cosmos/galaxy/scene/stellar/projection';
import {
  REUSE_MARGIN,
  SUPERSET_CAP,
  type Cone,
  type StellarCones,
  type StellarRefill,
  BLOCK,
  blocksOf,
  type Listed,
  placer,
  crowds,
  catalogue,
  covers,
  extent,
  populations,
} from './cones';

const PointWord = { hot: Word.scale, rest: Word.quat, tag: Word.quat + 3 } as const;

export type StellarPackets = Pick<GeneratedSplatBuffers, 'splats' | 'count'> & {
  structureCtx: Pick<GeneratedSplatBuffers['structureCtx'], 'params'>;
};

export class StellarField {
  private tree = new StellarTree();
  private data?: StellarPackets;
  private roots?: ReturnType<typeof catalogue>;
  private reserved = -1;
  private pose = '';
  private cones: Cone[] = [];
  private next: (Cone | undefined)[] = [];
  private key = '';
  length = 0;
  private readonly uploaded = new StellarUpload();
  get version() { return this.uploaded.version; }
  private records = new Float32Array(0);
  private superset = new Float32Array(0);
  private crowded = new Int32Array(fieldLF(0).length);
  private crowd: (Listed[] | undefined)[] = [];
  residual = 1;
  readonly fades = new Float64Array(fieldLF(0).length);
  get list(): Float32Array { return this.records; }
  invalidateUpload(): void { this.uploaded.invalidate(); }
  upload(
    device: { queue: Parameters<StellarUpload['write']>[0] },
    buffer: GPUBuffer,
    start: number,
    weights: Float32Array,
    data: GeneratedSplatBuffers,
    camera: CameraState,
    reserved: number,
  ) {
    const key = cameraViewKey(camera) + '/' + reserved;
    const projected = this.data !== data || this.key !== key;
    if (projected) {
      this.length = this.project(data, camera, reserved);
      this.key = key;
    }
    weights.fill(1, start, start + this.length);
    this.uploaded.write(device.queue, buffer, start, this.records, this.length, projected);
    return this.length;
  }

  prefetch(data: StellarPackets, camera: CameraState, reserved: number): StellarCones {
    this.adopt(data, reserved);
    this.cones = [];
    this.project(data, camera, reserved, true);
    return { reserved, cones: this.cones.flatMap((cone, bin) => cone ? [{ ...cone, bin }] : []) };
  }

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

  ingest({ reserved, cones }: StellarCones) {
    if (reserved !== this.reserved) return;
    for (const { bin, full, ...cone } of cones) {
      if (full) this.crowd[bin] = [...this.crowd[bin]?.slice(-1) ?? [], cone];
      else this.next[bin] = cone;
    }
  }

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
          s[o + PointWord.rest] = px - s[o + Word.pos]!;
          s[o + PointWord.rest + 1] = py - s[o + Word.pos + 1]!;
          s[o + PointWord.rest + 2] = pz - s[o + Word.pos + 2]!;
          u[o + Word.meta] = meta;
          s[o + Word.scale] = s[o + Word.scale + 1] = s[o + Word.scale + 2] = 0.0001;
          s[o + PointWord.tag] = 2;
          const star = stellarSample(b, n, index, seed);
          s[o + Word.log_amp] = lum * star.weight;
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
        const [ox, oy, oz] = origin as [number, number, number];
        const r0 = r[0]!, r1 = r[1]!, r2 = r[2]!;
        const r3 = r[3]!, r4 = r[4]!, r5 = r[5]!;
        const r6 = r[6]!, r7 = r[7]!, r8 = r[8]!;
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
          const gx = wx * (1 + REUSE_MARGIN),
            gy = wy * (1 + REUSE_MARGIN);
          if (!this.superset.length) this.superset = new Float32Array(SUPERSET_CAP * stride);
          const n = this.generate(data, lf, b, origin, shift, r, gx, gy, this.superset, 0, SUPERSET_CAP);
          if (n < SUPERSET_CAP) {
            cone = this.cones[b] = { wx: gx, wy: gy, frame, records: this.superset.slice(0, n * stride) };
            this.crowd[b] = undefined;
            filter(cone);
          } else {
            this.crowded[b] = 30;
            this.crowd[b] = [{ records: this.superset.slice() }];
            count = this.generate(data, lf, b, origin, shift, r, wx, wy, s, count, FIELD_CAP);
            if (count < FIELD_CAP) this.cones[b] = { wx, wy, frame, records: s.slice(begin * stride, count * stride) };
          }
        }
        if (prefetch) continue;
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
