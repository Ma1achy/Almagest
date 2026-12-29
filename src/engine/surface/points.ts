import { largest } from '../visible';
/**
 * Things so far that they are points of light (Kind.point). A thing never goes out on the way there: its mesh fades into a point that has the light and the
 * area of all of it, and the point stays until it covers a millionth of a pixel. Lit once a picture (points.wgsl), then spread over 4 x 4 pixels in each strip
 * (points-draw.wgsl) and joined with the rest (points-join.wgsl). Without such a thing in the picture nothing here is made.
 */
import type { CameraState } from '../../core/camera';
import type { BodyFrame } from '../body/frame';
import { retire } from '../gpu/retired';
import { KM_PER_AU } from '../../core/sunlight';
import { POINT_PX } from '../choose';
import type { Entry, Seen } from '../items';
import type { PointForm } from '../kind';
import type { V3 } from '../../core/matter-types';
import { RowLayout, type MaterialRowOf } from '../rows';
import { HEAD } from './head';
import { LooseThings } from './loose';
import type { LoosePipes, Pipes, PointPipes } from './pipes';
import type { Planes } from './planes';

/** A point's own words, after a head in the same row. The last three are written by points.wgsl. */
export const POINT = new RowLayout({ fixed: {
  half_m: 'vec3f', filled: 'f32', mat: 'material', lamp: 'vec2f', /** Radius round the middle that holds the whole thing, m. */ reach: 'f32',
  /** Share of it that the point stands for; the mesh has the rest. */ share: 'f32', /** Its mesh among the heads, from 1; 0: there is none. */ own: 'u32',
  /** Light and heat it sends to the eye, times its angle, sr: as they leave it, and through the air before the eye. */ bare: 'vec3f', hazed: 'vec3f', omega: 'f32',
} }, HEAD.words);
export const pointCode = (): string => `const POINT_WORDS = ${POINT.words}u;\n${['bare', 'hazed', 'omega'].map(n => `const POINT_${n.toUpperCase()} = ${POINT.fields.find(f => f.name === n)!.at}u;`).join(' ')}\n${POINT.wgsl('point', 'Point')}`;

export const LIGHTS: GPUTextureFormat = 'rgba16float';
/** Most points in one picture: the largest are kept. */
export const MOST_POINTS = 4096;
/** Pixels covered between which a point goes out: a sunlit one is then far below the last step of any screen. */
const OUT = [2 ** -21, 2 ** -20] as const;
const unit = (x: number) => Math.min(Math.max(x, 0), 1);

/** Share of a thing that is drawn as a point; the mesh has the rest. */
export function asPoint(s: Seen, focalPx: number): number {
  if (!s.entry.kind.point) return 0;
  const x = unit((POINT_PX.point - s.entry.reachM * focalPx / Math.max(s.originM, 1e-9)) / (POINT_PX.point - POINT_PX.mesh));
  return x * x * (3 - 2 * x);
}
const forms = new WeakMap<Entry, PointForm>();
const formOf = (e: Entry): PointForm => { let f = forms.get(e); if (!f) forms.set(e, f = e.kind.point!(e.item.data)); return f; };

