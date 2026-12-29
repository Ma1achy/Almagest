/**
 * The Petrova view over the finished picture: a narrow filter at 26 um on the drive line of the cells that fly between a star and its carbon world. Strands: star-life/arc.ts, made once in a worker. A frame lights their points for the
 * eye and the hour (petrova-points.wgsl), lays them down as threads (body/threads.wgsl, shared with the loops over the Sun) and develops the picture (petrova-look.wgsl). Nothing is kept from one frame to the next.
 *
 * Near the stream the strands go over into veils (star-life/veil.ts): a net for each of 66 cloths, laid anew for each picture and drawn with four samples a pixel, at half the picture's size where that is large.
 *
 * Holds while it is on: 27 MB for the nets and, at 3024 x 1890, 14 for their picture; the points twice (12.5 MB each at 2250 strands), one image at the picture's size (46 MB at 3024 x 1890), two at half of it with their coarser copies and one without (3 x 11 MB and 2 x 4).
 */
import type { Jobs } from '../../engine/jobs';
import type { BodyScene } from '../body/scene';
import type { BodyFrame } from '../body/frame';
import { ThreadRows } from '../body/thread-rows';
import starsWgsl from '../../shaders/photometric/petrova-stars.wgsl?raw';
import veilWgsl from '../../shaders/photometric/petrova-veil.wgsl?raw';
import veilDrawWgsl from '../../shaders/photometric/petrova-veil-draw.wgsl?raw';
import { CLOTH, NET, rowsFor, Waves } from '../../star-life/veil';
import { arcRows, ArcRows, CLOTHS_FROM, levelsOf, petrovaRows, PetrovaRows, VeilRows, veilRows, type PetrovaEye, type PetrovaScene } from '../../star-life/petrova';
import { POINTS, type ArcMade, type V3 } from '../../star-life/arc';
import { askOf, STAR_LIFE, turnOf } from '../../star-life/life';
import curvesWgsl from '../../shaders/photometric/body/curves.wgsl?raw';
import threadsWgsl from '../../shaders/photometric/body/threads.wgsl?raw';
import pointsWgsl from '../../shaders/photometric/petrova-points.wgsl?raw';
import lookWgsl from '../../shaders/photometric/petrova-look.wgsl?raw';
import sparksWgsl from '../../shaders/photometric/petrova-sparks.wgsl?raw';
import sparkDrawWgsl from '../../shaders/photometric/petrova-spark-draw.wgsl?raw';
import { BOXES, insideAt, SparkRows, sparkRows } from '../../star-life/spark';
import { retire } from './retired';

/** Sparks are found by one text and drawn by another: the view and the chance are the same. */
export const sparkDrawCode = `${/struct SparkView \{.*\}/.exec(sparksWgsl)![0]}\nconst TAU = 6.2831853;\n${sparksWgsl.split('\n').filter(l => /^fn sp_(hash|01)\(/.test(l)).join('\n')}\n${sparkDrawWgsl}`;
/** Sparks drawn at most. */
const SPARKS = 32768;
/** The net of the veils is laid by one text and drawn by another, which share the view. */
export const veilDrawCode = `${/struct VeilView \{[\s\S]*?\n\}/.exec(veilWgsl)![0]}\n${veilDrawWgsl}`;
export const petrovaThreads = `${curvesWgsl}\n${threadsWgsl}`;
/** Least half width of a strand, pixels, as the study laid them. */
const BLUR = .72;
const U = 0x48, S = 0x88;
type Made = ArcMade & { stars: Float32Array<ArrayBuffer> };
interface Images { sparks: GPUTexture; veils: GPUTexture; samples: GPUTexture; key: string; seen: GPUTexture; light: GPUTexture; glow: GPUTexture; veil: GPUTexture; levels: number }

