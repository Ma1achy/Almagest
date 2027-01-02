import { catalogueOf } from '../../../universe/catalogue/shared';
import { len, type Vector3 } from '../../../core/math/vec';
import { attempt, failed, succeeded, type Result } from '../../../core/result';
import { sayFault, type Answer, type Take } from '../../../universe/address/faces';
import { cosmologyIn } from '../../../universe/cosmology';
import { cameraFocalPx } from '../../../engine/render/camera/flight/state';
import type { FlatFrame, Host } from '../../../engine/render/frame/hosts';
import type { Lease } from '../../../engine/render/gpu/context.gpu';
import { retire } from '../../../engine/render/gpu/memory/retired.gpu';
import type { Channels } from '../../../engine/render/picture/bands';
import type { LightScene } from '../../../engine/render/picture/contract';
import { deepFieldFromCatalogue, SPACE_TELESCOPE_10MIN } from './background/deep-field';
import { renderFirstLightSheet } from './background/sheet';
import { earlyReady } from './core';
import { packGasMarches, solveGasVolume } from './gas/march';
import { packYoungGalaxy, drawYoungPoints } from './gas/young/march';
import {
  buildFirstLightPlan,
  polarisedTopBand,
  PRIMORDIAL_VIEWS,
  resolveBubbleRecord,
  resolveEarlyGalaxyScene,
  webViewFor,
} from './gpu-plan';
import {
  eyeAndAxesMpc,
  isInsideLocalGalaxy,
  readPrimordialContext,
  PrimordialPictureHost,
} from './picture';
import {
  developShaderCode,
  foregroundShaderCode,
  gasCloudsShaderCode,
  presentShaderCode,
  slabShaderCode,
  youngGalaxyShaderCode,
} from './shaders/code';
import { EARLY_UNIVERSE_DISPLAY, RECOMBINATION_DISPLAY } from '../../../engine/render/camera/graph/display-response';
import { packDevelopParams } from './shaders/develop';
import { EarlyWeb } from './web/pass.gpu';
import type { WebView } from './web/view';

type GpuFault = { readonly kind: 'primordial-gpu'; readonly message: string };
type PipeKey = 'slab' | 'foreground' | 'young' | 'clouds' | 'develop';

function gpuError(label: string, cause: unknown): GpuFault {
  return { kind: 'primordial-gpu', message: `Primordial ${label} failed: ${String(cause)}` };
}

class PrimordialGpuHost implements Host<FlatFrame> {
  readonly name = 'volume' as const;
  readonly needs = ['scene', 'views', 'pass', 'reading'] as const;
  readonly reusable = true;
  readonly chipMs = null;
  drawnRows = 0;

  private readonly computePipes = new Map<PipeKey, GPUComputePipeline>();
  private presentPipe?: GPURenderPipeline;
  private format?: GPUTextureFormat;
  private earlyWeb?: EarlyWeb;
  private readonly buffers = new Map<string, GPUBuffer>();
  private readyMode: 'none' | 'screen' | 'web' = 'none';
  private activeWebView?: WebView;
  private activeSize: [number, number] = [0, 0];
  private lastKey = '';
  private deepKey = '';
  private deepSlices = 0;

  constructor(
    private readonly lightHost: PrimordialPictureHost,
    private readonly device?: GPUDevice,
  ) {}

  get bytes(): number {
    let total = this.earlyWeb?.held ?? 0;
    for (const buf of this.buffers.values()) total += buf.size;
    return total;
  }

  get hasAgesFace(): boolean {
    return this.lightHost.hasAgesFace;
  }

  get waiting(): boolean { return this.lightHost.waiting; }

  giveLight(frame: FlatFrame, scene: LightScene, channels: Channels): Answer<void> {
    return this.lightHost.giveLight(frame, scene, channels);
  }

  private reportFault(frame: FlatFrame, message: string): false {
    const faults = frame.reading?.faults;
    if (faults && !faults.includes(message)) faults.push(message);
    this.readyMode = 'none';
    this.drawnRows = 0;
    return false;
  }

  private ensureFormat(): Result<GPUTextureFormat, GpuFault> {
    if (this.format) return succeeded(this.format);
    const got = attempt(() => navigator.gpu.getPreferredCanvasFormat(), cause => gpuError('canvas format', cause));
    if (!got.ok) return got;
    this.format = got.value;
    return got;
  }

