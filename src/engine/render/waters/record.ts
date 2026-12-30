import { dot, len, sub, unit, scale, type Vector3 } from '../../../core/math/vec';
import { succeeded } from '../../../core/result';
import { eastNorthAt } from '../../../makers/land/waters/compass';
import type { Waters } from '../../../makers/land/waters/gives';
import { latticeSizeM, modesAt } from '../../../makers/land/waters/sea/wave-modes';
import type { Answer } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import { clipWet } from './shore-clip';
import type { WaterTile } from './tile';

export interface WaterVertex {
  readonly pointM: Vector3;
  readonly words: readonly number[];
}

const DEPTH_WORD = 3;
// Waves kept for drawing each by itself; the rest are spread.
const MODES = 48;
// source: the smallest footprint a reading takes every mode at, far under the shortest wave of wave-modes.ts, 0.14 m
const EVERY_WAVE_M = 0.02;

export interface PageWaves {
  readonly originM: Vector3;
  readonly east: Vector3;
  readonly north: Vector3;
  readonly slopeVariance: number;
  readonly rows: readonly (readonly [number, number, number, number])[];
}

// The waves about the deepest of a page's corners, where most of them stand, as waves.wgsl's table has them.
export function pageWaves(water: Waters, moment: Moment, tile: WaterTile): Answer<PageWaves> {
  let deepest = 0;
  tile.corners.forEach(({ clearanceM }, i) => { if (clearanceM > tile.corners[deepest]!.clearanceM) deepest = i; });
  const originM = tile.pointsM[deepest]!;
  const direction = unit(originM);
  const found = water.at({ direction, cellM: EVERY_WAVE_M });
  if (!found.ok) return found;
  const { wave } = found.value;
  const [east, north] = eastNorthAt(direction);
  const radiusM = len(originM);
  const steep = (m: { kPerM: number; ampM: number; weight: number; shoalKScale: number }) => m.kPerM * m.shoalKScale * m.ampM * m.weight;
  const kept = [...wave.modes].sort((a, b) => steep(b) - steep(a)).slice(0, MODES)
    .map(m => ({ ...m, ampM: m.ampM * m.weight, weight: 1 }));
  const drawn = kept.reduce((s, m) => s + 0.5 * steep(m) ** 2, 0);
  const local = modesAt(scale(direction, radiusM), latticeSizeM(radiusM), east, north, wave.seed, kept, moment);
  return succeeded({ originM, east, north, slopeVariance: wave.totalSlopeVariance, rows: [
    [...east, Math.max(0, wave.totalSlopeVariance - drawn)], [...north, local.length],
    ...local.map(m => [m.eastPerM, m.northPerM, m.ampM, m.phaseRad] as const),
  ] });
}

// One corner as pass.wgsl's WaterVertex reads it after the point. A dry corner borrows a wet one's water and has no depth.
function corner(tile: WaterTile, waves: PageWaves, table: number, at: number, from: number, pointM: Vector3): WaterVertex | undefined {
  const { reading: water, light } = tile.corners[from]!;
  if (!light || !water.liquidRecord) return undefined;
  const away = sub(pointM, waves.originM);
  // source: waves die as depth and ice take them, as this corner's reading has it against the middle's
  const much = waves.slopeVariance > 0 ? Math.min(1.5, Math.sqrt(water.wave.totalSlopeVariance / waves.slopeVariance)) : 0;
  const { extinctionRgbPerM, deepReflectanceRgb } = water.column.optics;
  return { pointM, words: [
    table, dot(away, waves.east), dot(away, waves.north), Math.max(0, tile.corners[at]!.clearanceM),
    ...light.sun, much,
    ...light.beamNmgy, water.wave.foamShare,
    ...light.skyNmgy, water.wave.freshFoamShare,
    ...extinctionRgbPerM, water.liquidRecord.refractiveIndex,
    ...deepReflectanceRgb, water.iceCoverShare,
  ] };
}

export function waterFaces(tile: WaterTile, pointsM: readonly Vector3[], waves: PageWaves, table: number,
  emit: (a: WaterVertex, b: WaterVertex, c: WaterVertex) => void) {
  clipWet<WaterVertex>(tile, pointsM, (at, wet) => corner(tile, waves, table, at, tile.corners[at]!.clearanceM > 0 ? at : wet, pointsM[at]!),
    (a, b, share, pointM) => ({ pointM, words: a.words.map((x, i) => i === DEPTH_WORD ? 0 : x + share * (b.words[i]! - x)) }), emit);
}
