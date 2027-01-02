import { succeeded, type Result } from '../../../../core/result';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Moment } from '../../../../universe/time/clock';
import { clamp } from '../../terrain/noise';
import type { DepthZone } from '../depth';
import type { WatersFace, WatersFault } from '../face';

export type WaterDebugMode = 'level' | 'flow' | 'depth' | 'waves' | 'tides' | 'ice' | 'zones';

export interface DebugArrow {
  readonly from: readonly [xShare: number, yShare: number];
  readonly to: readonly [xShare: number, yShare: number];
  readonly latDeg: number;
  readonly lonDeg: number;
  readonly eastMS: number;
  readonly northMS: number;
  readonly speedMS: number;
}

export interface WaterDebugPicture {
  readonly mode: WaterDebugMode;
  readonly width: number;
  readonly height: number;
  readonly unit: string;
  readonly minValue: number;
  readonly maxValue: number;
  readonly values: Float32Array;
  readonly pixels: Uint32Array;
  readonly arrows: readonly DebugArrow[];
  readonly legend: readonly { readonly label: string; readonly rgba: number }[];
}

const DEG_TO_RAD = Math.PI / 180;

export function packRgba(r: number, g: number, b: number): number {
  const cr = Math.round(clamp(r, 0, 1) * 255);
  const cg = Math.round(clamp(g, 0, 1) * 255);
  const cb = Math.round(clamp(b, 0, 1) * 255);
  return ((255 << 24) | (cb << 16) | (cg << 8) | cr) >>> 0;
}

export const DRY_LAND_RGBA = packRgba(0.18, 0.20, 0.19);
export const ICE_CUT_RGBA = packRgba(0.86, 0.93, 0.98);

export const DEPTH_RAMP: readonly (readonly [number, number, number])[] = [
  [0.72, 0.91, 0.95],
  [0.48, 0.80, 0.90],
  [0.28, 0.65, 0.84],
  [0.16, 0.49, 0.76],
  [0.10, 0.35, 0.65],
  [0.07, 0.24, 0.52],
  [0.05, 0.16, 0.39],
  [0.03, 0.10, 0.27],
];

export const SIGNED_RAMP: readonly (readonly [number, number, number])[] = [
  [0.16, 0.38, 0.82],
  [0.36, 0.58, 0.90],
  [0.64, 0.78, 0.94],
  [0.86, 0.88, 0.90],
  [0.94, 0.78, 0.62],
  [0.90, 0.52, 0.32],
  [0.78, 0.24, 0.18],
];

export const FLOW_RAMP: readonly (readonly [number, number, number])[] = [
  [0.09, 0.18, 0.34],
  [0.12, 0.36, 0.58],
  [0.16, 0.58, 0.66],
  [0.34, 0.76, 0.54],
  [0.72, 0.86, 0.34],
  [0.95, 0.72, 0.22],
  [0.92, 0.36, 0.18],
];

export const ZONE_PALETTE: Readonly<Record<DepthZone, readonly [number, number, number]>> = {
  dry: [0.18, 0.20, 0.19],
  'ground-water': [0.32, 0.45, 0.36],
  river: [0.34, 0.74, 0.88],
  lake: [0.24, 0.62, 0.82],
  'tide-pool': [0.46, 0.82, 0.76],
  'under-ice': [0.76, 0.89, 0.96],
  littoral: [0.52, 0.86, 0.82],
  epipelagic: [0.18, 0.62, 0.86],
  mesopelagic: [0.10, 0.34, 0.64],
  bathypelagic: [0.06, 0.18, 0.42],
  abyssopelagic: [0.04, 0.10, 0.25],
  hadal: [0.08, 0.06, 0.20],
  'brine-pool': [0.24, 0.52, 0.38],
  'hydrothermal-vent': [0.88, 0.36, 0.16],
};

export const DEPTH_ZONE_ORDER: readonly DepthZone[] = [
  'dry', 'ground-water', 'river', 'lake', 'tide-pool', 'under-ice', 'littoral',
  'epipelagic', 'mesopelagic', 'bathypelagic', 'abyssopelagic', 'hadal',
  'brine-pool', 'hydrothermal-vent',
];

function dirFromLatLonDeg(latDeg: number, lonDeg: number): Vector3 {
  const c = Math.cos(latDeg * DEG_TO_RAD);
  return [
    c * Math.cos(lonDeg * DEG_TO_RAD),
    c * Math.sin(lonDeg * DEG_TO_RAD),
    Math.sin(latDeg * DEG_TO_RAD),
  ];
}

export function sampleRamp(ramp: readonly (readonly [number, number, number])[], share: number): number {
  const idx = clamp(Math.floor(clamp(share, 0, 0.999999) * ramp.length), 0, ramp.length - 1);
  const c = ramp[idx]!;
  return packRgba(c[0], c[1], c[2]);
}

