import { succeeded, type Result } from '../../core/result';
import type { Vector3 } from '../../core/light/sunlight';
import type { Moment } from '../../universe/time/clock';
import { add, clamp, cross, dot, scale, unit } from '../land/noise';
import type { DepthZone, WaterLayerKind, WildSeaZone } from './depth';
import type { WatersFace, WatersFault } from './face';

export type WaterDebugMode = 'level' | 'flow' | 'depth' | 'waves' | 'tides' | 'ice' | 'zones';
export type SeaCutColourMode = 'zones' | 'warmth' | 'flow' | 'light';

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

export interface SeaCutColumn {
  readonly distanceM: number;
  readonly dir: Vector3;
  readonly bedHeightM: number;
  readonly stillLevelM: number;
  readonly surfaceLevelM: number;
  readonly totalDepthM: number;
  readonly iceThicknessM: number;
  readonly waterTableM: number;
  readonly dailyClimbDepthM: number | null;
  readonly ventStrength: number;
}

export interface SeaCutCell {
  readonly elevationM: number;
  readonly depthBelowSurfaceM: number;
  readonly medium: 'air' | 'ice' | 'water' | 'rock';
  readonly warmthK: number;
  readonly saltGKg: number;
  readonly pressureBar: number;
  readonly lightShare: number;
  readonly flowAlongMS: number;
  readonly flowAcrossMS: number;
  readonly flowUpMS: number;
  readonly layer: WaterLayerKind | null;
  readonly zone: DepthZone;
  readonly wildZone: WildSeaZone;
}

export interface SeaCut {
  readonly columns: readonly SeaCutColumn[];
  readonly rowsCount: number;
  readonly topElevationM: number;
  readonly bottomElevationM: number;
  readonly cells: readonly SeaCutCell[];
  readonly pixels: Uint32Array;
}

const DEG_TO_RAD = Math.PI / 180;

export function packRgba(r: number, g: number, b: number): number {
  const cr = Math.round(clamp(r, 0, 1) * 255);
  const cg = Math.round(clamp(g, 0, 1) * 255);
  const cb = Math.round(clamp(b, 0, 1) * 255);
  return ((255 << 24) | (cb << 16) | (cg << 8) | cr) >>> 0;
}

const DRY_LAND_RGBA = packRgba(0.18, 0.20, 0.19);
const ROCK_CUT_RGBA = packRgba(0.24, 0.21, 0.18);
const AIR_CUT_RGBA = packRgba(0.08, 0.10, 0.13);
const ICE_CUT_RGBA = packRgba(0.86, 0.93, 0.98);
const CLIMB_LINE_RGBA = packRgba(0.95, 0.78, 0.22);

const DEPTH_RAMP: readonly (readonly [number, number, number])[] = [
  [0.72, 0.91, 0.95],
  [0.48, 0.80, 0.90],
  [0.28, 0.65, 0.84],
  [0.16, 0.49, 0.76],
  [0.10, 0.35, 0.65],
  [0.07, 0.24, 0.52],
  [0.05, 0.16, 0.39],
  [0.03, 0.10, 0.27],
];

const SIGNED_RAMP: readonly (readonly [number, number, number])[] = [
  [0.16, 0.38, 0.82],
  [0.36, 0.58, 0.90],
  [0.64, 0.78, 0.94],
  [0.86, 0.88, 0.90],
  [0.94, 0.78, 0.62],
  [0.90, 0.52, 0.32],
  [0.78, 0.24, 0.18],
];

const FLOW_RAMP: readonly (readonly [number, number, number])[] = [
  [0.09, 0.18, 0.34],
  [0.12, 0.36, 0.58],
  [0.16, 0.58, 0.66],
  [0.34, 0.76, 0.54],
  [0.72, 0.86, 0.34],
  [0.95, 0.72, 0.22],
  [0.92, 0.36, 0.18],
];

