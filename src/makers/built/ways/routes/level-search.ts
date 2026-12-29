import { failed, succeeded, type Fault, type Result } from '../../../../core/result';
import { sub, unit } from '../../../../core/math/vec';
import type { Moment } from '../../../../universe/time/clock';
import { evaluateWayStep, minimumCostPerMetreS, type WayMode } from './cost';
import {
  chordDistanceM,
  greatCircleDistanceM,
  type GroundSample,
  type WayReading,
  type WayLayer,
} from '../ground-sample';
import type { WayBodyRecord } from '../record';
import {
  cellToDirection,
  stepCubeCell,
  wayCellWidthM,
  type WayCellCoord,
  type ReadWayCells,
} from '../tiles';

const STEP_DIRS_16: readonly (readonly [dx: number, dy: number])[] = [
  [1, 0], [0, 1], [-1, 0], [0, -1],
  [1, 1], [-1, 1], [-1, -1], [1, -1],
  [2, 1], [1, 2], [-1, 2], [-2, 1],
  [-2, -1], [-1, -2], [1, -2], [2, -1],
];

export interface GraphState {
  coord: WayCellCoord;
  layer: WayLayer;
  offsetM: number;
  key: string;
}

export interface Leg {
  readonly costS: number;
  readonly durationS: number;
  readonly distanceM: number;
  readonly mode: WayMode;
  readonly why: string;
}

export interface Solved {
  readonly states: readonly GraphState[];
  readonly legs: readonly Leg[];
  readonly expanded: number;
  readonly edgesTested: number;
}

export interface Stuck {
  readonly kind: 'stuck';
  readonly why: string;
  readonly gaveUp: boolean;
  readonly expanded: number;
  readonly edgesTested: number;
}

export const stuck = (why: string, expanded: number, edgesTested: number, gaveUp = false): Result<never, Stuck> =>
  failed({ kind: 'stuck', why, gaveUp, expanded, edgesTested });

export function stateKey(coord: WayCellCoord, layer: WayLayer): string {
  return `${coord.face}:${coord.level}:${coord.gx}:${coord.gy}:${layer}`;
}

export function defaultOffsetForLayer(
  who: WayBodyRecord,
  sample: GroundSample,
  layer: WayLayer,
  requestedOffsetM?: number
): number {
  if (requestedOffsetM !== undefined && Number.isFinite(requestedOffsetM)) {
    if (layer === 'air') return Math.max(requestedOffsetM, who.parts.air.minClearanceM * 1.15, sample.treeHeightM + who.parts.body.heightM);
    if (layer === 'burrow') return Math.min(requestedOffsetM < 0 ? requestedOffsetM : -0.8, -0.2);
    if (layer === 'water') return Math.min(0, requestedOffsetM);
    if (layer === 'canopy') return Math.max(who.parts.body.heightM, sample.treeHeightM * 0.75);
    return requestedOffsetM;
  }
  if (layer === 'air') {
    const obstacleTop = Math.max(sample.treeHeightM, sample.building?.ceilingHeightM ?? 0, sample.waterDepthM);
    return Math.min(who.parts.air.maxAltitudeM * 0.8, Math.max(who.parts.air.minClearanceM * 1.2, obstacleTop + who.parts.body.heightM + 1));
  }
  if (layer === 'burrow') return -Math.min(1.0, Math.max(0.25, who.parts.burrow.maxDepthM * 0.4));
  if (layer === 'water') return -Math.min(0.6 * sample.waterDepthM, who.parts.water.swimMaxDepthM, Math.max(0.2, who.parts.water.swimMaxDepthM * 0.25));
  if (layer === 'canopy') return Math.max(who.parts.body.heightM, sample.treeHeightM * 0.75);
  return 0;
}

export function activeLayers(who: WayBodyRecord, startLayer: WayLayer, goalLayer: WayLayer): WayLayer[] {
  const set = new Set<WayLayer>([startLayer, goalLayer]);
  if (who.parts.land.enabled || who.parts.water.canWade) set.add('ground');
  if (who.parts.water.canSwim) set.add('water');
  if (who.parts.climb.enabled && who.parts.climb.treeCoverMin < 1) set.add('canopy');
  if (who.parts.inside.canEnterBuildings) set.add('inside');
  if (who.parts.air.enabled) set.add('air');
  if (who.parts.burrow.enabled) set.add('burrow');
  return [...set];
}

interface HeapItem {
  f: number;
  g: number;
  key: string;
  state: GraphState;
}

function heapLess(a: HeapItem, b: HeapItem): boolean {
  if (a.f !== b.f) return a.f < b.f;
  if (a.g !== b.g) return a.g > b.g;
  return a.key < b.key;
}

