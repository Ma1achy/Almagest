import { attempt, failed, succeeded, type Result } from '../../../core/result';
import type { ArcMade } from '../../../makers/life/star-life/flight/arc';
import { BOXES, insideAt } from '../../../makers/life/star-life/flight/spark';
import {
  levelsOf,
  PETROVA_FILTER,
  type LineFilter,
  type PetrovaEye,
  type PetrovaScene,
} from '../../../makers/life/star-life/growth/filter';
import { POINTS } from '../../../makers/life/star-life/growth/strand';
import type { Vec3 } from '../../../makers/life/star-life/growth/surface-noise';
import { CLOTH, NET, rowsFor, Waves } from '../../../makers/life/star-life/growth/veil';
import type { Moment } from '../../../universe/time/clock';
import { retire } from '../gpu/memory/retired.gpu';
import { compiled, computePipeline, renderPipeline } from '../gpu/pipelines.gpu';
import {
  ArcRows,
  MAX_SPARKS,
  PetrovaRows,
  SkyRows,
  SparkRows,
  StrandRows,
  VeilRows,
  arcRows,
  petrovaRows,
  skyRows,
  sparkRows,
  strandRows,
  veilBlendAt,
  veilRows,
} from './rows';
import { petrovaShaders } from './shaders';

export type PetrovaGpuFault = { readonly kind: 'petrova-gpu'; readonly message: string; readonly cause?: unknown };

const gpuFault = (message: string) => (cause: unknown): PetrovaGpuFault => ({
  kind: 'petrova-gpu',
  message: `${message}: ${String(cause)}`,
  cause,
});

interface PetrovaPipelines {
  readonly lightStrands: GPUComputePipeline;
  readonly petrovaFirst: GPUComputePipeline;
  readonly petrovaHalf: GPUComputePipeline;
  readonly petrovaLight: GPUComputePipeline;
  readonly layRow: GPUComputePipeline;
  readonly findSparks: GPUComputePipeline;
  readonly strands: GPURenderPipeline;
  readonly stars: GPURenderPipeline;
  readonly veils: GPURenderPipeline;
  readonly sparks: GPURenderPipeline;
  readonly lookModule: GPUShaderModule;
}

interface PetrovaImages {
  readonly key: string;
  readonly levels: number;
  readonly seen: GPUTexture;
  readonly light: GPUTexture;
  readonly glow: GPUTexture;
  readonly veil: GPUTexture;
  readonly veils: GPUTexture;
  readonly samples: GPUTexture;
  readonly sparks: GPUTexture;
}

interface UploadedArc {
  readonly key: string;
  readonly shine: Float32Array;
  readonly strandCount: number;
  readonly clothCount: number;
  readonly starCount: number;
  readonly wayLengthRadii: number;
  readonly middle: Float32Array;
  readonly waves: Waves;
  readonly given: GPUBuffer;
  readonly strands: GPUBuffer;
  readonly lit: GPUBuffer;
  readonly stars: GPUBuffer;
  readonly paths: GPUBuffer;
  readonly cloth: GPUBuffer;
  readonly rowsAt: GPUBuffer;
  readonly net: GPUBuffer;
}

export interface PetrovaFrameInput {
  readonly eye: PetrovaEye;
  readonly scene: PetrovaScene;
  readonly skyAxes: readonly [Vec3, Vec3, Vec3];
  readonly stillEyeRadii: Vec3;
  readonly orbitTurnRad: number;
  readonly starRadiusM: number;
  readonly outboundCellsPerS: number;
  readonly inboundCellsPerS: number;
  readonly veilsEnabled: boolean;
  readonly now: Moment;
  readonly epoch: Moment;
  readonly stepS: number;
  readonly lineFilter?: LineFilter;
}

const uniformUsage = (): GPUBufferUsageFlags => GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
const storageUsage = (): GPUBufferUsageFlags => GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
// source: petrova/look.wgsl, 512 counts and their sum, then the places and their squares
const BIN_WORDS = 3 * 512 + 1, ZERO_BINS = new Uint32Array(BIN_WORDS);

