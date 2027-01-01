import { exitanceWm2, temperatureKFromFlux } from '../../../../../core/physics/light/stellar';
import { integrateBandMean, integrateBandWatts, maxPlanckArgumentInBand, planckRadianceSiWPerM2SrHz, type SpectralBand } from '../../../../../core/physics/light/spectrum/bands';
import type { LightFault } from '../../../../../core/physics/light/spectrum/fault';
import { failed, unhandled, type Result } from '../../../../../core/result';
import type { Moment } from '../../../../../universe/time/clock';
import type { DirectionClass } from '../../faults';
import { starSpectralShapePerHz } from '../../material-law';
import { buildGivesReading, buildTakesReading, partitionVolumeSlab, type EmissionPart, type GivesReading, type TakesReading } from '../../reading';
import type { CandidateLightSource } from '../../sources/records';
import { evaluateCourse, type CourseState } from './course';
import {
  excitedBandWatts,
  excitedSpectralPowerWPerHz,
  excitedTotalWatts,
  surfaceOpticsAtNu,
  volumeOpticsAtNu,
} from './optics';
import type {
  EmitterDrivers,
  EmitterRecord,
  EmitterShape,
  IncidentLight,
  SurfaceLayer,
  SurfaceOptics,
  VolumeLayer,
  VolumeOptics,
} from './record';

export interface ShapeDirection {
  readonly direction: DirectionClass;
  readonly axis?: readonly [number, number, number];
  readonly halfAngleRad?: number;
  readonly bipolar?: boolean;
}

export interface VolumeLocalSample {
  readonly kappaAbsPerM: number;
  readonly kappaScaPerM: number;
  readonly emissionWPerM3SrHz: number;
  readonly asymmetryG: number;
}

export function directionOfShape(shape: EmitterShape): ShapeDirection {
  switch (shape.form) {
    case 'sphere':
      return { direction: 'isotropic' };
    case 'surface':
      return { direction: 'hemisphere', ...(shape.normal && { axis: shape.normal }) };
    case 'disc':
      return { direction: 'disc', ...(shape.pole && { axis: shape.pole }) };
    case 'aperture':
      return {
        direction: 'beamed',
        axis: shape.axis,
        halfAngleRad: shape.halfAngleRad,
        bipolar: shape.bipolar ?? false,
      };
    case 'sunlit-hemisphere':
      return { direction: 'dayside', ...(shape.sunDir && { axis: shape.sunDir }) };
    case 'shaded-hemisphere':
      return { direction: 'nightside', ...(shape.sunDir && { axis: shape.sunDir }) };
    default:
      return unhandled(shape);
  }
}

export function isEmitterRecord(value: unknown): value is EmitterRecord {
  return typeof value === 'object' && value !== null && 'shape' in value && 'family' in value && 'areaM2' in value && !('kind' in value);
}

export function effectiveSurfaceTempK(layer: SurfaceLayer, state: CourseState): number {
  if (layer.temperatureFromCourse === 'skin' && state.surfaceTemperatureK !== undefined) {
    return Math.max(0, state.surfaceTemperatureK * state.temperatureScale);
  }
  const baseK = layer.balanceFluxWm2 !== undefined && layer.balanceFluxWm2 > 0
    ? temperatureKFromFlux(layer.balanceFluxWm2, layer.balanceEmissivity ?? 0.94)
    : layer.temperatureK;
  return Math.max(0, baseK * state.temperatureScale);
}

export function effectiveSurfaceAreaM2(layer: SurfaceLayer, totalAreaM2: number, tempK: number, state: CourseState): number {
  if (layer.powerDrivenW !== undefined && layer.powerDrivenW > 0 && tempK > 0) {
    const eps = layer.emissivityOverride ?? 1;
    return layer.powerDrivenW / exitanceWm2(tempK, eps);
  }
  if (layer.areaM2 !== undefined) return Math.max(0, layer.areaM2);
  if (layer.areaShareFromCourse === 'crack' && state.crackShare !== undefined) {
    return Math.max(0, totalAreaM2 * state.crackShare);
  }
  if (layer.areaShareFromCourse === 'crust' && state.crackShare !== undefined) {
    return Math.max(0, totalAreaM2 * Math.max(0, 1 - state.crackShare));
  }
  return Math.max(0, totalAreaM2 * (layer.areaShare ?? 1));
}