class DeterministicHeap {
  private readonly data: HeapItem[] = [];
  get length(): number { return this.data.length; }
  push(item: HeapItem): void {
    this.data.push(item);
    let i = this.data.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!heapLess(this.data[i]!, this.data[p]!)) break;
      const tmp = this.data[p]!;
      this.data[p] = this.data[i]!;
      this.data[i] = tmp;
      i = p;
    }
  }
  pop(): HeapItem {
    const top = this.data[0]!;
    const last = this.data.pop()!;
    if (this.data.length > 0) {
      this.data[0] = last;
      let i = 0;
      for (;;) {
        let best = i;
        const l = 2 * i + 1, r = l + 1;
        if (l < this.data.length && heapLess(this.data[l]!, this.data[best]!)) best = l;
        if (r < this.data.length && heapLess(this.data[r]!, this.data[best]!)) best = r;
        if (best === i) break;
        const tmp = this.data[i]!;
        this.data[i] = this.data[best]!;
        this.data[best] = tmp;
        i = best;
      }
    }
    return top;
  }
}

function intermediateCoords(from: WayCellCoord, dx: number, dy: number): WayCellCoord[] {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (ax + ay <= 1) return [];
  const sx = Math.sign(dx), sy = Math.sign(dy);
  if (ax === 1 && ay === 1) {
    return [stepCubeCell(from, sx, 0), stepCubeCell(from, 0, sy)];
  }
  if (ax === 2 && ay === 1) {
    return [
      stepCubeCell(from, sx, 0),
      stepCubeCell(from, 0, sy),
      stepCubeCell(from, sx, sy),
      stepCubeCell(from, 2 * sx, 0),
    ];
  }
  return [
    stepCubeCell(from, 0, sy),
    stepCubeCell(from, sx, 0),
    stepCubeCell(from, sx, sy),
    stepCubeCell(from, 0, 2 * sy),
  ];
}

