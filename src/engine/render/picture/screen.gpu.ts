import { attempt, failed, succeeded, type Result } from '../../../core/result';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { heard } from '../../../core/workers/spawn';
import type { Answer } from '../../../universe/address/faces';
import { cameraViewKey } from '../camera/flight/state';
import type { FrameLight } from '../debug-picture/light';
import type { FlatView } from '../debug-picture/view';
import type { FlatFrame, Hosts } from '../frame/hosts';
import { compiled, computePipeline, renderPipeline } from '../gpu/pipelines.gpu';
import type { Channels } from './bands';
import { DEFAULT_METER, NEUTRAL_FILM, type Exposure, type NeutralFilmRecord } from './camera';
import { SheetMaps } from '../volume/nebulae/sheet.gpu';
import { Collector } from './collect';
import type { LightMode } from './mode';
import { composeUniformWords, METER_WORDS, packLightScene, RADIANCE_PIXEL_BYTES, type PackedLightScene } from './pack';
import { composeCode, exposeCode, exposeUniformWords, screenCode } from './shader-code';

export type ScreenFault = { readonly kind: 'screen'; readonly message: string };
const fault = (cause: unknown): ScreenFault => ({ kind: 'screen', message: 'Could not present light. ' + String(cause) });

// source: 16x16 tiles, cap per-frame tile batch to stay well below the 100 ms GPU guard on plain hardware.
export const MAX_TILES_PER_SLICE = 64;
export const MAX_WORK_PER_SLICE = 16_384;

export interface GpuRadianceTarget {
  readonly width: number;
  readonly height: number;
  readonly bands: Bands;
  readonly channels: Channels;
  readonly buffer: GPUBuffer;
  readonly bytes: number;
}

export interface GpuScreenTarget {
  readonly width: number;
  readonly height: number;
  readonly buffer: GPUBuffer;
  readonly meter: GPUBuffer;
}

export interface GpuCameraStep {
  readonly encoder: GPUCommandEncoder;
  readonly exposure: Exposure;
  readonly film: NeutralFilmRecord;
  readonly mode: LightMode;
}

export interface GpuCameraChain<Optical = GpuRadianceTarget, Signal = Optical, Developed = Signal> {
  optics(scene: GpuRadianceTarget, step: GpuCameraStep): Answer<Optical>;
  sensor(image: Optical, step: GpuCameraStep): Answer<Signal>;
  film(signal: Signal, step: GpuCameraStep): Answer<Developed>;
  look(image: Developed, step: GpuCameraStep): Answer<GpuScreenTarget>;
}

type BufferUse = 'uniform' | 'read' | 'write';
const BUFFER_TYPES: Readonly<Record<BufferUse, GPUBufferBindingType>> = { uniform: 'uniform', read: 'read-only-storage', write: 'storage' };

function layoutOf(device: GPUDevice, label: string, visibility: GPUShaderStageFlags, uses: readonly BufferUse[]) {
  const group = device.createBindGroupLayout({
    label, entries: uses.map((use, binding) => ({ binding, visibility, buffer: { type: BUFFER_TYPES[use] } })),
  });
  return { group, pipeline: device.createPipelineLayout({ label, bindGroupLayouts: [group] }) };
}

function groupOf(device: GPUDevice, layout: GPUBindGroupLayout, buffers: readonly GPUBuffer[]): GPUBindGroup {
  return device.createBindGroup({ layout, entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })) });
}

interface ScreenPipelines {
  readonly layouts: Readonly<Record<'compose' | 'expose' | 'present', GPUBindGroupLayout>>;
  readonly compose: GPUComputePipeline;
  readonly meterClear: GPUComputePipeline;
  readonly meterBins: GPUComputePipeline;
  readonly meterSolve: GPUComputePipeline;
  readonly developScreen: GPUComputePipeline;
  readonly present: GPURenderPipeline;
}