  private ensureCompute(key: PipeKey): Result<GPUComputePipeline, GpuFault> {
    const existing = this.computePipes.get(key);
    if (existing) return succeeded(existing);
    if (!this.device) return failed(gpuError(key, 'Graphics device unavailable'));
    const specs: Record<PipeKey, { readonly code: () => string; readonly entry: string }> = {
      slab: { code: slabShaderCode, entry: 'cs_slab' },
      foreground: { code: foregroundShaderCode, entry: 'cs_foreground' },
      young: { code: youngGalaxyShaderCode, entry: 'cs_young' },
      clouds: { code: gasCloudsShaderCode, entry: 'cs_gas' },
      develop: { code: developShaderCode, entry: 'cs_develop' },
    };
    const spec = specs[key];
    const made = attempt(() => {
      const module = this.device!.createShaderModule({ label: `primordial ${key}`, code: spec.code() });
      return this.device!.createComputePipeline({
        label: `primordial ${key}`,
        layout: 'auto',
        compute: { module, entryPoint: spec.entry },
      });
    }, cause => gpuError(key, cause));
    if (made.ok) this.computePipes.set(key, made.value);
    return made;
  }

  private ensurePresent(): Result<GPURenderPipeline, GpuFault> {
    if (this.presentPipe) return succeeded(this.presentPipe);
    if (!this.device) return failed(gpuError('present', 'Graphics device unavailable'));
    const fmt = this.ensureFormat();
    if (!fmt.ok) return fmt;
    const made = attempt(() => {
      const module = this.device!.createShaderModule({ label: 'primordial present', code: presentShaderCode() });
      return this.device!.createRenderPipeline({
        label: 'primordial present',
        layout: 'auto',
        vertex: { module, entryPoint: 'vs_present' },
        fragment: { module, entryPoint: 'fs_present', targets: [{ format: fmt.value }] },
        depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'always' },
      });
    }, cause => gpuError('present', cause));
    if (made.ok) this.presentPipe = made.value;
    return made;
  }

  private ensureBuffer(name: string, bytes: number, usage: GPUBufferUsageFlags): Result<GPUBuffer, GpuFault> {
    if (!this.device) return failed(gpuError(name, 'Graphics device unavailable'));
    const aligned = Math.max(16, Math.ceil(bytes / 16) * 16);
    const limit = Math.min(this.device.limits.maxBufferSize, this.device.limits.maxStorageBufferBindingSize);
    if (aligned > limit) {
      return failed(gpuError(name, `Buffer ${aligned} bytes exceeds device limit ${limit}`));
    }
    const old = this.buffers.get(name);
    if (old && old.size >= aligned) return succeeded(old);
    const made = attempt(() => this.device!.createBuffer({ label: `primordial ${name}`, size: aligned, usage }), cause => gpuError(name, cause));
    if (!made.ok) return made;
    if (old) retire(this.device, old);
    this.buffers.set(name, made.value);
    return made;
  }

  private upload(name: string, data: ArrayBufferView<ArrayBuffer>, usage: GPUBufferUsageFlags): Result<GPUBuffer, GpuFault> {
    const buf = this.ensureBuffer(name, data.byteLength, usage | GPUBufferUsage.COPY_DST);
    if (!buf.ok) return buf;
    const wrote = attempt(() => { this.device!.queue.writeBuffer(buf.value, 0, data); }, cause => gpuError(name, cause));
    return wrote.ok ? buf : wrote;
  }

  private dispatch(
    enc: GPUCommandEncoder,
    label: string,
    pipe: GPUComputePipeline,
    buffers: readonly GPUBuffer[],
    width: number,
    height: number,
  ): Result<void, GpuFault> {
    return attempt(() => {
      const pass = enc.beginComputePass({ label });
      pass.setPipeline(pipe);
      pass.setBindGroup(0, this.device!.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })),
      }));
      pass.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8), 1);
      pass.end();
    }, cause => gpuError(label, cause));
  }

  private runDevelop(
    enc: GPUCommandEncoder,
    linearBuf: GPUBuffer,
    screenBuf: GPUBuffer,
    width: number,
    height: number,
    params: Uint32Array<ArrayBuffer>,
  ): Result<void, GpuFault> {
    const devPipe = this.ensureCompute('develop');
    if (!devPipe.ok) return devPipe;
    const devUni = this.upload('develop-uniform', params, GPUBufferUsage.UNIFORM);
    if (!devUni.ok) return devUni;
    return this.dispatch(enc, 'primordial develop', devPipe.value, [devUni.value, linearBuf, screenBuf], width, height);
  }

  private prepareComputeView(frame: FlatFrame): Result<boolean, GpuFault> {
    const { context, openGalaxies } = readPrimordialContext(frame);
    const view = context?.view;
    if (!context || !view || !PRIMORDIAL_VIEWS.has(view) || !this.device) {
      this.readyMode = 'none';
      this.drawnRows = 0;
      return succeeded(false);
    }
    const { width, height } = frame.camera;
    if (!(width > 0 && height > 0)) return succeeded(false);
    const focalPx = cameraFocalPx(frame.camera);
    const { eyeMpc, axes } = eyeAndAxesMpc(frame);
    const law = cosmologyIn(context.how);
    const farMpc = len(eyeMpc);
    const eyeZ = farMpc > 0 ? law.redshiftAtComovingMpc(farMpc) : 0;
    const key = [
      view, context.seed, width, height, focalPx.toFixed(2),
      eyeMpc[0].toFixed(3), eyeMpc[1].toFixed(3), eyeMpc[2].toFixed(3),
      axes[2][0].toFixed(4), axes[2][1].toFixed(4), axes[2][2].toFixed(4),
      String(context.moment), context.address ?? '', context.deepFieldMean ? 1 : 0,
    ].join('|');
    if (key === this.lastKey && this.readyMode !== 'none') return succeeded(true);

    if (view === 'primordial/web-gas' || view === 'primordial/dark-ages') {
      const fmt = this.ensureFormat();
      if (!fmt.ok) return fmt;
      const webView = webViewFor(view, context.seed, eyeMpc, axes, eyeZ, width, focalPx);
      const ran = attempt(() => {
        this.earlyWeb ??= new EarlyWeb(this.device!);
        this.earlyWeb.prepareDirect(webView, width, height, 4);
      }, cause => gpuError('web', cause));
      if (!ran.ok) return ran;
      this.activeWebView = webView;
      this.activeSize = [width, height];
      this.readyMode = 'web';
      this.drawnRows = 1;
      this.lastKey = key;
      return succeeded(true);
    }

    const presentPipe = this.ensurePresent();
    if (!presentPipe.ok) return presentPipe;
    const pixels = width * height;
    const pixelBytes = pixels * 16;
    const linearBuf = this.ensureBuffer('linear', pixelBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const screenBuf = this.ensureBuffer('screen', pixelBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const dimsBuf = this.upload('present-dims', Uint32Array.of(width, height, 0, 0), GPUBufferUsage.UNIFORM);
    if (!linearBuf.ok) return linearBuf;
    if (!screenBuf.ok) return screenBuf;
    if (!dimsBuf.ok) return dimsBuf;

    if (view === 'primordial/first-light') {
      if (!earlyReady()) return succeeded(false);
      const plan = buildFirstLightPlan(context, width, height, focalPx, eyeMpc, axes, isInsideLocalGalaxy(frame));
      if (!plan) return succeeded(false);
      const slabPipe = this.ensureCompute('slab');
      if (!slabPipe.ok) return slabPipe;
      const uBuf = this.upload('slab-uniform', plan.packed.uniform, GPUBufferUsage.UNIFORM);
      const tBuf = this.upload('slab-tables', plan.packed.tables, GPUBufferUsage.STORAGE);
      const rBuf = this.upload('slab-rings', plan.skyRings, GPUBufferUsage.STORAGE);
      const bBuf = this.upload('slab-baked', plan.packed.baked, GPUBufferUsage.STORAGE);
      const fgBuf = plan.nearHome
        ? this.ensureBuffer('fg-cols', pixelBytes, GPUBufferUsage.STORAGE)
        : this.upload('fg-none', new Float32Array(4), GPUBufferUsage.STORAGE);
      if (!uBuf.ok) return uBuf;
      if (!tBuf.ok) return tBuf;
      if (!rBuf.ok) return rBuf;
      if (!bBuf.ok) return bBuf;
      if (!fgBuf.ok) return fgBuf;

      const enc = this.device.createCommandEncoder({ label: 'primordial first-light' });
      if (plan.nearHome && plan.fgUniform && plan.fgRays) {
        const fgPipe = this.ensureCompute('foreground');
        const fgUni = this.upload('fg-uniform', plan.fgUniform, GPUBufferUsage.UNIFORM);
        const fgRays = this.upload('fg-rays', plan.fgRays, GPUBufferUsage.STORAGE);
        if (!fgPipe.ok) return fgPipe;
        if (!fgUni.ok) return fgUni;
        if (!fgRays.ok) return fgRays;
        const ranFg = this.dispatch(enc, 'primordial foreground', fgPipe.value, [fgUni.value, fgRays.value, fgBuf.value], width, height);
        if (!ranFg.ok) return ranFg;
      }
      const ranSlab = this.dispatch(enc, 'primordial slab', slabPipe.value, [uBuf.value, tBuf.value, rBuf.value, bBuf.value, fgBuf.value, linearBuf.value], width, height);
      if (!ranSlab.ok) return ranSlab;
      const dev = this.runDevelop(enc, linearBuf.value, screenBuf.value, width, height, packDevelopParams(width, height, plan.devExposure, RECOMBINATION_DISPLAY));
      if (!dev.ok) return dev;
      this.device.queue.submit([enc.finish()]);
    } else if (view === 'primordial/polarised') {
      if (!earlyReady()) return succeeded(false);
      const sheet = renderFirstLightSheet({
        seed: context.seed,
        width,
        height,
        projection: 'camera',
        axis: [-axes[2][0], -axes[2][1], -axes[2][2]],
        fovDeg: (2 * Math.atan(0.5 * width / Math.max(1, focalPx)) * 180) / Math.PI,
        limitUk: 330,
        polarised: true,
        lensing: false,
        topBand: polarisedTopBand(width, focalPx),
      });
      if (!sheet.ok) return failed(gpuError('polarised', JSON.stringify(sheet.error)));
      const floats = new Float32Array(4 * pixels);
      const src = sheet.value.rgba;
      for (let i = 0; i < floats.length; i++) floats[i] = src[i]! / 255;
      const up = this.upload('screen', floats, GPUBufferUsage.STORAGE);
      if (!up.ok) return up;
    } else if (view === 'primordial/early-galaxy') {
      const youngPipe = this.ensureCompute('young');
      if (!youngPipe.ok) return youngPipe;
      const built = resolveEarlyGalaxyScene(context.seed, eyeMpc, eyeZ, context.address);
      if (!built.ok) return failed(gpuError('early-galaxy', JSON.stringify(built.error)));
      const packed = packYoungGalaxy(built.value, width, height, { steps: 110, coarse: 48 });
      if (!packed.ok) return failed(gpuError('early-galaxy', JSON.stringify(packed.error)));
      const basePts = new Float32Array(4 * pixels);
      drawYoungPoints(basePts, width, height, packed.value.points);
      const uBuf = this.upload('young-uniform', packed.value.uniform, GPUBufferUsage.UNIFORM);
      const lBuf = this.upload('linear', basePts, GPUBufferUsage.STORAGE);
      if (!uBuf.ok) return uBuf;
      if (!lBuf.ok) return lBuf;
      const enc = this.device.createCommandEncoder({ label: 'primordial early-galaxy' });
      const ran = this.dispatch(enc, 'primordial young march', youngPipe.value, [uBuf.value, lBuf.value], width, height);
      if (!ran.ok) return ran;
      const dev = this.runDevelop(enc, lBuf.value, screenBuf.value, width, height, packDevelopParams(width, height, 1, EARLY_UNIVERSE_DISPLAY));
      if (!dev.ok) return dev;
      this.device.queue.submit([enc.finish()]);
    } else if (view === 'primordial/bubbles') {
      if (!earlyReady()) return succeeded(false);
      const cloudsPipe = this.ensureCompute('clouds');
      if (!cloudsPipe.ok) return cloudsPipe;
      const rec = resolveBubbleRecord(context.seed, eyeMpc, eyeZ, context.address);
      if (!rec.ok) return failed(gpuError('bubbles', JSON.stringify(rec.error)));
      const solved = solveGasVolume(rec.value, 64);
      const uBuf = this.upload('clouds-uniform', packGasMarches(rec.value, solved, width, height, { stepScale: 0.7 }), GPUBufferUsage.UNIFORM);
      const gBuf = this.upload('clouds-gas', solved.gas as Float32Array<ArrayBuffer>, GPUBufferUsage.STORAGE);
      const fBuf = this.upload('clouds-front', solved.front as Float32Array<ArrayBuffer>, GPUBufferUsage.STORAGE);
      const bBuf = this.upload('clouds-behind', new Float32Array(4), GPUBufferUsage.STORAGE);
      if (!uBuf.ok) return uBuf;
      if (!gBuf.ok) return gBuf;
      if (!fBuf.ok) return fBuf;
      if (!bBuf.ok) return bBuf;
      const enc = this.device.createCommandEncoder({ label: 'primordial bubbles' });
      const ran = this.dispatch(enc, 'primordial clouds', cloudsPipe.value, [uBuf.value, gBuf.value, fBuf.value, bBuf.value, linearBuf.value], width, height);
      if (!ran.ok) return ran;
      const dev = this.runDevelop(enc, linearBuf.value, screenBuf.value, width, height, packDevelopParams(width, height, rec.value.exposure, EARLY_UNIVERSE_DISPLAY, {
        haloShare: rec.value.halo,
        points: rec.value.points,
      }));
      if (!dev.ok) return dev;
      this.device.queue.submit([enc.finish()]);
    } else if (view === 'primordial/deep-field') {
      const ahead: Vector3 = [-axes[2][0], -axes[2][1], -axes[2][2]];
      const baseDeepKey = `${key}|deep`;
      if (baseDeepKey !== this.deepKey) {
        this.deepKey = baseDeepKey;
        this.deepSlices = 1;
      } else {
        this.deepSlices = Math.min(128, this.deepSlices + 4);
      }
      const built = deepFieldFromCatalogue({
        seed: context.seed,
        width,
        height,
        apexMpc: eyeMpc,
        axis: ahead,
        maxSlices: this.deepSlices,
        telescope: SPACE_TELESCOPE_10MIN,
        hiddenAddresses: openGalaxies,
        meanTable: context.deepFieldMean,
      }, catalogueOf(context.seed));
      if (!built.ok) return failed(gpuError('deep-field', JSON.stringify(built.error)));
      const lBuf = this.upload('linear', built.value.filmLinearRgba, GPUBufferUsage.STORAGE);
      if (!lBuf.ok) return lBuf;
      const enc = this.device.createCommandEncoder({ label: 'primordial deep-field' });
      const dev = this.runDevelop(enc, lBuf.value, screenBuf.value, width, height, packDevelopParams(width, height, SPACE_TELESCOPE_10MIN.filmExposure, EARLY_UNIVERSE_DISPLAY, {
        saturation: SPACE_TELESCOPE_10MIN.saturation,
      }));
      if (!dev.ok) return dev;
      this.device.queue.submit([enc.finish()]);
      this.activeSize = [width, height];
      this.readyMode = 'screen';
      this.drawnRows = pixels;
      if (this.deepSlices >= 96) this.lastKey = key;
      return succeeded(true);
    }

    this.activeSize = [width, height];
    this.readyMode = 'screen';
    this.drawnRows = pixels;
    this.lastKey = key;
    return succeeded(true);
  }

  prepare(frame: FlatFrame): boolean {
    const { context } = readPrimordialContext(frame);
    const ready = this.lightHost.tablesFor(context);
    if (!ready.ok) return this.reportFault(frame, sayFault(ready.error));
    if (!ready.value) {
      this.readyMode = 'none';
      this.drawnRows = 0;
      return false;
    }
    this.lightHost.prepare();
    const prepared = this.prepareComputeView(frame);
    if (!prepared.ok) return this.reportFault(frame, prepared.error.message);
    return prepared.value;
  }

  draw(frame: FlatFrame): boolean {
    if (this.readyMode === 'none' || !frame.pass || !this.device) return false;
    if (this.readyMode === 'web' && this.earlyWeb && this.activeWebView && this.format) {
      const drawn = attempt(
        () => this.earlyWeb!.drawIntoPass(frame.pass!, this.format!, this.activeWebView!, this.activeSize[0], this.activeSize[1]),
        cause => gpuError('web draw', cause),
      );
      return drawn.ok ? drawn.value : this.reportFault(frame, drawn.error.message);
    }
    const pipe = this.presentPipe;
    const dimsBuf = this.buffers.get('present-dims');
    const screenBuf = this.buffers.get('screen');
    if (!pipe || !dimsBuf || !screenBuf) return false;
    const drawn = attempt(() => {
      frame.pass!.setPipeline(pipe);
      frame.pass!.setBindGroup(0, this.device!.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: dimsBuf } },
          { binding: 1, resource: { buffer: screenBuf } },
        ],
      }));
      frame.pass!.draw(3);
    }, cause => gpuError('present draw', cause));
    return drawn.ok ? true : this.reportFault(frame, drawn.error.message);
  }

  destroy(): void {
    this.lightHost.destroy();
    this.earlyWeb?.destroy();
    this.earlyWeb = undefined;
    if (this.device) {
      for (const buf of this.buffers.values()) retire(this.device, buf);
    }
    this.buffers.clear();
    this.computePipes.clear();
    this.presentPipe = undefined;
    this.readyMode = 'none';
    this.activeWebView = undefined;
    this.lastKey = '';
    this.deepKey = '';
    this.deepSlices = 0;
  }
}

export async function openPrimordialPicture(lease?: Lease, take?: Take): Promise<Host<FlatFrame>> {
  return new PrimordialGpuHost(new PrimordialPictureHost(take), lease?.device);
}
