import { observer } from '../../../core/physics/light/cie';
import { planckUm, relativeFrequencyWeight } from '../../../core/physics/light/planck';
import type { CandelaPerM2, Pixels, Seconds } from '../../../core/units';
import {
  criticalRadiusUm,
  filmDevice,
  sample,
  type FilmId,
  type Medium,
} from '../../../makers/cosmos/galaxy/spectrum/film-device';
import { PHOTOPIC_LM_PER_W, type LightBand } from '../camera/capture/input';
import { LENS_DESIGNS } from '../camera/capture/lenses';
import type { FilmMediumRecord, InstrumentRecord, LensDesignRecord } from '../camera/capture/records';
import type { FilmFrame } from './parameters';
import { filmName } from './rig';

type FilmOptionFields = Partial<Pick<
  FilmMediumRecord,
  'developmentMin' | 'temperatureC' | 'ageYears' | 'storageC' | 'dust' | 'hair' | 'scratches' | 'lightLeak' | 'leakStyle' | 'shield' | 'pocket' | 'spread' | 'frameEdition' | 'crop' | 'presentation'
>>;

export interface FilmRecordOptions extends FilmOptionFields {
  readonly id?: string;
  readonly name?: string;
  readonly exposureS?: Seconds;
  readonly fNumber?: number;
  readonly focusDistanceM?: number;
  readonly freezeNoise?: boolean;
}

export function filmStockSpecs(id: FilmId) {
  const { stock, mono, reflection } = filmDevice(id);
  const isPlate = stock.holder === 'plate';
  const hasNoBacking = stock.base?.backing === 'none' || isPlate;
  const backingOd = stock.params.backingOD ?? (hasNoBacking ? 0 : 1.2);
  const halationStrength = hasNoBacking ? (isPlate ? 0.3 : 0.42) : Math.max(0.03, 0.25 * Math.pow(10, -backingOd));
  const halationRadiusUm = Math.max(criticalRadiusUm(stock.base), isPlate ? 1500 : 0);
  const rms = stock.params.rms;
  return {
    stock,
    mono,
    reflection,
    isPlate,
    halationStrength,
    halationRadiusUm,
    rmsGrain: [rms[0] ?? 16, rms[1] ?? rms[0] ?? 16, rms[2] ?? rms[0] ?? 16].map(v => v * 0.001) as [number, number, number],
  };
}

export function instrumentFromFilmId(id: FilmId, options: FilmRecordOptions = {}): InstrumentRecord {
  const { lens, body, stock, mono, reflection } = filmDevice(id);
  const focalMm = lens.focalMm ?? 50;
  const rawRange = lens.fRange ?? [2.8, 16];
  const fRange: readonly [number, number] = [rawRange[0] ?? 2.8, rawRange[1] ?? 16];
  const baseLens = Math.abs(focalMm - 50) < 5 && fRange[0] <= 2 ? LENS_DESIGNS['double-gauss-50']! : LENS_DESIGNS['cooke-triplet-50']!;
  const lensRecord: LensDesignRecord = {
    ...baseLens,
    id: `film-lens-${id}`,
    name: `${focalMm} mm f/${fRange[0]}`,
    focalLengthMm: focalMm,
    fNumberRange: fRange,
    transmission: lens.transmission ?? 0.85,
    blades: lens.blades && lens.blades >= 3 ? { count: lens.blades, curvature: 0.12, turnDeg: 0 } : undefined,
    vignettingStops: lens.mechanicalEv ?? 0.6,
    lateralChromaticUm: lens.lateralUm ?? 3,
    aberrationUm: lens.aberrationUm ?? 6,
  };

  const isPlate = stock.holder === 'plate';
  const process: FilmMediumRecord['process'] = reflection
    ? 'instant'
    : isPlate
      ? 'plate'
      : stock.impl === 'photochemical_reversal'
        ? 'reversal'
        : mono
          ? 'bw'
          : 'negative';

  const medium: FilmMediumRecord = {
    kind: 'film',
    stockId: id,
    name: stock.label ?? filmName(id),
    process,
    iso: stock.params.iso,
    formatMm: [(body.formatMm?.[0] ?? 36), (body.formatMm?.[1] ?? 24)],
    kelvin: stock.params.kelvin,
    developmentMin: options.developmentMin,
    temperatureC: options.temperatureC ?? 21,
    ageYears: options.ageYears ?? 0,
    storageC: options.storageC ?? 20,
    dust: options.dust ?? 0,
    hair: options.hair ?? 0,
    scratches: options.scratches ?? 0,
    lightLeak: options.lightLeak ?? 0,
    leakStyle: options.leakStyle,
    shield: options.shield,
    pocket: options.pocket,
    spread: options.spread,
    frameEdition: options.frameEdition,
    crop: options.crop,
    presentation: options.presentation ?? (reflection ? 'print' : 'image'),
  };

  return {
    id: options.id ?? `film:${id}`,
    name: options.name ?? filmName(id),
    family: reflection ? 'instant' : isPlate ? 'plate' : 'film',
    lens: lensRecord,
    focus: { focusDistanceM: options.focusDistanceM ?? Infinity, fNumber: options.fNumber ?? fRange[0] },
    mount: { kind: 'fixed' },
    exposure: {
      program: options.exposureS !== undefined ? 'M' : 'Auto',
      metering: 'centre',
      exposureS: options.exposureS ?? 1 / 60,
      fNumber: options.fNumber ?? fRange[0],
      iso: stock.params.iso,
      stackCount: 1,
      freezeNoise: options.freezeNoise,
    },
    medium,
    tone: { kind: 'film-pass' },
  };
}