/** The eye in the study's axes, radii of the star; null where the scene has no star life. A scene's axes are left-handed: y turns its sign. */
export function eyeOf(scene: BodyScene, f: BodyFrame): { eye: PetrovaEye; scene: PetrovaScene; /** The picture's axes against the far stars, which do not go round. */ sky: PetrovaEye['rows']; /** The eye on those axes, radii. */ still: V3 } | null {
  const l = scene.life, i = f.order.findIndex(s => s.id === l?.star), j = f.order.findIndex(s => s.id === l?.world); if (!l || i < 0 || j < 0) return null;
  const star = f.order[i]!, world = f.order[j]!, R = star.radiusM, x = f.view([1, 0, 0]), y = f.view([0, -1, 0]), z = f.view([0, 0, 1]), row = (k: 0 | 1 | 2, sign: 1 | -1): V3 => [sign * x[k], sign * y[k], sign * z[k]], from = f.eyeKm[i]!.map(v => v * 1e3 / R), rows = [row(0, 1), row(1, -1), row(2, -1)] as const;
  // The picture's axes are right, down and back.
  const eye = [0, 1, 2].map(c => -(rows[0][c]! * from[0]! - rows[1][c]! * from[1]! - rows[2][c]! * from[2]!)) as V3, at = [0, 1, 2].map(c => (c === 1 ? -1 : 1) * (world.position[c]! - star.position[c]!) / R) as V3;
  // The strands stand as they were made; the eye goes round them backwards.
  const t = turnOf(scene), c = Math.cos(t), s = Math.sin(t), back = (v: readonly number[]): V3 => [c * v[0]! + s * v[1]!, c * v[1]! - s * v[0]!, v[2]!];
  return { still: eye, sky: rows, eye: { eye: back(eye), rows: [back(rows[0]), back(rows[1]), back(rows[2])], focal: f.focal, width: f.width, height: f.height }, scene: { cover: l.cover, kelvin: star.temperatureK, world: back(at), worldRadius: world.radiusM / R, days: l.arc.flight / 86400, ...(l.flying ? { flying: l.flying } : {}) } };
}

export class PetrovaPass {
  private readonly pipes: Record<'light_strands' | 'petrova_first' | 'petrova_half' | 'petrova_light' | 'lay_row' | 'find_sparks', GPUComputePipeline>; private readonly sheets: GPURenderPipeline; private readonly veil: GPUBuffer; private readonly none: GPUTexture; private readonly dots: GPURenderPipeline; private readonly near: GPUBuffer; private readonly found: GPUBuffer; private readonly ask: GPUBuffer; private before: bigint | null = null; private readonly lay: GPURenderPipeline; private readonly far: GPURenderPipeline; private readonly sky: GPUBuffer; private readonly look: GPUShaderModule; private readonly tones = new Map<GPUTextureFormat, GPURenderPipeline>();
  private readonly arc: GPUBuffer; private readonly threads: GPUBuffer; private readonly view: GPUBuffer; private readonly bins: GPUBuffer; private readonly even: GPUSampler;
  private made?: { key: string; shine: Float32Array; count: number; given: GPUBuffer; strands: GPUBuffer; lit: GPUBuffer; stars: GPUBuffer; paths: GPUBuffer; cloth: GPUBuffer; rowsAt: GPUBuffer; net: GPUBuffer; middle: Float32Array; waves: Waves; way: number }; private images?: Images; private wanted = '';
  /** The strands are still being made, and another frame is wanted when they are there. */ pending = false;

