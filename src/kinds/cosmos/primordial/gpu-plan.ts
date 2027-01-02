import { catalogueOf } from '../../../universe/catalogue/shared';
import { BoundedMap } from '../../../core/memory/cache';
import { len, unit, type Vector3 } from '../../../core/math/vec';
import { placeParts } from '../../../universe/address/place-key';
import { catalogueAddress } from '../../../universe/catalogue/address';
import type { Answer } from '../../../universe/address/faces';
import { cosmologyIn } from '../../../universe/cosmology';
import { firstLightAt } from '../../../universe/time/afterglow';
import { eyeLuminance, eyeRgbTable } from './background/eye';
import {
  foregroundScaleCoeff,
  MILKY_WAY_FOREGROUND_RECORD,
  MILKY_WAY_HIGH_LAT_MEDIANS,
  packForegroundParams,
} from './background/foreground';
import { AXIS, LAYER, mapShare, pictureGain } from './background/sky';
import { packSlabParams, type PackedSlabInputs } from './background/slab';
import { skyPiece, smoothRings } from './core';
import { gasRecordFromAddress, gasRecordNear, type PrimordialGasRecord } from './gas/record';
import { youngSceneFromAddress, youngSceneNear, type YoungGalaxySceneRecord } from './gas/young/record';
import { PRIMORDIAL_VIEWS, type PrimordialContext } from './picture';
import { DARK, darkLook, flight } from './web/flight';
import { boostAt, type WebView } from './web/view';
import type { Row } from './view-blocks';

export { PRIMORDIAL_VIEWS };

const SKY_RING_CACHE = new BoundedMap<string, Float32Array<ArrayBuffer>>(4);
// source: rust/src/field.rs TOP = 512 Mpc band-0 cell spacing and 72-cell tile width (36864 Mpc).
const FIELD_TOP_SPACING_MPC = 512;
const FIELD_TOP_TILE_MPC = 72 * FIELD_TOP_SPACING_MPC;

export function polarisedTopBand(width: number, focalPx: number, maxBand = 5): number {
  const safeFocal = Math.max(1, focalPx);
  const pxMpc = LAYER.middle / safeFocal;
  const spanMpc = LAYER.middle * (Math.max(1, width) / safeFocal);
  const nyquist = Math.floor(Math.log2(FIELD_TOP_SPACING_MPC / Math.max(1, pxMpc)));
  const budgeted = Math.floor(Math.log2((FIELD_TOP_TILE_MPC * 2.5) / Math.max(1, spanMpc)));
  return Math.max(0, Math.min(maxBand, Math.min(nyquist, budgeted)));
}

export function cachedSkyRings(seed: number, rings: number, topBand: number): Float32Array<ArrayBuffer> {
  const key = `${seed}|${rings}|${topBand}`;
  return SKY_RING_CACHE.getOrMake(key, () => skyPiece(0, rings, 0, 2 * rings, seed, [0, 0, 0], null, rings, topBand));
}

export function cameraRaysBuffer(
  width: number,
  height: number,
  focalPx: number,
  axes: readonly [Vector3, Vector3, Vector3],
): Float32Array<ArrayBuffer> {
  const out = new Float32Array(4 * width * height);
  const [right, down, back] = axes;
  for (let y = 0; y < height; y++) {
    const sy = (y + 0.5 - 0.5 * height) / focalPx;
    for (let x = 0; x < width; x++) {
      const sx = (x + 0.5 - 0.5 * width) / focalPx;
      const d = unit([
        right[0] * sx + down[0] * sy - back[0],
        right[1] * sx + down[1] * sy - back[1],
        right[2] * sx + down[2] * sy - back[2],
      ]);
      const o = 4 * (y * width + x);
      out[o] = d[0];
      out[o + 1] = d[1];
      out[o + 2] = d[2];
      out[o + 3] = 1;
    }
  }
  return out;
}

export function webViewFor(
  view: 'primordial/web-gas' | 'primordial/dark-ages',
  seed: number,
  eyeMpc: Vector3,
  axes: readonly [Vector3, Vector3, Vector3],
  eyeZ: number,
  width: number,
  focalPx: number,
): WebView {
  const tan = (0.5 * width) / Math.max(1, focalPx);
  const rows: [Row, Row, Row] = [
    [axes[0][0], axes[0][1], axes[0][2]],
    [-axes[1][0], -axes[1][1], -axes[1][2]],
    [-axes[2][0], -axes[2][1], -axes[2][2]],
  ];
  if (view === 'primordial/dark-ages') {
    const path = flight();
    const darkFrac = Math.max(0, Math.min(1, (Math.log(1 + Math.max(15, eyeZ)) - Math.log(16)) / (Math.log(521) - Math.log(16))));
    const darkFrame = Math.round(darkFrac * (DARK - 1));
    return {
      seed,
      eye: [eyeMpc[0], eyeMpc[1], eyeMpc[2]],
      rows,
      tan,
      near: 2.5,
      nearest: 1.2,
      far: 55,
      fade: 34,
      soft: 1,
      sub: 1,
      refine: 1,
      knots: false,
      redshift: () => Math.max(15, eyeZ),
      mean: 29,
      boost: 1,
      lift: 0,
      floor: 0,
      exposure: 1,
      sat: 1.1,
      melt: 0,
      grow: 1,
      unit: 0,
      share: 0,
      eyes: [],
      people: [],
      dark: darkLook(darkFrame, Math.max(path.x[path.lit - 1] ?? 10000, len(eyeMpc)), 1),
    };
  }
  return {
    seed,
    eye: [eyeMpc[0], eyeMpc[1], eyeMpc[2]],
    rows,
    tan,
    near: 5,
    nearest: 5,
    far: 105,
    fade: 70,
    soft: 0.52,
    sub: 1,
    refine: 1,
    knots: true,
    redshift: () => Math.max(0, eyeZ),
    mean: 55,
    boost: boostAt(Math.max(0, eyeZ)),
    lift: 0.42,
    floor: 0.02,
    exposure: 1.35,
    sat: 1.2,
    melt: 0,
    grow: 6,
    unit: 1.6e-25,
    people: [{ seed, z: Math.max(0, eyeZ), at: [Math.round(eyeMpc[0] / 8) * 8, Math.round(eyeMpc[1] / 8) * 8, Math.round(eyeMpc[2] / 8) * 8], radius: 48 }],
  };
}