function stockLayerBandMatrix(stock: Medium, bands: readonly LightBand[]): readonly [Float64Array, Float64Array, Float64Array] {
  const bandCount = bands.length;
  const spans = bands.map(band => {
    const centreNm = band.wavelengthUm * 1000;
    const halfNm = Math.max(10, 0.5 * centreNm * band.fractionalBandwidth);
    return { lo: centreNm - halfNm, hi: centreNm + halfNm, centreNm };
  });
  const kelvin = stock.params.kelvin;
  const inside = (curve: number[][], nm: number) => nm >= curve[0]![0]! && nm <= curve.at(-1)![0]!;
  const rows: [Float64Array, Float64Array, Float64Array] = [
    new Float64Array(bandCount),
    new Float64Array(bandCount),
    new Float64Array(bandCount),
  ];

  for (let c = 0; c < 3; c++) {
    const curve = stock.logSensitivity[c] ?? stock.logSensitivity[0]!;
    const cl = c === 0 && stock.logSensitivity.length === 3 ? stock.fourthLayer : undefined;
    const from = Math.max(300, Math.floor(Math.min(curve[0]![0]!, cl?.logSensitivity[0]![0]! ?? Infinity)));
    const to = Math.min(1100, Math.ceil(Math.max(curve.at(-1)![0]!, cl?.logSensitivity.at(-1)![0]! ?? -Infinity)));
    let totalRef = 0;
    let coveredRef = 0;

    for (let nm = from; nm <= to; nm += 2) {
      const baseResp = (inside(curve, nm) ? 10 ** sample(curve, nm) : 0) -
        (cl && inside(cl.logSensitivity, nm) ? cl.k * 10 ** sample(cl.logSensitivity, nm) : 0);
      const trans = stock.transmission?.length ? sample(stock.transmission, nm) : 1;
      const w = (baseResp / (nm * nm)) * trans;
      const ref = relativeFrequencyWeight(nm / 1000, kelvin);
      const refContrib = w * ref;
      totalRef += refContrib;

      let bestBand = -1;
      let weightSum = 0;
      for (let b = 0; b < bandCount; b++) {
        const s = spans[b]!;
        if (nm >= s.lo && nm <= s.hi) weightSum += 1;
      }
      if (weightSum > 0) {
        for (let b = 0; b < bandCount; b++) {
          const s = spans[b]!;
          if (nm >= s.lo && nm <= s.hi) {
            rows[c]![b]! += refContrib / weightSum;
          }
        }
        coveredRef += refContrib;
      } else {
        let bestDist = Infinity;
        for (let b = 0; b < bandCount; b++) {
          const dist = Math.abs(nm - spans[b]!.centreNm);
          if (dist < bestDist) {
            bestDist = dist;
            bestBand = b;
          }
        }
        if (bestBand >= 0 && bestDist <= 120) {
          rows[c]![bestBand]! += refContrib;
          coveredRef += refContrib;
        }
      }
    }

    const denom = Math.abs(coveredRef) > 1e-12 ? coveredRef : Math.abs(totalRef) > 1e-12 ? totalRef : 0;
    if (denom > 0) {
      for (let b = 0; b < bandCount; b++) rows[c]![b]! /= denom;
    } else {
      rows[c]![Math.min(c, bandCount - 1)] = 1;
    }
  }
  return rows;
}

export interface ProjectedFilmPlane {
  readonly rgba: Float32Array;
  readonly cdPerUnit: CandelaPerM2;
  readonly skyCd: CandelaPerM2;
}

