import { cross, dot, len, scale, unit, type Vector3 } from '../../../../core/math/vec';
import { lightSpeedKmS, parsecM } from '../../../../core/physics/constants';
import { dopplerFactor } from '../../../../core/physics/light/spectrum/shift';
import { failed, succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { Common } from '../../../../universe/common';
import { cosmologyIn } from '../../../../universe/common';
import { firstLightAt } from '../../../../universe/time/afterglow';
import type { Moment } from '../../../../universe/time/clock';
import { timeLimitWords } from '../../../../universe/time/now';
import type { LightScene } from '../../../../engine/render/picture/contract';
import { ensureSurfaceHitGrid } from './grid';
import { project } from '../core';
import { clusterComptonY, type ClusterHalo } from '../web/map';
import { opacity } from './far';
import {
  foregroundEmissionUk,
  MILKY_WAY_FOREGROUND_RECORD,
  wideScaleColour,
  type ForegroundColumns,
  type GalacticForegroundRecord,
} from './foreground';
import {
  defaultClusterShadowMap,
  makeLicGrain,
  renderFirstLightSheet,
  type FirstLightSheetRecord,
} from './sheet';
import {
  packSlabParams,
  packSlabTables,
  type PackedSlabInputs,
  type SlabPackOptions,
} from './slab';
import {
  channelRadianceTable,
  cmbRadianceWm2Sr,
  LAYER,
  mapShare,
  MOTION,
  motionWay,
  PATCH,
  PATCH_STEP,
  polarise,
  sampleRadianceTable,
  T0,
  type ChannelRadianceTable,
} from './sky';

export {
  defaultClusterShadowMap,
  foregroundEmissionUk,
  makeLicGrain,
  MILKY_WAY_FOREGROUND_RECORD,
  packSlabParams,
  packSlabTables,
  PATCH_STEP,
  renderFirstLightSheet,
  wideScaleColour,
  type FirstLightSheetRecord,
  type ForegroundColumns,
  type GalacticForegroundRecord,
  type PackedSlabInputs,
  type SlabPackOptions,
};

export interface FirstLightWallRecord {
  readonly seed: number;
  readonly eyeMpc: Vector3;
  readonly axes: readonly [Vector3, Vector3, Vector3];
  readonly moment: Moment;
  readonly how: Common;
  readonly gain?: number;
  readonly solarDipole?: boolean;
  readonly lensing?: boolean;
  readonly polarised?: boolean;
  readonly clusters?: readonly ClusterHalo[];
  readonly clusterMap?: {
    readonly width: number;
    readonly height: number;
    readonly stepRad: number;
    readonly axis: Vector3;
    readonly data: Float32Array;
  };
  readonly highResPatch?: boolean;
  readonly topBand?: number;
  readonly matchedKelvin?: number;
  readonly maxResolutionPx?: number;
}

export interface FirstLightWallSummary {
  readonly phase: 'before-first-light' | 'far-wall' | 'visibility-slab';
  readonly radiusMpc: number;
  readonly toGoMpc: number;
  readonly observedTemperatureK: number;
  readonly mapShare: number;
  readonly meanRadianceWm2Sr: Vector3;
  readonly dipoleAmplitudeK: number;
}

const TABLE_CACHE = new WeakMap<LightScene['channels'], ChannelRadianceTable>();
const MEGAPARSEC_M = parsecM * 1e6;

function cachedRadianceTable(channels: LightScene['channels']): ChannelRadianceTable {
  let table = TABLE_CACHE.get(channels);
  if (!table) {
    table = channelRadianceTable(channels);
    TABLE_CACHE.set(channels, table);
  }
  return table;
}

function softContrast(delta: number): number {
  return delta / Math.sqrt(1 + (delta / 0.9) ** 2);
}

function fromHomeDirection(d: Vector3, eyeMpc: Vector3, wallMpc: number): Vector3 {
  const far = len(eyeMpc);
  if (far < 1e-6) return d;
  const b = dot(d, eyeMpc);
  const h2 = (wallMpc - far) * (wallMpc + far);
  const t = -b + Math.sqrt(Math.max(0, b * b + h2));
  return unit([eyeMpc[0] + d[0] * t, eyeMpc[1] + d[1] * t, eyeMpc[2] + d[2] * t]);
}

function clusterShadowOnRay(
  d: Vector3,
  eyeMpc: Vector3,
  clusters: readonly ClusterHalo[] | undefined,
  clusterMap: FirstLightWallRecord['clusterMap'],
  law: ReturnType<typeof cosmologyIn>,
): [number, number] {
  let yTotal = 0;
  let kszTotal = 0;
  if (clusterMap) {
    const c = clusterMap.axis;
    const zDot = dot(d, c);
    if (zDot > 0) {
      const rawEast = cross([0, 0, 1], c);
      const eAxis = len(rawEast) > 1e-6 ? unit(rawEast) : unit([1, 0, 0]);
      const north = cross(c, eAxis);
      const px = dot(d, eAxis) / zDot / clusterMap.stepRad + clusterMap.width * 0.5 - 0.5;
      const py = -dot(d, north) / zDot / clusterMap.stepRad + clusterMap.height * 0.5 - 0.5;
      if (px >= 0 && px < clusterMap.width - 1 && py >= 0 && py < clusterMap.height - 1) {
        const ix = Math.floor(px);
        const iy = Math.floor(py);
        const fx = px - ix;
        const fy = py - iy;
        const edge = Math.min(Math.min(px, clusterMap.width - 1 - px), Math.min(py, clusterMap.height - 1 - py));
        const fade = Math.max(0, Math.min(1, edge / 40));
        const smooth = fade * fade * (3 - 2 * fade);
        const sample4 = (x: number, y: number, ch: number) => clusterMap.data[4 * (y * clusterMap.width + x) + ch]!;
        const lerp2 = (ch: number) =>
          (sample4(ix, iy, ch) * (1 - fx) + sample4(ix + 1, iy, ch) * fx) * (1 - fy)
          + (sample4(ix, iy + 1, ch) * (1 - fx) + sample4(ix + 1, iy + 1, ch) * fx) * fy;
        yTotal += smooth * lerp2(0);
        kszTotal += smooth * lerp2(1);
      }
    }
  }
  if (clusters?.length) {
    for (const halo of clusters) {
      const rel: Vector3 = [halo.nowMpc[0] - eyeMpc[0], halo.nowMpc[1] - eyeMpc[1], halo.nowMpc[2] - eyeMpc[2]];
      const along = dot(rel, d);
      if (along <= 0) continue;
      const perpSq = Math.max(0, dot(rel, rel) - along * along);
      const impactMpc = Math.sqrt(perpSq);
      if (impactMpc > 5 * halo.r200Mpc) continue;
      const zCluster = law.redshiftAtComovingMpc(along);
      const sz = clusterComptonY(halo.massSolar, zCluster, impactMpc, law);
      yTotal += sz.y;
      const vLos = dot(halo.velocityKmS, d);
      kszTotal += sz.tau * (vLos / lightSpeedKmS);
    }
  }
  return [yTotal, kszTotal];
}

function addVisibilitySlabVolumes(
  scene: LightScene,
  emitterId: number,
  farMpc: number,
  baseTempK: number,
  weight: number,
): Vector3 {
  const shells = 6;
  const rStart = Math.max(LAYER.near, farMpc);
  const rEnd = LAYER.far;
  const spanMpc = Math.max(10, rEnd - rStart);
  const drMpc = spanMpc / shells;
  const rad = cmbRadianceWm2Sr(scene.channels, baseTempK);
  let trans = 1;
  const mean: Vector3 = [0, 0, 0];
  for (let i = 0; i < shells; i++) {
    const r0 = rStart + i * drMpc;
    const r1 = r0 + drMpc;
    const rMid = 0.5 * (r0 + r1);
    const idxF = Math.max(0, Math.min(opacity.table.length - 1.001, (rMid - opacity.from) / opacity.step));
    const opIdx = Math.floor(idxF);
    const kPerMpc = Math.exp(opacity.table[opIdx]! + (opacity.table[opIdx + 1]! - opacity.table[opIdx]!) * (idxF - opIdx));
    const tau = Math.min(8, kPerMpc * drMpc);
    const fromM = Math.max(1e20, (r0 - farMpc + 1) * MEGAPARSEC_M);
    const thicknessM = Math.max(1e20, drMpc * MEGAPARSEC_M);
    const extPerM = tau / thicknessM;
    const emWm3Sr: Vector3 = [
      weight * rad[0] * extPerM,
      weight * rad[1] * extPerM,
      weight * rad[2] * extPerM,
    ];
    scene.add({
      kind: 'volume',
      address: `primordial/first-light/slab-${i}`,
      emitterId,
      shape: { type: 'slab', fromM, toM: fromM + thicknessM },
      emissionWm3Sr: [emWm3Sr[0], emWm3Sr[1], emWm3Sr[2]],
      extinctionPerM: [extPerM, extPerM, extPerM],
      scatteringWm3Sr: [0, 0, 0],
    });
    const alpha = 1 - Math.exp(-tau);
    for (let c = 0; c < 3; c++) mean[c]! += trans * alpha * weight * rad[c]!;
    trans *= 1 - alpha;
  }
  return mean;
}

export function addFirstLightToScene(scene: LightScene, record: FirstLightWallRecord): Answer<FirstLightWallSummary> {
  const found = firstLightAt(record.moment, record.how);
  if (!found.ok) return failed({ kind: 'outside-law', law: 'cosmology', says: timeLimitWords(found.error) });
  if (!found.value) {
    return succeeded({
      phase: 'before-first-light',
      radiusMpc: 0,
      toGoMpc: 0,
      observedTemperatureK: 0,
      mapShare: 0,
      meanRadianceWm2Sr: [0, 0, 0],
      dipoleAmplitudeK: 0,
    });
  }
  const law = cosmologyIn(record.how);
  const { radiusMpc, observedTemperatureK } = found.value;
  const farMpc = len(record.eyeMpc);
  const eyeZ = farMpc > 0 ? law.redshiftAtComovingMpc(farMpc) : 0;
  const baseTempK = record.matchedKelvin ? Math.max(record.matchedKelvin, observedTemperatureK * (1 + eyeZ)) : observedTemperatureK * (1 + eyeZ);
  const toGoMpc = radiusMpc - farMpc;
  const share = mapShare(toGoMpc);
  const gain = Math.max(0, record.gain ?? 1);
  const dipoleBeta = (record.solarDipole ?? farMpc < 1) ? MOTION.beta : 0;
  const dipoleAxis = motionWay();
  const dipoleAmplitudeK = baseTempK * dipoleBeta;

  const meanRad = cmbRadianceWm2Sr(scene.channels, baseTempK);
  const visible = meanRad[0] > 0 || meanRad[1] > 0 || meanRad[2] > 0;
  if (!visible && !record.matchedKelvin) {
    return succeeded({
      phase: share > 0 ? 'far-wall' : 'visibility-slab',
      radiusMpc,
      toGoMpc,
      observedTemperatureK: baseTempK,
      mapShare: share,
      meanRadianceWm2Sr: [0, 0, 0],
      dipoleAmplitudeK,
    });
  }

  const emitterId = scene.emitterId('primordial/first-light');
  const sumMean: Vector3 = [0, 0, 0];

  if (share < 1) {
    const slabMean = addVisibilitySlabVolumes(scene, emitterId, farMpc, baseTempK, 1 - share);
    for (let c = 0; c < 3; c++) sumMean[c]! += slabMean[c]!;
  }

  if (share > 0) {
    const { width, height, focalPx } = scene.view;
    const wallDistM = Math.max(1e6, Math.max(1, toGoMpc) * MEGAPARSEC_M);
    const table = cachedRadianceTable(scene.channels);
    const [right, down, back] = record.axes;
    const grid = ensureSurfaceHitGrid(scene);
    const words = new Uint32Array(grid.data.buffer, grid.data.byteOffset, grid.data.length);

    const directions = new Float64Array(3 * width * height);
    for (let y = 0; y < height; y++) {
      const sy = y + 0.5 - 0.5 * height;
      for (let x = 0; x < width; x++) {
        const sx = x + 0.5 - 0.5 * width;
        const d = unit([
          right[0] * sx + down[0] * sy - back[0] * focalPx,
          right[1] * sx + down[1] * sy - back[1] * focalPx,
          right[2] * sx + down[2] * sy - back[2] * focalPx,
        ]);
        const seen = fromHomeDirection(d, record.eyeMpc, radiusMpc);
        const o = 3 * (y * width + x);
        directions[o] = seen[0];
        directions[o + 1] = seen[1];
        directions[o + 2] = seen[2];
      }
    }

    const topBand = record.topBand ?? (record.highResPatch ? PATCH.top : width <= 64 ? 3 : 4);
    const ripples = project('temperature', directions, 0, topBand, record.seed, [0, 0, 0]);
    let polModulation: Float32Array | undefined;
    if (record.polarised) {
      const stepRad = 1 / Math.max(1, focalPx);
      const psi = project('polarisation', directions, 0, topBand, record.seed, [0, 0, 0]);
      const polQU = polarise(psi, width, height, stepRad);
      polModulation = new Float32Array(width * height);
      for (let i = 0; i < width * height; i++) {
        const q = polQU[2 * i]!;
        const u = polQU[2 * i + 1]!;
        const amp = Math.min(1, Math.hypot(q, u) * T0 * 1e6 / 11);
        const angle = 0.5 * Math.atan2(u, q);
        polModulation[i] = 0.16 * amp * Math.cos(2 * angle);
      }
    }

    const wallSum: Vector3 = [0, 0, 0];
    for (let y = 0; y < height; y++) {
      const sy = y + 0.5 - 0.5 * height;
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        const base = 16 * idx;
        const existingDist = grid.data[base]!;
        if (existingDist > 0 && existingDist < wallDistM) continue;
        const sx = x + 0.5 - 0.5 * width;
        const d = unit([
          right[0] * sx + down[0] * sy - back[0] * focalPx,
          right[1] * sx + down[1] * sy - back[1] * focalPx,
          right[2] * sx + down[2] * sy - back[2] * focalPx,
        ]);
        let delta = gain * ripples[idx]!;
        if (gain > 1) delta = softContrast(delta);
        if (polModulation) delta = Math.max(-0.9, Math.min(0.9, delta + polModulation[idx]!));
        const dop = dipoleBeta > 0 ? dopplerFactor(dipoleBeta, dot(d, dipoleAxis)) : 1;
        const tempK = baseTempK * dop * (1 + delta);
        const [ySz, ksz] = clusterShadowOnRay(d, record.eyeMpc, record.clusters, record.clusterMap, law);
        const pixelRad: Vector3 = [0, 0, 0];
        if (ySz !== 0 || ksz !== 0) {
          for (let c = 0; c < 3; c++) {
            const factor = Math.max(0.01, 1 + gain * (ySz * table.szWeight[c]! - ksz));
            pixelRad[c] = share * sampleRadianceTable(table, tempK * factor)[c]!;
          }
        } else {
          const rad = sampleRadianceTable(table, tempK);
          for (let c = 0; c < 3; c++) pixelRad[c] = share * rad[c]!;
        }
        grid.data[base] = wallDistM;
        grid.data[base + 1] = 0;
        grid.data[base + 2] = 0;
        words[base + 3] = emitterId;
        grid.data[base + 4] = pixelRad[0];
        grid.data[base + 5] = pixelRad[1];
        grid.data[base + 6] = pixelRad[2];
        words[base + 7] = 0;
        grid.data[base + 8] = 0;
        grid.data[base + 9] = 0;
        grid.data[base + 10] = 0;
        grid.data[base + 11] = 0;
        grid.data[base + 12] = 0;
        grid.data[base + 13] = 0;
        grid.data[base + 14] = 0;
        grid.data[base + 15] = 0;
        wallSum[0] += pixelRad[0];
        wallSum[1] += pixelRad[1];
        wallSum[2] += pixelRad[2];
      }
    }
    const wallMean = scale(wallSum, 1 / Math.max(1, width * height));
    for (let c = 0; c < 3; c++) sumMean[c]! += wallMean[c]!;
  }

  return succeeded({
    phase: share >= 1 ? 'far-wall' : 'visibility-slab',
    radiusMpc,
    toGoMpc,
    observedTemperatureK: baseTempK,
    mapShare: share,
    meanRadianceWm2Sr: sumMean,
    dipoleAmplitudeK,
  });
}