export function resolveEarlyGalaxyScene(
  seed: number,
  eyeMpc: Vector3,
  eyeZ: number,
  address?: string,
): Answer<YoungGalaxySceneRecord> {
  const sky = catalogueOf(seed);
  const targetZ = Math.max(1.5, eyeZ);
  if (address) {
    const parts = placeParts(address);
    if (parts.ok) {
      const parsed = catalogueAddress(parts.value.galaxy);
      if (parsed.ok) return youngSceneFromAddress(seed, parsed.value, targetZ, { sky });
    }
  }
  return youngSceneNear(sky, seed, eyeMpc, targetZ);
}

export function resolveBubbleRecord(
  seed: number,
  eyeMpc: Vector3,
  eyeZ: number,
  address?: string,
): Answer<PrimordialGasRecord> {
  const sky = catalogueOf(seed);
  const bubbleZ = Math.max(6, Math.min(22, eyeZ || 11));
  return address
    ? gasRecordFromAddress(sky, seed, address, bubbleZ)
    : gasRecordNear(sky, seed, eyeMpc, bubbleZ);
}

export interface FirstLightGpuPlan {
  readonly packed: PackedSlabInputs;
  readonly skyRings: Float32Array<ArrayBuffer>;
  readonly nearHome: boolean;
  readonly fgUniform?: Float32Array<ArrayBuffer>;
  readonly fgRays?: Float32Array<ArrayBuffer>;
  readonly devExposure: number;
}

export function buildFirstLightPlan(
  context: PrimordialContext,
  width: number,
  height: number,
  focalPx: number,
  eyeMpc: Vector3,
  axes: readonly [Vector3, Vector3, Vector3],
  insideGalaxy = false,
): FirstLightGpuPlan | null {
  const wall = firstLightAt(context.moment, context.how);
  if (!wall.ok || !wall.value) return null;
  const law = cosmologyIn(context.how);
  const farMpc = len(eyeMpc);
  const eyeZ = farMpc > 0 ? law.redshiftAtComovingMpc(farMpc) : 0;
  const toGoMpc = Math.max(-60, wall.value.radiusMpc - farMpc);
  const share = mapShare(toGoMpc);
  const baseTempK = Math.max(2700, wall.value.observedTemperatureK * (1 + eyeZ));
  const rings = share > 0 ? smoothRings(Math.min(256, Math.max(64, Math.ceil(height * 0.5)))) : 0;
  const skyTopBand = rings > 128 ? 1 : 0;
  const skyRings = rings > 0 ? cachedSkyRings(context.seed, rings, skyTopBand) : new Float32Array(4);
  const nearHome = (farMpc < 1 || insideGalaxy) && share > 0;
  const fgCoeff = nearHome ? foregroundScaleCoeff(MILKY_WAY_FOREGROUND_RECORD, MILKY_WAY_HIGH_LAT_MEDIANS) : [0, 0, 0] as const;
  const packed = packSlabParams({
    seed: context.seed,
    width,
    height,
    focalPx,
    eyeMpc,
    axes,
    slabAxis: farMpc > 1 ? unit(eyeMpc) : [AXIS[0], AXIS[1], AXIS[2]],
    gain: pictureGain(toGoMpc),
    baseTempK,
    share,
    lutRgba: eyeRgbTable(),
    skyRings: rings,
    softMap: true,
    fgScale: [fgCoeff[0], fgCoeff[1], fgCoeff[2], nearHome ? 1 : 0],
    duScale: 2,
    drScale: 2,
    maxBands: 6,
  });
  const targetMid = 0.50 + 0.65 * Math.max(0, Math.min(1, (25 - toGoMpc) / 75));
  return {
    packed,
    skyRings,
    nearHome,
    fgUniform: nearHome ? packForegroundParams(MILKY_WAY_FOREGROUND_RECORD, width, height, 1 / Math.max(1, focalPx), true) : undefined,
    fgRays: nearHome ? cameraRaysBuffer(width, height, focalPx, axes) : undefined,
    devExposure: targetMid / Math.max(1e-30, eyeLuminance(baseTempK)),
  };
}