export function surfaceRadianceWPerM2SrHz(
  layer: SurfaceLayer,
  nuHz: number,
  state: CourseState,
  inputPowerW = 0,
  totalAreaM2 = 1,
): number {
  if (!state.active || !(state.powerScale > 0)) return 0;
  const tempK = effectiveSurfaceTempK(layer, state);
  const opt = surfaceOpticsAtNu(layer.optics, nuHz);
  const eps = layer.emissivityOverride !== undefined ? layer.emissivityOverride : opt.emissivity;
  let radiance = tempK > 0 ? eps * planckRadianceSiWPerM2SrHz(nuHz, tempK) * state.powerScale : 0;
  const areaM2 = effectiveSurfaceAreaM2(layer, totalAreaM2, tempK, state);
  if (areaM2 > 0 && layer.excited?.length) {
    for (const ex of layer.excited) {
      const watts = excitedTotalWatts(ex, areaM2, 0, inputPowerW) * state.powerScale;
      radiance += excitedSpectralPowerWPerHz(ex, nuHz, watts) / (Math.PI * areaM2);
    }
  }
  return radiance;
}

export function surfaceSpotRadianceAt(
  record: EmitterRecord,
  spotShare01: number,
  nuHz: number,
  moment: Moment,
  drivers: EmitterDrivers = {},
): { readonly layerName: string; readonly temperatureK: number; readonly radianceWPerM2SrHz: number } {
  const surfaces = record.surfaces ?? [];
  if (!surfaces.length) return { layerName: 'none', temperatureK: 0, radianceWPerM2SrHz: 0 };
  const state = evaluateCourse(record.course, moment, record.seed ?? 1, drivers);
  const areaM2 = Math.max(0, record.areaM2);
  const inputPowerW = Math.max(0, drivers.inputPowerW ?? record.inputPowerW ?? 0);
  const volumes = record.volumes ?? [];
  const trans = overlyingTransmissionAtNu(volumes, nuHz);
  const clamped = Math.min(1, Math.max(0, spotShare01));
  let cumulative = 0;
  const totalLayerArea = surfaces.reduce(
    (sum, layer) => sum + effectiveSurfaceAreaM2(layer, areaM2, effectiveSurfaceTempK(layer, state), state),
    0,
  );
  const norm = totalLayerArea > 0 ? totalLayerArea : 1;
  for (const layer of surfaces) {
    const tempK = effectiveSurfaceTempK(layer, state);
    const share = effectiveSurfaceAreaM2(layer, areaM2, tempK, state) / norm;
    cumulative += share;
    if (clamped <= cumulative || layer === surfaces[surfaces.length - 1]) {
      return {
        layerName: layer.name,
        temperatureK: tempK,
        radianceWPerM2SrHz: trans * surfaceRadianceWPerM2SrHz(layer, nuHz, state, inputPowerW, areaM2),
      };
    }
  }
  return { layerName: 'none', temperatureK: 0, radianceWPerM2SrHz: 0 };
}

export function volumeCoefficientsAtNu(
  layer: VolumeLayer,
  nuHz: number,
  state: CourseState,
  inputPowerW = 0,
  totalAreaM2 = 1,
): VolumeLocalSample {
  const depthM = Math.max(1e-6, layer.thicknessM);
  const areaM2 = Math.max(0, layer.areaM2 ?? totalAreaM2);
  const opt = volumeOpticsAtNu(layer.optics, nuHz, depthM);
  if (!state.active || !(state.powerScale > 0)) {
    return { kappaAbsPerM: opt.kappaAbsPerM, kappaScaPerM: opt.kappaScaPerM, emissionWPerM3SrHz: 0, asymmetryG: opt.asymmetryG };
  }
  const tempK = Math.max(0, layer.temperatureK * state.temperatureScale);
  // source: Kirchhoff volume thermal emission j_nu = kappa_abs * B_nu(T) (Rybicki & Lightman 1979 ch. 1).
  let jNu = tempK > 0 ? opt.kappaAbsPerM * planckRadianceSiWPerM2SrHz(nuHz, tempK) * state.powerScale : 0;
  const volM3 = areaM2 * depthM;
  if (volM3 > 0 && layer.excited?.length) {
    for (const ex of layer.excited) {
      const watts = excitedTotalWatts(ex, areaM2, depthM, inputPowerW) * state.powerScale;
      jNu += excitedSpectralPowerWPerHz(ex, nuHz, watts) / (4 * Math.PI * volM3);
    }
  }
  return { kappaAbsPerM: opt.kappaAbsPerM, kappaScaPerM: opt.kappaScaPerM, emissionWPerM3SrHz: jNu, asymmetryG: opt.asymmetryG };
}