export function projectRadianceToFilmLayers(
  radianceWm2Sr: Float32Array,
  width: Pixels,
  height: Pixels,
  bands: readonly LightBand[],
  stockId: FilmId,
): ProjectedFilmPlane {
  const { stock } = filmDevice(stockId);
  const bandCount = bands.length;
  const pixelCount = width * height;
  const kelvin = stock.params.kelvin;

  const refBandWm2Sr = bands.map(band => Math.max(1e-30, planckUm(band.wavelengthUm, kelvin) * band.wavelengthUm * band.fractionalBandwidth));
  const vWeights = bands.map(band => Math.max(0.01, observer(band.wavelengthUm * 1000)[1]) * PHOTOPIC_LM_PER_W);
  let refCd = 0;
  for (let b = 0; b < bandCount; b++) refCd += refBandWm2Sr[b]! * vWeights[b]!;
  const cdPerUnitRef = refCd > 0 ? refCd : 1;

  const matrix = stockLayerBandMatrix(stock, bands);
  const rgba = new Float32Array(pixelCount * 4);
  let minLuma = Infinity;

  for (let i = 0; i < pixelCount; i++) {
    const srcBase = i * bandCount;
    const dstBase = i * 4;
    let luma = 0;
    for (let c = 0; c < 3; c++) {
      const row = matrix[c]!;
      let val = 0;
      for (let b = 0; b < bandCount; b++) {
        const rel = (radianceWm2Sr[srcBase + b]! / refBandWm2Sr[b]!) * cdPerUnitRef;
        val += row[b]! * rel;
      }
      const clamped = Math.max(0, val);
      rgba[dstBase + c] = clamped;
      luma += clamped;
    }
    rgba[dstBase + 3] = 1;
    const avg = luma / 3;
    if (avg < minLuma) minLuma = avg;
  }

  return {
    rgba,
    cdPerUnit: 1,
    skyCd: Number.isFinite(minLuma) ? Math.max(0, minLuma * 0.5) : 0,
  };
}

export interface FilmPassRawOutput {
  readonly width: Pixels;
  readonly height: Pixels;
  readonly rgba: Uint8Array;
  readonly srgbFloat: Float32Array;
  readonly exposure: readonly [fNumber: number, seconds: number, ev: number, status: number];
}

export interface FilmFrameBuildOptions {
  readonly cdPerUnit?: CandelaPerM2;
  readonly skyCd?: CandelaPerM2;
  readonly seed?: number;
  readonly frameIndex?: number;
  readonly tracking?: boolean;
  readonly still?: boolean;
  readonly crop?: number;
}

export function filmFrameFromInstrument(
  instrument: InstrumentRecord,
  options: FilmFrameBuildOptions = {},
): FilmFrame {
  const medium = instrument.medium;
  const stockId: FilmId = medium.kind === 'film' ? medium.stockId : 'portra';
  const { lens } = filmDevice(stockId);
  const lo = lens.fRange?.[0] ?? 2.8;
  const hi = lens.fRange?.[1] ?? 16;
  const requestedF = instrument.focus.fNumber ?? instrument.exposure.fNumber;
  const fNumber = Math.min(hi, Math.max(lo, requestedF));
  const program = instrument.exposure.program;
  const automatic = program !== 'M' && program !== 'replay';
  const filmProgram = program === 'Av' || program === 'Tv' || program === 'P' || program === 'Auto' ? program : 'Auto';
  const tracking = options.tracking ?? instrument.mount.kind !== 'fixed';
  const still = options.still ?? !tracking;

  return {
    id: stockId,
    focalMm: instrument.lens.focalLengthMm,
    unlockOptics: requestedF < lo || requestedF > hi,
    cdPerUnit: options.cdPerUnit ?? 1,
    skyCd: options.skyCd ?? 0,
    seconds: instrument.exposure.exposureS,
    fNumber,
    automatic,
    program: filmProgram,
    index: instrument.exposure.iso,
    metering: instrument.exposure.metering,
    tracking,
    still,
    stackCount: instrument.exposure.stackCount,
    crop: options.crop ?? (medium.kind === 'film' ? medium.crop : undefined) ?? 1,
    frame: options.frameIndex ?? ((options.seed ?? 1) & 0xffff),
    exposure: options.seed ?? 1,
    temperatureC: medium.kind === 'film' ? medium.temperatureC : 21,
    developmentMin: medium.kind === 'film' ? medium.developmentMin : undefined,
    ageYears: medium.kind === 'film' ? medium.ageYears : 0,
    storageC: medium.kind === 'film' ? medium.storageC : 20,
    dust: medium.kind === 'film' ? medium.dust : 0,
    hair: medium.kind === 'film' ? medium.hair : 0,
    scratches: medium.kind === 'film' ? medium.scratches : 0,
    leak: medium.kind === 'film' ? medium.lightLeak : 0,
    leakStyle: medium.kind === 'film' ? medium.leakStyle : undefined,
    shield: medium.kind === 'film' ? medium.shield : undefined,
    pocket: medium.kind === 'film' ? medium.pocket : undefined,
    spread: medium.kind === 'film' ? medium.spread : undefined,
    frameEdition: medium.kind === 'film' ? medium.frameEdition : undefined,
    presentation: medium.kind === 'film' ? medium.presentation : 'image',
  };
}