/** `seen` is moved to the middle of the thing. */
export interface Far { of: Seen; seen: Seen; form: PointForm; share: number }
/** What is a point in this picture, wholly or in part. */
export function farOnes(all: Iterable<Seen>, camera: Pick<CameraState, 'width' | 'height'>, focalPx: number, most = MOST_POINTS, previous?: ReadonlySet<string>, dropped?: (n: number) => void): Far[] {
  const out: (Far & { covers: number })[] = [];
  for (const of of all) {
    let share = asPoint(of, focalPx);
    if (!share) continue;
    const form = formOf(of.entry), mid = form.at ?? [0, 0, 0], at = of.at.map((x, k) => x + mid.reduce((a, m, i) => a + m * of.axes[i]![k]!, 0)) as unknown as V3;
    const [x, y, z] = at, originM = Math.hypot(x, y, z), side = (v: number, size: number) => Math.abs(v) * focalPx / -z < size / 2 + 3;
    if (!(z < 0) || !side(x, camera.width) || !side(y, camera.height)) continue;
    const covers = Math.PI * Math.max(...form.halfM) ** 2 * (form.filled ?? 1) * (focalPx / originM) ** 2;
    share *= unit((covers - OUT[0]) / (OUT[1] - OUT[0]));
    if (share > 0) out.push({ of, seen: { ...of, at, originM }, form, share, covers });
  }
  if (out.length > most) {
    dropped?.(out.length - most);
    return largest(out.map(x => ({ x, key: x.of.entry.key, radiusPx: Math.sqrt(x.covers / Math.PI) })), most, previous).map(({ x }) => x);
  }
  return out.sort((a, b) => b.covers - a.covers || (a.of.entry.key < b.of.entry.key ? -1 : 1));
}

/** The light of a white thing that fills a pixel there, the brightest there is among them: what the strip's half floats count in. */
export function whiteOf(far: readonly { seen: { at: V3 } }[], f: BodyFrame, solidAngle: number): number {
  let white = 0;
  for (const { seen } of far) {
    let here = 0;
    f.sourceRow.forEach((row, k) => { const d = Math.hypot(...f.eyeKm[row]!.map((x, i) => x - seen.at[i]! / 1e3)); here += Math.max(...f.sources.subarray(8 * k, 8 * k + 3)) * (KM_PER_AU / d) ** 2; });
    white = Math.max(white, here);
  }
  return white * solidAngle / Math.PI || 1;
}

/** What the rest of the host has, for the bindings. */
export interface Shared { eyes: readonly GPUBuffer[]; view: GPUBuffer; bodies: readonly GPUBuffer[]; matter: GPUBuffer; air: GPUBuffer; pool: GPUBuffer; sun: { uniform: GPUBuffer; depth: GPUTexture; sampler: GPUSampler }; light: GPUTexture; through: GPUTexture; dist: GPUTexture; water: GPUTexture; planes: Planes; /** What the join writes. */ joined: GPUTexture; join: (more: GPUBindGroupEntry[], strip: number) => GPUBindGroup }

export class Points {
  declare drawn?: readonly Far[];
  count = 0;
  /** Loose things on the wind, drawn with them. */
  readonly loose: LooseThings;
  /** Something of either is in the picture. */
  get any(): boolean { return this.count > 0 || this.loose.count > 0; }
  private words = new Uint32Array(0);
  private rows: GPUBuffer | null = null;
  private light: GPUTexture | null = null; private cover: GPUTexture | null = null;
  private groups: { lit: GPUBindGroup; draw: GPUBindGroup[]; join: GPUBindGroup[] } | null = null; private groupsOf: unknown[] = [];
  constructor(private readonly device: GPUDevice) { this.loose = new LooseThings(device); }

  /** `head`: the values of a thing's head; `own`: its mesh's place among the heads, from 1, or 0. */
  write(far: readonly Far[], head: (s: Seen) => Record<string, unknown>, own: (s: Seen) => number, there: (s: Seen) => number, material: MaterialRowOf): void {
    this.drawn = far;
    this.count = far.length;
    if (!far.length) { this.words = new Uint32Array(0); return; }
    this.words = new Uint32Array(far.length * POINT.words);
    far.forEach(({ of, seen, form, share }, i) => {
      const at = i * POINT.words, zero = [0, 0, 0];
      HEAD.write({ ...head(seen), row: 0, made: 0, level: 0, item: of.entry.item.n, sort: 0, there: 1, mesh: 0, pieces: 0, joints: 0, pixel: 0 }, this.words, at, material);
      POINT.write({ half_m: form.halfM, filled: form.filled ?? 1, mat: form.material, lamp: form.lamp ?? [0, 0], reach: of.entry.reachM + Math.hypot(...form.at ?? zero), share: share * there(of), own: own(of), bare: zero, hazed: zero, omega: 0 }, this.words, at, material);
    });
  }

