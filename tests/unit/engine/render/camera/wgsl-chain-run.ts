import { nativeDevice } from './lens/native-device';
import { drawCameraWgslNative } from './native-pass';
import { exposureMap, needsDefocus, sensorParams, type LensJob } from '../../../../../src/engine/render/camera/lens/defocus';
import {
  DEFAULT_VISIBLE_BANDS,
  type AtmosphereConditions,
  type LightBand,
  type LightPointSource,
} from '../../../../../src/engine/render/camera/capture/input';
import {
  computePlaneStretchBounds,
  meterInstrumentExposure,
  type MeteredExposure,
} from '../../../../../src/engine/render/camera/capture/meter';
import type { CameraStageSwitches, InstrumentRecord } from '../../../../../src/engine/render/camera/capture/records';
import { eyeLives } from '../../../../../src/engine/render/camera/lens/eye/alive';
import { EyeSenses } from '../../../../../src/engine/render/camera/lens/eye/senses.gpu';
import { eyeOfMedium } from '../../../../../src/engine/render/camera/lens/eye/record';
import { EyeSight } from '../../../../../src/engine/render/camera/lens/eye/sight.gpu';
import {
  buildDiffractionPlanForInstrument,
  nextPowerOfTwo,
  packBrightSourcesBuffer,
  packRayTracedGlareBuffers,
  spreadOnGrid,
} from '../../../../../src/engine/render/camera/lens/gpu-pack';
import { prescriptionFromLensDesign, type LensPrescription } from '../../../../../src/engine/render/camera/lens/prescription';
import neutralFilmWgsl from '../../../../../src/engine/render/shaders/neutral-film.wgsl?raw';
import srgbWgsl from '../../../../../src/engine/render/shaders/srgb.wgsl?raw';
import { bokehCode, halveCode, levelsBytes } from '../../../../../src/engine/render/camera/lens/defocus.gpu';
import { PassBook } from '../../../../../src/engine/render/camera/lens/passes.gpu';
import { Transform } from '../../../../../src/engine/render/camera/lens/transform.gpu';
import focusMotionSource from '../../../../../src/engine/render/camera/shaders/focus-motion.wgsl?raw';
import glareSource from '../../../../../src/engine/render/camera/shaders/glare.wgsl?raw';
import numbersWgsl from '../../../../../src/core/math/numbers.wgsl?raw';
import lookPackWgsl from '../../../../../src/engine/render/camera/shaders/look-pack.wgsl?raw';
import photositeWgsl from '../../../../../src/engine/render/camera/shaders/photosite.wgsl?raw';
import { packPhotosite } from '../../../../../src/engine/render/camera/photosite';
import sensorWgsl from '../../../../../src/engine/render/camera/shaders/sensor.wgsl?raw';

const sensorSource = numbersWgsl + sensorWgsl;
const lookPackSource = numbersWgsl + srgbWgsl + neutralFilmWgsl + lookPackWgsl;
import {
  eyeColourSense,
  packBridgeParams,
  packFocusMotionParams,
  packSensorParams,
  spectralProjectionRows,
  type GpuBrightSource,
} from '../../../../../src/engine/render/camera/picture-layout';
import { applyTelescopeDiffraction } from '../../../../../src/engine/render/camera/telescope/optics/apply';

export interface WgslCameraRunInput {
  readonly width: number;
  readonly height: number;
  readonly bands?: readonly LightBand[];
  readonly radiance: Float32Array;
  readonly depthM?: Float32Array;
  readonly albedo?: Float32Array;
  readonly motionPx?: Float32Array;
  readonly pixelScaleArcsec: number;
  readonly points?: readonly LightPointSource[];
  readonly atmosphere?: AtmosphereConditions;
  readonly seed?: number;
  readonly momentS?: number;
  readonly prescriptionOverride?: LensPrescription;
  readonly adaptCdOverride?: number;
}

export interface WgslCameraRunResult {
  readonly width: number;
  readonly height: number;
  readonly focusPlane: Float32Array;
  readonly stride: number;
  readonly rgb: Uint8Array;
  readonly screenWords: Uint32Array;
  readonly metered: MeteredExposure;
  readonly afterOptics: Float32Array;
  readonly afterSensor: Float32Array;
  readonly sensorConv: readonly [number, number, number];
  readonly telescopeSpikeEnergy: number;
  readonly effectiveSeeingArcsec: number;
}

