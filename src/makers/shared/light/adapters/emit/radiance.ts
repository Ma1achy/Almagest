import { cie, xyzToRgb } from '../../../../../core/physics/light/cie';
import { VISIBLE } from '../../../../../core/physics/light/filters/visible';
import { bandFromUm, integrateBandWatts, type SpectralBand } from '../../../../../core/physics/light/spectrum/bands';
import type { LightFault } from '../../../../../core/physics/light/spectrum/fault';
import { linearToSrgb } from '../../../../../core/physics/light/srgb.twin';
import { succeeded, type Result } from '../../../../../core/result';
import type { Moment } from '../../../../../universe/time/clock';
import { evaluateCourse } from './course';
import {
  effectiveSurfaceAreaM2,
  effectiveSurfaceTempK,
  emitterGives,
  surfaceSpotRadianceAt,
  volumeCoefficientsAtNu,
} from './law';
import type { EmitterDrivers, EmitterRecord, ExcitedSpectrum, VolumeLayer } from './record';

export interface EmitterColour {
  readonly linearRgb: readonly [number, number, number];
  readonly srgb: readonly [number, number, number];
  readonly hex: string;
  readonly peakUm: number | null;
  readonly temperatureK: number | null;
}

export interface PatternHeatLayer {
  readonly name: string;
  readonly areaShare: number;
  readonly temperatureK: number;
}

export interface SurfaceEmissionAtHit {
  readonly emitterId: string;
  readonly layerName: string;
  readonly temperatureK: number;
  readonly emittedRadianceWPerM2SrHz: (nuHz: number) => number;
  readonly bandRadianceWPerM2Sr: (band: SpectralBand) => number;
  readonly emittedRgbWm2Sr: readonly [number, number, number];
}

export interface VolumeEmissionSample {
  readonly emissionWPerM3SrHz: number;
  readonly extinctionPerM: number;
  readonly absorptionPerM: number;
  readonly scatteringPerM: number;
  readonly asymmetryG: number;
}

export interface VolumeBandSample {
  readonly emissionWPerM3Sr: number;
  readonly extinctionPerM: number;
  readonly absorptionPerM: number;
  readonly scatteringPerM: number;
  readonly asymmetryG: number;
}

export interface VolumeEmissionPerMetre {
  readonly emitterId: string;
  readonly layerName: string;
  readonly thicknessM: number;
  readonly temperatureK: number;
  readonly atNu: (nuHz: number) => VolumeEmissionSample;
  readonly inBand: (band: SpectralBand) => VolumeBandSample;
}

export interface MatterEmission {
  readonly emitterId: string;
  readonly address: string;
  readonly areaM2: number;
  readonly excludeFromLamps: readonly string[];
  readonly patternLayers: readonly PatternHeatLayer[];
  readonly surfaceAt: (patternShare01: number) => SurfaceEmissionAtHit;
  readonly volumes: readonly VolumeEmissionPerMetre[];
  readonly lampSumWatts: (band: SpectralBand) => Result<number, LightFault>;
}

const VISIBLE_BANDS: readonly { readonly um: number; readonly band: SpectralBand }[] = VISIBLE.map((um, i) => {
  const lo = i > 0 ? 0.5 * (VISIBLE[i - 1]! + um) : 0.38;
  const hi = i < VISIBLE.length - 1 ? 0.5 * (um + VISIBLE[i + 1]!) : 0.73;
  const built = bandFromUm(lo, hi, `vis-${Math.round(um * 1000)}`);
  return { um, band: built.ok ? built.value : { id: `vis-${i}`, label: `vis-${i}`, nuLoHz: 4.1e14, nuHiHz: 7.9e14, umLo: lo, umHi: hi, evLo: 1.7, evHi: 3.3 } };
});

function rgbToHex(srgb: readonly [number, number, number]): string {
  const byte = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 255).toString(16).padStart(2, '0');
  return `#${byte(srgb[0])}${byte(srgb[1])}${byte(srgb[2])}`;
}

