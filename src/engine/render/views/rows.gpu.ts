import { ShapeMeasure, readingFormat } from './debug/measure.gpu';
import { attempt, succeeded } from '../../../core/result';
import { noteFailure } from '../../../core/workers/spawn';
import { type FlatHost, type FlatLook } from '../debug-picture/pass.gpu';
import { kinds } from '../debug-picture/draws';
import type { FlatScene } from '../debug-picture/scene';
import { NEAR_M } from '../debug-picture/view';
import { compiled, computePipeline, renderPipeline } from '../gpu/pipelines.gpu';
import type { ItemTable } from './items.dev';
import type { GroundPaint, PaintedGround } from './ground/painted.dev';
import { GRID, moved, rangeOf, readProbe, type LookValues } from './values.dev';
import { cameraFocalPx, type CameraState } from '../camera/flight/state';
import { type FlightFrames } from '../../../core/physics/frames/flight';
import { BINS, limitsNow, limiting, readCensus, type Census, type LimitsAsked, type LimitsNow } from './limits.dev';
import { flat } from '../debug-picture/code';
import censusCode from './census.wgsl?raw';
import paintCode from './paint.wgsl?raw';
import rowsCode from './rows.wgsl?raw';

const WHATS = ['distance', 'tilt', 'count', 'tiles', 'item', 'seam', 'shape', 'matter', 'surface-level', 'ground'] as const;
export interface LookPlan {
  readonly what: typeof WHATS[number];
  readonly channel?: readonly [number, number, number, number];
  readonly logarithmic?: boolean;
  readonly range?: readonly [number, number];
  readonly colours: readonly string[];
  readonly stepped?: boolean;
  items?: ItemTable;
  readonly ground?: GroundPaint;
  readonly over?: boolean;
  painted?: PaintedGround;
  from: number;
  to: number;
  strength: number;
  heard(values: LookValues, range?: readonly [number, number]): void;
}
export const TILE_PX = 16;
const CATALOGUE = kinds.length;
const CENSUS_BYTES = 4 * (2 + BINS), SLICE_BYTES = 256, PER_GROUP = 64;
// source: WebGPU, a row of a copied texture begins at a multiple of 256 bytes; 64 numbers of 4 bytes are one
const PROBE_BYTES = 256 * (GRID[1] + 1);

type Pipes = readonly GPURenderPipeline[];
interface Held { range?: readonly [number, number]; params: GPUBuffer; palette: GPUBuffer; items?: GPUBuffer; probe: GPUTexture; read: GPUBuffer; busy: boolean; asked: boolean }

const vertices = { rows: ['solidRow', 'solidRow', 'markRow', 'letterRow', 'markRow'], centres: ['solidCentre', '', 'markCentre', '', 'markCentre'] } as const;
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);

export class RowsLook implements FlatLook {
  plans: readonly LookPlan[] = [];
  limits: LimitsAsked = {};
  fadeM = 0;
  counted?: (census: Census) => void;
  pointer: readonly [number, number] = [-1, -1];
  private readonly held = new Map<LookPlan, Held>();
  private rows?: GPUTexture; private depth?: GPUTexture; private counts?: GPUTexture; private tiles?: GPUTexture;
  private sample?: GPUTexture;
  private laid?: { readonly by: PaintedGround; readonly texture: GPUTexture };
  private readonly nothing: GPUTexture;
  private groups = new WeakMap<GPUBuffer, Map<GPURenderPipeline, GPUBindGroup>>();
  private camera?: GPUBuffer;
  private readonly limitRow: GPUBuffer;
  private readonly tally: { sum: GPUBuffer; read: GPUBuffer; slices?: GPUBuffer; busy: boolean; asked: boolean };