interface PreparedToneDraw {
  readonly viewRes: GPUBufferBinding;
  readonly seenView: GPUTextureView;
  readonly glowView: GPUTextureView;
  readonly binsRes: GPUBufferBinding;
  readonly veilView: GPUTextureView;
  readonly sheetsView: GPUTextureView;
  readonly dotsView: GPUTextureView;
}

export async function openPetrovaPass(device: GPUDevice): Promise<Result<PetrovaPass, PetrovaGpuFault>> {
  const code = petrovaShaders();
  const modules = attempt(() => ({
    points: device.createShaderModule({ label: 'petrova points', code: code.points }),
    strands: device.createShaderModule({ label: 'petrova strands', code: code.strands }),
    stars: device.createShaderModule({ label: 'petrova stars', code: code.stars }),
    veil: device.createShaderModule({ label: 'petrova veil', code: code.veil }),
    veilDraw: device.createShaderModule({ label: 'petrova veil draw', code: code.veilDraw }),
    sparks: device.createShaderModule({ label: 'petrova sparks', code: code.sparks }),
    sparkDraw: device.createShaderModule({ label: 'petrova spark draw', code: code.sparkDraw }),
    look: device.createShaderModule({ label: 'petrova look', code: code.look }),
  }), gpuFault('Could not compile Petrova shaders'));
  if (!modules.ok) return modules;
  const m = modules.value;
  const addBlend: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one', operation: 'add' };
  const blendState: GPUBlendState = { color: addBlend, alpha: addBlend };
  const pipes = await compiled([
    computePipeline(device, 'petrova light_strands', { label: 'petrova light_strands', layout: 'auto', compute: { module: m.points, entryPoint: 'light_strands' } }),
    computePipeline(device, 'petrova first', { label: 'petrova first', layout: 'auto', compute: { module: m.look, entryPoint: 'petrova_first' } }),
    computePipeline(device, 'petrova half', { label: 'petrova half', layout: 'auto', compute: { module: m.look, entryPoint: 'petrova_half' } }),
    computePipeline(device, 'petrova light', { label: 'petrova light', layout: 'auto', compute: { module: m.look, entryPoint: 'petrova_light' } }),
    computePipeline(device, 'petrova lay_row', { label: 'petrova lay_row', layout: 'auto', compute: { module: m.veil, entryPoint: 'lay_row' } }),
    computePipeline(device, 'petrova find_sparks', { label: 'petrova find_sparks', layout: 'auto', compute: { module: m.sparks, entryPoint: 'find_sparks' } }),
    renderPipeline(device, 'petrova strands', {
      label: 'petrova strands', layout: 'auto', primitive: { topology: 'triangle-strip' },
      vertex: { module: m.strands, entryPoint: 'strand_corner' },
      fragment: { module: m.strands, entryPoint: 'strand_pixel', targets: [{ format: 'rgba16float', blend: blendState }] },
    }),
    renderPipeline(device, 'petrova stars', {
      label: 'petrova stars', layout: 'auto', primitive: { topology: 'triangle-strip' },
      vertex: { module: m.stars, entryPoint: 'star_corner' },
      fragment: { module: m.stars, entryPoint: 'star_pixel', targets: [{ format: 'rgba16float', blend: blendState }] },
    }),
    renderPipeline(device, 'petrova veils', {
      label: 'petrova veils', layout: 'auto', primitive: { topology: 'triangle-strip' }, multisample: { count: 4 },
      vertex: { module: m.veilDraw, entryPoint: 'veil_corner' },
      fragment: { module: m.veilDraw, entryPoint: 'veil_pixel', targets: [{ format: 'r16float', blend: blendState }] },
    }),
    renderPipeline(device, 'petrova sparks', {
      label: 'petrova sparks', layout: 'auto', primitive: { topology: 'triangle-strip' },
      vertex: { module: m.sparkDraw, entryPoint: 'spark_corner' },
      fragment: { module: m.sparkDraw, entryPoint: 'spark_pixel', targets: [{ format: 'r16float', blend: blendState }] },
    }),
  ]);
  if (!pipes.ok) return failed({ kind: 'petrova-gpu', message: pipes.error.message, cause: pipes.error.cause });
  const [lightStrands, petrovaFirst, petrovaHalf, petrovaLight, layRow, findSparks, strands, stars, veils, sparks] = pipes.value;
  const created = attempt(() => new PetrovaPass(device, {
    lightStrands, petrovaFirst, petrovaHalf, petrovaLight, layRow, findSparks, strands, stars, veils, sparks, lookModule: m.look,
  }), gpuFault('Could not allocate Petrova GPU buffers'));
  return created;
}

