import { succeeded, type Result } from '../../../core/result';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import type { Moment } from '../../../universe/time/clock';
import { add, clamp, cross, dot, scale, unit } from '../terrain-processes/noise';
import {
  DEPTH_RAMP,
  FLOW_RAMP,
  ICE_CUT_RGBA,
  packRgba,
  sampleRamp,
  SIGNED_RAMP,
  ZONE_PALETTE,
} from './debug-map';
import type { DepthZone, WaterLayerKind, WildSeaZone } from './depth';
import type { WatersFace, WatersFault } from './face';

export type SeaCutColourMode = 'zones' | 'warmth' | 'flow' | 'light';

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

const ROCK_CUT_RGBA = packRgba(0.24, 0.21, 0.18);
const AIR_CUT_RGBA = packRgba(0.08, 0.10, 0.13);
const CLIMB_LINE_RGBA = packRgba(0.95, 0.78, 0.22);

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