export function overlyingTransmissionAtNu(volumes: readonly VolumeLayer[], nuHz: number): number {
  let tau = 0;
  for (const vol of volumes) {
    if (!vol.attenuatesBelow) continue;
    const opt = volumeOpticsAtNu(vol.optics, nuHz, vol.thicknessM);
    tau += (opt.kappaAbsPerM + opt.kappaScaPerM) * Math.max(0, vol.thicknessM);
  }
  return tau > 700 ? 0 : Math.exp(-tau);
}

function incidentFluxAtNu(incident: IncidentLight, nuHz: number): number {
  let flux = incident.irradianceWm2 * starSpectralShapePerHz(nuHz, incident.starTemperatureK);
  for (const other of incident.additionalSuns ?? []) {
    flux += other.irradianceWm2 * starSpectralShapePerHz(nuHz, other.starTemperatureK);
  }
  return flux;
}

export function emitterGives(
  record: EmitterRecord,
  moment: Moment,
  band: SpectralBand,
  drivers: EmitterDrivers = {},
): Result<GivesReading, LightFault> {
  const areaM2 = Math.max(0, record.areaM2);
  if (!Number.isFinite(areaM2)) {
    return failed({ kind: 'unphysical-parameter', parameter: 'areaM2', value: record.areaM2, expected: 'finite non-negative area in m^2' });
  }
  const state = evaluateCourse(record.course, moment, record.seed ?? 1, drivers);
  const inputPowerW = Math.max(0, drivers.inputPowerW ?? record.inputPowerW ?? 0);
  const volumes = record.volumes ?? [];
  const surfaces = record.surfaces ?? [];
  const parts: EmissionPart[] = [];

  if (state.active && state.powerScale > 0) {
    for (const layer of surfaces) {
      const tempK = effectiveSurfaceTempK(layer, state);
      const layerAreaM2 = effectiveSurfaceAreaM2(layer, areaM2, tempK, state);
      const dir = directionOfShape(layer.shape ?? record.shape);

      if (layerAreaM2 > 0 && tempK > 0 && maxPlanckArgumentInBand(band, tempK) <= 710) {
        const thermal = integrateBandWatts(band, nuHz => {
          const trans = overlyingTransmissionAtNu(volumes, nuHz);
          return layerAreaM2 * Math.PI * trans * surfaceRadianceWPerM2SrHz(
            { ...layer, excited: undefined }, nuHz, state, inputPowerW, areaM2,
          );
        });
        if (thermal.watts > 0) {
          parts.push({
            name: layer.name,
            family: record.family,
            mechanism: layer.mechanism ?? 'Kirchhoff Planck thermal surface emission',
            ...dir,
            watts: thermal.watts,
            temperatureK: tempK,
            basis: layer.basis ?? 'theory',
            source: layer.source,
          });
        }
      }

      if (layer.reflectsIncident && record.incident && layerAreaM2 > 0) {
        const factor = record.incident.areaFactor ?? 1;
        const reflAreaM2 = layerAreaM2 * factor;
        const refl = integrateBandWatts(band, nuHz => {
          const opt = surfaceOpticsAtNu(layer.optics, nuHz);
          const scatterShare = layer.includeForwardScatterInReflection ? opt.reflected + opt.spread : opt.reflected;
          return reflAreaM2 * incidentFluxAtNu(record.incident!, nuHz) * scatterShare;
        });
        if (refl.watts > 0) {
          parts.push({
            name: layer.reflectionName ?? `Reflected illumination (${layer.name})`,
            family: record.family,
            mechanism: layer.reflectionMechanism ?? 'Surface reflectance and scatter of incident light',
            ...dir,
            watts: refl.watts,
            reflected: true,
            basis: layer.reflectionBasis ?? 'extrapolated',
            source: layer.reflectionSource ?? layer.source,
          });
        }
      }

      if (layer.excited?.length) {
        let exWatts = 0;
        for (const ex of layer.excited) {
          const totalW = excitedTotalWatts(ex, layerAreaM2, 0, inputPowerW) * state.powerScale;
          exWatts += excitedBandWatts(ex, band, totalW, nuHz => overlyingTransmissionAtNu(volumes, nuHz));
        }
        if (exWatts > 0) {
          parts.push({
            name: layer.excited[0]!.name,
            family: record.family,
            mechanism: layer.mechanism ?? 'Excited-matter surface emission bands',
            ...dir,
            watts: exWatts,
            ...(tempK > 0 && { temperatureK: tempK }),
            basis: layer.excited[0]!.basis ?? layer.basis ?? 'measured',
            source: layer.excited[0]!.source,
          });
        }
      }
    }

    for (const vol of volumes) {
      const volAreaM2 = Math.max(0, vol.areaM2 ?? areaM2);
      const depthM = Math.max(0, vol.thicknessM);
      const tempK = Math.max(0, vol.temperatureK * state.temperatureScale);
      const dir = directionOfShape(vol.shape ?? record.shape);

      if (volAreaM2 > 0 && depthM > 0 && tempK > 0 && maxPlanckArgumentInBand(band, tempK) <= 710) {
        // source: Slab radiative transfer solution integrating j_nu = kappa_abs * B_nu(T) over depth L yields (1 - exp(-tau_abs)) * B_nu(T).
        const thermal = integrateBandWatts(band, nuHz => {
          const opt = volumeOpticsAtNu(vol.optics, nuHz, depthM);
          const tauAbs = (opt.kappaAbsPerM + (vol.optics.form === 'soot-power' ? opt.kappaScaPerM : 0)) * depthM;
          if (!(tauAbs > 0)) return 0;
          const emissivity = 1 - (tauAbs > 700 ? 0 : Math.exp(-tauAbs));
          return volAreaM2 * Math.PI * emissivity * planckRadianceSiWPerM2SrHz(nuHz, tempK) * state.powerScale;
        });
        if (thermal.watts > 0) {
          parts.push({
            name: vol.name,
            family: record.family,
            mechanism: vol.mechanism ?? 'Volumetric thermal emission from absorbing medium',
            ...dir,
            watts: thermal.watts,
            temperatureK: tempK,
            basis: vol.basis ?? 'theory',
            source: vol.source,
          });
        }
      }

      if (vol.excited?.length && volAreaM2 > 0) {
        let exWatts = 0;
        for (const ex of vol.excited) {
          const totalW = excitedTotalWatts(ex, volAreaM2, depthM, inputPowerW) * state.powerScale;
          exWatts += excitedBandWatts(ex, band, totalW, nuHz => {
            const opt = volumeOpticsAtNu(vol.optics, nuHz, depthM);
            const tauAbs = opt.kappaAbsPerM * depthM;
            return tauAbs > 1e-6 ? (1 - (tauAbs > 700 ? 0 : Math.exp(-tauAbs))) / tauAbs : 1;
          });
        }
        if (exWatts > 0) {
          parts.push({
            name: vol.excited.length === 1 ? vol.excited[0]!.name : vol.name,
            family: record.family,
            mechanism: vol.mechanism ?? 'Excited-matter volumetric emission bands',
            ...dir,
            watts: exWatts,
            ...(tempK > 0 && { temperatureK: tempK }),
            basis: vol.excited[0]!.basis ?? vol.basis ?? 'measured',
            source: vol.excited[0]!.source,
          });
        }
      }
    }

    for (const group of record.excitedGroups ?? []) {
      const dir = directionOfShape(group.shape ?? record.shape);
      let watts = 0;
      for (const ex of group.bands) {
        const totalW = excitedTotalWatts(ex, areaM2, 1, inputPowerW) * state.powerScale;
        watts += excitedBandWatts(ex, band, totalW);
      }
      if (watts > 0) {
        parts.push({
          name: group.name,
          family: record.family,
          mechanism: group.mechanism,
          ...dir,
          watts,
          ...(group.temperatureK !== undefined && { temperatureK: group.temperatureK }),
          basis: group.basis,
          source: group.source,
        });
      }
    }
  }

  return buildGivesReading({
    address: record.address,
    family: record.family,
    band,
    moment,
    areaM2,
    parts,
    darkBecause:
      record.darkBecause ??
      `Dark, because emitter '${record.address}' emits no photons in '${band.id}' at this moment`,
  });
}

