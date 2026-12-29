import { retire } from './retired';
import { logMessage } from '../../core/messages';
import { computePipeline } from './pipelines';
import { SUBMIT_BUDGET_MS } from './submit-budget';
import marchSrc from '../camera/shaders/numbers.wgsl?raw';
import toneSrc from '../camera/shaders/numbers-tone.wgsl?raw';
import { cameraEye, cameraFocalPx, cameraViewKey, type CameraState } from '../../core/camera';
import { f32ToF16Bits } from '../../makers/galaxy/types';
import { GAS_TABLE } from '../../makers/galaxy/physics/dust/gas-maps';
import { PC } from '../../core/spectrum-domain';
import { IONISED_SHARES, NM_PHASES, NUMBER_RAMPS, gasWeights, numbersKey, numbersSettings, readsGas, readsStars, starMasses, starWeights,
  type NumberRamp, type NumbersObs, type NumbersSettings } from '../camera/observe/numbers';
import { keyPicture, keyZoom } from '../camera/observe/key';
import type { DustVolume } from '../volume/dust-volume';

/** Work of one ray against one of the march, which looks fewer things up: assumed. */
const RAY_COST = 3;
const RAMP = 1024;
/** Most galaxies a scene's tables hold (engine/volume/host.ts MAX_SYSTEMS). */
const SYSTEMS = 4;
export const NM_ROWS = 2 + SYSTEMS * GAS_TABLE * NM_PHASES;

/** Rows of rays that fit a piece of work, whole workgroups. */
export const rowsAPiece = (width: number, msPerRay: number, budgetMs = SUBMIT_BUDGET_MS / 2) =>
  8 * Math.max(1, Math.floor(budgetMs / Math.max(1e-9, msPerRay * width) / 8));
/** Pixels a ray of the first, coarse picture is wide, so that it fits one piece. */
export function coarseDetail(width: number, height: number, detail: number, msPerRay: number, budgetMs = SUBMIT_BUDGET_MS / 2) {
  let d = detail;
  while (d < 32 && msPerRay * Math.ceil(width / d) * Math.ceil(height / d) > budgetMs) d++;
  return d;
}

interface Sums { texture: GPUTexture; group: GPUBindGroup | null; detail: number; key: string; rows: number }

/**
 * The views of the numbers: rays through the scene's one tree (engine/camera/shaders/numbers.wgsl over the march's own text), then a
 * colour over the frame. A new view is drawn coarsely in one piece of work and refined in pieces over the next frames; a view that
 * stands still is not marched again.
 */
export class NumbersPass {
  private march: GPUComputePipeline | null = null;
  private asked?: Promise<void>;
  private failed = false;
  private readonly bandLayout: GPUBindGroupLayout;
  private readonly weights: GPUBuffer;
  private readonly peak: GPUBuffer;
  private readonly view: GPUBuffer;
  private readonly ramp: GPUTexture;
  private readonly tone: GPUShaderModule;
  private readonly over = new Map<GPUTextureFormat, { numbers: GPURenderPipeline; legend: GPURenderPipeline }>();
  private bands = new Map<string, { buffer: GPUBuffer; group: GPUBindGroup }>();
  private coarse: Sums | null = null;
  private fine: Sums | null = null;
  private legend?: GPUTexture;
  private legendKey = '';
  private weightKey = '';
  private rampNow?: NumberRamp;
  private stars?: { of: unknown; masses: ReturnType<typeof starMasses> };
  /** The view is not in full detail yet: another frame goes on with it. */
  pending = false;

