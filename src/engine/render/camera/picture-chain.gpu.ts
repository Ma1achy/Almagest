import { failed, succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import { FilmPass, type FilmStageSwitches } from '../film/pass.gpu';
import srgbWgsl from '../shaders/srgb.wgsl?raw';
import { sensorPitchMm } from './capture/focus';
import { DEFAULT_VISIBLE_BANDS, type LightBand } from './capture/input';
import { builtInInstrumentRecords } from './capture/presets';
import type { CameraStageSwitches, InstrumentRecord } from './capture/records';
import {
  BOKEH_LEVEL_COUNT,
  BOKEH_PARAMS_BYTES,
  GLARE_ATLAS_PARAMS_BYTES,
  buildDiffractionPlanForInstrument,
  nextPowerOfTwo,
  packBokehParams,
  packRayTracedGlareBuffers,
  spreadOnGrid,
} from './lens/gpu-pack';
import { eyeOfMedium, type EyeRecord, type EyeState } from './lens/eye/record';
import { EyeFace } from './lens/eye/face.gpu';
import { EyeSight } from './lens/eye/sight.gpu';
import type { SkinNumbers } from './lens/eye/skin';
import { PassBook } from './lens/passes.gpu';
import { prescriptionFromLensDesign } from './lens/prescription';
import { Transform } from './lens/transform.gpu';
import bridgeWgsl from './picture-bridge.wgsl?raw';
import bokehWgsl from './shaders/bokeh.wgsl?raw';
import focusMotionWgsl from './shaders/focus-motion.wgsl?raw';
import glareWgsl from './shaders/glare.wgsl?raw';
import lookPackWgsl from './shaders/look-pack.wgsl?raw';
import sensorWgsl from './shaders/sensor.wgsl?raw';
import {
  BRIDGE_PARAMS_BYTES,
  FOCUS_MOTION_PARAMS_BYTES,
  SENSOR_PARAMS_BYTES,
  filmFrameForGpuChain,
  packBridgeParams,
  packFocusMotionParams,
  packSensorParams,
  spectralProjectionRows,
  type GpuBrightSource,
} from './picture-layout';

export const pictureBridgeSource = srgbWgsl + bridgeWgsl;
export const focusMotionSource = focusMotionWgsl;
export const bokehSource = bokehWgsl;
export const glareSource = glareWgsl;
export const sensorSource = sensorWgsl;
export const lookPackSource = srgbWgsl + lookPackWgsl;

export interface GpuRadianceTarget {
  readonly width: number;
  readonly height: number;
  readonly bands: readonly unknown[];
  readonly channels: number;
  readonly buffer: GPUBuffer;
  readonly bytes: number;
  readonly pixelScaleArcsec?: number;
  readonly meanRgb?: readonly [number, number, number];
  readonly adaptingCdM2?: number;
  readonly sources?: readonly GpuBrightSource[];
  readonly lamps?: readonly { readonly xPx: number; readonly yPx: number; readonly depthM: number; readonly wattsPerM2: readonly [number, number, number] }[];
}

export interface GpuScreenTarget {
  readonly width: number;
  readonly height: number;
  readonly buffer: GPUBuffer;
  readonly meter: GPUBuffer;
}

export interface GpuCameraStep {
  readonly encoder: GPUCommandEncoder;
  readonly previous?: GpuScreenTarget;
  readonly moment: bigint;
}

export interface GpuCameraChain<Optical = unknown, Signal = unknown, Developed = unknown> {
  optics(scene: GpuRadianceTarget, step: GpuCameraStep): Answer<Optical>;
  sensor(image: Optical, step: GpuCameraStep): Answer<Signal>;
  film(signal: Signal, step: GpuCameraStep): Answer<Developed>;
  look(image: Developed, step: GpuCameraStep): Answer<GpuScreenTarget>;
}

interface BridgeOptical {
  readonly scene: GpuRadianceTarget;
  readonly plane: GPUBuffer;
  readonly width: number;
  readonly height: number;
  readonly stride: number;
  readonly pixelScaleArcsec: number;
}

interface BridgeSignal extends BridgeOptical {
  readonly useFilm: boolean;
  readonly refCdM2: number;
}

interface BridgeDeveloped extends BridgeSignal {
  readonly outputPlane: GPUBuffer;
  readonly alreadySrgb: boolean;
}

function defaultPixelScaleArcsec(instrument: InstrumentRecord, width: number): number {
  const sensorMm = instrument.medium.kind === 'film' ? 36 : instrument.medium.kind === 'eye' ? 14 : 36;
  return Math.atan(sensorMm / Math.max(1, instrument.lens.focalLengthMm) / Math.max(1, width)) * 206265;
}

export class CameraPictureChain implements GpuCameraChain<BridgeOptical, BridgeSignal, BridgeDeveloped> {
  private readonly unpackPipe: GPUComputePipeline;
  private readonly focusPipe: GPUComputePipeline;
  private readonly bokehApartBehindPipe: GPUComputePipeline;
  private readonly bokehApartBeforePipe: GPUComputePipeline;
  private readonly bokehApartRadiiPipe: GPUComputePipeline;
  private readonly bokehCoarserPipe: GPUComputePipeline;
  private readonly bokehSpreadPipe: GPUComputePipeline;
  private readonly bokehAccumPipe: GPUComputePipeline;
  private readonly bokehTogetherPipe: GPUComputePipeline;
  private readonly glarePipe: GPUComputePipeline;
  private readonly sensorPipe: GPUComputePipeline;
  private readonly packPipe: GPUComputePipeline;

  private readonly bridgeParamsBuf: GPUBuffer;
  private readonly focusParamsBuf: GPUBuffer;
  private readonly bokehParamsBuf: GPUBuffer;
  private readonly spreadBook: PassBook;
  private readonly transform: Transform;
  private eyeSight?: EyeSight;
  private eyeFace?: EyeFace;
  private eye?: { readonly record: EyeRecord; readonly state: EyeState };
  private readonly glareParamsBuf: GPUBuffer;
  private readonly sensorParamsBuf: GPUBuffer;
  private readonly sourcesBuf: GPUBuffer;
  private readonly dummyBuf: GPUBuffer;

  private ghostMetaBuf?: GPUBuffer;
  private ghostPatchesBuf?: GPUBuffer;
  private otfBuf?: GPUBuffer;
  private kernelWaves?: GPUBuffer;
  private otfKey = '';
  private fftPingBuf?: GPUBuffer;
  private fftPongBuf?: GPUBuffer;
  private fftW = 0;
  private fftH = 0;

  private bokehBehindLevels: GPUBuffer[] = [];
  private bokehBeforeLevels: GPUBuffer[] = [];
  private bokehRadiiLevels: GPUBuffer[] = [];
  private bokehSpreadBuf?: GPUBuffer;
  private bokehAccumA?: GPUBuffer;
  private bokehAccumB?: GPUBuffer;
  private bokehBeforeSum?: GPUBuffer;

  private filmPass?: FilmPass;
  private planeA?: GPUBuffer;
  private planeB?: GPUBuffer;
  private auxBuf?: GPUBuffer;
  private screenBuf?: GPUBuffer;
  private meterBuf?: GPUBuffer;
  private width = 0;
  private height = 0;
  private stride = 0;
  private frameCounter = 0;

  private readonly device: GPUDevice;
  private instrument: InstrumentRecord;
  private stages: CameraStageSwitches;
  private readonly format: GPUTextureFormat;

  constructor(
    device: GPUDevice,
    instrument: InstrumentRecord = builtInInstrumentRecords().camera50!,
    stages: CameraStageSwitches = {},
    format: GPUTextureFormat = 'rgba8unorm',
    private readonly lidSkin?: SkinNumbers,
  ) {
    this.device = device;
    this.instrument = instrument;
    this.stages = stages;
    this.format = format;
    const unpackMod = device.createShaderModule({ label: 'camera unpack radiance', code: pictureBridgeSource });
    const focusMod = device.createShaderModule({ label: 'camera focus motion', code: focusMotionSource });
    const bokehMod = device.createShaderModule({ label: 'camera pyramid bokeh', code: bokehSource });
    const glareMod = device.createShaderModule({ label: 'camera ray-traced glare', code: glareSource });
    const sensorMod = device.createShaderModule({ label: 'camera sensor', code: sensorSource });
    const packMod = device.createShaderModule({ label: 'camera look pack', code: lookPackSource });

    const pipe = (module: GPUShaderModule, entryPoint: string) =>
      device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint } });

    this.unpackPipe = pipe(unpackMod, 'unpack_radiance');
    this.focusPipe = pipe(focusMod, 'camera_focus_motion');
    this.bokehApartBehindPipe = pipe(bokehMod, 'bokeh_apart_behind');
    this.bokehApartBeforePipe = pipe(bokehMod, 'bokeh_apart_before');
    this.bokehApartRadiiPipe = pipe(bokehMod, 'bokeh_apart_radii');
    this.bokehCoarserPipe = pipe(bokehMod, 'bokeh_coarser');
    this.bokehSpreadPipe = pipe(bokehMod, 'bokeh_spread_layer');
    this.bokehAccumPipe = pipe(bokehMod, 'bokeh_accumulate_level');
    this.bokehTogetherPipe = pipe(bokehMod, 'bokeh_together');
    this.glarePipe = pipe(glareMod, 'camera_glare');
    this.sensorPipe = pipe(sensorMod, 'camera_sensor');
    this.packPipe = pipe(packMod, 'pack_screen');

    const uniformUsage = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
    const storageUsage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    this.bridgeParamsBuf = device.createBuffer({ label: 'camera bridge params', size: BRIDGE_PARAMS_BYTES, usage: uniformUsage });
    this.focusParamsBuf = device.createBuffer({ label: 'camera focus params', size: FOCUS_MOTION_PARAMS_BYTES, usage: uniformUsage });
    this.bokehParamsBuf = device.createBuffer({ label: 'camera bokeh params', size: BOKEH_PARAMS_BYTES, usage: uniformUsage });
    this.glareParamsBuf = device.createBuffer({ label: 'camera glare params', size: GLARE_ATLAS_PARAMS_BYTES, usage: uniformUsage });
    this.sensorParamsBuf = device.createBuffer({ label: 'camera sensor params', size: SENSOR_PARAMS_BYTES, usage: uniformUsage });
    this.sourcesBuf = device.createBuffer({ label: 'camera bright sources', size: 64 * 32, usage: storageUsage });
    this.dummyBuf = device.createBuffer({ label: 'camera dummy storage', size: 64, usage: storageUsage });
    this.spreadBook = new PassBook(device, 'Aperture spread');
    this.transform = new Transform(device, this.spreadBook, this.dummyBuf);
  }

  get bytes(): number {
    let total = (this.planeA?.size ?? 0) + (this.planeB?.size ?? 0) + (this.auxBuf?.size ?? 0) +
      (this.screenBuf?.size ?? 0) + (this.meterBuf?.size ?? 0) +
      (this.ghostMetaBuf?.size ?? 0) + (this.ghostPatchesBuf?.size ?? 0) +
      (this.otfBuf?.size ?? 0) + (this.kernelWaves?.size ?? 0) + (this.fftPingBuf?.size ?? 0) + (this.fftPongBuf?.size ?? 0) +
      this.spreadBook.bytes + (this.eyeSight?.bytes ?? 0) +
      (this.bokehSpreadBuf?.size ?? 0) + (this.bokehAccumA?.size ?? 0) +
      (this.bokehAccumB?.size ?? 0) + (this.bokehBeforeSum?.size ?? 0) +
      this.bridgeParamsBuf.size + this.focusParamsBuf.size + this.bokehParamsBuf.size +
      this.glareParamsBuf.size + this.sensorParamsBuf.size +
      this.sourcesBuf.size + this.dummyBuf.size;
    for (const b of this.bokehBehindLevels) total += b.size;
    for (const b of this.bokehBeforeLevels) total += b.size;
    for (const b of this.bokehRadiiLevels) total += b.size;
    return total;
  }

  setInstrument(instrument: InstrumentRecord) {
    this.instrument = instrument;
  }

  setStages(stages: CameraStageSwitches) {
    this.stages = stages;
  }

  setEye(record: EyeRecord, state: EyeState) {
    this.eye = { record, state };
  }

  private dropBokehBuffers() {
    for (const b of this.bokehBehindLevels) b.destroy();
    for (const b of this.bokehBeforeLevels) b.destroy();
    for (const b of this.bokehRadiiLevels) b.destroy();
    this.bokehBehindLevels = [];
    this.bokehBeforeLevels = [];
    this.bokehRadiiLevels = [];
    this.bokehSpreadBuf?.destroy();
    this.bokehAccumA?.destroy();
    this.bokehAccumB?.destroy();
    this.bokehBeforeSum?.destroy();
    this.bokehSpreadBuf = undefined;
    this.bokehAccumA = undefined;
    this.bokehAccumB = undefined;
    this.bokehBeforeSum = undefined;
  }

  private ensureBokehBuffers(width: number, height: number) {
    if (this.bokehBehindLevels.length === BOKEH_LEVEL_COUNT && this.bokehAccumA && this.bokehAccumA.size >= width * height * 16) return;
    this.dropBokehBuffers();
    const rw = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    let lw = width;
    let lh = height;
    for (let l = 0; l < BOKEH_LEVEL_COUNT; l++) {
      const bytes = Math.max(64, lw * lh * 16);
      this.bokehBehindLevels.push(this.device.createBuffer({ label: `bokeh behind L${l}`, size: bytes, usage: rw }));
      this.bokehBeforeLevels.push(this.device.createBuffer({ label: `bokeh before L${l}`, size: bytes, usage: rw }));
      this.bokehRadiiLevels.push(this.device.createBuffer({ label: `bokeh radii L${l}`, size: bytes, usage: rw }));
      lw = Math.max(1, Math.ceil(lw / 2));
      lh = Math.max(1, Math.ceil(lh / 2));
    }
    const fullBytes = Math.max(64, width * height * 16);
    this.bokehSpreadBuf = this.device.createBuffer({ label: 'bokeh spread', size: fullBytes, usage: rw });
    this.bokehAccumA = this.device.createBuffer({ label: 'bokeh accum A', size: fullBytes, usage: rw });
    this.bokehAccumB = this.device.createBuffer({ label: 'bokeh accum B', size: fullBytes, usage: rw });
    this.bokehBeforeSum = this.device.createBuffer({ label: 'bokeh before sum', size: fullBytes, usage: rw });
  }

  private ensureFftBuffers(fftW: number, fftH: number) {
    if (this.fftW === fftW && this.fftH === fftH && this.fftPingBuf && this.fftPongBuf && this.otfBuf) return;
    this.fftPingBuf?.destroy();
    this.fftPongBuf?.destroy();
    this.otfBuf?.destroy();
    this.kernelWaves?.destroy();
    this.otfKey = '';
    this.fftW = fftW;
    this.fftH = fftH;
    const rw = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    const planeBytes = fftW * fftH * 16;
    this.fftPingBuf = this.device.createBuffer({ label: 'camera fft ping', size: planeBytes, usage: rw });
    this.fftPongBuf = this.device.createBuffer({ label: 'camera fft pong', size: planeBytes, usage: rw });
    this.kernelWaves = this.device.createBuffer({ label: 'camera fft kernel waves', size: planeBytes, usage: rw });
    this.otfBuf = this.device.createBuffer({ label: 'camera fft otf', size: planeBytes, usage: rw });
    this.spreadBook.forget();
  }

  private ensureTargets(width: number, height: number) {
    if (this.width === width && this.height === height && this.planeA && this.planeB && this.auxBuf && this.screenBuf && this.meterBuf) return;
    this.planeA?.destroy();
    this.planeB?.destroy();
    this.auxBuf?.destroy();
    this.screenBuf?.destroy();
    this.meterBuf?.destroy();
    this.dropBokehBuffers();
    this.filmPass?.destroy();
    this.filmPass = undefined;
    this.width = width;
    this.height = height;
    this.stride = Math.ceil(width / 16) * 16;
    const planeBytes = this.stride * height * 16;
    const rw = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
    this.planeA = this.device.createBuffer({ label: 'camera linear plane A', size: planeBytes, usage: rw });
    this.planeB = this.device.createBuffer({ label: 'camera linear plane B', size: planeBytes, usage: rw });
    this.auxBuf = this.device.createBuffer({ label: 'camera depth motion aux', size: planeBytes, usage: rw });
    this.screenBuf = this.device.createBuffer({ label: 'camera screen pixels', size: (1 + width * height) * 4, usage: rw });
    this.meterBuf = this.device.createBuffer({ label: 'camera screen meter', size: 260 * 4, usage: rw });
  }

  private bandsOf(scene: GpuRadianceTarget): readonly LightBand[] {
    return scene.bands.length >= 3 && typeof (scene.bands[0] as LightBand | undefined)?.wavelengthUm === 'number'
      ? (scene.bands as readonly LightBand[])
      : DEFAULT_VISIBLE_BANDS;
  }

  private encodeBokehPyramid(
    encoder: GPUCommandEncoder,
    inputPlane: GPUBuffer,
    outputPlane: GPUBuffer,
    pixelScaleArcsec: number,
    fNumber: number,
  ): void {
    this.ensureBokehBuffers(this.width, this.height);
    const prescription = prescriptionFromLensDesign(this.instrument.lens);
    const pitchMm = sensorPitchMm(this.instrument.lens.focalLengthMm, pixelScaleArcsec);
    const maxRadius = this.instrument.focus.maxBokehRadiusPx ?? 24;
    const focusM = this.instrument.focus.focusDistanceM;
    const obs = this.instrument.pupil?.centralObstructionRatio ?? 0;

    const dispatch = (
      pipe: GPUComputePipeline,
      a: GPUBuffer,
      b: GPUBuffer,
      c: GPUBuffer,
      d: GPUBuffer,
      out: GPUBuffer,
      gx: number,
      gy: number,
      paramsBuf: ArrayBuffer,
    ) => {
      this.device.queue.writeBuffer(this.bokehParamsBuf, 0, paramsBuf);
      const group = this.device.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.bokehParamsBuf } },
          { binding: 1, resource: { buffer: a } },
          { binding: 2, resource: { buffer: b } },
          { binding: 3, resource: { buffer: c } },
          { binding: 4, resource: { buffer: d } },
          { binding: 5, resource: { buffer: out } },
        ],
      });
      const pass = encoder.beginComputePass({ label: 'camera bokeh' });
      pass.setPipeline(pipe);
      pass.setBindGroup(0, group);
      pass.dispatchWorkgroups(Math.ceil(gx / 8), Math.ceil(gy / 8));
      pass.end();
    };

    const baseOpts = {
      width: this.width,
      height: this.height,
      stride: this.stride,
      level: 0,
      srcWidth: this.width,
      srcHeight: this.height,
      dstWidth: this.width,
      dstHeight: this.height,
      focusDistanceM: focusM,
      fNumber,
      pitchMm,
      maxBokehRadiusPx: maxRadius,
      isBefore: false,
      obstructionRatio: obs,
    };
    const p0 = packBokehParams(prescription, baseOpts);
    dispatch(this.bokehApartBehindPipe, inputPlane, this.auxBuf!, this.dummyBuf, this.dummyBuf, this.bokehBehindLevels[0]!, this.width, this.height, p0);
    dispatch(this.bokehApartBeforePipe, inputPlane, this.auxBuf!, this.dummyBuf, this.dummyBuf, this.bokehBeforeLevels[0]!, this.width, this.height, p0);
    dispatch(this.bokehApartRadiiPipe, inputPlane, this.auxBuf!, this.dummyBuf, this.dummyBuf, this.bokehRadiiLevels[0]!, this.width, this.height, p0);

    const dims: [number, number][] = [[this.width, this.height]];
    for (let l = 1; l < BOKEH_LEVEL_COUNT; l++) {
      const [sw, sh] = dims[l - 1]!;
      const dw = Math.max(1, Math.ceil(sw / 2));
      const dh = Math.max(1, Math.ceil(sh / 2));
      dims.push([dw, dh]);
      const pc = packBokehParams(prescription, { ...baseOpts, level: l, srcWidth: sw, srcHeight: sh, dstWidth: dw, dstHeight: dh });
      dispatch(this.bokehCoarserPipe, this.bokehBehindLevels[l - 1]!, this.dummyBuf, this.dummyBuf, this.dummyBuf, this.bokehBehindLevels[l]!, dw, dh, pc);
      dispatch(this.bokehCoarserPipe, this.bokehBeforeLevels[l - 1]!, this.dummyBuf, this.dummyBuf, this.dummyBuf, this.bokehBeforeLevels[l]!, dw, dh, pc);
      dispatch(this.bokehCoarserPipe, this.bokehRadiiLevels[l - 1]!, this.dummyBuf, this.dummyBuf, this.dummyBuf, this.bokehRadiiLevels[l]!, dw, dh, pc);
    }

    const runLayer = (isBefore: boolean): GPUBuffer => {
      const levels = isBefore ? this.bokehBeforeLevels : this.bokehBehindLevels;
      encoder.clearBuffer(this.bokehAccumA!, 0, this.width * this.height * 16);
      let accSrc = this.bokehAccumA!;
      let accDst = this.bokehAccumB!;
      for (let l = 0; l < BOKEH_LEVEL_COUNT; l++) {
        const [lw, lh] = dims[l]!;
        const ps = packBokehParams(prescription, { ...baseOpts, level: l, srcWidth: lw, srcHeight: lh, dstWidth: lw, dstHeight: lh, isBefore });
        dispatch(this.bokehSpreadPipe, levels[l]!, this.bokehRadiiLevels[l]!, this.dummyBuf, this.dummyBuf, this.bokehSpreadBuf!, lw, lh, ps);
        dispatch(this.bokehAccumPipe, accSrc, this.bokehSpreadBuf!, this.dummyBuf, this.dummyBuf, accDst, this.width, this.height, ps);
        [accSrc, accDst] = [accDst, accSrc];
      }
      if (isBefore) {
        encoder.copyBufferToBuffer(accSrc, 0, this.bokehBeforeSum!, 0, this.width * this.height * 16);
        return this.bokehBeforeSum!;
      }
      return accSrc;
    };

    const beforeSum = runLayer(true);
    const behindSum = runLayer(false);
    dispatch(this.bokehTogetherPipe, inputPlane, behindSum, beforeSum, this.bokehRadiiLevels[0]!, outputPlane, this.width, this.height, p0);
  }

  private encodeFftDiffraction(encoder: GPUCommandEncoder, inputPlane: GPUBuffer, outputPlane: GPUBuffer, psfRgb: Float32Array, psfSize: number, cacheKey: string): void {
    const reach = psfSize >> 1;
    const size = [nextPowerOfTwo(this.width + reach), nextPowerOfTwo(this.height + reach)] as const;
    this.ensureFftBuffers(...size);
    const plane = (buffer: GPUBuffer) => ({ buffer, width: this.width, height: this.height, stride: this.stride });
    const fullKey = `${cacheKey}|${size.join('x')}`;
    if (this.otfKey !== fullKey) {
      this.device.queue.writeBuffer(this.otfBuf!, 0, spreadOnGrid(psfRgb, psfSize, ...size));
      [this.kernelWaves, this.otfBuf] = this.transform.waves(encoder, this.otfBuf!, this.kernelWaves!, size, -1);
      this.otfKey = fullKey;
    }
    const [waves] = this.transform.spread(encoder, plane(inputPlane), this.kernelWaves!, [this.fftPingBuf!, this.fftPongBuf!], size);
    this.transform.unpack(encoder, waves, size, plane(outputPlane));
    this.spreadBook.upload();
  }

  private lampsOf(scene: GpuRadianceTarget, pixelScaleArcsec: number): readonly GpuBrightSource[] {
    const [r0, r1, r2, g0, g1, g2, b0, b1, b2] = spectralProjectionRows(this.instrument, this.bandsOf(scene));
    const pixelSr = ((pixelScaleArcsec * Math.PI) / 648000) ** 2;
    const projected = (scene.lamps ?? []).map(({ xPx, yPx, depthM, wattsPerM2: [a, b, c] }): GpuBrightSource => ({
      xPx, yPx, depthM, fluxRgb: [Math.max(0, r0 * a + r1 * b + r2 * c) / pixelSr, Math.max(0, g0 * a + g1 * b + g2 * c) / pixelSr, Math.max(0, b0 * a + b1 * b + b2 * c) / pixelSr],
    }));
    return [...(scene.sources ?? []), ...projected];
  }

  encodeEyeFromFront(encoder: GPUCommandEncoder, moment: bigint, pupilMm: number, size: readonly [number, number], output: GPUBuffer): Answer<GPUBuffer> {
    if (this.instrument.medium.kind !== 'eye') return failed({ kind: 'nothing-there', address: this.instrument.id, what: 'an eye' });
    if (!this.lidSkin) return failed({ kind: 'part-not-in-yet', what: 'scattering and loss of living skin' });
    this.eyeFace ??= new EyeFace(this.device, this.lidSkin);
    const { record, state } = this.eye ?? eyeOfMedium(this.instrument.medium);
    this.eyeFace.encode(encoder, record, { ...state, momentS: Number(moment) * 1e-6 }, pupilMm, size, output);
    return succeeded(output);
  }

  private encodeEye(encoder: GPUCommandEncoder, scene: GpuRadianceTarget, step: GpuCameraStep, sources: readonly GpuBrightSource[], pixelScaleArcsec: number, adaptingCdM2: number, input: GPUBuffer, output: GPUBuffer): void {
    if (this.instrument.medium.kind !== 'eye') return;
    this.eyeSight ??= new EyeSight(this.device, this.lidSkin);
    const { record, state } = this.eye ?? eyeOfMedium(this.instrument.medium);
    this.eyeSight.encode(encoder, record, { ...state, momentS: Number(step.moment) * 1e-6 }, {
      plane: { buffer: input, width: this.width, height: this.height, stride: this.stride },
      pixelRad: (pixelScaleArcsec * Math.PI) / 648000, lamps: sources, meanRgb: scene.meanRgb ?? [0, 0, 0], adaptingCdM2,
    }, output);
  }

  optics(scene: GpuRadianceTarget, step: GpuCameraStep): Answer<BridgeOptical> {
    this.ensureTargets(scene.width, scene.height);
    const bands = this.bandsOf(scene);
    const exposure = this.instrument.exposure;
    const refCdM2 = (12.5 * exposure.fNumber * exposure.fNumber) / Math.max(1e-9, exposure.iso * exposure.exposureS);
    const useFilm = this.instrument.medium.kind === 'film' && this.stages.medium !== false;
    const bridgeBuf = packBridgeParams(this.instrument, this.stages, {
      width: this.width,
      height: this.height,
      stride: this.stride,
      alreadySrgb: useFilm,
      refGreyCdM2: refCdM2,
      bands,
    });
    this.device.queue.writeBuffer(this.bridgeParamsBuf, 0, bridgeBuf);
    step.encoder.clearBuffer(this.meterBuf!, 0, 260 * 4);

    const groupsX = Math.ceil(this.width / 8);
    const groupsY = Math.ceil(this.height / 8);

    const unpackGroup = this.device.createBindGroup({
      layout: this.unpackPipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.bridgeParamsBuf } },
        { binding: 1, resource: { buffer: scene.buffer } },
        { binding: 2, resource: { buffer: this.planeA! } },
        { binding: 3, resource: { buffer: this.meterBuf! } },
        { binding: 4, resource: { buffer: this.auxBuf! } },
      ],
    });
    const unpackPass = step.encoder.beginComputePass({ label: 'camera unpack radiance' });
    unpackPass.setPipeline(this.unpackPipe);
    unpackPass.setBindGroup(0, unpackGroup);
    unpackPass.dispatchWorkgroups(groupsX, groupsY);
    unpackPass.end();

    let current = this.planeA!;
    let spare = this.planeB!;
    const pixelScaleArcsec = scene.pixelScaleArcsec ?? defaultPixelScaleArcsec(this.instrument, this.width);
    const activeF = Math.max(
      this.instrument.lens.fNumberRange[0],
      Math.min(this.instrument.lens.fNumberRange[1], this.instrument.focus.fNumber ?? exposure.fNumber),
    );

    if (this.stages.focus !== false && Number.isFinite(this.instrument.focus.focusDistanceM)) {
      this.encodeBokehPyramid(step.encoder, current, spare, pixelScaleArcsec, activeF);
      [current, spare] = [spare, current];
    }

    const focusPack = packFocusMotionParams(this.instrument, { ...this.stages, focus: false }, {
      width: this.width,
      height: this.height,
      stride: this.stride,
      pixelScaleArcsec,
      exposureS: exposure.exposureS,
      fNumber: activeF,
    });
    if (focusPack.active) {
      this.device.queue.writeBuffer(this.focusParamsBuf, 0, focusPack.buffer);
      const focusGroup = this.device.createBindGroup({
        layout: this.focusPipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.focusParamsBuf } },
          { binding: 1, resource: { buffer: current } },
          { binding: 2, resource: { buffer: this.auxBuf! } },
          { binding: 3, resource: { buffer: spare } },
        ],
      });
      const focusPass = step.encoder.beginComputePass({ label: 'camera motion' });
      focusPass.setPipeline(this.focusPipe);
      focusPass.setBindGroup(0, focusGroup);
      focusPass.dispatchWorkgroups(groupsX, groupsY);
      focusPass.end();
      [current, spare] = [spare, current];
    }

    const sources = this.lampsOf(scene, pixelScaleArcsec);
    if (this.instrument.medium.kind === 'eye' && this.stages.lensAndStars !== false) {
      this.encodeEye(step.encoder, scene, step, sources, pixelScaleArcsec, scene.adaptingCdM2 ?? refCdM2, current, spare);
      [current, spare] = [spare, current];
    }
    const diffPlan = buildDiffractionPlanForInstrument(this.instrument, {
      fNumber: activeF,
      pixelScaleArcsec,
      bands,
      enabled: this.stages.lensAndStars !== false,
    });
    if (diffPlan.active) {
      this.encodeFftDiffraction(step.encoder, current, spare, diffPlan.nearPsfRgb, diffPlan.nearSize, diffPlan.cacheKey);
      [current, spare] = [spare, current];
    }

    const prescription = prescriptionFromLensDesign(this.instrument.lens);
    const glarePack = packRayTracedGlareBuffers(prescription, {
      width: this.width,
      height: this.height,
      stride: this.stride,
      fNumber: activeF,
      pixelScaleArcsec,
      meanRgb: scene.meanRgb ?? [0, 0, 0],
      sources: sources.slice(0, 64),
      bands,
      enabled: this.stages.lensAndStars !== false,
    });
    if (glarePack.active) {
      const storageUsage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
      if (!this.ghostMetaBuf || this.ghostMetaBuf.size < glarePack.metaBuffer.byteLength) {
        this.ghostMetaBuf?.destroy();
        this.ghostMetaBuf = this.device.createBuffer({ label: 'camera ghost meta', size: Math.max(64, glarePack.metaBuffer.byteLength), usage: storageUsage });
      }
      if (!this.ghostPatchesBuf || this.ghostPatchesBuf.size < glarePack.patchesBuffer.byteLength) {
        this.ghostPatchesBuf?.destroy();
        this.ghostPatchesBuf = this.device.createBuffer({ label: 'camera ghost patches', size: Math.max(64, glarePack.patchesBuffer.byteLength), usage: storageUsage });
      }
      this.device.queue.writeBuffer(this.glareParamsBuf, 0, glarePack.paramsBuffer);
      this.device.queue.writeBuffer(this.ghostMetaBuf, 0, glarePack.metaBuffer.buffer, glarePack.metaBuffer.byteOffset, glarePack.metaBuffer.byteLength);
      this.device.queue.writeBuffer(this.ghostPatchesBuf, 0, glarePack.patchesBuffer.buffer, glarePack.patchesBuffer.byteOffset, glarePack.patchesBuffer.byteLength);
      this.device.queue.writeBuffer(this.sourcesBuf, 0, glarePack.sourcesBuffer.buffer, glarePack.sourcesBuffer.byteOffset, Math.min(this.sourcesBuf.size, glarePack.sourcesBuffer.byteLength));

      const glareGroup = this.device.createBindGroup({
        layout: this.glarePipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.glareParamsBuf } },
          { binding: 1, resource: { buffer: current } },
          { binding: 2, resource: { buffer: this.ghostMetaBuf } },
          { binding: 3, resource: { buffer: this.ghostPatchesBuf } },
          { binding: 4, resource: { buffer: this.sourcesBuf } },
          { binding: 5, resource: { buffer: spare } },
        ],
      });
      const glarePass = step.encoder.beginComputePass({ label: 'camera ray-traced glare' });
      glarePass.setPipeline(this.glarePipe);
      glarePass.setBindGroup(0, glareGroup);
      glarePass.dispatchWorkgroups(groupsX, groupsY);
      glarePass.end();
      [current, spare] = [spare, current];
    }

    return succeeded({ scene, plane: current, width: this.width, height: this.height, stride: this.stride, pixelScaleArcsec });
  }

  sensor(image: BridgeOptical, step: GpuCameraStep): Answer<BridgeSignal> {
    const exposure = this.instrument.exposure;
    const refCdM2 = (12.5 * exposure.fNumber * exposure.fNumber) / Math.max(1e-9, exposure.iso * exposure.exposureS);
    const sensorPack = packSensorParams(this.instrument, this.stages, {
      width: image.width,
      height: image.height,
      stride: image.stride,
      pixelScaleArcsec: image.pixelScaleArcsec,
      exposureS: exposure.exposureS,
      fNumber: exposure.fNumber,
      stackCount: exposure.stackCount,
      seed: Number(step.moment & 0xffffffffn),
      bands: this.bandsOf(image.scene),
    });

    let outPlane = image.plane;
    if (sensorPack.active) {
      const target = image.plane === this.planeA ? this.planeB! : this.planeA!;
      this.device.queue.writeBuffer(this.sensorParamsBuf, 0, sensorPack.buffer);
      const group = this.device.createBindGroup({
        layout: this.sensorPipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.sensorParamsBuf } },
          { binding: 1, resource: { buffer: image.plane } },
          { binding: 2, resource: { buffer: target } },
        ],
      });
      const pass = step.encoder.beginComputePass({ label: 'camera sensor' });
      pass.setPipeline(this.sensorPipe);
      pass.setBindGroup(0, group);
      pass.dispatchWorkgroups(Math.ceil(image.width / 8), Math.ceil(image.height / 8));
      pass.end();
      outPlane = target;
    }

    return succeeded({
      ...image,
      plane: outPlane,
      useFilm: this.instrument.medium.kind === 'film' && this.stages.medium !== false,
      refCdM2,
    });
  }

  film(signal: BridgeSignal, step: GpuCameraStep): Answer<BridgeDeveloped> {
    if (!signal.useFilm) {
      return succeeded({ ...signal, outputPlane: signal.plane, alreadySrgb: false });
    }
    this.filmPass ??= new FilmPass(this.device, signal.width, signal.height, this.format);
    const frame = filmFrameForGpuChain(this.instrument, this.frameCounter++, step.moment);
    const filmStages: FilmStageSwitches = {
      halation: this.stages.medium !== false,
      lens: this.stages.lensAndStars !== false,
      leaks: this.stages.medium !== false,
      grain: this.stages.medium !== false && !(this.instrument.exposure.freezeNoise ?? false),
      development: this.stages.development !== false,
      scan: this.stages.output !== false,
    };
    this.filmPass.encodeFromBuffer(step.encoder, signal.plane, undefined, frame, undefined, true, Number(step.moment) * 1e-6, filmStages);
    return succeeded({
      ...signal,
      outputPlane: this.filmPass.outputBuffer,
      alreadySrgb: filmStages.scan !== false,
    });
  }

  look(developed: BridgeDeveloped, step: GpuCameraStep): Answer<GpuScreenTarget> {
    const bridgeBuf = packBridgeParams(this.instrument, this.stages, {
      width: this.width,
      height: this.height,
      stride: this.stride,
      alreadySrgb: developed.alreadySrgb,
      refGreyCdM2: developed.refCdM2,
      bands: this.bandsOf(developed.scene),
    });
    this.device.queue.writeBuffer(this.bridgeParamsBuf, 0, bridgeBuf);
    const group = this.device.createBindGroup({
      layout: this.packPipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.bridgeParamsBuf } },
        { binding: 1, resource: { buffer: developed.outputPlane } },
        { binding: 2, resource: { buffer: this.screenBuf! } },
      ],
    });
    const pass = step.encoder.beginComputePass({ label: 'camera pack screen' });
    pass.setPipeline(this.packPipe);
    pass.setBindGroup(0, group);
    pass.dispatchWorkgroups(Math.ceil(this.width / 8), Math.ceil(this.height / 8));
    pass.end();
    return succeeded({
      width: this.width,
      height: this.height,
      buffer: this.screenBuf!,
      meter: this.meterBuf!,
    });
  }

  destroy() {
    this.filmPass?.destroy();
    this.filmPass = undefined;
    this.dropBokehBuffers();
    this.planeA?.destroy();
    this.planeB?.destroy();
    this.auxBuf?.destroy();
    this.screenBuf?.destroy();
    this.meterBuf?.destroy();
    this.ghostMetaBuf?.destroy();
    this.ghostPatchesBuf?.destroy();
    this.otfBuf?.destroy();
    this.fftPingBuf?.destroy();
    this.fftPongBuf?.destroy();
    this.bridgeParamsBuf.destroy();
    this.focusParamsBuf.destroy();
    this.bokehParamsBuf.destroy();
    this.kernelWaves?.destroy();
    this.eyeSight?.destroy();
    this.eyeFace?.destroy();
    this.spreadBook.destroy();
    this.glareParamsBuf.destroy();
    this.sensorParamsBuf.destroy();
    this.sourcesBuf.destroy();
    this.dummyBuf.destroy();
  }
}

export function createGpuCameraChain(
  device: GPUDevice,
  instrument?: InstrumentRecord,
  stages?: CameraStageSwitches,
  format?: GPUTextureFormat,
  lidSkin?: SkinNumbers,
): CameraPictureChain {
  return new CameraPictureChain(device, instrument, stages, format, lidSkin);
}