export function debugFlowArrows(
  face: WatersFace,
  at: Moment,
  across = 24,
  queryDepthM = 0,
  mode: 'flow' | 'waves' = 'flow',
): Result<readonly DebugArrow[], WatersFault> {
  const down = Math.max(2, Math.round(across / 2));
  const raw: { x: number; y: number; lat: number; lon: number; e: number; n: number; s: number }[] = [];
  let fastest = 1e-6;
  const footprintM = Math.max(500, (2 * Math.PI * face.world.radiusM) / Math.max(across * 4, 8));

  for (let j = 0; j < down; j++) {
    const y = (j + 0.5) / down;
    const lat = 90 - 180 * y;
    if (Math.abs(lat) > 83) continue;
    for (let i = 0; i < across; i++) {
      const x = (i + 0.5) / across;
      const lon = 360 * x - 180;
      const res = face.at({ dir: dirFromLatLonDeg(lat, lon), footprintM, subSurfaceDepthM: queryDepthM }, at);
      if (!res.ok) return res;
      const r = res.value;
      if (!r.surfacePresent) continue;
      const e = mode === 'flow' ? r.flowEastMS : r.wave.directionEast * r.wave.significantHeightM;
      const n = mode === 'flow' ? r.flowNorthMS : r.wave.directionNorth * r.wave.significantHeightM;
      const s = Math.hypot(e, n);
      if (s <= 1e-4) continue;
      fastest = Math.max(fastest, s);
      raw.push({ x, y, lat, lon, e, n, s });
    }
  }

  const maxArrowShare = 0.7 / Math.max(across, 4);
  const arrows: DebugArrow[] = raw.map(item => {
    const len = maxArrowShare * (0.3 + 0.7 * (item.s / fastest));
    const ux = item.e / item.s;
    const uy = item.n / item.s;
    return {
      from: [item.x - 0.5 * len * ux, item.y + 0.5 * len * uy * 2],
      to: [item.x + 0.5 * len * ux, item.y - 0.5 * len * uy * 2],
      latDeg: item.lat,
      lonDeg: item.lon,
      eastMS: item.e,
      northMS: item.n,
      speedMS: item.s,
    };
  });
  return succeeded(arrows);
}

export function debugWaterPicture(
  face: WatersFace,
  mode: WaterDebugMode,
  at: Moment,
  width = 72,
  height = 36,
  queryDepthM = 0,
): Result<WaterDebugPicture, WatersFault> {
  const w = Math.max(4, Math.floor(width));
  const h = Math.max(2, Math.floor(height));
  const values = new Float32Array(w * h).fill(NaN);
  const pixels = new Uint32Array(w * h).fill(DRY_LAND_RGBA);
  const footprintM = Math.max(250, (2 * Math.PI * face.world.radiusM) / w);

  let minVal = Infinity;
  let maxVal = -Infinity;

  for (let y = 0; y < h; y++) {
    const lat = 90 - 180 * ((y + 0.5) / h);
    for (let x = 0; x < w; x++) {
      const lon = 360 * ((x + 0.5) / w) - 180;
      const res = face.at({ dir: dirFromLatLonDeg(lat, lon), footprintM, subSurfaceDepthM: queryDepthM }, at);
      if (!res.ok) return res;
      const r = res.value;
      const idx = y * w + x;
      if (mode === 'zones') {
        const zIdx = DEPTH_ZONE_ORDER.indexOf(r.column.zone);
        values[idx] = zIdx;
        minVal = Math.min(minVal, zIdx);
        maxVal = Math.max(maxVal, zIdx);
        const c = ZONE_PALETTE[r.column.zone];
        pixels[idx] = packRgba(c[0], c[1], c[2]);
        continue;
      }
      if (!r.surfacePresent) continue;
      let val = 0;
      switch (mode) {
        case 'level': val = r.surfaceLevelM; break;
        case 'flow': val = r.flowSpeedMS; break;
        case 'depth': val = r.depthM; break;
        case 'waves': val = r.wave.significantHeightM; break;
        case 'tides': val = r.level.tide.heightM; break;
        case 'ice': val = r.iceThicknessM; break;
      }
      values[idx] = val;
      minVal = Math.min(minVal, val);
      maxVal = Math.max(maxVal, val);
    }
  }

  if (!Number.isFinite(minVal)) {
    minVal = 0;
    maxVal = 1;
  }

  if (mode !== 'zones') {
    const absMost = Math.max(Math.abs(minVal), Math.abs(maxVal), 1e-3);
    const span = Math.max(maxVal - minVal, 1e-3);
    for (let i = 0; i < values.length; i++) {
      const v = values[i]!;
      if (Number.isNaN(v)) continue;
      if (mode === 'level' || mode === 'tides') pixels[i] = sampleRamp(SIGNED_RAMP, 0.5 + 0.5 * (v / absMost));
      else if (mode === 'flow' || mode === 'waves') pixels[i] = sampleRamp(FLOW_RAMP, (v - minVal) / span);
      else if (mode === 'ice') pixels[i] = v > 0.01 ? ICE_CUT_RGBA : sampleRamp(DEPTH_RAMP, 0.5);
      else pixels[i] = sampleRamp(DEPTH_RAMP, (v - minVal) / span);
    }
  }

  const arrowsRes = mode === 'flow' || mode === 'waves'
    ? debugFlowArrows(face, at, Math.min(24, w), queryDepthM, mode)
    : succeeded([] as readonly DebugArrow[]);
  if (!arrowsRes.ok) return arrowsRes;

  const units: Readonly<Record<WaterDebugMode, string>> = {
    level: 'm',
    flow: 'm/s',
    depth: 'm',
    waves: 'm',
    tides: 'm',
    ice: 'm',
    zones: 'zone',
  };

  const ramp = mode === 'level' || mode === 'tides' ? SIGNED_RAMP : mode === 'flow' || mode === 'waves' ? FLOW_RAMP : DEPTH_RAMP;
  const legend = mode === 'zones'
    ? DEPTH_ZONE_ORDER.map(z => ({ label: z, rgba: packRgba(...ZONE_PALETTE[z]) }))
    : [
        { label: `low (${minVal.toFixed(2)} ${units[mode]})`, rgba: sampleRamp(ramp, 0) },
        { label: `high (${maxVal.toFixed(2)} ${units[mode]})`, rgba: sampleRamp(ramp, 0.99) },
      ];

  return succeeded({
    mode,
    width: w,
    height: h,
    unit: units[mode],
    minValue: minVal,
    maxValue: maxVal,
    values,
    pixels,
    arrows: arrowsRes.value,
    legend,
  });
}
