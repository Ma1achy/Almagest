import { CELLS, direction, nodeAt } from '../../../core/math/geometry/cube';
import { dot, len, scale, sub, type Vector3 } from '../../../core/math/vec';
import { PARTICLE_DESIGNS } from '../../../makers/shared/particles/designs';
import { phase, rate, type Moment } from '../../../universe/time/clock';
import { bubbleLight } from '../../../makers/land/waters/light/bubbles';
import { drawnOut } from './foam/drawn-out';
import { besideFace } from './surface/chart';
import { drive, type Drive } from './surface/drive';
import { gridFaces, GROUND_SIDE } from '../debug-picture/surface/sphere';
import { hems } from './hems';
import { clipWet, levelWith } from './shore-clip';
import type { Bed, WaterTile } from './tile';

export interface WaterVertex {
  readonly pointM: Vector3;
  readonly words: readonly number[];
}

const DEPTH_WORD = 3;

export type BubbleRows = readonly (readonly [number, number, number, number])[];
export interface CornerWaves extends Drive { readonly bubbles: BubbleRows }

export function tileWaves(page: Bed, tile: WaterTile): CornerWaves[] {
  if (!tile.raisedM && !tile.corners.some(({ clearanceM }) => clearanceM > 0)) return [];
  const { face, level, i: across, j: down } = page.tile, at = (n: number) => nodeAt(level, (n + 0.5) * CELLS);
  const beside = besideFace(face, direction(face, at(across), at(down)));
  return tile.corners.map(({ reading: { wave, liquidRecord, column, levelUp } }, i) => {
    const light = liquidRecord && bubbleLight(liquidRecord, column.optics.matter);
    return { ...drive(wave, tile.groundM[i]!, page.radiusM, face, beside, levelUp), bubbles: light ? [...light.rows, [...light.turned, wave.significantHeightM]] : [] };
  });
}

// source: OURS, a round world leaves the row empty, and its up is the way from its middle to the last bit
const levelRow = (up: Vector3 | undefined) => up ? [...up, 1] : [0, 0, 0, 0];

function waterCorner(tile: WaterTile, waves: CornerWaves, table: number, bubbles: number, at: number, from: number, pointM: Vector3, now: Moment, raisedM = tile.raisedM?.[at] ?? 0): WaterVertex | undefined {
  const { reading: water, light } = tile.corners[from]!;
  if (!light || !water.liquidRecord) return undefined;
  const { extinctionLmsPerM, deepReflectanceLms, extinctionSpreadLms, pigmentScatteringPerM } = water.column.optics;
  const { body, emission } = PARTICLE_DESIGNS.plankton!.parts;
  const [smallM, largeM] = body.diameterRangeM;
  const radiusM = (smallM + largeM) / 4;
  // source: stationary birth rate times lifetime divided by layer thickness, bounded by available projected area per volume.
  const concentration = emission.ratePerM2PerS * emission.maxLifeS / (2 * emission.halfExtentM[2]);
  const scatteringPerM = concentration * Math.PI * radiusM ** 2;
  const grainShare = pigmentScatteringPerM > 0 ? Math.min(1, scatteringPerM / pigmentScatteringPerM) : 0;
  const cellM = Math.cbrt(1 / concentration);
  const settlingMS = -emission.initialVelocityMps[2];
  const fallM = cellM * phase(now, rate(cellM / settlingMS));
  return { pointM, words: [
    table, 0, 0, Math.max(0, tile.corners[at]!.clearanceM),
    ...light.sun, raisedM,
    ...light.beamNmgy, water.wave.foamShare,
    ...light.skyNmgy, water.wave.freshFoamShare,
    ...extinctionLmsPerM, water.liquidRecord.refractiveIndex,
    ...deepReflectanceLms, water.iceCoverShare,
    light.angularRadiusRad, water.ice.lightTransmissionShare, len(pointM), waves.longestM,
    waves.slopeVariance, water.wave.seed, drawnOut(pointM, water.wave.windMS, water.levelUp), bubbles,
    cellM, radiusM, grainShare, fallM,
    ...extinctionSpreadLms.variancePerM2, extinctionSpreadLms.leastPerM[0],
    ...extinctionSpreadLms.returnedPerM, extinctionSpreadLms.leastPerM[1],
    ...extinctionSpreadLms.returnedVariancePerM2, extinctionSpreadLms.leastPerM[2],
    water.wave.meanFoamShare, water.wave.washFoamShare, water.wave.washFreshShare, water.wave.bubblePlumeShare,
    ...levelRow(tile.corners[at]!.reading.levelUp),
  ] };
}

export function waterFaces(tile: WaterTile, pointsM: readonly Vector3[], corners: readonly CornerWaves[], tables: readonly { table: number; bubbles: number }[],
  now: Moment, emit: (a: WaterVertex, b: WaterVertex, c: WaterVertex) => void, openSides = 0) {
  const cornerOf = (at: number, wet: number) => {
    const from = tile.corners[at]!.clearanceM > 0 ? at : wet, made = waterCorner(tile, corners[from]!, tables[from]!.table, tables[from]!.bubbles, at, from, pointsM[at]!, now);
    if (!made || from === at) return made;
    const pointM = levelWith(pointsM, at, from), away = sub(pointM, pointsM[from]!), [along, across] = corners[from]!.axes, words = [...made.words];
    words.splice(1, 2, dot(away, along), dot(away, across));
    return { pointM, words };
  };
  if (tile.crestM) {
    // source: OURS, a second sheet over the highest crests, or a breaker that stands over the horizon of a low eye would have no pixel to be drawn in
    const { crestM } = tile;
    const over = (at: number) => waterCorner(tile, corners[at]!, tables[at]!.table, tables[at]!.bubbles, at, at, scale(pointsM[at]!, 1 + crestM / len(pointsM[at]!)), now, crestM + (tile.raisedM?.[at] ?? 0));
    gridFaces(GROUND_SIDE, (a, b, c) => {
      const first = over(a), second = over(b), third = over(c);
      if (first && second && third) emit(first, second, third);
    });
  }
  if (tile.raisedM) {
    gridFaces(GROUND_SIDE, (a, b, c) => {
      const found = [a, b, c].map(at => cornerOf(at, at)), [first, second, third] = found;
      if (first && second && third && [a, b, c].some(at => tile.corners[at]!.clearanceM >= 0)) emit(first, second, third);
    });
    return;
  }
  hems(tile, pointsM, openSides, at => cornerOf(at, at), emit);
  const cornerAt = new Map(tables.map(({ table }, i) => [table, i]));
  clipWet<WaterVertex>(tile, pointsM, cornerOf, (a, b, share, pointM) => {
    const table = (a.words[DEPTH_WORD]! > 0 ? a : b).words[0]!, from = cornerAt.get(table)!, away = sub(pointM, pointsM[from]!);
    const [along, across] = corners[from]!.axes;
    const words = a.words.map((x, i) => x + share * (b.words[i]! - x));
    words.splice(0, 4, table, dot(away, along), dot(away, across), 0);
    return { pointM, words };
  }, emit);
}