export async function openScreen(device: GPUDevice, format: GPUTextureFormat): Promise<Result<LightScreen, ScreenFault>> {
  const modules = attempt(() => ({
    compose: device.createShaderModule({ label: 'Compose light tiles', code: composeCode() }),
    expose: device.createShaderModule({ label: 'Expose light radiance', code: exposeCode() }),
    present: device.createShaderModule({ label: 'Read radiance', code: screenCode() }),
    composeLayout: layoutOf(device, 'Compose light tiles', GPUShaderStage.COMPUTE, ['uniform', 'read', 'read', 'read', 'read', 'read', 'read', 'write', 'read']),
    exposeLayout: layoutOf(device, 'Expose light radiance', GPUShaderStage.COMPUTE, ['uniform', 'read', 'write', 'write']),
    presentLayout: layoutOf(device, 'Read radiance', GPUShaderStage.FRAGMENT, ['read']),
  }), fault);
  if (!modules.ok) return modules;
  const { compose, expose, present, composeLayout, exposeLayout, presentLayout } = modules.value;
  const pipes = await compiled([
    computePipeline(device, 'Compose light tiles', { label: 'Compose light tiles', layout: composeLayout.pipeline, compute: { module: compose, entryPoint: 'composeTile' } }),
    computePipeline(device, 'Clear light meter', { label: 'Clear light meter', layout: exposeLayout.pipeline, compute: { module: expose, entryPoint: 'meterClear' } }),
    computePipeline(device, 'Meter light bins', { label: 'Meter light bins', layout: exposeLayout.pipeline, compute: { module: expose, entryPoint: 'meterBins' } }),
    computePipeline(device, 'Solve light exposure', { label: 'Solve light exposure', layout: exposeLayout.pipeline, compute: { module: expose, entryPoint: 'meterSolve' } }),
    computePipeline(device, 'Develop light screen', { label: 'Develop light screen', layout: exposeLayout.pipeline, compute: { module: expose, entryPoint: 'developScreen' } }),
    renderPipeline(device, 'Read radiance', {
      label: 'Read radiance', layout: presentLayout.pipeline,
      vertex: { module: present, entryPoint: 'corner' },
      fragment: { module: present, entryPoint: 'readPixel', targets: [{ format }] },
      depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'always' },
    }),
  ]);
  if (!pipes.ok) return failed(fault(pipes.error.message));
  const [composePipe, meterClear, meterBins, meterSolve, developScreen, presentPipe] = pipes.value;
  return succeeded(new LightScreen(device, {
    layouts: { compose: composeLayout.group, expose: exposeLayout.group, present: presentLayout.group },
    compose: composePipe,
    meterClear,
    meterBins,
    meterSolve,
    developScreen,
    present: presentPipe,
  }));
}

interface PendingPicture {
  readonly packed: PackedLightScene;
  readonly bands: Bands;
  readonly channels: Channels;
  readonly sceneKey: string;
  key: string;
  mode: LightMode;
  gain: number;
  nextTile: number;
  dispatches: number;
}

interface ScheduledSlice {
  readonly firstTile: number;
  readonly tileBatch: number;
  readonly finishes: boolean;
  readonly reexposeOnly: boolean;
  readonly packed: PackedLightScene;
  readonly bands: Bands;
  readonly channels: Channels;
  readonly mode: LightMode;
  readonly gain: number;
  readonly key: string;
  readonly sceneKey: string;
}

export class LightScreen {
  private readonly collector = new Collector();
  private composeUniform?: GPUBuffer;
  private exposeUniform?: GPUBuffer;
  private viewsBuf?: GPUBuffer;
  private tileDataBuf?: GPUBuffer;
  private primBuf?: GPUBuffer;
  private cloudLayersBuf?: GPUBuffer;
  private cloudDensityBuf?: GPUBuffer;
  private surfaceHitsBuf?: GPUBuffer;
  private readonly sheets: SheetMaps;
  private sheetsMade = 0;
  private nebulaBuf?: GPUBuffer;
  private nebulaWords?: Uint32Array;
  private radianceBuf?: GPUBuffer;
  private meterBuf?: GPUBuffer;
  private readbackBuf?: GPUBuffer;
  private screenBuf?: GPUBuffer;
  private composeGroup?: GPUBindGroup;
  private exposeGroup?: GPUBindGroup;
  private presentedBuf?: GPUBuffer;
  private presentGroup?: GPUBindGroup;
  private pending?: PendingPicture;
  private scheduled?: ScheduledSlice;
  private completed?: { packed: PackedLightScene; bands: Bands; channels: Channels; sceneKey: string };
  private shownKey?: string;
  private shownWidth = 0;
  private shownHeight = 0;
  private shownReady = false;
  private mapping = false;
  private copiedStats = false;
  private destroyed = false;
  private runChain?: (scene: GpuRadianceTarget, step: GpuCameraStep) => Answer<GpuScreenTarget>;
  readonly stats = {
    lightPixels: 0,
    raySamples: 0,
    maxRaySamples: 0,
    referenceWm2Sr: 0,
    lightTiles: 0,
    lightPasses: 0,
  };