export class PetrovaPass {
  private readonly skyBuf: GPUBuffer;
  private readonly veilBuf: GPUBuffer;
  private readonly sparkBuf: GPUBuffer;
  private readonly foundBuf: GPUBuffer;
  private readonly askBuf: GPUBuffer;
  private readonly arcBuf: GPUBuffer;
  private readonly strandBuf: GPUBuffer;
  private readonly viewBuf: GPUBuffer;
  private readonly binsBuf: GPUBuffer;
  private readonly emptyTex: GPUTexture;
  private readonly linearSampler: GPUSampler;
  private readonly tonePipes = new Map<string, GPURenderPipeline>();
  private uploaded?: UploadedArc;
  private images?: PetrovaImages;
  private preparedTone?: PreparedToneDraw;

  constructor(private readonly device: GPUDevice, private readonly pipes: PetrovaPipelines) {
    const makeBuf = (label: string, size: number, usage: GPUBufferUsageFlags) =>
      device.createBuffer({ label: `petrova ${label}`, size, usage });
    const uUse = uniformUsage();
    const sUse = storageUsage();
    this.skyBuf = makeBuf('sky', 16 * SkyRows.rows, uUse);
    this.veilBuf = makeBuf('veil view', 16 * VeilRows.rows, uUse);
    this.sparkBuf = makeBuf('spark view', 16 * SparkRows.rows, uUse);
    this.foundBuf = makeBuf('sparks', 32 * MAX_SPARKS, sUse);
    this.askBuf = makeBuf('spark draw args', 16, sUse | GPUBufferUsage.INDIRECT);
    this.arcBuf = makeBuf('arc view', 16 * ArcRows.rows, uUse);
    this.strandBuf = makeBuf('strand view', 16 * StrandRows.rows, uUse);
    this.viewBuf = makeBuf('look view', 16 * PetrovaRows.rows, uUse);
    this.binsBuf = makeBuf('meter bins', 4 * BIN_WORDS, sUse);
    this.emptyTex = device.createTexture({
      label: 'petrova empty',
      size: [1, 1],
      format: 'r16float',
      usage: GPUTextureUsage.TEXTURE_BINDING,
    });
    this.linearSampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'nearest' });
  }

  get arcKey(): string | undefined { return this.uploaded?.key; }

  get bytes(): number {
    let total = this.skyBuf.size + this.veilBuf.size + this.sparkBuf.size + this.foundBuf.size + this.askBuf.size +
      this.arcBuf.size + this.strandBuf.size + this.viewBuf.size + this.binsBuf.size;
    const up = this.uploaded;
    if (up) {
      total += up.given.size + up.strands.size + up.lit.size + up.stars.size +
        up.paths.size + up.cloth.size + up.rowsAt.size + up.net.size;
    }
    return total;
  }

  uploadArc(key: string, made: ArcMade, starsData: Float32Array<ArrayBuffer>): Result<void, PetrovaGpuFault> {
    if (this.uploaded?.key === key) return succeeded(undefined);
    return attempt(() => {
      this.dropArc();
      const sUse = storageUsage();
      const put = (label: string, data: Float32Array<ArrayBuffer>): GPUBuffer => {
        const size = Math.max(16, data.byteLength);
        const buf = this.device.createBuffer({ label: `petrova ${label}`, size, usage: sUse });
        if (data.byteLength > 0) this.device.queue.writeBuffer(buf, 0, data);
        return buf;
      };
      const clothCount = made.cloths.length / 4 / CLOTH.rows;
      const mid = made.middle;
      let wayLengthRadii = 0;
      for (let i = 3; i < mid.length; i += 3) {
        wayLengthRadii += Math.hypot(mid[i]! - mid[i - 3]!, mid[i + 1]! - mid[i - 2]!, mid[i + 2]! - mid[i - 1]!);
      }
      this.uploaded = {
        key,
        shine: made.shine,
        strandCount: made.strands.length / 4,
        clothCount,
        starCount: starsData.length / 4,
        wayLengthRadii,
        middle: mid,
        waves: new Waves(made.cloths),
        given: put('points', made.points),
        strands: put('strands', made.strands),
        lit: this.device.createBuffer({ label: 'petrova lit', size: Math.max(16, made.points.byteLength), usage: sUse }),
        stars: put('stars', starsData),
        paths: put('paths', made.paths),
        cloth: put('cloths', made.cloths),
        rowsAt: put('rows', new Float32Array(NET.rows)),
        net: this.device.createBuffer({ label: 'petrova net', size: Math.max(16, 16 * clothCount * NET.rows * NET.cols), usage: sUse }),
      };
    }, gpuFault('Could not upload Petrova arc buffers'));
  }

  private ensureImages(width: number, height: number): PetrovaImages {
    const key = `${width}x${height}`;
    if (this.images?.key === key) return this.images;
    const old = this.images;
    if (old) retire(this.device, old.seen, old.light, old.glow, old.veil, old.veils, old.samples, old.sparks);
    const levels = levelsOf(width, height);
    const half: [number, number] = [Math.ceil(width / 2), Math.ceil(height / 2)];
    const makeRgba = (label: string, size: [number, number], usage: GPUTextureUsageFlags, mipLevelCount = 1) =>
      this.device.createTexture({
        label: `petrova ${label}`,
        size,
        mipLevelCount,
        format: 'rgba16float',
        usage: usage | GPUTextureUsage.TEXTURE_BINDING,
      });
    // source: cloud/star-life petrova.ts half-res veil MSAA above 1.5M pixels.
    const veilScale = width * height > 1.5e6 ? 2 : 1;
    const makeVeil = (label: string, sampleCount: number, usage: GPUTextureUsageFlags) =>
      this.device.createTexture({
        label: `petrova ${label}`,
        size: [Math.ceil(width / veilScale), Math.ceil(height / veilScale)],
        sampleCount,
        format: 'r16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | usage,
      });
    this.images = {
      key,
      levels,
      seen: makeRgba('seen', [width, height], GPUTextureUsage.RENDER_ATTACHMENT),
      light: makeRgba('light', half, GPUTextureUsage.STORAGE_BINDING, levels),
      glow: makeRgba('glow', half, GPUTextureUsage.STORAGE_BINDING, levels),
      veil: makeRgba('glare', half, GPUTextureUsage.STORAGE_BINDING),
      veils: makeVeil('veils', 1, GPUTextureUsage.TEXTURE_BINDING),
      samples: makeVeil('veil samples', 4, 0),
      sparks: this.device.createTexture({
        label: 'petrova sparks',
        size: [width, height],
        format: 'r16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      }),
    };
    return this.images;
  }

  private tonePipeline(format: GPUTextureFormat, withDepth: boolean): GPURenderPipeline {
    const key = `${format}:${withDepth ? 'depth' : 'plain'}`;
    let pipe = this.tonePipes.get(key);
    if (!pipe) {
      pipe = this.device.createRenderPipeline({
        label: withDepth ? 'petrova picture depth' : 'petrova picture',
        layout: 'auto',
        vertex: { module: this.pipes.lookModule, entryPoint: 'petrova_full' },
        fragment: { module: this.pipes.lookModule, entryPoint: 'petrova_picture', targets: [{ format }] },
        ...(withDepth
          ? { depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'always' } }
          : {}),
      });
      this.tonePipes.set(key, pipe);
    }
    return pipe;
  }

  encodeOffscreen(
    encoder: GPUCommandEncoder,
    frame: PetrovaFrameInput,
  ): Result<boolean, PetrovaGpuFault> {
    const up = this.uploaded;
    if (!up) {
      this.preparedTone = undefined;
      return succeeded(false);
    }
    return attempt(() => {
      const { device } = this;
      const queue = device.queue;
      const { eye, scene } = frame;
      const lineFilter = frame.lineFilter ?? PETROVA_FILTER;
      const imgs = this.ensureImages(eye.width, eye.height);
      const halfW = imgs.light.width;
      const halfH = imgs.light.height;

      const rowSample = frame.veilsEnabled ? rowsFor(up.middle, eye.eye) : null;
      const nearBlend = rowSample ? veilBlendAt(rowSample.near) : 0;
      const inside01 = rowSample ? nearBlend * insideAt(rowSample.near, rowSample.f) : 0;

      const arcData = arcRows(eye, scene, up, frame.now, frame.epoch, nearBlend, lineFilter);
      queue.writeBuffer(this.arcBuf, 0, arcData);
      queue.writeBuffer(this.viewBuf, 0, petrovaRows(eye, scene, nearBlend, inside01, lineFilter));
      queue.writeBuffer(this.strandBuf, 0, strandRows(eye));
      queue.writeBuffer(this.skyBuf, 0, skyRows(frame.skyAxes, eye.focal, eye.width, eye.height));
      queue.writeBuffer(this.binsBuf, 0, ZERO_BINS);

      const bind = (pipe: GPUComputePipeline | GPURenderPipeline, entries: Readonly<Record<number, GPUBindingResource>>) =>
        device.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: Object.entries(entries).map(([binding, resource]) => ({ binding: Number(binding), resource })),
        });
      const mipView = (tex: GPUTexture, level: number) => tex.createView({ baseMipLevel: level, mipLevelCount: 1 });
      const runCompute = (label: string, pipe: GPUComputePipeline, entries: Readonly<Record<number, GPUBindingResource>>, gx: number, gy = 1) => {
        const pass = encoder.beginComputePass({ label });
        pass.setPipeline(pipe);
        pass.setBindGroup(0, bind(pipe, entries));
        pass.dispatchWorkgroups(gx, gy);
        pass.end();
      };
      const buildMips = (tex: GPUTexture) => {
        for (let l = 1; l < imgs.levels; l++) {
          runCompute(
            'petrova half',
            this.pipes.petrovaHalf,
            { 3: mipView(tex, l), 4: mipView(tex, l - 1), 5: this.linearSampler },
            Math.ceil(Math.max(1, halfW >> l) / 8),
            Math.ceil(Math.max(1, halfH >> l) / 8),
          );
        }
      };

      const sheetsView = (nearBlend > 0 ? imgs.veils : this.emptyTex).createView();
      if (nearBlend > 0 && rowSample) {
        queue.writeBuffer(
          this.veilBuf,
          0,
          veilRows(
            eye,
            arcData,
            nearBlend,
            up.wayLengthRadii,
            { out: frame.outboundCellsPerS, back: frame.inboundCellsPerS, days: scene.days, radiusM: frame.starRadiusM },
            up.clothCount,
          ),
        );
        queue.writeBuffer(up.rowsAt, 0, rowSample.at);
        queue.writeBuffer(up.cloth, 0, up.waves.at(frame.now - frame.epoch));
        runCompute(
          'petrova lay_row',
          this.pipes.layRow,
          { 0: { buffer: this.veilBuf }, 1: { buffer: up.paths }, 2: { buffer: up.cloth }, 3: { buffer: up.rowsAt }, 4: { buffer: up.net } },
          Math.ceil(NET.rows / 8),
          up.clothCount,
        );
        const veilPass = encoder.beginRenderPass({
          label: 'petrova veils',
          colorAttachments: [{
            view: imgs.samples.createView(),
            resolveTarget: imgs.veils.createView(),
            loadOp: 'clear',
            clearValue: [0, 0, 0, 0],
            storeOp: 'discard',
          }],
        });
        veilPass.setPipeline(this.pipes.veils);
        veilPass.setBindGroup(0, bind(this.pipes.veils, { 0: { buffer: this.veilBuf }, 1: { buffer: up.net } }));
        veilPass.draw((2 * NET.cols + 2) * up.clothCount * (NET.rows - 1));
        veilPass.end();
      }

      const dotsView = (inside01 > 0.01 ? imgs.sparks : this.emptyTex).createView();
      if (inside01 > 0.01 && rowSample) {
        const cosT = Math.cos(frame.orbitTurnRad);
        const sinT = Math.sin(frame.orbitTurnRad);
        const flow = rowSample.flow;
        const eyeM: Vec3 = [
          frame.stillEyeRadii[0] * frame.starRadiusM,
          frame.stillEyeRadii[1] * frame.starRadiusM,
          frame.stillEyeRadii[2] * frame.starRadiusM,
        ];
        const skyFlow: Vec3 = [cosT * flow[0] - sinT * flow[1], sinT * flow[0] + cosT * flow[1], flow[2]];
        queue.writeBuffer(
          this.sparkBuf,
          0,
          sparkRows(eyeM, frame.skyAxes, eye.focal, eye.width, eye.height, skyFlow, inside01, frame.now - frame.epoch, frame.stepS),
        );
        queue.writeBuffer(this.askBuf, 0, Uint32Array.of(4, 0, 0, 0));
        runCompute(
          'petrova find_sparks',
          this.pipes.findSparks,
          { 0: { buffer: this.sparkBuf }, 1: { buffer: this.foundBuf }, 2: { buffer: this.askBuf } },
          Math.ceil(BOXES.many * BOXES.each / 64),
        );
        const sparkPass = encoder.beginRenderPass({
          label: 'petrova sparks',
          colorAttachments: [{ view: imgs.sparks.createView(), loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' }],
        });
        sparkPass.setPipeline(this.pipes.sparks);
        sparkPass.setBindGroup(0, bind(this.pipes.sparks, { 0: { buffer: this.sparkBuf }, 1: { buffer: this.foundBuf } }));
        sparkPass.drawIndirect(this.askBuf, 0);
        sparkPass.end();
      }

      runCompute(
        'petrova light_strands',
        this.pipes.lightStrands,
        { 0: { buffer: this.arcBuf }, 1: { buffer: up.given }, 2: { buffer: up.strands }, 3: { buffer: up.lit } },
        Math.ceil(up.strandCount * POINTS / 64),
      );
      const linePass = encoder.beginRenderPass({
        label: 'petrova strands',
        colorAttachments: [{ view: imgs.seen.createView(), loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' }],
      });
      linePass.setPipeline(this.pipes.strands);
      linePass.setBindGroup(0, bind(this.pipes.strands, { 0: { buffer: this.strandBuf }, 1: { buffer: up.lit } }));
      linePass.draw(4, up.strandCount * (POINTS - 1));
      if (up.starCount > 0) {
        linePass.setPipeline(this.pipes.stars);
        linePass.setBindGroup(0, bind(this.pipes.stars, { 0: { buffer: this.skyBuf }, 1: { buffer: up.stars } }));
        linePass.draw(4, up.starCount);
      }
      linePass.end();

      const viewRes: GPUBufferBinding = { buffer: this.viewBuf };
      const binsRes: GPUBufferBinding = { buffer: this.binsBuf };
      const seenView = imgs.seen.createView();
      const glowView = imgs.glow.createView();
      const veilView = imgs.veil.createView();
      runCompute(
        'petrova first',
        this.pipes.petrovaFirst,
        { 0: viewRes, 1: seenView, 2: binsRes, 3: mipView(imgs.light, 0), 5: this.linearSampler, 9: sheetsView },
        Math.ceil(halfW / 8),
        Math.ceil(halfH / 8),
      );
      buildMips(imgs.light);
      runCompute(
        'petrova light',
        this.pipes.petrovaLight,
        {
          0: viewRes, 1: seenView, 3: mipView(imgs.glow, 0), 4: imgs.light.createView(),
          5: this.linearSampler, 6: veilView, 7: binsRes, 9: sheetsView, 10: dotsView,
        },
        Math.ceil(halfW / 8),
        Math.ceil(halfH / 8),
      );
      buildMips(imgs.glow);
      this.preparedTone = { viewRes, seenView, glowView, binsRes, veilView, sheetsView, dotsView };
      return true;
    }, gpuFault('Could not encode Petrova offscreen passes'));
  }

  drawPictureIntoPass(
    pass: GPURenderPassEncoder,
    format: GPUTextureFormat,
    withDepth: boolean,
  ): Result<boolean, PetrovaGpuFault> {
    const ready = this.preparedTone;
    if (!ready) return succeeded(false);
    return attempt(() => {
      const tone = this.tonePipeline(format, withDepth);
      const group = this.device.createBindGroup({
        layout: tone.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: ready.viewRes },
          { binding: 1, resource: ready.seenView },
          { binding: 4, resource: ready.glowView },
          { binding: 5, resource: this.linearSampler },
          { binding: 7, resource: ready.binsRes },
          { binding: 8, resource: ready.veilView },
          { binding: 9, resource: ready.sheetsView },
          { binding: 10, resource: ready.dotsView },
        ],
      });
      pass.setPipeline(tone);
      pass.setBindGroup(0, group);
      pass.draw(3);
      return true;
    }, gpuFault('Could not draw Petrova picture pass'));
  }

  encode(
    encoder: GPUCommandEncoder,
    targetView: GPUTextureView,
    format: GPUTextureFormat,
    frame: PetrovaFrameInput,
  ): Result<boolean, PetrovaGpuFault> {
    const offscreen = this.encodeOffscreen(encoder, frame);
    if (!offscreen.ok || !offscreen.value) return offscreen;
    const begun = attempt(
      () => encoder.beginRenderPass({
        label: 'petrova picture',
        colorAttachments: [{ view: targetView, loadOp: 'load', storeOp: 'store' }],
      }),
      gpuFault('Could not begin Petrova tone pass'),
    );
    if (!begun.ok) return begun;
    const drawn = this.drawPictureIntoPass(begun.value, format, false);
    const ended = attempt(() => { begun.value.end(); }, gpuFault('Could not end Petrova tone pass'));
    if (!drawn.ok) return drawn;
    return ended.ok ? drawn : ended;
  }

  private dropArc(): void {
    const up = this.uploaded;
    if (up) {
      retire(this.device, up.given, up.strands, up.lit, up.stars, up.paths, up.cloth, up.rowsAt, up.net);
      this.uploaded = undefined;
    }
  }

  destroy(): void {
    this.preparedTone = undefined;
    this.dropArc();
    retire(
      this.device,
      this.skyBuf, this.veilBuf, this.sparkBuf, this.foundBuf, this.askBuf,
      this.arcBuf, this.strandBuf, this.viewBuf, this.binsBuf, this.emptyTex,
    );
    const imgs = this.images;
    if (imgs) {
      retire(this.device, imgs.seen, imgs.light, imgs.glow, imgs.veil, imgs.veils, imgs.samples, imgs.sparks);
      this.images = undefined;
    }
  }
}
