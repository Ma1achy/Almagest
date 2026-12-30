// source: cloud/planet-clouds-4 views.rs, place.ts; cause-driven page, voxel, relief, fog and star-depth plan; km
import { add, cross, dot, scale, unit, type Vector3 } from '../../../../core/math/vec';
import { failed, succeeded } from '../../../../core/result';
import type { Waters } from '../../../../makers/land/waters/gives';
import { weatherSurfaceM } from '../../../../makers/shared/particles/cover';
import type { Answer } from '../../../../universe/address/faces';

export interface CloudWorldRecord {
  readonly radiusKm: number;
  readonly topKm: number;
  readonly hours: number;
}

export interface FogCauseRecord {
  readonly nightH: number;
  readonly dayH: number;
  readonly seaDepthKm: number;
  readonly windMS: readonly [number, number];
  readonly coldK: number;
  readonly steamK: number;
  readonly makeMPerH: number;
  readonly extinctionPerKm: number;
  readonly eatMPerH: number;
  readonly runH: number;
  readonly cellRatio: number;
  readonly clockH: number;
}

export interface SkyPagePlan {
  readonly center: Vector3;
  readonly halfKm: number;
  readonly size: number;
  readonly aheadKm: number;
}

export interface SkyVoxPlan {
  readonly center: Vector3;
  readonly halfKm: number;
  readonly nx: number;
  readonly topKm: number;
  readonly nearKm: number;
  readonly farKm: number;
  readonly leastKm: number;
  readonly stormsOnly: boolean;
}

export interface SkyVolPlan {
  readonly center: Vector3;
  readonly halfKm: number;
  readonly nx: number;
  readonly nz: number;
  readonly topKm: number;
}

export interface SkyCameraPose {
  readonly eyeDir: Vector3;
  readonly forwardBody: Vector3;
  readonly altKm: number;
  readonly fovDeg: number;
}

export interface SkyWeatherCauses {
  readonly stormAheadKm?: number;
  readonly stormIntensity: number;
  readonly cumulusCover: number;
  readonly cumulusTopKm: number;
  readonly hasRelief: boolean;
  readonly fog?: FogCauseRecord;
}

export interface SkyExecutionPlan {
  readonly pages: readonly SkyPagePlan[];
  readonly vox: readonly SkyVoxPlan[];
  readonly vols: readonly SkyVolPlan[];
  readonly fog?: FogCauseRecord;
}

function horizonDirection(eyeDir: Vector3, forwardBody: Vector3): Vector3 {
  const k = dot(eyeDir, forwardBody);
  const flat: Vector3 = [
    forwardBody[0] - k * eyeDir[0],
    forwardBody[1] - k * eyeDir[1],
    forwardBody[2] - k * eyeDir[2],
  ];
  const l = Math.hypot(flat[0], flat[1], flat[2]);
  if (l > 1e-4) return [flat[0] / l, flat[1] / l, flat[2] / l];
  const s = Math.hypot(eyeDir[0], eyeDir[1]);
  const e: Vector3 = s < 1e-9 ? [1, 0, 0] : [-eyeDir[1] / s, eyeDir[0] / s, 0];
  return cross(eyeDir, e);
}

function stepAhead(eyeDir: Vector3, fwd: Vector3, km: number, radiusKm: number): Vector3 {
  const a = km / radiusKm;
  return unit(add(scale(eyeDir, Math.cos(a)), fwd, Math.sin(a)));
}

function align8(n: number): number {
  return Math.max(64, 8 * Math.round(n / 8));
}