  private wakeNow: () => void = () => {};

  constructor(private readonly device: GPUDevice, private readonly pipes: ScreenPipelines) {
    this.sheets = new SheetMaps(device, () => { this.sheetsMade++; this.wakeNow(); });
  }

  get ready() { return this.shownReady && !!this.presentGroup; }
  get waiting() { return !!this.pending || !!this.scheduled; }

  get bytes() {
    let total = 0;
    for (const buf of [
      this.composeUniform, this.exposeUniform, this.viewsBuf, this.tileDataBuf, this.primBuf,
      this.cloudLayersBuf, this.cloudDensityBuf, this.surfaceHitsBuf, this.nebulaBuf, this.radianceBuf,
      this.meterBuf, this.readbackBuf, this.screenBuf,
    ]) {
      total += buf?.size ?? 0;
    }
    return total;
  }

  setCameraChain<Optical, Signal, Developed>(chain?: GpuCameraChain<Optical, Signal, Developed>): void {
    this.runChain = chain && ((scene, step) => {
      const optical = chain.optics(scene, step);
      if (!optical.ok) return optical;
      const signal = chain.sensor(optical.value, step);
      if (!signal.ok) return signal;
      const developed = chain.film(signal.value, step);
      if (!developed.ok) return developed;
      return chain.look(developed.value, step);
    });
    this.shownKey = undefined;
  }

  private ensureBuffer(current: GPUBuffer | undefined, size: number, usage: GPUBufferUsageFlags, label: string): { buffer: GPUBuffer; changed: boolean } {
    const aligned = Math.max(16, Math.ceil(size / 16) * 16);
    if (current && current.size >= aligned) return { buffer: current, changed: false };
    current?.destroy();
    return { buffer: this.device.createBuffer({ label, size: aligned, usage }), changed: true };
  }

