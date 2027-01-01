import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import { succeeded, type Fault, type Result } from '../../../../core/result';
import { moment, steps as clockSteps, type Moment } from '../../../../universe/time/clock';
import { cellTraversalSummary } from './cost';
import {
  greatCircleDistanceM,
  unitDir,
  type GroundSample,
  type WayReading,
  type WayLayer,
} from '../ground-sample';
import {
  defaultOffsetForLayer,
  stateKey,
  type GraphState,
  type Leg,
} from './level-search';
import type { WayBodyRecord } from '../record';
import type { WayKnot, WayRefineRegion } from './search';
import {
  cellToDirection,
  stepCubeCell,
  wayCellWidthM,
  type WayCellCoord,
  type ReadWayCells,
} from '../tiles';

function position3d(dir: Vec3, radiusM: number, sample: GroundSample, layer: WayLayer, offsetM: number): Vec3 {
  const baseZ = layer === 'water' && sample.waterSurfaceM !== null ? sample.waterSurfaceM : sample.heightM;
  const r = radiusM + (sample.figureRiseM ?? 0) + baseZ + offsetM;
  return [dir[0] * r, dir[1] * r, dir[2] * r];
}

export function chooseDeterministicChildAnchor<E extends Fault>(
  parentState: GraphState,
  who: WayBodyRecord,
  source: WayReading<E>,
  store: ReadWayCells<E>,
  when: Moment,
  weight: number
): Result<GraphState, E> {
  const childLevel = parentState.coord.level + 1;
  let best: GraphState | null = null;
  let bestCost = Infinity;
  for (let sy = 0; sy < 2; sy++) {
    for (let sx = 0; sx < 2; sx++) {
      const coord: WayCellCoord = {
        face: parentState.coord.face,
        level: childLevel,
        gx: parentState.coord.gx * 2 + sx,
        gy: parentState.coord.gy * 2 + sy,
      };
      const cell = store.cell(coord, source, when, weight);
      if (!cell.ok) return cell;
      const rec = cell.value;
      const offsetM = defaultOffsetForLayer(who, rec.sample, parentState.layer, parentState.offsetM);
      const summary = cellTraversalSummary(who, rec.sample, parentState.layer, offsetM);
      if (!summary.blocked && summary.costPerMetreS < bestCost) {
        bestCost = summary.costPerMetreS;
        best = { coord, layer: parentState.layer, offsetM, key: stateKey(coord, parentState.layer) };
      }
    }
  }
  if (best) return succeeded(best);
  const fallback: WayCellCoord = {
    face: parentState.coord.face,
    level: childLevel,
    gx: parentState.coord.gx * 2,
    gy: parentState.coord.gy * 2,
  };
  return succeeded({ coord: fallback, layer: parentState.layer, offsetM: parentState.offsetM, key: stateKey(fallback, parentState.layer) });
}

export function buildAllowedCorridor(
  parentStates: readonly GraphState[],
  childLevel: number,
  halfMarginCells: number,
  extraAnchors: readonly GraphState[]
): Set<string> {
  const allowed = new Set<string>();
  const addAround = (coord: WayCellCoord, margin: number) => {
    for (let dy = -margin; dy <= margin; dy++) {
      for (let dx = -margin; dx <= margin; dx++) {
        const c = stepCubeCell(coord, dx, dy);
        allowed.add(`${c.face}:${c.gx}:${c.gy}`);
      }
    }
  };
  for (const st of parentStates) {
    const baseChild: WayCellCoord = {
      face: st.coord.face,
      level: childLevel,
      gx: st.coord.gx * 2,
      gy: st.coord.gy * 2,
    };
    addAround(baseChild, halfMarginCells);
  }
  for (const anchor of extraAnchors) addAround(anchor.coord, halfMarginCells);
  return allowed;
}

export function buildKnotsFromSolve<E extends Fault>(
  states: readonly GraphState[],
  legs: readonly Leg[],
  source: WayReading<E>,
  store: ReadWayCells<E>,
  departMoment: Moment,
  when: Moment,
  exactStartDir: Vec3,
  exactGoalDir: Vec3,
  useExactEnds: boolean,
  weight: number
): Result<WayKnot[], E> {
  const knots: WayKnot[] = [];
  let costS = 0;
  let distM = 0;
  let elapsedTicks = 0n;

  for (let i = 0; i < states.length; i++) {
    const st = states[i]!;
    const leg = legs[i - 1];
    if (leg) {
      costS += leg.costS;
      distM += leg.distanceM;
      elapsedTicks += clockSteps(leg.durationS);
    }
    const isFirst = i === 0 && useExactEnds;
    const isLast = i === states.length - 1 && useExactEnds;
    const dir = isFirst ? exactStartDir : isLast ? exactGoalDir : cellToDirection(st.coord.face, st.coord.level, st.coord.gx, st.coord.gy);
    const cell = isFirst || isLast ? undefined : store.cell(st.coord, source, when, weight);
    if (cell && !cell.ok) return cell;
    const read = cell ? succeeded(cell.value.sample) : source.sample(dir, wayCellWidthM(source.radiusM, st.coord.level), when);
    if (!read.ok) return read;
    const sample = read.value;
    const posM = position3d(dir, source.radiusM, sample, st.layer, st.offsetM);
    knots.push({
      dir,
      positionM: posM,
      surfaceHeightM: sample.heightM,
      ...sample.figureRiseM !== undefined && { figureRiseM: sample.figureRiseM },
      offsetFromSurfaceM: st.offsetM,
      layer: st.layer,
      mode: (leg ?? legs[0])?.mode ?? 'walk',
      level: st.coord.level,
      arriveMoment: moment(departMoment + elapsedTicks),
      cumulativeCostS: costS,
      cumulativeDistanceM: distM,
      why: leg?.why ?? 'departure',
    });
  }
  return succeeded(knots);
}

export function windowShouldRefine(
  knots: readonly WayKnot[],
  i0: number,
  i1: number,
  radiusM: number,
  region?: WayRefineRegion,
  windowIndex = 0
): boolean {
  if (!region) return true;
  if (region.windowIndices) return region.windowIndices.includes(windowIndex);
  let matches = false;
  if (region.fromMoment !== undefined || region.toMoment !== undefined) {
    const lo = region.fromMoment ?? knots[0]!.arriveMoment;
    const hi = region.toMoment ?? knots[knots.length - 1]!.arriveMoment;
    const wStart = knots[i0]!.arriveMoment;
    const wEnd = knots[i1]!.arriveMoment;
    if (wEnd >= lo && wStart <= hi) matches = true;
  }
  if (region.lookDir && region.lookRadiusM !== undefined) {
    const look = unitDir(region.lookDir);
    for (let i = i0; i <= i1; i++) {
      if (greatCircleDistanceM(knots[i]!.dir, look, radiusM) <= region.lookRadiusM) {
        matches = true;
        break;
      }
    }
  }
  return matches;
}