export function solveAtLevel<E extends Fault>(
  who: WayBodyRecord,
  source: WayReading<E>,
  store: ReadWayCells<E>,
  when: Moment,
  start: GraphState,
  goal: GraphState,
  layers: readonly WayLayer[],
  allowedCells: Set<string> | null,
  maxExpansions: number,
  weight: number
): Result<Result<Solved, Stuck>, E> {
  const goalDir = cellToDirection(goal.coord.face, goal.coord.level, goal.coord.gx, goal.coord.gy);
  const startCell = store.cell(start.coord, source, when, weight);
  if (!startCell.ok) return startCell;
  const goalCell = store.cell(goal.coord, source, when, weight);
  if (!goalCell.ok) return goalCell;
  const startCellRecord = startCell.value, goalCellRecord = goalCell.value;

  const startSelf = evaluateWayStep(
    who, startCellRecord.sample, startCellRecord.sample,
    start.layer, start.layer, start.offsetM, start.offsetM, 0.5
  );
  if (startSelf.blocked) return succeeded(stuck(`start ${startSelf.why}`, 0, 1));
  const goalSelf = evaluateWayStep(
    who, goalCellRecord.sample, goalCellRecord.sample,
    goal.layer, goal.layer, goal.offsetM, goal.offsetM, 0.5
  );
  if (goalSelf.blocked) return succeeded(stuck(`destination ${goalSelf.why}`, 0, 2));
  if (start.key === goal.key) return succeeded(succeeded({ states: [start], legs: [], expanded: 1, edgesTested: 2 }));

  const minCostPerM = source.drift && (who.parts.air.enabled || who.parts.water.canSwim) ? 0 : minimumCostPerMetreS(who);
  const heuristic = (coord: WayCellCoord): number => {
    const d = cellToDirection(coord.face, coord.level, coord.gx, coord.gy);
    return chordDistanceM(d, goalDir, source.radiusM) * minCostPerM;
  };

  const gScore = new Map<string, number>([[start.key, 0]]);
  const parent = new Map<string, Leg & { readonly prev: GraphState }>();
  const closed = new Set<string>();
  const open = new DeterministicHeap();
  open.push({ f: heuristic(start.coord), g: 0, key: start.key, state: start });

  let expanded = 0;
  let edgesTested = 0;
  let lastBlockReason = 'no open corridor';

  const cellKey2d = (c: WayCellCoord) => `${c.face}:${c.gx}:${c.gy}`;

  while (open.length > 0 && expanded < maxExpansions) {
    const current = open.pop();
    if (closed.has(current.key)) continue;
    closed.add(current.key);
    expanded++;

    if (current.key === goal.key) {
      const states: GraphState[] = [current.state], legs: Leg[] = [];
      for (let edge = parent.get(current.key); edge; edge = parent.get(edge.prev.key)) { states.push(edge.prev); legs.push(edge); }
      return succeeded(succeeded({ states: states.reverse(), legs: legs.reverse(), expanded, edgesTested }));
    }

    const fromCell = store.cell(current.state.coord, source, when, weight);
    if (!fromCell.ok) return fromCell;
    const fromRec = fromCell.value;

    for (const nextLayer of layers) {
      if (nextLayer === current.state.layer) continue;
      const nextKey = stateKey(current.state.coord, nextLayer);
      if (closed.has(nextKey)) continue;
      const nextOffset = nextKey === goal.key ? goal.offsetM : defaultOffsetForLayer(who, fromRec.sample, nextLayer);
      const verticalSpan = Math.max(0.5, Math.abs(nextOffset - current.state.offsetM));
      edgesTested++;
      const verdict = evaluateWayStep(
        who, fromRec.sample, fromRec.sample,
        current.state.layer, nextLayer, current.state.offsetM, nextOffset, verticalSpan
      );
      if (verdict.blocked) {
        lastBlockReason = verdict.why;
        continue;
      }
      const nextG = current.g + verdict.costS;
      if (nextG < (gScore.get(nextKey) ?? Infinity) - 1e-12) {
        const nextState: GraphState = { coord: current.state.coord, layer: nextLayer, offsetM: nextOffset, key: nextKey };
        gScore.set(nextKey, nextG);
        parent.set(nextKey, { prev: current.state, costS: verdict.costS, durationS: verdict.durationS, distanceM: verticalSpan, mode: verdict.mode, why: verdict.why });
        open.push({ f: nextG + heuristic(current.state.coord), g: nextG, key: nextKey, state: nextState });
      }
    }

    for (let dirIdx = 0; dirIdx < STEP_DIRS_16.length; dirIdx++) {
      const [dx, dy] = STEP_DIRS_16[dirIdx]!;
      const nextCoord = stepCubeCell(current.state.coord, dx, dy);
      if (nextCoord.face === current.state.coord.face && nextCoord.gx === current.state.coord.gx && nextCoord.gy === current.state.coord.gy) {
        continue;
      }
      if (allowedCells && !allowedCells.has(cellKey2d(nextCoord))) continue;

      let nextLayer = current.state.layer;
      const toCell = store.cell(nextCoord, source, when, weight);
      if (!toCell.ok) return toCell;
      const toRec = toCell.value;
      if (nextLayer === 'ground' && toRec.sample.building?.indoor && who.parts.inside.canEnterBuildings) {
        if (goal.coord.face === nextCoord.face && goal.coord.gx === nextCoord.gx && goal.coord.gy === nextCoord.gy) {
          nextLayer = goal.layer;
        }
      }
      const nextKey = stateKey(nextCoord, nextLayer);
      if (closed.has(nextKey)) continue;

      const flanks = intermediateCoords(current.state.coord, dx, dy);
      let flankBlocked = false;
      for (let f = 0; f < flanks.length; f++) {
        const flankCoord = flanks[f]!;
        if (allowedCells && !allowedCells.has(cellKey2d(flankCoord))) {
          flankBlocked = true;
          break;
        }
        const flankCell = store.cell(flankCoord, source, when, weight);
        if (!flankCell.ok) return flankCell;
        const flankRec = flankCell.value;
        const flankOffset = defaultOffsetForLayer(who, flankRec.sample, nextLayer);
        edgesTested++;
        const flankCheck = evaluateWayStep(
          who, fromRec.sample, flankRec.sample,
          current.state.layer, nextLayer, current.state.offsetM, flankOffset,
          Math.max(0.25, wayCellWidthM(source.radiusM, nextCoord.level)),
          source.drift ? unit(sub(flankRec.dir, fromRec.dir)) : undefined
        );
        if (flankCheck.blocked) {
          flankBlocked = true;
          lastBlockReason = flankCheck.why;
          break;
        }
      }
      if (flankBlocked) continue;

      const nextOffset = nextKey === goal.key ? goal.offsetM : defaultOffsetForLayer(who, toRec.sample, nextLayer);
      const horizontalM = greatCircleDistanceM(fromRec.dir, toRec.dir, source.radiusM);
      edgesTested++;
      const verdict = evaluateWayStep(
        who, fromRec.sample, toRec.sample,
        current.state.layer, nextLayer, current.state.offsetM, nextOffset, horizontalM,
        source.drift ? unit(sub(toRec.dir, fromRec.dir)) : undefined
      );
      if (verdict.blocked) {
        lastBlockReason = verdict.why;
        continue;
      }
      const chokeFactor = toRec.blockedWallShare > 0 && toRec.blockedWallShare < 1
        ? 1 / (1 - 0.5 * toRec.blockedWallShare)
        : 1;
      const stepCostS = verdict.costS * chokeFactor;
      const nextG = current.g + stepCostS;
      if (nextG < (gScore.get(nextKey) ?? Infinity) - 1e-12) {
        const nextState: GraphState = { coord: nextCoord, layer: nextLayer, offsetM: nextOffset, key: nextKey };
        gScore.set(nextKey, nextG);
        parent.set(nextKey, {
          prev: current.state,
          costS: stepCostS,
          durationS: verdict.durationS,
          distanceM: Math.hypot(horizontalM, nextOffset - current.state.offsetM),
          mode: verdict.mode,
          why: verdict.why,
        });
        open.push({ f: nextG + heuristic(nextCoord), g: nextG, key: nextKey, state: nextState });
      }
    }
  }

  return succeeded(expanded >= maxExpansions
    ? stuck(`search budget ${maxExpansions} exhausted (${lastBlockReason})`, expanded, edgesTested, true)
    : stuck(lastBlockReason, expanded, edgesTested));
}