  private uploadPacked(packed: PackedLightScene): Result<void, ScreenFault> {
    const storage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    const uniform = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
    const pixels = packed.width * packed.height;
    return attempt(() => {
      let composeDirty = false;
      let exposeDirty = false;
      let presentDirty = false;

      const cu = this.ensureBuffer(this.composeUniform, 48, uniform, 'Compose uniform');
      this.composeUniform = cu.buffer; composeDirty ||= cu.changed;
      const eu = this.ensureBuffer(this.exposeUniform, 64, uniform, 'Expose uniform');
      this.exposeUniform = eu.buffer; exposeDirty ||= eu.changed;

      const vw = this.ensureBuffer(this.viewsBuf, packed.views.byteLength, storage, 'Picture views');
      this.viewsBuf = vw.buffer; composeDirty ||= vw.changed;
      const td = this.ensureBuffer(this.tileDataBuf, packed.tileData.byteLength, storage, 'Picture tiles');
      this.tileDataBuf = td.buffer; composeDirty ||= td.changed;
      const pr = this.ensureBuffer(this.primBuf, packed.primitives.byteLength, storage, 'Picture primitives');
      this.primBuf = pr.buffer; composeDirty ||= pr.changed;
      const cl = this.ensureBuffer(this.cloudLayersBuf, packed.cloudLayers.byteLength, storage, 'Picture cloud layers');
      this.cloudLayersBuf = cl.buffer; composeDirty ||= cl.changed;
      const cd = this.ensureBuffer(this.cloudDensityBuf, packed.cloudDensity.byteLength, storage, 'Picture cloud density');
      this.cloudDensityBuf = cd.buffer; composeDirty ||= cd.changed;
      const sh = this.ensureBuffer(this.surfaceHitsBuf, packed.surfaceHits.byteLength, storage, 'Picture surface hits');
      this.surfaceHitsBuf = sh.buffer; composeDirty ||= sh.changed;
      const nb = this.ensureBuffer(this.nebulaBuf, packed.nebulaWords.byteLength, storage, 'Nebula maps');
      this.nebulaBuf = nb.buffer; composeDirty ||= nb.changed;
      if (nb.changed || this.nebulaWords !== packed.nebulaWords) {
        this.device.queue.writeBuffer(this.nebulaBuf, 0, packed.nebulaWords);
        this.nebulaWords = packed.nebulaWords;
      }

      const rd = this.ensureBuffer(this.radianceBuf, pixels * RADIANCE_PIXEL_BYTES, storage, 'Linear spectral radiance');
      this.radianceBuf = rd.buffer; composeDirty ||= rd.changed; exposeDirty ||= rd.changed;

      const mt = this.ensureBuffer(this.meterBuf, METER_WORDS * 4, storage | GPUBufferUsage.COPY_SRC, 'Light exposure meter');
      this.meterBuf = mt.buffer; exposeDirty ||= mt.changed;

      if (!this.readbackBuf) {
        this.readbackBuf = this.device.createBuffer({ label: 'Light stats readback', size: 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      }

      const sc = this.ensureBuffer(this.screenBuf, 4 * (1 + pixels), storage, 'Developed light screen');
      this.screenBuf = sc.buffer; exposeDirty ||= sc.changed; presentDirty ||= sc.changed;

      this.device.queue.writeBuffer(this.viewsBuf, 0, packed.views);
      this.device.queue.writeBuffer(this.tileDataBuf, 0, packed.tileData);
      this.device.queue.writeBuffer(this.primBuf, 0, packed.primitives);
      this.device.queue.writeBuffer(this.cloudLayersBuf, 0, packed.cloudLayers);
      this.device.queue.writeBuffer(this.cloudDensityBuf, 0, packed.cloudDensity);
      this.device.queue.writeBuffer(this.surfaceHitsBuf, 0, packed.surfaceHits);

      if (composeDirty || !this.composeGroup) {
        this.composeGroup = groupOf(this.device, this.pipes.layouts.compose, [
          this.composeUniform, this.viewsBuf, this.tileDataBuf, this.primBuf,
          this.cloudLayersBuf, this.cloudDensityBuf, this.surfaceHitsBuf, this.radianceBuf, this.nebulaBuf,
        ]);
      }
      if (exposeDirty || !this.exposeGroup) {
        this.exposeGroup = groupOf(this.device, this.pipes.layouts.expose, [this.exposeUniform, this.radianceBuf, this.meterBuf, this.screenBuf]);
      }
      if (presentDirty || !this.presentGroup) {
        this.presentedBuf = this.screenBuf;
        this.presentGroup = groupOf(this.device, this.pipes.layouts.present, [this.screenBuf]);
      }
    }, fault);
  }

  prepare(
    frame: FlatFrame,
    view: FlatView,
    hosts: Hosts<FlatFrame>,
    light: FrameLight,
    mode: LightMode,
    wake: () => void,
  ): Result<boolean, ScreenFault> {
    const { width, height } = frame.camera;
    const gain = light.gain;
    this.wakeNow = wake;
    const sceneKey = [frame.reading?.selectionId, cameraViewKey(frame.camera), light.revision, this.sheetsMade].join('/');
    const key = [sceneKey, mode, gain].join('/');

    if (this.shownReady && (this.shownWidth !== width || this.shownHeight !== height)) {
      this.shownReady = false;
      this.shownKey = undefined;
      this.completed = undefined;
    }

    if (this.pending && this.pending.sceneKey !== sceneKey) {
      this.pending = undefined;
    }

    if (!this.pending) {
      if (key === this.shownKey) return succeeded(frame.force);
      if (this.completed && this.completed.sceneKey === sceneKey) {
        this.scheduled = {
          firstTile: 0,
          tileBatch: 0,
          finishes: true,
          reexposeOnly: true,
          packed: this.completed.packed,
          bands: this.completed.bands,
          channels: this.completed.channels,
          mode,
          gain,
          key,
          sceneKey,
        };
        return succeeded(true);
      }
      this.collector.light.observe(light.observation);
      this.collector.light.bands = light.bands;
      this.collector.light.gain = light.gain;
      const collected = this.collector.collectScene(frame, view, hosts);
      if (!collected.ok) return failed(fault(JSON.stringify(collected.error)));
      const { nebulae } = collected.value;
      this.sheets.choose(nebulae, collected.value.view.focalPx);
      nebulae.forEach((nebula, i) => { if (nebula.sheet) nebulae[i] = { ...nebula, map: this.sheets.of(nebula.address) }; });
      const limit = Math.min(this.device.limits.maxBufferSize, this.device.limits.maxStorageBufferBindingSize);
      const packed = packLightScene(collected.value, view, limit);
      if (!packed.ok) return failed(fault(packed.error.kind === 'outside-law' ? packed.error.says : JSON.stringify(packed.error)));
      const uploaded = this.uploadPacked(packed.value);
      if (!uploaded.ok) return uploaded;
      this.pending = {
        packed: packed.value,
        bands: collected.value.bands,
        channels: collected.value.channels,
        sceneKey,
        key,
        mode,
        gain,
        nextTile: 0,
        dispatches: 0,
      };
    } else {
      this.pending.key = key;
      this.pending.mode = mode;
      this.pending.gain = gain;
    }

    const job = this.pending;
    const { packed } = job;
    const firstTile = job.nextTile;
    let tileBatch = 0;
    let work = 0;
    while (firstTile + tileBatch < packed.tileCount && tileBatch < MAX_TILES_PER_SLICE) {
      const nextWork = packed.tileWork[firstTile + tileBatch]!;
      if (tileBatch > 0 && work + nextWork > MAX_WORK_PER_SLICE) break;
      work += nextWork;
      tileBatch++;
    }
    const finishes = firstTile + tileBatch >= packed.tileCount;
    const wrote = attempt(() => {
      this.device.queue.writeBuffer(this.composeUniform!, 0, composeUniformWords(packed, firstTile, tileBatch));
    }, fault);
    if (!wrote.ok) return wrote;
    this.scheduled = {
      firstTile,
      tileBatch,
      finishes,
      reexposeOnly: false,
      packed,
      bands: job.bands,
      channels: job.channels,
      mode: job.mode,
      gain: job.gain,
      key: job.key,
      sceneKey: job.sceneKey,
    };
    if (!finishes) wake();
    return succeeded(true);
  }

  private runDefaultCamera(encoder: GPUCommandEncoder, width: number, height: number, mode: LightMode, exposure: Exposure, film: NeutralFilmRecord): GpuScreenTarget {
    this.device.queue.writeBuffer(this.exposeUniform!, 0, exposeUniformWords(width, height, mode, exposure, film));
    const gx = Math.ceil(width / 8);
    const gy = Math.ceil(height / 8);
    const pass = encoder.beginComputePass({ label: 'Expose light picture' });
    pass.setPipeline(this.pipes.meterClear);
    pass.setBindGroup(0, this.exposeGroup!);
    pass.dispatchWorkgroups(Math.ceil(METER_WORDS / 64), 1, 1);
    pass.setPipeline(this.pipes.meterBins);
    pass.dispatchWorkgroups(gx, gy, 1);
    pass.setPipeline(this.pipes.meterSolve);
    pass.dispatchWorkgroups(1, 1, 1);
    pass.setPipeline(this.pipes.developScreen);
    pass.dispatchWorkgroups(gx, gy, 1);
    pass.end();
    return { width, height, buffer: this.screenBuf!, meter: this.meterBuf! };
  }

  encodeCompute(encoder: GPUCommandEncoder): Result<void, ScreenFault> {
    const slice = this.scheduled;
    if (!slice) return succeeded(undefined);
    this.scheduled = undefined;
    const { packed, firstTile, tileBatch, finishes, reexposeOnly, mode, gain, key, sceneKey, bands, channels } = slice;
    const composed = attempt(() => {
      if (!reexposeOnly && tileBatch > 0) {
        const groupsPerSide = Math.ceil(packed.tilePx / 8);
        const pass = encoder.beginComputePass({ label: 'Compose light tiles' });
        pass.setPipeline(this.pipes.compose);
        pass.setBindGroup(0, this.composeGroup!);
        pass.dispatchWorkgroups(tileBatch * groupsPerSide, groupsPerSide, 1);
        pass.end();
        if (this.pending) {
          this.pending.nextTile = firstTile + tileBatch;
          this.pending.dispatches++;
        }
      }
    }, fault);
    if (!composed.ok) return composed;
    if (!finishes) return succeeded(undefined);

    const exposure: Exposure = { gain, meter: DEFAULT_METER };
    const film = NEUTRAL_FILM;
    let screenTarget: GpuScreenTarget;
    if (this.runChain) {
      const step: GpuCameraStep = { encoder, exposure, film, mode };
      const radianceTarget: GpuRadianceTarget = {
        width: packed.width,
        height: packed.height,
        bands,
        channels,
        buffer: this.radianceBuf!,
        bytes: packed.width * packed.height * RADIANCE_PIXEL_BYTES,
      };
      const chained = this.runChain(radianceTarget, step);
      if (!chained.ok) return failed(fault(JSON.stringify(chained.error)));
      screenTarget = chained.value;
    } else {
      const ran = attempt(() => this.runDefaultCamera(encoder, packed.width, packed.height, mode, exposure, film), fault);
      if (!ran.ok) return ran;
      screenTarget = ran.value;
    }

    return attempt(() => {
      if (screenTarget.buffer !== this.presentedBuf || !this.presentGroup) {
        this.presentedBuf = screenTarget.buffer;
        this.presentGroup = groupOf(this.device, this.pipes.layouts.present, [screenTarget.buffer]);
      }
      if (!this.mapping && this.readbackBuf) {
        encoder.copyBufferToBuffer(screenTarget.meter, 256 * 4, this.readbackBuf, 0, 16);
        this.copiedStats = true;
      }
      this.stats.lightPixels = packed.width * packed.height;
      this.stats.lightTiles = packed.tileCount;
      this.stats.lightPasses = reexposeOnly ? 1 : (this.pending?.dispatches ?? 1);
      this.completed = { packed, bands, channels, sceneKey };
      this.shownKey = key;
      this.shownWidth = packed.width;
      this.shownHeight = packed.height;
      this.shownReady = true;
      this.pending = undefined;
    }, fault);
  }

  submitted(): void {
    if (!this.copiedStats || this.mapping || !this.readbackBuf || this.destroyed) return;
    this.copiedStats = false;
    this.mapping = true;
    const buf = this.readbackBuf;
    heard(buf.mapAsync(GPUMapMode.READ).then(() => {
      if (this.destroyed) return;
      const range = buf.getMappedRange();
      const words = new Uint32Array(range);
      const floats = new Float32Array(range);
      this.stats.raySamples = words[1]!;
      this.stats.maxRaySamples = words[2]!;
      this.stats.referenceWm2Sr = floats[3]!;
      buf.unmap();
    }).finally(() => {
      this.mapping = false;
    }), 'Could not read light ray statistics');
  }

  draw(pass: GPURenderPassEncoder): boolean {
    if (!this.shownReady || !this.presentGroup) return false;
    pass.setPipeline(this.pipes.present);
    pass.setBindGroup(0, this.presentGroup);
    pass.draw(3);
    return true;
  }

  destroy(): void {
    this.destroyed = true;
    this.sheets.destroy();
    this.nebulaBuf?.destroy();
    this.composeUniform?.destroy();
    this.exposeUniform?.destroy();
    this.viewsBuf?.destroy();
    this.tileDataBuf?.destroy();
    this.primBuf?.destroy();
    this.cloudLayersBuf?.destroy();
    this.cloudDensityBuf?.destroy();
    this.surfaceHitsBuf?.destroy();
    this.radianceBuf?.destroy();
    this.meterBuf?.destroy();
    this.readbackBuf?.destroy();
    this.screenBuf?.destroy();
    this.pending = this.scheduled = this.completed = undefined;
    this.shownReady = false;
  }
}