const DUMMY_BUF = new Float32Array(16);

type SeenPlane = { readonly plane: Float32Array; readonly width: number; readonly height: number; readonly stride: number };

function onDevice(seen: SeenPlane, threads: number, encode: (device: GPUDevice, encoder: GPUCommandEncoder, input: GPUBuffer, output: GPUBuffer) => void): Float32Array {
  const native = nativeDevice(threads);
  const [input, output] = [native.device.createBuffer({ size: seen.plane.byteLength, usage: 0 }), native.device.createBuffer({ size: seen.plane.byteLength, usage: 0 })];
  native.write(input, new Float32Array(seen.plane));
  native.run(encoder => encode(native.device, encoder, input, output));
  return native.read(output);
}

function runApertureSpread(seen: SeenPlane, psfRgb: Float32Array, psfSize: number, threads: number): Float32Array {
  return onDevice(seen, threads, (device, encoder, input, output) => {
    const size = [nextPowerOfTwo(seen.width + (psfSize >> 1)), nextPowerOfTwo(seen.height + (psfSize >> 1))] as const;
    const buffers = Array.from({ length: 5 }, () => device.createBuffer({ size: size[0] * size[1] * 16, usage: 0 }));
    const book = new PassBook(device, 'Aperture spread'), transform = new Transform(device, book, device.createBuffer({ size: 64, usage: 0 }));
    device.queue.writeBuffer(buffers[0]!, 0, spreadOnGrid(psfRgb, psfSize, ...size));
    const [kernel] = transform.waves(encoder, buffers[0]!, buffers[1]!, size, -1);
    const { width, height, stride } = seen;
    const [waves] = transform.spread(encoder, { buffer: input, width, height, stride }, kernel, [buffers[2]!, buffers[3]!], size);
    transform.unpack(encoder, waves, size, { buffer: output, width, height, stride });
    book.upload();
  });
}

export function runDefocusNative(
  plane: Float32Array, aux: Float32Array, job: LensJob, threads: number, source?: string,
  behind?: Float32Array, embedded = true,
) {
  const { settings, sources } = job;
  const { width, height, stride } = settings;
  const mapped = exposureMap(job);
  if (!mapped.ok) throw new Error(JSON.stringify(mapped.error));
  const map = mapped.value;
  const config = sensorParams(map, settings, !!behind, embedded && sources.length > 0, sources.length);
  const output = new Float32Array(stride * height * 4);
  const lights = packBrightSourcesBuffer(sources, map.splats.debits);
  const levels = new Float32Array(drawCameraWgslNative(halveCode(), [config, map.splats.data, lights, plane, aux, new Float32Array(levelsBytes(stride, height) / 4)], [width, height], threads, 'bokeh_levels'));
  const buffers = [config, map.lines, map.splats.data, lights, levels, aux, behind ?? DUMMY_BUF, output];
  const image = new Float32Array(drawCameraWgslNative(bokehCode(source), buffers, [width, height], threads, 'bokeh'));
  return { image, map };
}