// source: screen-space LOD sizing bounded by storage budget; no named scenes or hardcoded worlds.
export function planSkyFromCauses(
  world: CloudWorldRecord,
  camera: SkyCameraPose,
  causes: SkyWeatherCauses,
  maxPageBytes = 220_000_000,
): SkyExecutionPlan {
  const r = world.radiusKm;
  const fwd = horizonDirection(camera.eyeDir, camera.forwardBody);
  const alt = Math.max(camera.altKm, 0.05);
  const horizonKm = Math.sqrt(Math.max(2 * r * alt + alt * alt, 1));
  const fovScale = Math.tan((camera.fovDeg * Math.PI) / 360) / Math.tan((60 * Math.PI) / 360);

  let rawPages: readonly (readonly [number, number, number])[];
  let rawVols: readonly (readonly [number, number, number, number, number])[];
  if (alt < 2.5) {
    const nearHalf = Math.min(Math.max(42 * fovScale, 42), 68);
    const farHalf = Math.min(Math.max(300 * fovScale, 280), 700);
    const nearAhead = causes.hasRelief ? 30 : Math.min(34, nearHalf * 0.65);
    const farAhead = causes.hasRelief ? 200 : Math.min(130, farHalf * 0.35);
    rawPages = [
      [farHalf, 1500, farAhead],
      [nearHalf, 1900, nearAhead],
    ];
    rawVols = [
      [Math.min(nearHalf, 60), 420, 48, Math.min(world.topKm, 17), nearAhead],
      [Math.min(farHalf, 380), 380, 34, Math.min(world.topKm, 18), farAhead],
    ];
  } else if (alt < 60) {
    const nearHalf = Math.min(Math.max(110 * fovScale, 90), 180);
    const farHalf = Math.min(Math.max(500 * fovScale, 360), 700);
    rawPages = [
      [farHalf, 1600, farHalf * 0.4],
      [nearHalf, 2000, nearHalf * 0.7],
    ];
    rawVols = [
      [nearHalf, 480, 44, Math.min(world.topKm, 16), nearHalf * 0.7],
      [farHalf, 400, 32, Math.min(world.topKm, 18), farHalf * 0.4],
    ];
  } else if (alt < 3000) {
    const nearHalf = Math.min(horizonKm * 0.28, 600);
    const farHalf = Math.min(horizonKm * 0.95, 2000);
    rawPages = [
      [farHalf, 2000, farHalf * 0.48],
      [nearHalf, 2400, nearHalf * 0.8],
    ];
    rawVols = [
      [nearHalf, 560, 36, Math.min(world.topKm, 18), nearHalf * 0.8],
      [farHalf, 440, 28, Math.min(world.topKm, 18), farHalf * 0.48],
    ];
  } else {
    rawPages = [[Math.min(Math.PI * r, 11000), 2048, 0]];
    rawVols = [];
  }

  const totalBytes = rawPages.reduce((sum, p) => sum + 32 * p[1] * p[1], 0);
  const scaleSize = totalBytes > maxPageBytes ? Math.sqrt(maxPageBytes / totalBytes) * 0.99 : 1;
  const pages: SkyPagePlan[] = rawPages.map(([halfKm, size, aheadKm]) => ({
    center: stepAhead(camera.eyeDir, fwd, aheadKm, r),
    halfKm,
    size: align8(size * scaleSize),
    aheadKm,
  }));

  const vox: SkyVoxPlan[] = [];
  if (alt < 12 && causes.cumulusCover > 0.04) {
    const halfKm = Math.max(10, Math.min(18, 13 * fovScale));
    const aheadKm = Math.min(10, halfKm * 0.75);
    vox.push({
      center: stepAhead(camera.eyeDir, fwd, aheadKm, r),
      halfKm,
      nx: 512,
      topKm: Math.max(3.5, Math.min(causes.cumulusTopKm + 0.8, 6.0)),
      nearKm: halfKm * 0.9,
      farKm: 0,
      leastKm: 0.035,
      stormsOnly: false,
    });
  }
  if (alt < 25 && causes.stormIntensity > 0.05) {
    const halfKm = 26;
    const aheadKm = causes.stormAheadKm ?? 33;
    vox.push({
      center: stepAhead(camera.eyeDir, fwd, aheadKm, r),
      halfKm,
      nx: 440,
      topKm: Math.min(world.topKm, 17.5),
      nearKm: 0,
      farKm: halfKm - 9,
      leastKm: 0,
      stormsOnly: true,
    });
  }

  const vols: SkyVolPlan[] = rawVols.map(([halfKm, nx, nz, topKm, aheadKm]) => ({
    center: stepAhead(camera.eyeDir, fwd, aheadKm, r),
    halfKm,
    nx,
    nz,
    topKm,
  }));

  return { pages, vox, vols, fog: causes.fog };
}

export function sampleReliefFromWaters(
  waters: Waters,
  centerDir: Vector3,
  halfKm: number,
  nx: number,
  radiusKm: number,
): Answer<Float32Array> {
  if (nx < 8 || halfKm <= 0 || radiusKm <= 0) {
    return failed({ kind: 'outside-law', law: 'relief patch', says: 'Give positive radius, half width and at least 8 cells.' });
  }
  const s = Math.hypot(centerDir[0], centerDir[1]);
  const e: Vector3 = s < 1e-9 ? [1, 0, 0] : [-centerDir[1] / s, centerDir[0] / s, 0];
  const n = cross(centerDir, e);
  const cellKm = (2 * halfKm) / nx;
  const cellM = cellKm * 1000;
  const h = nx * 0.5;
  const heightsKm = new Float32Array(nx * nx);
  for (let j = 0; j < nx; j++) {
    const y = ((j + 0.5 - h) * cellKm) / radiusKm;
    for (let i = 0; i < nx; i++) {
      const x = ((i + 0.5 - h) * cellKm) / radiusKm;
      const t = Math.hypot(x, y);
      const k = t < 1e-12 ? 1 : Math.sin(t) / t;
      const dir = unit(add(add(scale(centerDir, Math.cos(t)), e, x * k), n, y * k));
      const bed = waters.at({ direction: dir, cellM });
      if (!bed.ok) return bed;
      const zM = weatherSurfaceM(bed.value);
      heightsKm[j * nx + i] = bed.value.surfacePresent ? Math.min(zM, 0) * 1e-3 - 0.002 : Math.max(zM * 1e-3, 0.002);
    }
  }
  return succeeded(heightsKm);
}