const ZONE_PALETTE: Readonly<Record<DepthZone, readonly [number, number, number]>> = {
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

function sampleRamp(ramp: readonly (readonly [number, number, number])[], share: number): number {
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
      if (mode === 'level' || mode === 'tides') {
        pixels[i] = sampleRamp(SIGNED_RAMP, 0.5 + 0.5 * (v / absMost));
      } else if (mode === 'flow' || mode === 'waves') {
        pixels[i] = sampleRamp(FLOW_RAMP, (v - minVal) / span);
      } else if (mode === 'ice') {
        pixels[i] = v > 0.01 ? ICE_CUT_RGBA : sampleRamp(DEPTH_RAMP, 0.5);
      } else {
        pixels[i] = sampleRamp(DEPTH_RAMP, (v - minVal) / span);
      }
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

  const legend = mode === 'zones'
    ? DEPTH_ZONE_ORDER.map(z => ({ label: z, rgba: packRgba(...ZONE_PALETTE[z]) }))
    : [
        { label: `low (${minVal.toFixed(2)} ${units[mode]})`, rgba: sampleRamp(mode === 'level' || mode === 'tides' ? SIGNED_RAMP : mode === 'flow' || mode === 'waves' ? FLOW_RAMP : DEPTH_RAMP, 0) },
        { label: `high (${maxVal.toFixed(2)} ${units[mode]})`, rgba: sampleRamp(mode === 'level' || mode === 'tides' ? SIGNED_RAMP : mode === 'flow' || mode === 'waves' ? FLOW_RAMP : DEPTH_RAMP, 0.99) },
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

function slerpDir(a: Vector3, b: Vector3, t: number): Vector3 {
  const cosOmega = clamp(dot(a, b), -1, 1);
  const omega = Math.acos(cosOmega);
  if (omega < 1e-6) return unit(add(scale(a, 1 - t), scale(b, t)));
  const sinO = Math.sin(omega);
  const wa = Math.sin((1 - t) * omega) / sinO;
  const wb = Math.sin(t * omega) / sinO;
  return unit(add(scale(a, wa), scale(b, wb)));
}

export function cutThroughSea(
  face: WatersFace,
  fromDir: Vector3,
  toDir: Vector3,
  at: Moment,
  columnsCount = 48,
  rowsCount = 24,
  colourMode: SeaCutColourMode = 'zones',
): Result<SeaCut, WatersFault> {
  const cols = Math.max(2, Math.floor(columnsCount));
  const rows = Math.max(4, Math.floor(rowsCount));
  const arcAngle = Math.acos(clamp(dot(unit(fromDir), unit(toDir)), -1, 1));
  const totalDistM = arcAngle * face.world.radiusM;
  const stepM = Math.max(10, totalDistM / Math.max(cols - 1, 1));

  const columns: SeaCutColumn[] = [];
  let maxTopM = 20;
  let minBotM = -50;

  for (let i = 0; i < cols; i++) {
    const t = cols === 1 ? 0 : i / (cols - 1);
    const d = slerpDir(unit(fromDir), unit(toDir), t);
    const topRes = face.at({ dir: d, footprintM: Math.max(0.5, stepM * 0.25), subSurfaceDepthM: 0 }, at);
    if (!topRes.ok) return topRes;
    const r = topRes.value;
    maxTopM = Math.max(maxTopM, r.surfaceLevelM + r.ice.freeboardM + 5, r.bedHeightM + 5);
    minBotM = Math.min(minBotM, r.bedHeightM - Math.max(20, 0.08 * r.depthM));
    columns.push({
      distanceM: t * totalDistM,
      dir: d,
      bedHeightM: r.bedHeightM,
      stillLevelM: r.stillLevelM,
      surfaceLevelM: r.surfaceLevelM,
      totalDepthM: r.surfacePresent ? r.depthM : 0,
      iceThicknessM: r.iceThicknessM,
      waterTableM: r.waterTableM,
      dailyClimbDepthM: r.column.dailyClimbLayerDepthM,
      ventStrength: r.column.vent.strength,
    });
  }

  const cells: SeaCutCell[] = new Array(cols * rows);
  const pixels = new Uint32Array(cols * rows);

  for (let i = 0; i < cols; i++) {
    const col = columns[i]!;
    const nextDir = i + 1 < cols ? columns[i + 1]!.dir : col.dir;
    const prevDir = i > 0 ? columns[i - 1]!.dir : col.dir;
    const rawChord = add(nextDir, scale(prevDir, -1));
    const tangentRaw = add(rawChord, scale(col.dir, -dot(rawChord, col.dir)));
    const tangentLen = Math.hypot(tangentRaw[0], tangentRaw[1], tangentRaw[2]);
    const alongAxis: Vector3 = tangentLen > 1e-8 ? scale(tangentRaw, 1 / tangentLen) : [1, 0, 0];
    const acrossAxis: Vector3 = unit(cross(col.dir, alongAxis));

    for (let j = 0; j < rows; j++) {
      const rowShare = (j + 0.5) / rows;
      const elevationM = maxTopM - rowShare * (maxTopM - minBotM);
      const cellIdx = j * cols + i;

      if (elevationM < col.bedHeightM) {
        cells[cellIdx] = {
          elevationM,
          depthBelowSurfaceM: Math.max(0, col.surfaceLevelM - elevationM),
          medium: 'rock',
          warmthK: face.world.warmthK,
          saltGKg: 0,
          pressureBar: 0,
          lightShare: 0,
          flowAlongMS: 0,
          flowAcrossMS: 0,
          flowUpMS: 0,
          layer: null,
          zone: 'dry',
          wildZone: 'none',
        };
        pixels[cellIdx] = ROCK_CUT_RGBA;
        continue;
      }

      if (col.totalDepthM <= 0 || elevationM > col.surfaceLevelM) {
        cells[cellIdx] = {
          elevationM,
          depthBelowSurfaceM: 0,
          medium: 'air',
          warmthK: face.world.warmthK,
          saltGKg: 0,
          pressureBar: face.world.pressurePa / 1e5,
          lightShare: 1,
          flowAlongMS: 0,
          flowAcrossMS: 0,
          flowUpMS: 0,
          layer: null,
          zone: 'dry',
          wildZone: 'none',
        };
        pixels[cellIdx] = AIR_CUT_RGBA;
        continue;
      }

      const depthBelowM = clamp(col.surfaceLevelM - elevationM, 0, col.totalDepthM);
      if (col.iceThicknessM > 0.05 && depthBelowM <= col.iceThicknessM) {
        cells[cellIdx] = {
          elevationM,
          depthBelowSurfaceM: depthBelowM,
          medium: 'ice',
          warmthK: 271.35,
          saltGKg: 4,
          pressureBar: face.world.pressurePa / 1e5,
          lightShare: Math.exp(-1.35 * depthBelowM),
          flowAlongMS: 0,
          flowAcrossMS: 0,
          flowUpMS: 0,
          layer: 'ice-lid',
          zone: 'under-ice',
          wildZone: 'ice',
        };
        pixels[cellIdx] = ICE_CUT_RGBA;
        continue;
      }

      const subRes = face.at({ dir: col.dir, footprintM: Math.max(0.5, stepM * 0.25), subSurfaceDepthM: depthBelowM }, at);
      if (!subRes.ok) return subRes;
      const r = subRes.value;
      const flowAlong = dot(r.flowVectorBodyMS, alongAxis);
      const flowAcross = dot(r.flowVectorBodyMS, acrossAxis);

      cells[cellIdx] = {
        elevationM,
        depthBelowSurfaceM: depthBelowM,
        medium: 'water',
        warmthK: r.column.warmthK,
        saltGKg: r.column.saltGKg,
        pressureBar: r.column.pressureBar,
        lightShare: r.column.optics.surfaceShare,
        flowAlongMS: flowAlong,
        flowAcrossMS: flowAcross,
        flowUpMS: r.flowUpMS,
        layer: r.column.layer,
        zone: r.column.zone,
        wildZone: r.column.wildZone,
      };

      if (col.dailyClimbDepthM !== null && Math.abs(depthBelowM - col.dailyClimbDepthM) < 0.6 * (maxTopM - minBotM) / rows) {
        pixels[cellIdx] = CLIMB_LINE_RGBA;
      } else if (colourMode === 'warmth') {
        pixels[cellIdx] = sampleRamp(SIGNED_RAMP, clamp((r.column.warmthK - 270) / 35, 0, 1));
      } else if (colourMode === 'flow') {
        pixels[cellIdx] = sampleRamp(FLOW_RAMP, clamp(r.flowSpeedMS / 1.2, 0, 1));
      } else if (colourMode === 'light') {
        pixels[cellIdx] = sampleRamp(DEPTH_RAMP, 1 - clamp(Math.pow(r.column.optics.surfaceShare, 0.25), 0, 1));
      } else {
        const c = ZONE_PALETTE[r.column.zone];
        pixels[cellIdx] = packRgba(c[0], c[1], c[2]);
      }
    }
  }

  return succeeded({
    columns,
    rowsCount: rows,
    topElevationM: maxTopM,
    bottomElevationM: minBotM,
    cells,
    pixels,
  });
}