export function runCameraWgslChain(
  input: WgslCameraRunInput,
  instrument: InstrumentRecord,
  stages: CameraStageSwitches = {},
  threads = 3,
): WgslCameraRunResult {
  const { width, height } = input;
  const bands = input.bands ?? DEFAULT_VISIBLE_BANDS;
  const bandCount = bands.length;
  const stride = Math.ceil(width / 16) * 16;
  const pxSr = (input.pixelScaleArcsec * Math.PI / 648000) ** 2;

  let radiance: Float32Array = new Float32Array(input.radiance);
  const atmo = stages.air === false ? undefined : input.atmosphere;
  if (atmo) {
    const cloudPass = Math.max(0, Math.min(1, atmo.cloudTransmission ?? 1));
    const dustTau = Math.max(0, atmo.dustOpticalDepth ?? 0);
    const mass = Math.max(1, atmo.airMass);
    const pixelCount = width * height;
    for (let b = 0; b < bandCount; b++) {
      const extPass = Math.pow(10, -0.4 * (atmo.extinctionMagPerAirMass?.[b] ?? 0) * mass);
      const dustPass = Math.exp(-dustTau * mass * Math.pow(bands[b]!.wavelengthUm / 0.55, -0.8));
      const totalPass = cloudPass * extPass * dustPass;
      const skyAdd = atmo.skyRadianceByBand?.[b] ?? 0;
      for (let i = 0; i < pixelCount; i++) {
        radiance[i * bandCount + b] = radiance[i * bandCount + b]! * totalPass + skyAdd;
      }
    }
  }

  const metered = meterInstrumentExposure(radiance, width, height, bands, instrument);
  let telescopeSpikeEnergy = 0;
  let effectiveSeeingArcsec = atmo?.seeingArcsec ?? instrument.pupil?.seeingFwhmArcsec ?? 0;

  if (stages.lensAndStars !== false && instrument.pupil && instrument.medium.kind !== 'eye') {
    const withPoints = new Float32Array(radiance);
    for (const pt of input.points ?? []) {
      const ix = Math.round(pt.xPx), iy = Math.round(pt.yPx);
      if (ix < 0 || ix >= width || iy < 0 || iy >= height) continue;
      for (let b = 0; b < bandCount; b++) {
        withPoints[(iy * width + ix) * bandCount + b]! += (pt.fluxByBand[b] ?? pt.fluxByBand[0] ?? 0) / pxSr;
      }
    }
    const diff = applyTelescopeDiffraction(withPoints, width, height, bands, input.pixelScaleArcsec, instrument.pupil, atmo);
    radiance = diff.radiance;
    telescopeSpikeEnergy = diff.spikeEnergy;
    effectiveSeeingArcsec = diff.effectiveSeeingArcsec;
  }
  const prescription = input.prescriptionOverride ?? prescriptionFromLensDesign(instrument.lens);
  const activeF = Math.max(
    instrument.lens.fNumberRange[0],
    Math.min(instrument.lens.fNumberRange[1], instrument.focus.fNumber ?? metered.fNumber),
  );

  const proj = spectralProjectionRows(instrument, bands);
  const flash = stages.flash !== false && instrument.flash?.enabled ? instrument.flash : undefined;
  const flashCoeff = flash
    ? (0.125 * flash.guideNumberM * flash.guideNumberM * flash.power) / Math.max(metered.exposureS, 1e-6)
    : 0;
  const vigStops = stages.lensAndStars === false ? 0 : instrument.lens.vignettingStops;
  const cx = 0.5 * (width - 1);
  const cy = 0.5 * (height - 1);
  const corner = Math.max(1, Math.hypot(cx, cy));

  const plane = new Float32Array(stride * height * 4);
  const aux = new Float32Array(stride * height * 4);
  const meanRgb: [number, number, number] = [0, 0, 0];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      let r = Math.max(0, radiance[i * bandCount]!);
      let g = Math.max(0, radiance[i * bandCount + Math.min(1, bandCount - 1)]!);
      let b = Math.max(0, radiance[i * bandCount + Math.min(2, bandCount - 1)]!);
      const d = input.depthM ? input.depthM[i]! : 1e30;
      if (flashCoeff > 0 && Number.isFinite(d) && d > 0 && d < 1e20) {
        const addCd = flashCoeff / (d * d);
        const ar = input.albedo ? input.albedo[i * 3]! : 1;
        const ag = input.albedo ? input.albedo[i * 3 + 1]! : 1;
        const ab = input.albedo ? input.albedo[i * 3 + 2]! : 1;
        r += (addCd * ar) / Math.max(proj[0], 1e-30);
        g += (addCd * ag) / Math.max(proj[4], 1e-30);
        b += (addCd * ab) / Math.max(proj[8], 1e-30);
      }
      if (vigStops > 0) {
        const rf = Math.hypot(x - cx, y - cy) / corner;
        const vig = Math.max(0.05, Math.min(1, (1 / (1 + 0.12 * rf * rf) ** 2) * Math.pow(2, -vigStops * rf * rf * rf)));
        r *= vig;
        g *= vig;
        b *= vig;
      }
      const pr = Math.max(0, proj[0] * r + proj[1] * g + proj[2] * b);
      const pg = Math.max(0, proj[3] * r + proj[4] * g + proj[5] * b);
      const pb = Math.max(0, proj[6] * r + proj[7] * g + proj[8] * b);
      const o = (y * stride + x) * 4;
      plane[o] = pr;
      plane[o + 1] = pg;
      plane[o + 2] = pb;
      plane[o + 3] = 1;
      aux[o] = Number.isFinite(d) ? d : 1e30;
      aux[o + 2] = input.motionPx ? input.motionPx[i * 2]! : 0;
      aux[o + 3] = input.motionPx ? input.motionPx[i * 2 + 1]! : 0;
      meanRgb[0] += pr;
      meanRgb[1] += pg;
      meanRgb[2] += pb;
    }
  }

  const gpuSources: GpuBrightSource[] = [];
  for (const pt of instrument.pupil && instrument.medium.kind !== 'eye' ? [] : input.points ?? []) {
    const r = (pt.fluxByBand[0] ?? 0) / pxSr;
    const g = (pt.fluxByBand[1] ?? pt.fluxByBand[0] ?? 0) / pxSr;
    const b = (pt.fluxByBand[2] ?? pt.fluxByBand[0] ?? 0) / pxSr;
    const fr = Math.max(0, proj[0] * r + proj[1] * g + proj[2] * b);
    const fg = Math.max(0, proj[3] * r + proj[4] * g + proj[5] * b);
    const fb = Math.max(0, proj[6] * r + proj[7] * g + proj[8] * b);
    gpuSources.push({ xPx: pt.xPx, yPx: pt.yPx, depthM: pt.depthM ?? Infinity, fluxRgb: [fr, fg, fb] });

    const x0 = Math.floor(pt.xPx);
    const y0 = Math.floor(pt.yPx);
    const fx = pt.xPx - x0;
    const fy = pt.yPx - y0;
    const taps: readonly [number, number, number][] = [
      [x0, y0, (1 - fx) * (1 - fy)],
      [x0 + 1, y0, fx * (1 - fy)],
      [x0, y0 + 1, (1 - fx) * fy],
      [x0 + 1, y0 + 1, fx * fy],
    ];
    for (const [qx, qy, wt] of taps) {
      if (qx < 0 || qx >= width || qy < 0 || qy >= height || !(wt > 0)) continue;
      const o = (qy * stride + qx) * 4;
      plane[o]! += fr * wt;
      plane[o + 1]! += fg * wt;
      plane[o + 2]! += fb * wt;
      const pd = Number.isFinite(pt.depthM) ? pt.depthM : 1e30;
      if (pd < aux[o]! || aux[o]! > 1e20) aux[o] = pd;
    }
  }

  const nPx = Math.max(1, width * height);
  meanRgb[0] /= nPx;
  meanRgb[1] /= nPx;
  meanRgb[2] /= nPx;

  let current: Float32Array = plane;

  const focusDistanceM = instrument.focus.focusDistanceM;
  const nearestDepthM = (input.points ?? []).reduce((nearest, point) => Math.min(nearest, point.depthM ?? Infinity),
    input.depthM?.reduce((nearest, depthM) => depthM > 0 ? Math.min(nearest, depthM) : nearest, Infinity) ?? Infinity);
  const defocus = stages.focus !== false && needsDefocus(prescription, focusDistanceM, nearestDepthM);
  if (defocus) {
    const settings = {
      width, height, stride, focusDistanceM, nearestDepthM, pixelScaleArcsec: input.pixelScaleArcsec, fNumber: activeF, bands,
    };
    current = runDefocusNative(current, aux, { lens: prescription, settings, sources: gpuSources }, threads).image;
  }

  const focusPlane = current;
  const focusMotionPack = packFocusMotionParams(instrument, { ...stages, focus: false }, {
    width,
    height,
    stride,
    pixelScaleArcsec: input.pixelScaleArcsec,
    exposureS: metered.exposureS,
    fNumber: activeF,
  });
  if (focusMotionPack.active) {
    current = new Float32Array(
      drawCameraWgslNative(
        focusMotionSource,
        [focusMotionPack.buffer, current, aux, new Float32Array(stride * height * 4)],
        [width, height],
        threads,
      ),
    );
  }

  const adaptCd = input.adaptCdOverride ?? metered.sceneLuminanceCdM2;
  const seen = { width, height, stride };
  if (instrument.medium.kind === 'eye' && stages.lensAndStars !== false) {
    const eye = eyeOfMedium(instrument.medium);
    current = onDevice({ ...seen, plane: current }, threads, (device, encoder, from, to) =>
      new EyeSight(device).encode(encoder, eye.record, { ...eye.state, momentS: input.momentS ?? 0 }, {
        plane: { ...seen, buffer: from }, pixelRad: Math.sqrt(pxSr), sources: gpuSources, meanRgb, adaptingCdM2: adaptCd,
      }, to));
  }
  const diffPlan = buildDiffractionPlanForInstrument(instrument, {
    fNumber: activeF,
    pixelScaleArcsec: input.pixelScaleArcsec,
    bands,
    prescriptionOverride: input.prescriptionOverride,
    enabled: stages.lensAndStars !== false && !defocus,
  });
  if (diffPlan.active) current = runApertureSpread({ ...seen, plane: current }, diffPlan.nearPsfRgb, diffPlan.nearSize, threads);

  const glarePack = packRayTracedGlareBuffers(prescription, {
    width,
    height,
    stride,
    fNumber: activeF,
    pixelScaleArcsec: input.pixelScaleArcsec,
    meanRgb,
    sources: gpuSources,
    bands,
    enabled: stages.lensAndStars !== false,
  });
  if (glarePack.active) {
    current = new Float32Array(
      drawCameraWgslNative(
        glareSource,
        [glarePack.paramsBuffer, current, glarePack.metaBuffer, glarePack.patchesBuffer, glarePack.sourcesBuffer, new Float32Array(stride * height * 4)],
        [width, height],
        threads,
      ),
    );
  }

  const afterOptics = new Float32Array(current);

  for (const params of packPhotosite(instrument, stages, { width, height, stride, pixelScaleArcsec: input.pixelScaleArcsec })) current = new Float32Array(drawCameraWgslNative(photositeWgsl, [params, current, new Float32Array(stride * height * 4)], [width, height], threads));
  const sensorPack = packSensorParams(instrument, stages, {
    width,
    height,
    stride,
    pixelScaleArcsec: input.pixelScaleArcsec,
    exposureS: metered.exposureS,
    fNumber: metered.fNumber,
    stackCount: metered.stackCount,
    seed: input.seed ?? 1,
    bands,
    ambientC: atmo?.ambientC,
  });
  const sensorF32 = new Float32Array(sensorPack.buffer, 16, 4);
  const sensorConv: [number, number, number] = [sensorF32[0]!, sensorF32[1]!, sensorF32[2]!];
  if (sensorPack.active) {
    current = new Float32Array(
      drawCameraWgslNative(
        sensorSource,
        [sensorPack.buffer, current, new Float32Array(stride * height * 4)],
        [width, height],
        threads,
      ),
    );
  }

  const afterSensor = new Float32Array(current);

  const bounds = computePlaneStretchBounds(current, width, height, stride, instrument.tone);
  const refGreyCdM2 = (12.5 * metered.fNumber * metered.fNumber) / Math.max(1e-9, metered.iso * metered.exposureS);
  const useStretch = instrument.tone.kind === 'survey' || instrument.tone.kind === 'press' || instrument.tone.kind === 'xray' || instrument.tone.kind === 'look';
  if (instrument.medium.kind === 'eye') {
    const sense = eyeColourSense(instrument, bands), life = eyeLives(eyeOfMedium(instrument.medium).record, undefined, { fieldCdM2: adaptCd, usualCdM2: adaptCd, rodShare: sense.rodShare, lamps: [] }, input.momentS ?? 0, 1);
    current = onDevice({ ...seen, plane: current }, threads, (device, encoder, buffer, to) => new EyeSenses(device).encode(encoder, { ...seen, buffer }, life, sense, 1, to));
  }
  const bridgeBuf = packBridgeParams(instrument, stages, {
    width,
    height,
    stride,
    alreadySrgb: false,
    refGreyCdM2,
    blackFloor: useStretch ? bounds.blackFloor : 0,
    whiteSpan: useStretch ? bounds.whiteSpan : refGreyCdM2,
    flatCard: bounds.flatCard,
    bands,
  });
  const screenRaw = drawCameraWgslNative(
    lookPackSource,
    [bridgeBuf, current, new Uint32Array(1 + width * height)],
    [width, height],
    threads,
  );
  const screenWords = new Uint32Array(screenRaw);
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const word = screenWords[1 + i]!;
    rgb[i * 3] = word & 0xff;
    rgb[i * 3 + 1] = (word >> 8) & 0xff;
    rgb[i * 3 + 2] = (word >> 16) & 0xff;
  }

  return {
    width,
    height,
    stride,
    rgb,
    focusPlane,
    screenWords,
    metered,
    afterOptics,
    afterSensor,
    sensorConv,
    telescopeSpikeEnergy,
    effectiveSeeingArcsec,
  };
}