function rgbFromSamples(sampleWm2: (band: SpectralBand) => number): {
  readonly rawRgb: readonly [number, number, number];
  readonly peakUm: number | null;
} {
  let xSum = 0;
  let ySum = 0;
  let zSum = 0;
  let peakPower = 0;
  let peakUm: number | null = null;

  for (const slot of VISIBLE_BANDS) {
    const power = sampleWm2(slot.band);
    if (!(power > 0)) continue;
    const [cx, cy, cz] = cie(slot.um);
    xSum += power * cx;
    ySum += power * cy;
    zSum += power * cz;
    if (power > peakPower) {
      peakPower = power;
      peakUm = slot.um;
    }
  }
  const rgb = xyzToRgb([xSum, ySum, zSum]);
  return {
    rawRgb: [Math.max(0, rgb[0]), Math.max(0, rgb[1]), Math.max(0, rgb[2])],
    peakUm,
  };
}

export function emitterColourOf(
  record: EmitterRecord,
  moment: Moment,
  drivers: EmitterDrivers = {},
): EmitterColour {
  const { rawRgb, peakUm } = rgbFromSamples(band => {
    const reading = emitterGives(record, moment, band, drivers);
    return reading.ok ? reading.value.totalWatts : 0;
  });
  const state = evaluateCourse(record.course, moment, record.seed ?? 1, drivers);
  let temperatureK: number | null = null;
  let maxTemp = 0;
  for (const layer of record.surfaces ?? []) {
    const tempK = effectiveSurfaceTempK(layer, state);
    if (tempK > maxTemp) maxTemp = tempK;
  }
  for (const vol of record.volumes ?? []) {
    const tempK = Math.max(0, vol.temperatureK * state.temperatureScale);
    if (tempK > maxTemp) maxTemp = tempK;
  }
  if (maxTemp > 0) temperatureK = maxTemp;

  const peakChannel = Math.max(rawRgb[0], rawRgb[1], rawRgb[2]);
  if (!(peakChannel > 0)) {
    return { linearRgb: [0, 0, 0], srgb: [0, 0, 0], hex: '#000000', peakUm: null, temperatureK };
  }
  const norm: [number, number, number] = [rawRgb[0] / peakChannel, rawRgb[1] / peakChannel, rawRgb[2] / peakChannel];
  const encoded = linearToSrgb(norm);
  const srgb: [number, number, number] = [encoded[0] ?? 0, encoded[1] ?? 0, encoded[2] ?? 0];
  return { linearRgb: norm, srgb, hex: rgbToHex(srgb), peakUm, temperatureK };
}