  private constructor(private readonly device: GPUDevice, private readonly host: FlatHost, private readonly again: () => void,
    private readonly rowPipes: Pipes, private readonly countPipes: Pipes, private readonly centrePipes: readonly (GPURenderPipeline | undefined)[],
    private readonly plainPipes: Pipes, private readonly censusPipe: GPUComputePipeline, private readonly paint: GPURenderPipeline, private readonly probe: GPURenderPipeline,
    private readonly shape: ShapeMeasure) {
    this.nothing = this.texture('Look nothing', 1, 1, 'rgba16float');
    this.limitRow = device.createBuffer({ label: 'Look limits', size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.tally = { busy: false, asked: false, sum: device.createBuffer({ label: 'Look census', size: CENSUS_BYTES, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST }),
      read: device.createBuffer({ label: 'Look census readback', size: CENSUS_BYTES, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }) };
  }

  static async create(device: GPUDevice, format: GPUTextureFormat, host: FlatHost, again: () => void) {
    const module = device.createShaderModule({ label: 'Look rows', code: flat + rowsCode });
    const painter = device.createShaderModule({ label: 'Look paint', code: paintCode });
    const add: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one' };
    const topology = (i: number) => kinds[i === CATALOGUE ? 2 : i]![1];
    const through = (label: string, i: number, vertex: string, fragment: string, points: boolean, target: GPUColorTargetState, depth: boolean) => renderPipeline(device, label, {
      label, layout: 'auto', primitive: { topology: points ? 'point-list' : topology(i) },
      vertex: { module, entryPoint: vertex, constants: { nearM: NEAR_M, kind: i } },
      fragment: { module, entryPoint: fragment, targets: [target], constants: points ? { kind: i, pixelsWide: TILE_PX } : { nearM: NEAR_M, kind: i } },
      ...depth && { depthStencil: { format: 'depth32float' as const, depthWriteEnabled: true, depthCompare: 'greater-equal' as const } },
    });
    const each = [...kinds.keys(), CATALOGUE], sum = { format: 'rgba16float' as const, blend: { color: add, alpha: add } };
    const screen = (label: string, entryPoint: string, target: GPUColorTargetState) => renderPipeline(device, label, {
      label, layout: 'auto', primitive: { topology: 'triangle-list' }, vertex: { module: painter, entryPoint: 'cover' }, fragment: { module: painter, entryPoint, targets: [target] },
    });
    const blend: GPUBlendState = { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
    const adder = device.createShaderModule({ label: 'Look census', code: flat + rowsCode + censusCode });
    const made = await compiled([
      compiled(each.map(i => through('Look rows ' + i, i, vertices.rows[i]!, 'rowPixel', false, { format: 'rg32uint' }, true))),
      compiled(each.map(i => through('Look counts ' + i, i, vertices.rows[i]!, 'countPixel', false, sum, false))),
      compiled(each.map(i => vertices.centres[i] ? through('Look centres ' + i, i, vertices.centres[i]!, 'centrePixel', true, sum, false) : Promise.resolve(succeeded(undefined)))),
      compiled(each.map(i => through('Look plain ' + i, i, vertices.rows[i]!, 'plainPixel', false, { format, blend }, true))),
      computePipeline(device, 'Look census', { label: 'Look census', layout: 'auto', compute: { module: adder, entryPoint: 'countMarks', constants: { nearM: NEAR_M } } }),
      screen('Look paint', 'paint', { format, blend }), screen('Look probe', 'probe', { format: 'r32float' }), ShapeMeasure.open(device),
    ]);
    if (!made.ok) return made;
    return succeeded(new RowsLook(device, host, again, ...made.value));
  }

  get bytes() {
    let bytes = this.shape.bytes;
    for (const { items, palette } of this.held.values()) bytes += 80 + palette.size + (items?.size ?? 0) + 2 * PROBE_BYTES;
    for (const [texture, each] of [[this.rows, 8], [this.depth, 4], [this.counts, 8], [this.tiles, 8], [this.sample, 16]] as const) if (texture) bytes += texture.width * texture.height * each;
    return bytes;
  }

  show(plans: readonly LookPlan[]) {
    for (const [plan, held] of this.held) if (!plans.includes(plan)) { this.drop(held); this.held.delete(plan); }
    this.plans = plans;
    this.host.redraw();
  }

  private texture(label: string, width: number, height: number, format: GPUTextureFormat, usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING) {
    return this.device.createTexture({ label, size: [Math.max(1, width), Math.max(1, height)], format, usage });
  }
  private fitted(old: GPUTexture | undefined, label: string, width: number, height: number, format: GPUTextureFormat) {
    if (old?.width === width && old.height === height) return old;
    old?.destroy();
    return this.texture(label, width, height, format);
  }
  private group(pipe: GPURenderPipeline, camera: GPUBuffer, buffer: GPUBuffer, binding: number) {
    let own = this.groups.get(buffer);
    if (!own) this.groups.set(buffer, own = new Map());
    let group = own.get(pipe);
    if (!group) own.set(pipe, group = this.device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: camera } }, { binding, resource: { buffer } }, { binding: 4, resource: { buffer: this.limitRow } }] }));
    return group;
  }

  private drawAll(pass: GPURenderPassEncoder, pipes: readonly (GPURenderPipeline | undefined)[], scene: FlatScene) {
    const { camera, buffers } = this.host.rows;
    if (!camera) return;
    if (camera !== this.camera) { this.groups = new WeakMap(); this.camera = camera; }
    const catalogue = pipes[CATALOGUE];
    for (const [i, [, , , binding]] of kinds.entries()) {
      if (i === 2 && catalogue) this.drawWeb(pass, catalogue, camera);
      const pipe = pipes[i], buffer = buffers[i], { count } = scene.groups[i]!;
      if (!pipe || !buffer || !count) continue;
      pass.setPipeline(pipe);
      pass.setBindGroup(0, this.group(pipe, camera, buffer, binding));
      if (kinds[i]![1] === 'triangle-strip') pass.draw(4, count); else pass.draw(count);
    }
  }

  private drawWeb(pass: GPURenderPassEncoder, pipe: GPURenderPipeline, camera: GPUBuffer) {
    pass.setPipeline(pipe);
    let bound: GPUBuffer | undefined;
    for (const { buffer, first, count } of this.host.rows.web.drawn()) {
      if (buffer !== bound) pass.setBindGroup(0, this.group(pipe, camera, bound = buffer, 2));
      pass.draw(4, count, 0, first);
    }
  }

  private writeLimits({ fromM, toM, halfM, offsetM, normal }: LimitsNow, width: number, height: number, focalPx: number) {
    this.device.queue.writeBuffer(this.limitRow, 0, new Float32Array([width, height, focalPx, this.limits.fade ? this.fadeM : 0, fromM, toM, halfM, offsetM, ...normal, 0]));
  }

  private census(encoder: GPUCommandEncoder, scene: FlatScene) {
    const { device, tally, censusPipe: pipe } = this, { camera, buffers, web } = this.host.rows, own = buffers[2];
    if (tally.busy || !camera) return;
    const slices = [...own && scene.marks.count ? [{ buffer: own, first: 0, count: scene.marks.count }] : [], ...web.drawn()];
    const words = new Uint32Array(Math.max(1, slices.length) * SLICE_BYTES / 4);
    slices.forEach(({ first, count }, i) => { words.set([first, count], i * SLICE_BYTES / 4); });
    if (!tally.slices || tally.slices.size < words.byteLength) {
      tally.slices?.destroy();
      tally.slices = device.createBuffer({ label: 'Look slices', size: words.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    }
    device.queue.writeBuffer(tally.slices, 0, words);
    device.queue.writeBuffer(tally.sum, 0, new Uint32Array(CENSUS_BYTES / 4));
    const pass = encoder.beginComputePass({ label: 'Look census' }), groups = new Map<GPUBuffer, GPUBindGroup>();
    pass.setPipeline(pipe);
    slices.forEach(({ buffer, count }, i) => {
      let group = groups.get(buffer);
      if (!group) groups.set(buffer, group = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: camera } }, { binding: 2, resource: { buffer } },
        { binding: 4, resource: { buffer: this.limitRow } }, { binding: 5, resource: { buffer: tally.sum } }] }));
      pass.setBindGroup(0, group);
      pass.setBindGroup(1, device.createBindGroup({ layout: pipe.getBindGroupLayout(1), entries: [{ binding: 0, resource: { buffer: tally.slices!, offset: i * SLICE_BYTES, size: 16 } }] }));
      pass.dispatchWorkgroups(Math.ceil(count / PER_GROUP));
    });
    pass.end();
    encoder.copyBufferToBuffer(tally.sum, 0, tally.read, 0, CENSUS_BYTES);
    tally.asked = true;
  }

  encode(encoder: GPUCommandEncoder, colour: GPUTextureView, scene: FlatScene, width: number, height: number, camera: CameraState, frames: FlightFrames, whole: boolean) {
    const limited = limiting(this.limits), focalPx = cameraFocalPx(camera);
    if (!this.plans.length && !limited) return;
    this.writeLimits(limitsNow(this.limits, camera, frames), width, height, focalPx);
    if (whole) this.census(encoder, scene);
    if (limited) {
      const depth = this.depth = this.fitted(this.depth, 'Look depth', width, height, 'depth32float');
      const pass = encoder.beginRenderPass({ label: 'Look plain', colorAttachments: [{ view: colour, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
        depthStencilAttachment: { view: depth.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } });
      this.drawAll(pass, this.plainPipes, scene);
      pass.end();
    }
    if (!this.plans.length) return;
    const rows = this.rows = this.fitted(this.rows, 'Look rows', width, height, 'rg32uint');
    const depth = this.depth = this.fitted(this.depth, 'Look depth', width, height, 'depth32float');
    const cleared = (texture: GPUTexture): GPURenderPassColorAttachment => ({ view: texture.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] });
    const pass = encoder.beginRenderPass({ label: 'Look rows', colorAttachments: [cleared(rows)],
      depthStencilAttachment: { view: depth.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    this.drawAll(pass, this.rowPipes, scene);
    pass.end();
    if (this.plans.some(p => p.what === 'count')) {
      this.counts = this.fitted(this.counts, 'Look counts', width, height, 'rgba16float');
      const pass = encoder.beginRenderPass({ label: 'Look counts', colorAttachments: [cleared(this.counts)] });
      this.drawAll(pass, this.countPipes, scene);
      pass.end();
    }
    if (this.plans.some(p => p.what === 'tiles')) {
      this.tiles = this.fitted(this.tiles, 'Look tiles', Math.ceil(width / TILE_PX), Math.ceil(height / TILE_PX), 'rgba16float');
      const pass = encoder.beginRenderPass({ label: 'Look tiles', colorAttachments: [cleared(this.tiles)] });
      pass.setViewport(0, 0, width / TILE_PX, height / TILE_PX, 0, 1);
      this.drawAll(pass, this.centrePipes, scene);
      pass.end();
    }
    for (const plan of this.plans) this.show1(encoder, scene, plan, colour, width, height, focalPx, whole);
  }

  private hold(plan: LookPlan): Held {
    const had = this.held.get(plan);
    if (had) return had;
    const { device } = this, palette = Float32Array.from(plan.colours.flatMap(c => [...rgb(c), 1]));
    const buffer = (label: string, size: number, usage: number) => device.createBuffer({ label, size, usage: usage | GPUBufferUsage.COPY_DST });
    const held: Held = { range: plan.range, params: buffer('Look numbers', 80, GPUBufferUsage.UNIFORM), palette: buffer('Look colours', palette.byteLength, GPUBufferUsage.STORAGE),
      probe: this.texture('Look probe', GRID[0], GRID[1] + 1, 'r32float', GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC),
      read: buffer('Look readback', PROBE_BYTES, GPUBufferUsage.MAP_READ), busy: false, asked: false };
    device.queue.writeBuffer(held.palette, 0, palette);
    this.held.set(plan, held);
    return held;
  }

  private show1(encoder: GPUCommandEncoder, scene: FlatScene, plan: LookPlan, colour: GPUTextureView, width: number, height: number, focalPx: number, whole: boolean) {
    if (plan.what === 'ground' && !this.layPainted(plan.painted, width, height)) return;
    const { device } = this, held = this.hold(plan), items = plan.items, words = items?.words ?? new Uint32Array(8);
    if (!held.items || held.items.size < words.byteLength) {
      held.items?.destroy();
      held.items = device.createBuffer({ label: 'Look items', size: words.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    }
    device.queue.writeBuffer(held.items, 0, words);
    const params = new Float32Array(20), numbers = new Uint32Array(params.buffer), [low, high] = held.range ?? [plan.logarithmic ? 1 : 0, 2];
    params.set([width, height, ...this.pointer, ...plan.channel ?? [Number(!!plan.over), 1, 1, 1], focalPx, NEAR_M, low, high]);
    numbers[12] = WHATS.indexOf(plan.what); numbers[13] = items?.count ?? 0; params[14] = TILE_PX; params[15] = plan.strength;
    numbers[16] = Number(!!plan.logarithmic); numbers[17] = plan.stepped ? plan.colours.length : 0; numbers[18] = plan.colours.length; params[19] = this.limits.fade ? this.fadeM : 0;
    const surface = plan.what === 'shape' || plan.what === 'matter';
    device.queue.writeBuffer(held.params, 0, params);
    if (surface) {
      const measured = attempt(() => {
        const sample = this.sample = this.fitted(this.sample, 'Surface readings', width, height, readingFormat);
        const pass = encoder.beginRenderPass({ label: 'Surface readings', colorAttachments: [
          { view: sample.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, -1] }],
          depthStencilAttachment: { view: this.depth!.createView(), depthReadOnly: true } });
        try {
          if (plan.what === 'shape') this.shape.draw(pass, this.host, scene.patches, held.params, plan.channel![0]);
          else {
            const matter = this.host.matter;
            if (matter?.readSurface) {
              const result = matter.readSurface(pass, held.params, matter.forPass(pass));
              if (!result.ok) noteFailure('Could not read the material of the surface', result.error);
            }
          }
        }
        finally { pass.end(); }
      }, cause => ({ kind: 'surface-reading', cause } as const));
      if (!measured.ok) { noteFailure('Could not measure the surface', measured.error.cause); return; }
    }
    const counts = (plan.what === 'ground' ? this.laid?.texture : surface ? this.sample : plan.what === 'tiles' ? this.tiles : plan.what === 'count' ? this.counts : undefined) ?? this.nothing;
    const group = (pipe: GPURenderPipeline, colours: boolean) => device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: held.params } }, { binding: 1, resource: this.rows!.createView() }, { binding: 2, resource: this.depth!.createView() },
      { binding: 3, resource: counts.createView() }, { binding: 4, resource: { buffer: held.items! } }, ...colours ? [{ binding: 5, resource: { buffer: held.palette } }] : [],
    ] });
    const x = Math.round(plan.from * width), wide = Math.round(plan.to * width) - x;
    if (wide > 0) {
      const pass = encoder.beginRenderPass({ label: 'Look paint', colorAttachments: [{ view: colour, loadOp: 'load', storeOp: 'store' }] });
      pass.setPipeline(this.paint);
      pass.setBindGroup(0, group(this.paint, true));
      pass.setScissorRect(x, 0, wide, height);
      pass.draw(3);
      pass.end();
    }
    if (!whole || held.busy) return;
    const pass = encoder.beginRenderPass({ label: 'Look probe', colorAttachments: [{ view: held.probe.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [-1, 0, 0, 0] }] });
    pass.setPipeline(this.probe);
    pass.setBindGroup(0, group(this.probe, false));
    pass.draw(3);
    pass.end();
    encoder.copyTextureToBuffer({ texture: held.probe }, { buffer: held.read, bytesPerRow: 256 }, [GRID[0], GRID[1] + 1]);
    held.asked = true;
  }

  private layPainted(painted: PaintedGround | undefined, width: number, height: number) {
    if (painted?.widthPx !== width || painted.heightPx !== height) return false;
    if (this.laid?.by === painted) return true;
    this.laid?.texture.destroy();
    const texture = this.texture('Look ground', width, height, readingFormat, GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST);
    this.device.queue.writeTexture({ texture }, painted.pixels, { bytesPerRow: 16 * width }, [width, height]);
    this.laid = { by: painted, texture };
    return true;
  }

  private readCensus() {
    const { tally } = this;
    if (!tally.asked || tally.busy) return;
    tally.asked = false;
    tally.busy = true;
    tally.read.mapAsync(GPUMapMode.READ).then(() => {
      const census = readCensus(new Uint32Array(tally.read.getMappedRange()));
      tally.read.unmap();
      tally.busy = false;
      this.counted?.(census);
    }, (why: unknown) => {
      tally.busy = false;
      if (!this.gone) noteFailure('The count of what is shown could not be read', why);
    });
  }
  private gone = false;

  submitted() {
    this.readCensus();
    for (const [plan, held] of this.held) {
      if (!held.asked || held.busy) continue;
      held.asked = false;
      held.busy = true;
      held.read.mapAsync(GPUMapMode.READ).then(() => {
        const surface = plan.what === 'shape' || plan.what === 'matter' || plan.what === 'surface-level' || plan.what === 'seam' || plan.what === 'ground';
        const values = readProbe(new Float32Array(held.read.getMappedRange()), 64, surface);
        held.read.unmap();
        held.busy = false;
        const range = plan.range ?? rangeOf(values, !!plan.logarithmic);
        if (range && !plan.stepped && moved(held.range, range)) {
          held.range = range;
          this.host.redraw();
          this.again();
        }
        const empty = surface && !values.share && values.under?.value === undefined;
        plan.heard(values, empty ? undefined : held.range);
      }, (why: unknown) => {
        held.busy = false;
        if (this.held.get(plan) === held) noteFailure('The numbers of the view could not be read', why);
      });
    }
  }

  private drop({ params, palette, items, probe, read }: Held) { for (const part of [params, palette, items, probe, read]) part?.destroy(); }
  destroy() {
    this.gone = true;
    this.shape.destroy();
    for (const buffer of [this.limitRow, this.tally.sum, this.tally.read, this.tally.slices]) buffer?.destroy();
    for (const held of this.held.values()) this.drop(held);
    this.held.clear();
    for (const texture of [this.rows, this.depth, this.counts, this.tiles, this.sample, this.laid?.texture, this.nothing]) texture?.destroy();
  }
}