  constructor(private readonly device: GPUDevice, private readonly onReady: () => void) {
    const C = GPUShaderStage.COMPUTE;
    this.bandLayout = device.createBindGroupLayout({ label: 'numbers', entries: [
      { binding: 0, visibility: C, buffer: { type: 'uniform' } }, { binding: 1, visibility: C, buffer: { type: 'read-only-storage' } }] });
    const buffer = (label: string, size: number, usage: number) => device.createBuffer({ label, size, usage: usage | GPUBufferUsage.COPY_DST });
    this.weights = buffer('numbers weights', 16 * NM_ROWS, GPUBufferUsage.STORAGE);
    this.peak = buffer('numbers stars', 1024, GPUBufferUsage.STORAGE);
    this.view = buffer('numbers view', 128, GPUBufferUsage.UNIFORM);
    this.ramp = device.createTexture({ label: 'numbers ramp', size: [RAMP, 1], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    this.tone = device.createShaderModule({ code: toneSrc, label: 'numbers colour' });
  }

  private pipeline(dust: DustVolume): GPUComputePipeline | null {
    if (!this.march && !this.asked) {
      const { code, layouts } = dust.kernelText!, dev = this.device;
      this.asked = computePipeline(dev, 'numbers', { label: 'numbers march', layout: dev.createPipelineLayout({ bindGroupLayouts: [...layouts, this.bandLayout] }),
        compute: { module: dev.createShaderModule({ code: `${code}\n${marchSrc}`, label: 'numbers march' }), entryPoint: 'nm_march' } })
        .then(p => { this.march = p; this.onReady(); }, (e: unknown) => { this.failed = true; this.onReady(); console.error('The views of the numbers did not compile.', e); logMessage('The views of the numbers did not compile.', 'error'); });
    }
    return this.march;
  }

  private over_(format: GPUTextureFormat) {
    let set = this.over.get(format);
    if (!set) {
      const make = (entryPoint: string) => this.device.createRenderPipeline({ label: entryPoint, layout: 'auto', vertex: { module: this.tone, entryPoint: 'vs_full' },
        fragment: { module: this.tone, entryPoint, targets: [{ format, blend: { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } } }] } });
      this.over.set(format, set = { numbers: make('fs_numbers'), legend: make('fs_legend') });
    }
    return set;
  }

  private band(y0: number, rows: number, detail: number): GPUBindGroup {
    const key = `${y0},${rows},${detail}`;
    let b = this.bands.get(key);
    if (!b) {
      const buffer = this.device.createBuffer({ label: 'numbers band', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.device.queue.writeBuffer(buffer, 0, Uint32Array.of(y0, rows, detail, 0));
      this.bands.set(key, b = { buffer, group: this.device.createBindGroup({ label: 'numbers', layout: this.bandLayout, entries: [{ binding: 0, resource: { buffer } }, { binding: 1, resource: { buffer: this.weights } }] }) });
    }
    return b.group;
  }

  private sums(old: Sums | null, w: number, h: number, detail: number, dust: DustVolume, key: string): Sums {
    const size = [Math.ceil(w / detail), Math.ceil(h / detail)] as const;
    let s = old;
    if (!s || s.texture.width !== size[0] || s.texture.height !== size[1]) {
      retire(this.device, s?.texture);
      s = { texture: this.device.createTexture({ label: 'numbers sums', size: [...size], format: 'rgba32float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC }), group: null, detail, key: '', rows: 0 };
    }
    // The march's other bindings may have been made anew: a new view binds again.
    if (s.key !== key || !s.group) { s.key = key; s.rows = 0; s.group = dust.kernelGroup(this.peak, s.texture.createView()); }
    s.detail = detail;
    return s;
  }

  private rows(enc: GPUCommandEncoder, s: Sums, most: number, vt: GPUBindGroup) {
    const n = Math.min(most, s.texture.height - s.rows), p = enc.beginComputePass({ label: 'numbers march' });
    p.setPipeline(this.march!);
    p.setBindGroup(0, s.group); p.setBindGroup(1, vt); p.setBindGroup(2, this.band(s.rows, n, s.detail));
    p.dispatchWorkgroups(Math.ceil(s.texture.width / 8), Math.ceil(n / 8));
    p.end();
    s.rows += n;
  }

  /** Tables for the kernel: what dust depths and star populations stand for. */
  private fill(dust: DustVolume, s: NumbersSettings, catalogue: { sources: Float32Array; count: number }, kpcPerUnit: number, key: string) {
    if (key === this.weightKey) return;
    this.weightKey = key;
    const rows = new Float32Array(4 * NM_ROWS), layers = dust.vt?.gasLayers ?? [], each = 4 * GAS_TABLE * NM_PHASES;
    rows.set([Number(s.parts.some(c => c.of === 'density')), Number(readsStars(s.parts)), Number(readsGas(s.parts) && layers.length > 0), kpcPerUnit * 1000 * PC, ...IONISED_SHARES]);
    layers.slice(0, SYSTEMS).forEach((g, i) => rows.set(gasWeights({ profiles: g.ctx.gas!.tables.profiles, kpcPerUnit: g.ctx.gas!.tables.kpcPerUnit, ep: g.ctx.gas!.tables.ep, params: g.params, hydrogen: g.hydrogen }, s.parts), 8 + i * each));
    this.device.queue.writeBuffer(this.weights, 0, rows);
    if (readsStars(s.parts)) {
      if (this.stars?.of !== catalogue.sources) this.stars = { of: catalogue.sources, masses: starMasses(catalogue.sources, catalogue.count, SYSTEMS) };
      this.device.queue.writeBuffer(this.peak, 0, starWeights(this.stars.masses, s.parts, kpcPerUnit) as Float32Array<ArrayBuffer>);
    }
  }

  /**
   * March what is still missing, as far as one frame allows (`whole`: all of it), and lay the colours over `target`. `cut` submits
   * what the frame has recorded so far; without it the pieces go in submits of their own, before the frame's.
   */
  encode(enc: GPUCommandEncoder, target: () => GPUTextureView, format: GPUTextureFormat, dust: DustVolume, o: {
    camera: CameraState; obs: NumbersObs; model: string; catalogue: { sources: Float32Array; count: number }; kpcPerUnit: number; whole: boolean; cut?: (ms: number) => void }) {
    const s = numbersSettings(o.obs), dev = this.device, w = Math.max(64, Math.floor(o.camera.width)), h = Math.max(64, Math.floor(o.camera.height));
    this.pending = false;
    if (!s.parts.length || this.failed || !dust.kernelText) return;
    const vt = dust.vt!, pipe = this.pipeline(dust);
    if (pipe) {
      const what = JSON.stringify([s.parts, o.model, vt.sceneKey]), group = vt.bindGroup()!;
      const key = [what, cameraViewKey(o.camera), vt.version, w, h, s.detail].join('|');
      if (this.fine && (this.fine.texture.width !== Math.ceil(w / s.detail) || this.fine.texture.height !== Math.ceil(h / s.detail))) {
        for (const b of this.bands.values()) retire(dev, b.buffer);
        this.bands.clear();
      }
      this.fill(dust, s, o.catalogue, o.kpcPerUnit, what);
      const ms = RAY_COST * dust.clock.msPerPixel, piece = rowsAPiece(Math.ceil(w / s.detail), ms);
      const run = (sum: Sums, most: number) => {
        if (o.cut) { this.rows(enc, sum, most, group); o.cut(ms * sum.texture.width * most); }
        else { const e = dev.createCommandEncoder({ label: 'numbers' }); this.rows(e, sum, most, group); dev.queue.submit([e.finish()]); }
      };
      this.fine = this.sums(this.fine, w, h, s.detail, dust, key);
      if (o.whole) while (this.fine.rows < this.fine.texture.height) run(this.fine, piece);
      else if (this.fine.rows < this.fine.texture.height) {
        const d = coarseDetail(w, h, s.detail, ms);
        if (d > s.detail && this.coarse?.key !== key) {
          this.coarse = this.sums(this.coarse, w, h, d, dust, key);
          run(this.coarse, this.coarse.texture.height);
        } else run(this.fine, piece);
      }
    }
    const shown = this.fine && this.fine.rows >= this.fine.texture.height ? this.fine : this.coarse;
    this.pending = !this.march || shown !== this.fine;
    if (!shown || !pipe) return;
    this.colour(enc, target(), format, s, shown, o.camera, o.kpcPerUnit, w, h);
  }

  private colour(enc: GPUCommandEncoder, target: GPUTextureView, format: GPUTextureFormat, s: NumbersSettings, sums: Sums, camera: CameraState, kpcPerUnit: number, w: number, h: number) {
    const dev = this.device, zoom = keyZoom(h), pad = 12 * zoom;
    if (this.rampNow !== s.ramp) {
      this.rampNow = s.ramp;
      const texels = new Uint16Array(4 * RAMP), f = NUMBER_RAMPS[s.ramp] ?? NUMBER_RAMPS.embers;
      for (let i = 0; i < RAMP; i++) [...f(i / (RAMP - 1)), 1].forEach((v, c) => { texels[4 * i + c] = f32ToF16Bits(v); });
      dev.queue.writeTexture({ texture: this.ramp }, texels, { bytesPerRow: 8 * RAMP }, [RAMP, 1]);
    }
    const kpcPerPx = Math.max(1e-3, Math.hypot(...cameraEye(camera)) * kpcPerUnit) / (cameraFocalPx(camera) * (camera.digitalZoom ?? 1));
    const key = JSON.stringify([zoom, s, kpcPerPx.toPrecision(3)]);
    if (s.legend && key !== this.legendKey) {
      this.legendKey = key; const canvas = keyPicture(numbersKey(s, kpcPerPx * zoom), zoom), size = [canvas.width, canvas.height] as const;
      if (this.legend?.width !== size[0] || this.legend.height !== size[1]) {
        retire(dev, this.legend);
        this.legend = dev.createTexture({ label: 'numbers legend', size, format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
      }
      dev.queue.copyExternalImageToTexture({ source: canvas }, { texture: this.legend }, size);
    }
    const size = this.legend ? [this.legend.width, this.legend.height] as const : [0, 0] as const;
    const c = (i: number) => s.parts[i], of = (f: (p: NonNullable<ReturnType<typeof c>>) => number, none = 0) => [0, 1, 2].map(i => c(i) ? f(c(i)!) : none);
    const first = s.parts[0]!, how = !first.mean ? 0 : first.of === 'abundance' || first.of === 'metallicity' ? 3 : first.of === 'starMetals' ? 2 : 1;
    // Under a mean: 1e19 atoms per cm² or 1 sun per pc².
    const least = first.of.startsWith('star') ? 1 : 1e19;
    dev.queue.writeBuffer(this.view, 0, new Float32Array([w, h, sums.detail, s.share, pad, h - pad - size[1], ...size, ...of(p => p.low, 1), Number(s.mix),
      ...of(p => p.linear ? 1 / (p.high - p.low) : 1 / Math.log(p.high / p.low), 1), 0, ...of(p => Number(p.linear)), how,
      ...[0, 1, 2].flatMap(i => [...(c(i)?.colour ?? [0, 0, 0]), s.mix ? Number(!!c(i)) : least])]));
    const pipes = this.over_(format), q = enc.beginRenderPass({ label: 'numbers colour', colorAttachments: [{ view: target, loadOp: 'load', storeOp: 'store' }] });
    const draw = (p: GPURenderPipeline, entries: GPUBindGroupEntry[]) => {
      q.setPipeline(p); q.setBindGroup(0, dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.view } }, ...entries] })); q.draw(3);
    };
    draw(pipes.numbers, [{ binding: 1, resource: sums.texture.createView() }, { binding: 2, resource: this.ramp.createView() }]);
    if (s.legend) draw(pipes.legend, [{ binding: 3, resource: this.legend!.createView() }]);
    q.end();
  }

  /** The finished view's sums and steps, for tools and tests: four numbers a ray. */
  async read(): Promise<{ width: number; height: number; detail: number; data: Float32Array } | null> {
    const s = this.fine;
    if (!s || s.rows < s.texture.height) return null;
    const { width, height } = s.texture, row = Math.ceil(16 * width / 256) * 256, dev = this.device;
    const buffer = dev.createBuffer({ label: 'numbers, read', size: row * height, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), enc = dev.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: s.texture }, { buffer, bytesPerRow: row }, [width, height]);
    dev.queue.submit([enc.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    const all = new Float32Array(buffer.getMappedRange().slice(0)), data = new Float32Array(4 * width * height);
    buffer.destroy();
    for (let y = 0; y < height; y++) data.set(all.subarray(y * row / 4, y * row / 4 + 4 * width), 4 * width * y);
    return { width, height, detail: s.detail, data };
  }

  destroy() {
    for (const x of [this.weights, this.peak, this.view, this.ramp, this.legend, this.coarse?.texture, this.fine?.texture, ...[...this.bands.values()].map(b => b.buffer)]) x?.destroy();
  }
}