  constructor(private readonly device: GPUDevice) {
    const module = (label: string, code: string) => device.createShaderModule({ label, code }), points = module('petrova points', pointsWgsl), threads = module('petrova strands', petrovaThreads); this.look = module('petrova look', lookWgsl);
    const pipe = (m: GPUShaderModule, entryPoint: string) => device.createComputePipeline({ label: `petrova ${entryPoint}`, layout: 'auto', compute: { module: m, entryPoint } });
    this.pipes = { light_strands: pipe(points, 'light_strands'), petrova_first: pipe(this.look, 'petrova_first'), petrova_half: pipe(this.look, 'petrova_half'), petrova_light: pipe(this.look, 'petrova_light'), lay_row: pipe(module('petrova veils', veilWgsl), 'lay_row'), find_sparks: pipe(module('petrova sparks', sparksWgsl), 'find_sparks') };
    const add: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one', operation: 'add' };
    this.lay = device.createRenderPipeline({ label: 'petrova strands', layout: 'auto', primitive: { topology: 'triangle-strip' }, vertex: { module: threads, entryPoint: 'thread_corner' }, fragment: { module: threads, entryPoint: 'thread_pixel', targets: [{ format: 'rgba16float', blend: { color: add, alpha: add } }] } });
    const stars = module('petrova stars', starsWgsl); this.far = device.createRenderPipeline({ label: 'petrova stars', layout: 'auto', primitive: { topology: 'triangle-strip' }, vertex: { module: stars, entryPoint: 'star_corner' }, fragment: { module: stars, entryPoint: 'star_pixel', targets: [{ format: 'rgba16float', blend: { color: add, alpha: add } }] } });
    const sheets = module('petrova sheets', veilDrawCode); this.sheets = device.createRenderPipeline({ label: 'petrova veils', layout: 'auto', primitive: { topology: 'triangle-strip' }, multisample: { count: 4 }, vertex: { module: sheets, entryPoint: 'veil_corner' }, fragment: { module: sheets, entryPoint: 'veil_pixel', targets: [{ format: 'r16float', blend: { color: add, alpha: add } }] } });
    const dots = module('petrova dots', sparkDrawCode); this.dots = device.createRenderPipeline({ label: 'petrova sparks', layout: 'auto', primitive: { topology: 'triangle-strip' }, vertex: { module: dots, entryPoint: 'spark_corner' }, fragment: { module: dots, entryPoint: 'spark_pixel', targets: [{ format: 'r16float', blend: { color: add, alpha: add } }] } });
    this.none = device.createTexture({ label: 'petrova without veils', size: [1, 1], format: 'r16float', usage: GPUTextureUsage.TEXTURE_BINDING });
    const buffer = (label: string, size: number, usage: number) => device.createBuffer({ label: `petrova ${label}`, size, usage });
    this.sky = buffer('sky', 64, U); this.veil = buffer('view of the veils', 16 * VeilRows.rows, U); this.near = buffer('view of the sparks', 16 * SparkRows.rows, U); this.found = buffer('sparks', 32 * SPARKS, S); this.ask = buffer('ask for sparks', 16, S | GPUBufferUsage.INDIRECT); this.arc = buffer('hour', 16 * ArcRows.rows, U); this.threads = buffer('view of the strands', 16 * ThreadRows.rows, U); this.view = buffer('view', 16 * PetrovaRows.rows, U); this.bins = buffer('meter', 4 * 513, S);
    this.even = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'nearest' });
  }
  destroy(): void { this.drop(); retire(this.device, this.sky, this.veil, this.none, this.near, this.found, this.ask, this.arc, this.threads, this.view, this.bins); const i = this.images; if (i) retire(this.device, i.seen, i.light, i.glow, i.veil, i.veils, i.samples, i.sparks); this.images = undefined; }
  private drop(): void { const m = this.made; if (m) retire(this.device, m.given, m.strands, m.lit, m.stars, m.paths, m.cloth, m.rowsAt, m.net); this.made = undefined; }

  /** Asks for the strands of this scene, and takes them when they are made. */
  update(jobs: Jobs, scene: BodyScene): void {
    const ask = askOf(scene); this.pending = false; if (!ask) return;
    const key = jobs.ask(STAR_LIFE, 'arc', ask, 90); this.wanted = key; jobs.begin(STAR_LIFE);
    for (const d of jobs.take<Made>(STAR_LIFE, 64e6)) if (d.key === key) this.take(key, d.made);
    if (this.made && this.made.key !== key) this.drop();
    this.pending = !this.made && !jobs.hopeless(key);
  }
  private take(key: string, made: Made): void {
    this.drop(); const put = (label: string, data: Float32Array<ArrayBuffer>) => { const b = this.device.createBuffer({ label: `petrova ${label}`, size: data.byteLength, usage: S }); this.device.queue.writeBuffer(b, 0, data); return b; };
    const cloths = made.cloths.length / 4 / CLOTH.rows, p = made.middle; let way = 0; for (let i = 3; i < p.length; i += 3) way += Math.hypot(p[i]! - p[i - 3]!, p[i + 1]! - p[i - 2]!, p[i + 2]! - p[i - 1]!);
    this.made = { paths: put('paths', made.paths), cloth: put('cloths', made.cloths), rowsAt: put('rows', new Float32Array(NET.rows)), net: this.device.createBuffer({ label: 'petrova net', size: 16 * cloths * NET.rows * NET.cols, usage: S }), middle: p, waves: new Waves(made.cloths), way, key, shine: made.shine, count: made.strands.length / 4, given: put('strands', made.points), strands: put('lumps', made.strands), stars: put('stars', made.stars), lit: this.device.createBuffer({ label: 'petrova lit strands', size: made.points.byteLength, usage: S }) };
  }
  private size(width: number, height: number): Images {
    const key = `${width} ${height}`; if (this.images?.key === key) return this.images;
    const old = this.images; if (old) retire(this.device, old.seen, old.light, old.glow, old.veil, old.veils, old.samples, old.sparks);
    const levels = levelsOf(width, height), half: [number, number] = [Math.ceil(width / 2), Math.ceil(height / 2)], make = (label: string, size: [number, number], usage: number, mipLevelCount = 1) => this.device.createTexture({ label: `petrova ${label}`, size, mipLevelCount, format: 'rgba16float', usage: usage | GPUTextureUsage.TEXTURE_BINDING });
    const cut = width * height > 1.5e6 ? 2 : 1, net = (label: string, sampleCount: number, usage: number) => this.device.createTexture({ label: `petrova ${label}`, size: [Math.ceil(width / cut), Math.ceil(height / cut)], sampleCount, format: 'r16float', usage: GPUTextureUsage.RENDER_ATTACHMENT | usage });
    return this.images = { key, levels, veils: net('veils', 1, GPUTextureUsage.TEXTURE_BINDING), samples: net('samples of the veils', 4, 0), sparks: this.device.createTexture({ label: 'petrova sparks', size: [width, height], format: 'r16float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }), seen: make('line', [width, height], GPUTextureUsage.RENDER_ATTACHMENT), light: make('light', half, GPUTextureUsage.STORAGE_BINDING, levels), glow: make('glow', half, GPUTextureUsage.STORAGE_BINDING, levels), veil: make('glare', half, GPUTextureUsage.STORAGE_BINDING) };
  }

  encode(enc: GPUCommandEncoder, target: GPUTextureView, format: GPUTextureFormat, scene: BodyScene, frame: BodyFrame, between?: () => void): void {
    const m = this.made, at = eyeOf(scene, frame); if (!m || m.key !== this.wanted || !at) return;
    const { eye, scene: s, sky, still } = at, d = this.device, q = d.queue, i = this.size(eye.width, eye.height), [r, u, a] = eye.rows, half = [i.light.width, i.light.height] as const, life = scene.life!, rows = life.veils ? rowsFor(m.middle, eye.eye) : null, near = rows ? 1 - Math.min(1, Math.max(0, (rows.near - CLOTHS_FROM[0]) / (CLOTHS_FROM[1] - CLOTHS_FROM[0]))) : 0;
    const inside = rows ? near * insideAt(rows.near, rows.f) : 0, step = this.before === null ? 0 : Number(scene.time - this.before) / 2 ** 32; this.before = scene.time;
    const arc = arcRows(eye, s, m, scene.time, life.from, near);
    q.writeBuffer(this.arc, 0, arc); q.writeBuffer(this.view, 0, petrovaRows(eye, s, near, inside));
    q.writeBuffer(this.threads, 0, ThreadRows.write({ right: { x: r[0], y: r[1], z: r[2], focal: eye.focal }, up: { x: u[0], y: u[1], z: u[2], points: POINTS }, ahead: { x: a[0], y: a[1], z: a[2], hot: 0 }, eye: { x: eye.eye[0], y: eye.eye[1], z: eye.eye[2] }, size: { width: eye.width, height: eye.height, blur: BLUR }, line: new Float32Array(20) }));
    q.writeBuffer(this.sky, 0, Float32Array.of(...sky[0], eye.focal, ...sky[1], 0, ...sky[2], 0, eye.width, eye.height, 0, 0));
    const bind = (pipe: GPUComputePipeline | GPURenderPipeline, e: Record<number, GPUBindingResource>) => d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: Object.entries(e).map(([b, resource]) => ({ binding: Number(b), resource })) });
    const level = (t: GPUTexture, l: number) => t.createView({ baseMipLevel: l, mipLevelCount: 1 }), work = (label: string, pipe: GPUComputePipeline, e: Record<number, GPUBindingResource>, x: number, y = 1) => { const p = enc.beginComputePass({ label }); p.setPipeline(pipe); p.setBindGroup(0, bind(pipe, e)); p.dispatchWorkgroups(x, y); p.end(); };
    const view = { buffer: this.view }, bins = { buffer: this.bins }, halves = (t: GPUTexture) => { for (let l = 1; l < i.levels; l++) work('petrova coarser', this.pipes.petrova_half, { 3: level(t, l), 4: level(t, l - 1), 5: this.even }, Math.ceil(Math.max(1, half[0] >> l) / 8), Math.ceil(Math.max(1, half[1] >> l) / 8)); };
    enc.clearBuffer(this.bins);
    const cloths = m.net.size / 16 / NET.rows / NET.cols, sheets = (near > 0 ? i.veils : this.none).createView();
    if (near > 0) {
      q.writeBuffer(this.veil, 0, veilRows(eye, arc, near, m.way, { out: life.arc.out, back: life.arc.back, days: s.days, radiusM: frame.order.find(x => x.id === life.star)!.radiusM }, cloths)); q.writeBuffer(m.rowsAt, 0, rows!.at); q.writeBuffer(m.cloth, 0, m.waves.at(scene.time - life.from));
      work('petrova net', this.pipes.lay_row, { 0: { buffer: this.veil }, 1: { buffer: m.paths }, 2: { buffer: m.cloth }, 3: { buffer: m.rowsAt }, 4: { buffer: m.net } }, Math.ceil(NET.rows / 8), cloths);
      const p = enc.beginRenderPass({ label: 'petrova veils', colorAttachments: [{ view: i.samples.createView(), resolveTarget: i.veils.createView(), loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'discard' }] });
      p.setPipeline(this.sheets); p.setBindGroup(0, bind(this.sheets, { 0: { buffer: this.veil }, 1: { buffer: m.net } })); p.draw(2 * NET.cols, cloths * (NET.rows - 1)); p.end(); between?.();
    }
    const dots = (inside > .01 ? i.sparks : this.none).createView();
    if (inside > .01) {
      const t = turnOf(scene), c = Math.cos(t), k = Math.sin(t), f = rows!.flow, R = frame.order.find(x => x.id === life.star)!.radiusM;
      q.writeBuffer(this.near, 0, sparkRows(still.map(x => x * R) as V3, sky, eye.focal, eye.width, eye.height, [c * f[0] - k * f[1], k * f[0] + c * f[1], f[2]], inside, scene.time - life.from, step)); q.writeBuffer(this.ask, 0, Uint32Array.of(4, 0, 0, 0));
      work('petrova sparks', this.pipes.find_sparks, { 0: { buffer: this.near }, 1: { buffer: this.found }, 2: { buffer: this.ask } }, Math.ceil(BOXES.many * BOXES.each / 64));
      const p = enc.beginRenderPass({ label: 'petrova dots', colorAttachments: [{ view: i.sparks.createView(), loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' }] });
      p.setPipeline(this.dots); p.setBindGroup(0, bind(this.dots, { 0: { buffer: this.near }, 1: { buffer: this.found } })); p.drawIndirect(this.ask, 0); p.end();
    }
    work('petrova points', this.pipes.light_strands, { 0: { buffer: this.arc }, 1: { buffer: m.given }, 2: { buffer: m.strands }, 3: { buffer: m.lit } }, Math.ceil(m.count * POINTS / 64));
    const p = enc.beginRenderPass({ label: 'petrova strands', colorAttachments: [{ view: i.seen.createView(), loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' }] });
    p.setPipeline(this.lay); p.setBindGroup(0, bind(this.lay, { 0: { buffer: this.threads }, 1: { buffer: m.lit } })); p.draw(4, m.count * (POINTS - 1));
    p.setPipeline(this.far); p.setBindGroup(0, bind(this.far, { 0: { buffer: this.sky }, 1: { buffer: m.stars } })); p.draw(4, m.stars.size / 16); p.end();
    between?.();
    work('petrova meter', this.pipes.petrova_first, { 0: view, 1: i.seen.createView(), 2: bins, 3: level(i.light, 0), 5: this.even, 9: sheets }, Math.ceil(half[0] / 8), Math.ceil(half[1] / 8)); halves(i.light);
    work('petrova film', this.pipes.petrova_light, { 0: view, 1: i.seen.createView(), 3: level(i.glow, 0), 4: i.light.createView(), 5: this.even, 6: i.veil.createView(), 7: bins, 9: sheets, 10: dots }, Math.ceil(half[0] / 8), Math.ceil(half[1] / 8)); halves(i.glow);
    between?.();
    let tone = this.tones.get(format); if (!tone) this.tones.set(format, tone = d.createRenderPipeline({ label: 'petrova picture', layout: 'auto', vertex: { module: this.look, entryPoint: 'petrova_full' }, fragment: { module: this.look, entryPoint: 'petrova_picture', targets: [{ format }] } }));
    const t = enc.beginRenderPass({ label: 'petrova picture', colorAttachments: [{ view: target, loadOp: 'load', storeOp: 'store' }] });
    t.setPipeline(tone); t.setBindGroup(0, bind(tone, { 0: view, 1: i.seen.createView(), 4: i.glow.createView(), 5: this.even, 7: bins, 8: i.veil.createView(), 9: sheets, 10: dots })); t.draw(3); t.end();
  }
}