export function matterEmissionOf(
  record: EmitterRecord,
  moment: Moment,
  drivers: EmitterDrivers = {},
): MatterEmission {
  const state = evaluateCourse(record.course, moment, record.seed ?? 1, drivers);
  const areaM2 = Math.max(0, record.areaM2);
  const inputPowerW = Math.max(0, drivers.inputPowerW ?? record.inputPowerW ?? 0);
  const surfaces = record.surfaces ?? [];
  const volumes = record.volumes ?? [];

  const prepared = surfaces.map(layer => {
    const temperatureK = effectiveSurfaceTempK(layer, state);
    const layerAreaM2 = effectiveSurfaceAreaM2(layer, areaM2, temperatureK, state);
    return { layer, temperatureK, layerAreaM2 };
  });
  const totalLayerArea = prepared.reduce((sum, item) => sum + item.layerAreaM2, 0);
  const norm = totalLayerArea > 0 ? totalLayerArea : 1;

  const patternLayers: PatternHeatLayer[] = prepared.map(item => ({
    name: item.layer.name,
    areaShare: totalLayerArea > 0 ? item.layerAreaM2 / norm : 0,
    temperatureK: item.temperatureK,
  }));

  const surfaceAt = (patternShare01: number): SurfaceEmissionAtHit => {
    const sample = surfaceSpotRadianceAt(record, patternShare01, 5e14, moment, drivers);
    const emittedRadianceWPerM2SrHz = (nuHz: number) =>
      surfaceSpotRadianceAt(record, patternShare01, nuHz, moment, drivers).radianceWPerM2SrHz;
    const bandRadianceWPerM2Sr = (band: SpectralBand) => integrateBandWatts(band, emittedRadianceWPerM2SrHz).watts;
    const { rawRgb } = rgbFromSamples(bandRadianceWPerM2Sr);
    return {
      emitterId: record.id,
      layerName: sample.layerName,
      temperatureK: sample.temperatureK,
      emittedRadianceWPerM2SrHz,
      bandRadianceWPerM2Sr,
      emittedRgbWm2Sr: rawRgb,
    };
  };

  const volumeContracts: VolumeEmissionPerMetre[] = volumes.map((vol: VolumeLayer) => {
    const temperatureK = Math.max(0, vol.temperatureK * state.temperatureScale);
    const atNu = (nuHz: number): VolumeEmissionSample => {
      const sample = volumeCoefficientsAtNu(vol, nuHz, state, inputPowerW, areaM2);
      return {
        emissionWPerM3SrHz: sample.emissionWPerM3SrHz,
        extinctionPerM: sample.kappaAbsPerM + sample.kappaScaPerM,
        absorptionPerM: sample.kappaAbsPerM,
        scatteringPerM: sample.kappaScaPerM,
        asymmetryG: sample.asymmetryG,
      };
    };
    const inBand = (band: SpectralBand): VolumeBandSample => {
      const nuMid = Math.sqrt(band.nuLoHz * band.nuHiHz);
      const mid = atNu(nuMid);
      const emissionWPerM3Sr = integrateBandWatts(band, nuHz => atNu(nuHz).emissionWPerM3SrHz).watts;
      return {
        emissionWPerM3Sr,
        extinctionPerM: mid.extinctionPerM,
        absorptionPerM: mid.absorptionPerM,
        scatteringPerM: mid.scatteringPerM,
        asymmetryG: mid.asymmetryG,
      };
    };
    return {
      emitterId: record.id,
      layerName: vol.name,
      thicknessM: vol.thicknessM,
      temperatureK,
      atNu,
      inBand,
    };
  });

  return {
    emitterId: record.id,
    address: record.address,
    areaM2,
    excludeFromLamps: [record.id],
    patternLayers,
    surfaceAt,
    volumes: volumeContracts,
    lampSumWatts: band => {
      const reading = emitterGives(record, moment, band, drivers);
      return reading.ok ? succeeded(reading.value.totalWatts) : reading;
    },
  };
}

function scaleExcited(spec: ExcitedSpectrum, share: number): ExcitedSpectrum {
  return spec.watts !== undefined ? { ...spec, watts: spec.watts * share } : spec;
}

export function scaleEmitterRecord(record: EmitterRecord, share: number, childAddress: string): EmitterRecord {
  const factor = Math.max(0, share);
  return {
    ...record,
    id: childAddress,
    address: childAddress,
    areaM2: record.areaM2 * factor,
    ...(record.inputPowerW !== undefined && { inputPowerW: record.inputPowerW * factor }),
    ...(record.surfaces && {
      surfaces: record.surfaces.map(layer => ({
        ...layer,
        ...(layer.areaM2 !== undefined && { areaM2: layer.areaM2 * factor }),
        ...(layer.powerDrivenW !== undefined && { powerDrivenW: layer.powerDrivenW * factor }),
        ...(layer.excited && { excited: layer.excited.map(ex => scaleExcited(ex, factor)) }),
      })),
    }),
    ...(record.volumes && {
      volumes: record.volumes.map(vol => ({
        ...vol,
        ...(vol.areaM2 !== undefined && { areaM2: vol.areaM2 * factor }),
        ...(vol.excited && { excited: vol.excited.map(ex => scaleExcited(ex, factor)) }),
      })),
    }),
    ...(record.excitedGroups && {
      excitedGroups: record.excitedGroups.map(group => ({
        ...group,
        bands: group.bands.map(ex => scaleExcited(ex, factor)),
      })),
    }),
  };
}