function isVolumeOptics(optics: SurfaceOptics | VolumeOptics): optics is VolumeOptics {
  return (
    optics.form === 'soot-power' ||
    optics.form === 'constant-slab' ||
    optics.form === 'water-column' ||
    optics.form === 'clear-gas'
  );
}

export function emitterTakes(record: EmitterRecord, band: SpectralBand): Result<TakesReading, LightFault> {
  if (record.takesMissing) {
    return failed({ kind: 'unknown-target', address: record.address, missing: record.takesMissing });
  }
  const optics = record.takesOptics ?? record.surfaces?.[0]?.optics ?? record.volumes?.[0]?.optics;
  if (!optics) {
    return failed({ kind: 'unknown-target', address: record.address, missing: 'surface or volume optics' });
  }

  if (isVolumeOptics(optics)) {
    const depthM = Math.max(1e-6, record.takesDepthM ?? record.volumes?.[0]?.thicknessM ?? 1);
    const meanTau = integrateBandMean(band, nuHz => {
      const v = volumeOpticsAtNu(optics, nuHz, depthM);
      return (v.kappaAbsPerM + v.kappaScaPerM) * depthM;
    });
    const nuMid = Math.sqrt(band.nuLoHz * band.nuHiHz);
    const mid = volumeOpticsAtNu(optics, nuMid, depthM);
    const kTot = mid.kappaAbsPerM + mid.kappaScaPerM;
    const singleAlbedo = kTot > 0 ? mid.kappaScaPerM / kTot : 0;
    const part = partitionVolumeSlab(meanTau, singleAlbedo, mid.asymmetryG);
    return buildTakesReading({
      address: record.address,
      family: record.family,
      band,
      ...part,
      opticalDepth: meanTau,
      basis: mid.basis,
      source: record.takesSource ?? optics.source,
      reason:
        record.takesReason ??
        (meanTau < 0.05
          ? `Volume at '${record.address}' is transparent in '${band.id}' (tau = ${meanTau.toExponential(2)})`
          : `Volume at '${record.address}' attenuates '${band.id}' (tau = ${meanTau.toFixed(2)})`),
    });
  }

  const nuMid = Math.sqrt(band.nuLoHz * band.nuHiHz);
  const mid = surfaceOpticsAtNu(optics, nuMid);
  const reflected = integrateBandMean(band, nuHz => surfaceOpticsAtNu(optics, nuHz).reflected);
  const letThrough = integrateBandMean(band, nuHz => surfaceOpticsAtNu(optics, nuHz).letThrough);
  const spread = integrateBandMean(band, nuHz => surfaceOpticsAtNu(optics, nuHz).spread);
  const swallowed = Math.max(0, 1 - reflected - letThrough - spread);
  const totTrans = letThrough + spread;
  const depthM = record.takesDepthM ?? (optics.form === 'dielectric-liquid' ? optics.depthM : 0);
  const opticalDepth =
    optics.form === 'dielectric-liquid'
      ? totTrans > 0
        ? -Math.log(Math.min(1, totTrans))
        : Math.max(100, depthM * 1e4)
      : totTrans > 0
        ? -Math.log(Math.min(1, totTrans))
        : 1e6;

  return buildTakesReading({
    address: record.address,
    family: record.family,
    band,
    reflected,
    letThrough,
    swallowed,
    spread,
    opticalDepth,
    basis: mid.basis,
    source: record.takesSource ?? record.source,
    reason:
      record.takesReason ??
      `Surface '${record.address}' reflects ${(reflected * 100).toFixed(1)}% and absorbs ${(swallowed * 100).toFixed(1)}% in '${band.id}'`,
  });
}

