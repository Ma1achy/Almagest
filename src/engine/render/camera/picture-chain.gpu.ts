import { attempt, failed, succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import { FilmPass, type FilmStageSwitches } from '../film/pass.gpu';
import { REC709_LUMA } from '../../../core/physics/light/srgb.twin';
import neutralFilmWgsl from '../shaders/neutral-film.wgsl?raw';
import srgbWgsl from '../shaders/srgb.wgsl?raw';
import { blursOverRad, needsDefocus } from './lens/defocus';
import { DefocusPass, type RearLayer } from './lens/defocus.gpu';
import { DEFAULT_VISIBLE_BANDS, type LightBand } from './capture/input';
import { builtInInstrumentRecords } from './capture/presets';
import type { CameraStageSwitches, EyeMediumRecord, InstrumentRecord } from './capture/records';
import {
  GLARE_ATLAS_PARAMS_BYTES,
  buildDiffractionPlanForInstrument,
  nextPowerOfTwo,
  packRayTracedGlareBuffers,
  spreadOnGrid,
} from './lens/gpu-pack';
import { eyeLives, pupilSeenMm, stateOf, type EyeLife } from './lens/eye/alive';
import { eyeOfMedium, type EyeRecord, type EyeState } from './lens/eye/record';
import { EyeSenses } from './lens/eye/senses.gpu';
import { EyeSight, type EyeScene } from './lens/eye/sight.gpu';
import { PassBook, Pipelines, type Made } from './lens/passes.gpu';
import { Glance, type LampSpot } from './meter/glance.gpu';
import { METER_WORDS, noDarker, stretchNoDarker, type MeterReading } from './meter/histogram';
import { asExposed, cameraFollows, type CameraNow } from './meter/programme';
import { MeterTap } from './meter/tap.gpu';
import { prescriptionFromLensDesign } from './lens/prescription';
import { Transform } from './lens/transform.gpu';
import bridgeWgsl from './picture-bridge.wgsl?raw';
import spreadWgsl from '../shaders/spread.wgsl?raw';
import unsoundWgsl from '../shaders/unsound.wgsl?raw';
import focusMotionWgsl from './shaders/focus-motion.wgsl?raw';
import glareWgsl from './shaders/glare.wgsl?raw';
import lookPackWgsl from './shaders/look-pack.wgsl?raw';
import numbersWgsl from '../../../core/math/numbers.wgsl?raw';
import photositeWgsl from './shaders/photosite.wgsl?raw';
import sensorWgsl from './shaders/sensor.wgsl?raw';
import { packPhotosite, PHOTOSITE_PARAMS_BYTES, PHOTOSITE_PASSES } from './photosite';
import {
  BRIDGE_PARAMS_BYTES,
  FOCUS_MOTION_PARAMS_BYTES,
  SENSOR_PARAMS_BYTES,
  filmFrameForGpuChain,
  eyeColourSense,
  packBridgeParams,
  packFocusMotionParams,
  packSensorParams,
  spectralProjectionRows,
  type GpuBrightSource,
  type Projection3,
} from './picture-layout';

export const pictureBridgeSource = srgbWgsl + unsoundWgsl + spreadWgsl + bridgeWgsl;
export const focusMotionSource = focusMotionWgsl;
export const glareSource = glareWgsl;
export const sensorSource = numbersWgsl + sensorWgsl;
export const lookPackSource = numbersWgsl + srgbWgsl + neutralFilmWgsl + lookPackWgsl;

export interface GpuRadianceTarget {
  readonly width: number;
  readonly height: number;
  readonly bands: readonly unknown[];
  readonly channels: number;
  readonly buffer: GPUBuffer;
  readonly bytes: number;
  readonly pixelScaleArcsec?: number;
  readonly nearestDepthM?: number;
  readonly meanRgb?: readonly [number, number, number];
  readonly adaptingCdM2?: number;
  readonly expected?: MeterReading;
  readonly viewerS?: number;
  readonly sources?: readonly GpuBrightSource[];
  readonly behind?: RearLayer;
  readonly projection?: Projection3;
  readonly spots?: readonly LampSpot[];
}

export interface LampSeen {
  readonly xPx: number;
  readonly yPx: number;
  readonly depthM: number;
  readonly wattsPerM2: readonly [number, number, number];
  readonly radiusRad?: number;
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

// source: ESTIMATE: a lit room, for the one frame before the meter has been read
const LEAST_BLUR_PX = 0.3, MOST_EYE_WAITS = 60, BEFORE_METERED_CDM2 = 100, REST_CDM2 = BEFORE_METERED_CDM2;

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
  private readonly unpackPipe: Made;
  private readonly focusPipe: Made;
  private defocus?: DefocusPass;
  private readonly glarePipe: Made;
  private readonly photositePipe: Made;
  private readonly photositeParams: readonly GPUBuffer[];
  private readonly sensorPipe: Made;
  private readonly packPipe: Made;
  private readonly pipelines: Pipelines;
  private readonly glance: Glance;

  private readonly bridgeParamsBuf: GPUBuffer;
  private readonly focusParamsBuf: GPUBuffer;
  private readonly spreadBook: PassBook;
  private readonly transform: Transform;
  private eyeSight?: EyeSight;
  private eyeSenses?: EyeSenses;
  private eye?: { readonly record: EyeRecord; readonly state?: EyeState };
  private life?: EyeLife;
  private unmetered = false;
  private eyeRuns = 0;
  private readonly meterTap: MeterTap;
  private reading?: MeterReading;
  private expected?: MeterReading;
  private chosen: InstrumentRecord;
  private driven?: CameraNow;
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
    private readonly page?: { readonly wake: () => void; readonly stir: () => void },
  ) {
    this.device = device;
    this.instrument = this.chosen = instrument;
    this.stages = stages;
    this.format = format;
    this.pipelines = new Pipelines(device, page?.wake);
    this.meterTap = new MeterTap(device, page?.stir);
    this.glance = new Glance(device, this.pipelines);
    const unpackMod = device.createShaderModule({ label: 'camera unpack radiance', code: pictureBridgeSource });
    const focusMod = device.createShaderModule({ label: 'camera focus motion', code: focusMotionSource });
    const glareMod = device.createShaderModule({ label: 'camera ray-traced glare', code: glareSource });
    const sensorMod = device.createShaderModule({ label: 'camera sensor', code: sensorSource });
    const packMod = device.createShaderModule({ label: 'camera look pack', code: lookPackSource });

    const pipe = (module: GPUShaderModule, entryPoint: string) =>
      this.pipelines.of(`camera ${entryPoint}`, { layout: 'auto', compute: { module, entryPoint } });

    this.unpackPipe = pipe(unpackMod, 'unpack_radiance');
    this.focusPipe = pipe(focusMod, 'camera_focus_motion');
    this.glarePipe = pipe(glareMod, 'camera_glare');
    this.photositePipe = pipe(device.createShaderModule({ label: 'camera photosite', code: photositeWgsl }), 'camera_photosite');
    this.sensorPipe = pipe(sensorMod, 'camera_sensor');
    this.packPipe = pipe(packMod, 'pack_screen');

    const uniformUsage = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
    const storageUsage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    this.bridgeParamsBuf = device.createBuffer({ label: 'camera bridge params', size: BRIDGE_PARAMS_BYTES, usage: uniformUsage });
    this.focusParamsBuf = device.createBuffer({ label: 'camera focus params', size: FOCUS_MOTION_PARAMS_BYTES, usage: uniformUsage });
    this.glareParamsBuf = device.createBuffer({ label: 'camera glare params', size: GLARE_ATLAS_PARAMS_BYTES, usage: uniformUsage });
    this.photositeParams = Array.from({ length: PHOTOSITE_PASSES }, () => device.createBuffer({ label: 'camera photosite params', size: PHOTOSITE_PARAMS_BYTES, usage: uniformUsage }));
    this.sensorParamsBuf = device.createBuffer({ label: 'camera sensor params', size: SENSOR_PARAMS_BYTES, usage: uniformUsage });
    this.sourcesBuf = device.createBuffer({ label: 'camera bright sources', size: 64 * 32, usage: storageUsage });
    this.dummyBuf = device.createBuffer({ label: 'camera dummy storage', size: 64, usage: storageUsage });
    this.spreadBook = new PassBook(device, 'Aperture spread', this.pipelines);
    this.transform = new Transform(device, this.spreadBook, this.dummyBuf);
    if (page) this.openLater();
  }

  private openLater(): void {
    if (this.chosen.medium.kind === 'eye') {
      this.eyeSight = new EyeSight(this.device, this.pipelines, true);
      this.eyeSenses = new EyeSenses(this.device, this.pipelines);
    } else if (prescriptionFromLensDesign(this.chosen.lens)) this.defocus = new DefocusPass(this.device, this.pipelines);
  }

  get open(): boolean { return this.pipelines.ready; }
  get fault(): string | undefined { return this.pipelines.fault ?? this.meterTap.fault?.why; }
  get glanced() { return this.meterTap.glanced; }

  get bytes(): number {
    const total = (this.planeA?.size ?? 0) + (this.planeB?.size ?? 0) + (this.auxBuf?.size ?? 0) +
      (this.screenBuf?.size ?? 0) + (this.meterBuf?.size ?? 0) +
      (this.ghostMetaBuf?.size ?? 0) + (this.ghostPatchesBuf?.size ?? 0) +
      (this.otfBuf?.size ?? 0) + (this.kernelWaves?.size ?? 0) + (this.fftPingBuf?.size ?? 0) + (this.fftPongBuf?.size ?? 0) +
      this.spreadBook.bytes + this.glance.bytes + (this.eyeSight?.bytes ?? 0) + (this.eyeSenses?.bytes ?? 0) + this.meterTap.bytes + (this.defocus?.bytes ?? 0) +
      this.bridgeParamsBuf.size + this.focusParamsBuf.size + this.glareParamsBuf.size + this.sensorParamsBuf.size +
      this.sourcesBuf.size + this.dummyBuf.size;
    return total;
  }

  setInstrument(instrument: InstrumentRecord) {
    this.instrument = this.chosen = instrument;
    this.driven = undefined;
  }

  setStages(stages: CameraStageSwitches) {
    this.stages = stages;
  }

  get eyeWaiting(): number { return this.eyeSight?.waiting ?? 0; }
  get eyeWaitsForFirst(): boolean { return !!this.eyeSight && !this.eyeSight.finedOnce && this.eyeRuns < MOST_EYE_WAITS; }
  get usualCdM2(): number | undefined { return this.reading?.usualCdM2; }

  setEye(record: EyeRecord, state?: EyeState) {
    this.eye = { record, state };
    this.life = undefined;
  }

  get eyeNow(): EyeLife | undefined { return this.life; }
  get cameraNow(): CameraNow | undefined { return this.driven; }

  private get metersItself(): boolean {
    const { medium, exposure: { program } } = this.chosen;
    return medium.kind === 'eye' || (program !== 'M' && program !== 'replay');
  }

  private liveOn(scene: GpuRadianceTarget, step: GpuCameraStep, pixelScaleArcsec: number): void {
    this.meterTap.collect();
    this.reading = this.meterTap.latest ? noDarker(this.meterTap.latest, scene.expected) : scene.expected;
    this.expected = scene.expected;
    const { reading } = this, momentS = scene.viewerS ?? Number(step.moment) * 1e-6, { medium } = this.chosen;
    if (medium.kind === 'eye') {
      const metered = scene.adaptingCdM2 ?? reading?.usualCdM2, usual = metered ?? BEFORE_METERED_CDM2;
      if (this.unmetered) this.life = undefined;
      this.unmetered = metered === undefined;
      const { record } = this.eye ?? eyeOfMedium(medium), pixelRad = (pixelScaleArcsec * Math.PI) / 648000;
      const lamps = (scene.sources ?? []).map(({ xPx, yPx, fluxRgb: [r, g, b] }) => ({
        lux: Math.max(0, REC709_LUMA[0]! * r + REC709_LUMA[1]! * g + REC709_LUMA[2]! * b) * pixelRad * pixelRad,
        fromGazeDeg: (Math.atan(Math.hypot(xPx - scene.width / 2, yPx - scene.height / 2) * pixelRad) * 180) / Math.PI,
      }));
      const light = { fieldCdM2: reading?.meteredCdM2 ?? usual, usualCdM2: usual, rodShare: eyeColourSense(this.chosen).rodShare, lamps };
      this.life = eyeLives(record, this.life, light, momentS, medium.adaptationSpeed);
    } else if (reading && this.metersItself) {
      this.driven = cameraFollows(this.chosen, this.driven, reading, momentS);
      this.instrument = asExposed(this.chosen, this.driven);
    }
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
    this.meterBuf = this.device.createBuffer({ label: 'camera screen meter', size: METER_WORDS * 4, usage: rw });
  }

  private bandsOf(scene: GpuRadianceTarget): readonly LightBand[] {
    return scene.bands.length >= 3 && typeof (scene.bands[0] as LightBand | undefined)?.wavelengthUm === 'number'
      ? (scene.bands as readonly LightBand[])
      : DEFAULT_VISIBLE_BANDS;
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

  brightSource({ xPx, yPx, depthM, radiusRad = 0, wattsPerM2: [a, b, c] }: LampSeen, pixelScaleArcsec: number, rows: Projection3 = spectralProjectionRows(this.instrument, DEFAULT_VISIBLE_BANDS)): GpuBrightSource {
    const [r0, r1, r2, g0, g1, g2, b0, b1, b2] = rows;
    const pixelSr = ((pixelScaleArcsec * Math.PI) / 648000) ** 2;
    const projected = (x: number, y: number, z: number) => Math.max(0, x * a + y * b + z * c) / pixelSr;
    return { xPx, yPx, depthM, fluxRgb: [projected(r0, r1, r2), projected(g0, g1, g2), projected(b0, b1, b2)], radiusPx: radiusRad / Math.sqrt(pixelSr) };
  }

  encodeEyeOpening(encoder: GPUCommandEncoder, size: readonly [number, number], output: GPUBuffer): Answer<GPUBuffer> {
    if (this.instrument.medium.kind !== 'eye') return failed({ kind: 'nothing-there', address: this.instrument.id, what: 'an eye' });
    const { record } = this.eye ?? eyeOfMedium(this.instrument.medium);
    return this.eyeSight?.encodeOpening(encoder, record, size, output) ? succeeded(output) : failed({ kind: 'nothing-there', address: this.instrument.id, what: 'a picture seen through this eye yet' });
  }

  private eyeSeen(medium: EyeMediumRecord, scene: GpuRadianceTarget, step: GpuCameraStep): { readonly eye: EyeRecord; readonly state: EyeState } {
    const own = eyeOfMedium(medium), { record, state: held } = this.eye ?? { record: own.record }, { life } = this;
    const state = held ?? (life ? stateOf(record, life) : own.state), eye = life && !held ? { ...record, pupilMm: record.pupilMm ?? pupilSeenMm(life) } : record;
    return { eye, state: { ...state, momentS: scene.viewerS ?? Number(step.moment) * 1e-6 } };
  }

  private eyeScene(scene: GpuRadianceTarget, sources: readonly GpuBrightSource[], pixelScaleArcsec: number, adaptingCdM2: number, input: GPUBuffer): EyeScene {
    return {
      plane: { buffer: input, width: this.width, height: this.height, stride: this.stride },
      pixelRad: (pixelScaleArcsec * Math.PI) / 648000, sources, meanRgb: scene.meanRgb ?? [0, 0, 0], adaptingCdM2,
    };
  }

  getsReady(scene: GpuRadianceTarget, step: GpuCameraStep): boolean {
    const metered = !!this.meterTap.latest || !!this.meterTap.fault, pixelScaleArcsec = scene.pixelScaleArcsec ?? defaultPixelScaleArcsec(this.chosen, scene.width);
    this.ensureTargets(scene.width, scene.height);
    this.liveOn(scene, step, pixelScaleArcsec);
    if (!metered) {
      this.unpack(scene, step);
      return true;
    }
    const { medium } = this.instrument;
    if (medium.kind !== 'eye' || !this.eyeSight) return false;
    const { eye, state } = this.eyeSeen(medium, scene, step);
    return !this.eyeSight.opens(step.encoder, eye, state, this.eyeScene(scene, [], pixelScaleArcsec, REST_CDM2, this.planeA!));
  }

  private unpack(scene: GpuRadianceTarget, step: GpuCameraStep): { readonly bands: readonly LightBand[]; readonly refCdM2: number } {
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
      projection: scene.projection,
    });
    this.device.queue.writeBuffer(this.bridgeParamsBuf, 0, bridgeBuf);
    step.encoder.clearBuffer(this.meterBuf!, 0, METER_WORDS * 4);

    const groupsX = Math.ceil(this.width / 8);
    const groupsY = Math.ceil(this.height / 8);

    const unpackGroup = this.device.createBindGroup({
      layout: this.unpackPipe.pipeline!.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.bridgeParamsBuf } },
        { binding: 1, resource: { buffer: scene.buffer } },
        { binding: 2, resource: { buffer: this.planeA! } },
        { binding: 3, resource: { buffer: this.meterBuf! } },
        { binding: 4, resource: { buffer: this.auxBuf! } },
      ],
    });
    const unpackPass = step.encoder.beginComputePass({ label: 'camera unpack radiance' });
    unpackPass.setPipeline(this.unpackPipe.pipeline!);
    unpackPass.setBindGroup(0, unpackGroup);
    unpackPass.dispatchWorkgroups(groupsX, groupsY);
    unpackPass.end();
    const { spots } = scene;
    if (spots) this.glance.encode(step.encoder, { buffer: this.planeA!, width: this.width, height: this.height, stride: this.stride }, this.auxBuf!, spots);
    if (this.metersItself || spots) this.meterTap.copy(step.encoder, this.meterBuf!, [this.width, this.height], spots && { out: this.glance.out, spots });
    return { bands, refCdM2 };
  }

  optics(scene: GpuRadianceTarget, step: GpuCameraStep): Answer<BridgeOptical> {
    this.ensureTargets(scene.width, scene.height);
    this.liveOn(scene, step, scene.pixelScaleArcsec ?? defaultPixelScaleArcsec(this.chosen, scene.width));
    const { bands, refCdM2 } = this.unpack(scene, step), { exposure } = this.instrument;
    const groupsX = Math.ceil(this.width / 8), groupsY = Math.ceil(this.height / 8);

    let current = this.planeA!;
    let spare = this.planeB!;
    const pixelScaleArcsec = scene.pixelScaleArcsec ?? defaultPixelScaleArcsec(this.instrument, this.width);
    const activeF = Math.max(
      this.instrument.lens.fNumberRange[0],
      Math.min(this.instrument.lens.fNumberRange[1], this.instrument.focus.fNumber ?? exposure.fNumber),
    );

    const prescription = prescriptionFromLensDesign(this.instrument.lens);
    const focusDistanceM = this.instrument.focus.focusDistanceM;
    const blurRad = scene.nearestDepthM === undefined ? Infinity : blursOverRad(this.instrument.lens.focalLengthMm / 1000 / activeF, focusDistanceM, scene.nearestDepthM);
    const defocus = this.stages.focus !== false && needsDefocus(prescription, focusDistanceM, scene.nearestDepthM) && blurRad > LEAST_BLUR_PX * (pixelScaleArcsec * Math.PI) / 648000;
    if (defocus) {
      const exposed = attempt(() => {
        this.defocus ??= new DefocusPass(this.device);
        return this.defocus.encode(step.encoder, current, this.auxBuf!, spare, {
          lens: prescription, sources: scene.sources ?? [],
          settings: {
            width: this.width, height: this.height, stride: this.stride, focusDistanceM, pixelScaleArcsec, fNumber: activeF, bands,
            nearestDepthM: scene.nearestDepthM,
          },
        }, scene.behind);
      }, cause => ({ kind: 'not-loaded', face: 'camera optics', why: String(cause) } as const));
      if (!exposed.ok) return exposed;
      if (!exposed.value.ok) return exposed.value;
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
        layout: this.focusPipe.pipeline!.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.focusParamsBuf } },
          { binding: 1, resource: { buffer: current } },
          { binding: 2, resource: { buffer: this.auxBuf! } },
          { binding: 3, resource: { buffer: spare } },
        ],
      });
      const focusPass = step.encoder.beginComputePass({ label: 'camera motion' });
      focusPass.setPipeline(this.focusPipe.pipeline!);
      focusPass.setBindGroup(0, focusGroup);
      focusPass.dispatchWorkgroups(groupsX, groupsY);
      focusPass.end();
      [current, spare] = [spare, current];
    }

    const sources = scene.sources ?? [];
    if (this.instrument.medium.kind === 'eye' && this.stages.lensAndStars !== false) {
      this.eyeSight ??= new EyeSight(this.device);
      this.eyeRuns++;
      const { eye, state } = this.eyeSeen(this.instrument.medium, scene, step);
      this.eyeSight.encode(step.encoder, eye, state, this.eyeScene(scene, sources, pixelScaleArcsec, scene.adaptingCdM2 ?? refCdM2, current), spare);
      [current, spare] = [spare, current];
    }
    const diffPlan = buildDiffractionPlanForInstrument(this.instrument, {
      fNumber: activeF,
      pixelScaleArcsec,
      bands,
      enabled: this.stages.lensAndStars !== false && !defocus,
    });
    if (diffPlan.active) {
      this.encodeFftDiffraction(step.encoder, current, spare, diffPlan.nearPsfRgb, diffPlan.nearSize, diffPlan.cacheKey);
      [current, spare] = [spare, current];
    }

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
        layout: this.glarePipe.pipeline!.getBindGroupLayout(0),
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
      glarePass.setPipeline(this.glarePipe.pipeline!);
      glarePass.setBindGroup(0, glareGroup);
      glarePass.dispatchWorkgroups(groupsX, groupsY);
      glarePass.end();
      [current, spare] = [spare, current];
    }

    return succeeded({ scene, plane: current, width: this.width, height: this.height, stride: this.stride, pixelScaleArcsec });
  }

  private encodePhotosite(encoder: GPUCommandEncoder, buffer: GPUBuffer, params: ArrayBuffer, from: GPUBuffer): GPUBuffer {
    const to = from === this.planeA ? this.planeB! : this.planeA!;
    this.device.queue.writeBuffer(buffer, 0, params);
    const pass = encoder.beginComputePass({ label: 'camera photosite' });
    pass.setPipeline(this.photositePipe.pipeline!);
    pass.setBindGroup(0, this.device.createBindGroup({ layout: this.photositePipe.pipeline!.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer } }, { binding: 1, resource: { buffer: from } }, { binding: 2, resource: { buffer: to } }] }));
    pass.dispatchWorkgroups(Math.ceil(this.width / 8), Math.ceil(this.height / 8));
    pass.end();
    return to;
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
    for (const [i, params] of packPhotosite(this.instrument, this.stages, image).entries()) outPlane = this.encodePhotosite(step.encoder, this.photositeParams[i]!, params, outPlane);
    if (sensorPack.active) {
      const target = outPlane === this.planeA ? this.planeB! : this.planeA!;
      this.device.queue.writeBuffer(this.sensorParamsBuf, 0, sensorPack.buffer);
      const group = this.device.createBindGroup({
        layout: this.sensorPipe.pipeline!.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.sensorParamsBuf } },
          { binding: 1, resource: { buffer: outPlane } },
          { binding: 2, resource: { buffer: target } },
        ],
      });
      const pass = step.encoder.beginComputePass({ label: 'camera sensor' });
      pass.setPipeline(this.sensorPipe.pipeline!);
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

  private seenAsPicture({ plane, width, height, stride, scene }: BridgeDeveloped, step: GpuCameraStep): GPUBuffer {
    const { medium } = this.instrument;
    if (medium.kind !== 'eye' || !this.life) return plane;
    this.eyeSenses ??= new EyeSenses(this.device);
    const shown = plane === this.planeA ? this.planeB! : this.planeA!;
    this.eyeSenses.encode(step.encoder, { buffer: plane, width, height, stride }, this.life, eyeColourSense(this.instrument, this.bandsOf(scene)), medium.adaptationSpeed, shown);
    return shown;
  }

  look(developed: BridgeDeveloped, step: GpuCameraStep): Answer<GpuScreenTarget> {
    const outputPlane = this.instrument.medium.kind === 'eye' ? this.seenAsPicture(developed, step) : developed.outputPlane;
    const bridgeBuf = packBridgeParams(this.instrument, this.stages, {
      width: this.width,
      height: this.height,
      stride: this.stride,
      alreadySrgb: developed.alreadySrgb,
      refGreyCdM2: developed.refCdM2,
      bands: this.bandsOf(developed.scene),
      ...this.page && this.meterTap.latest && stretchNoDarker(this.meterTap.latest, this.expected, this.instrument.tone),
    });
    this.device.queue.writeBuffer(this.bridgeParamsBuf, 0, bridgeBuf);
    const group = this.device.createBindGroup({
      layout: this.packPipe.pipeline!.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.bridgeParamsBuf } },
        { binding: 1, resource: { buffer: outputPlane } },
        { binding: 2, resource: { buffer: this.screenBuf! } },
      ],
    });
    const pass = step.encoder.beginComputePass({ label: 'camera pack screen' });
    pass.setPipeline(this.packPipe.pipeline!);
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
    this.kernelWaves?.destroy();
    this.eyeSight?.destroy();
    this.eyeSenses?.destroy();
    this.meterTap.destroy();
    this.glance.destroy();
    this.spreadBook.destroy();
    this.glareParamsBuf.destroy();
    this.sensorParamsBuf.destroy();
    for (const buffer of this.photositeParams) buffer.destroy();
    this.sourcesBuf.destroy();
    this.dummyBuf.destroy();
    this.defocus?.destroy();
  }
}

export function createGpuCameraChain(
  device: GPUDevice,
  instrument?: InstrumentRecord,
  stages?: CameraStageSwitches,
  format?: GPUTextureFormat,
): CameraPictureChain {
  return new CameraPictureChain(device, instrument, stages, format);
}