  upload(pipes: Pipes, s: Shared): void {
    if (!this.any) return;
    this.loose.upload();
    const d = this.device, P = s.planes;
    if (!this.rows || this.rows.size < this.words.byteLength) { retire(d, this.rows); this.rows = d.createBuffer({ label: 'points', size: Math.max(2 * this.words.byteLength, 4096), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); }
    if (this.words.length) d.queue.writeBuffer(this.rows, 0, this.words as Uint32Array<ArrayBuffer>);
    if (this.light?.width !== P.width || this.light.height !== P.rows) {
      retire(d, this.light); retire(d, this.cover);
      const of = (label: string) => d.createTexture({ label, format: LIGHTS, size: [P.width, P.rows], usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      this.light = of('points, light'); this.cover = of('points, cover');
    }
    const of = [this.loose.count > 0, this.rows, this.light, P, s.view, ...s.bodies, s.matter, s.air, s.pool, s.sun.depth, s.light, s.through, s.dist, s.water, s.joined, ...s.eyes];
    if (this.groups && of.length === this.groupsOf.length && of.every((x, i) => x === this.groupsOf[i])) return;
    this.groupsOf = of; this.loose.bind(pipes, s);
    const L = pipes.layout, buffer = (binding: number, b: GPUBuffer): GPUBindGroupEntry => ({ binding, resource: { buffer: b } }), texture = (binding: number, t: GPUTexture, v?: GPUTextureViewDescriptor): GPUBindGroupEntry => ({ binding, resource: t.createView(v) });
    this.groups = {
      lit: d.createBindGroup({ layout: L.points, entries: [buffer(0, s.view), ...s.bodies.map((b, i) => buffer(1 + i, b)), buffer(5, this.rows), buffer(6, s.matter), buffer(13, s.sun.uniform), texture(14, s.sun.depth, { dimension: '2d-array' }), buffer(15, s.air), { binding: 16, resource: s.sun.sampler }] }),
      draw: P.strips.map((_, i) => d.createBindGroup({ layout: L.spots, entries: [buffer(0, s.eyes[i]!), buffer(1, this.rows!), texture(2, s.through), texture(3, s.dist), texture(4, P.what), texture(5, P.depth)] })),
      join: P.strips.map((_, i) => s.join([buffer(10, s.pool), texture(11, this.light!), texture(12, this.cover!)], i)),
    };
  }

  encodeLit(enc: GPUCommandEncoder, p: PointPipes, l: LoosePipes | null): void {
    if (l) this.loose.make(enc, l);
    if (!this.count) return;
    const pass = enc.beginComputePass({ label: 'points lit' });
    pass.setPipeline(p.lit); pass.setBindGroup(0, this.groups!.lit); pass.dispatchWorkgroups(this.count);
    pass.end();
  }
  /** After what stands in the strip is seen. */
  encodeStrip(enc: GPUCommandEncoder, p: PointPipes, l: LoosePipes | null, strip: number, width: number, rows: number): void {
    const pass = enc.beginRenderPass({ label: 'points seen', colorAttachments: [this.light!, this.cover!].map(t => ({ view: t.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })) });
    pass.setViewport(0, 0, width, rows, 0, 1); pass.setScissorRect(0, 0, width, rows);
    if (this.count) { pass.setPipeline(p.draw); pass.setBindGroup(0, this.groups!.draw[strip]!); pass.draw(4, this.count); }
    if (l) this.loose.strokes(pass, l, strip);
    pass.end();
  }
  joinGroup(strip: number): GPUBindGroup { return this.groups!.join[strip]!; }
  forget(): void { this.groups = null; }
  destroy(): void { this.loose.destroy(); for (const x of [this.rows, this.light, this.cover]) x?.destroy(); }
}