export function emitterCandidate(
  record: EmitterRecord,
  positionAt: CandidateLightSource['positionAt'],
  drivers: EmitterDrivers = {},
  radiusM?: number,
): CandidateLightSource {
  const dir = directionOfShape(record.shape);
  const emittingRadiusM = radiusM ?? Math.sqrt(Math.max(0, record.areaM2) / Math.PI);
  return {
    id: record.id,
    address: record,
    positionAt,
    ...(emittingRadiusM > 0 && { emittingRadiusM }),
    ...(record.shape.form === 'surface' && record.shape.normal && { surfaceNormal: record.shape.normal }),
    ...(record.shape.form === 'disc' && record.shape.pole && { discPole: record.shape.pole }),
    ...(record.shape.form === 'sunlit-hemisphere' && record.shape.sunDir && { sunDir: record.shape.sunDir }),
    ...(record.shape.form === 'shaded-hemisphere' && record.shape.sunDir && { sunDir: record.shape.sunDir }),
    ...(dir.direction === 'beamed' && {
      beamAxis: dir.axis,
      beamHalfAngleRad: dir.halfAngleRad,
      bipolarBeam: dir.bipolar,
    }),
    ...(record.course?.form === 'dated-window' && { dated: record.course.dated }),
    emission: (moment, band) => emitterGives(record, moment, band, drivers),
  };
}
