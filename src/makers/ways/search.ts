import type { Vec3 } from '../../core/camera/frames';
import { failed, succeeded, type Result } from '../../core/result';
import { moment, steps as clockSteps, type Moment } from '../../universe/time/clock';
import { cellTraversalSummary, evaluateWayStep, minimumCostPerMetreS, type WayMode } from './cost';
import {
  chordDistanceM,
  greatCircleDistanceM,
  unitDir,
  type GroundSample,
  type WayGroundSource,
  type WayLayer,
  type WorldWayPoint,
} from './ground-sample';
import type { WayBodyRecord } from './record';
import {
  WAY_MAX_LEVEL,
  WayTileStore,
  cellToDirection,
  directionToCell,
  faceCellsAtLevel,
  levelForCellWidthM,
  stepCubeCell,
  wayCellWidthM,
  type WayCellCoord,
  type WayCells,
} from './tiles';

export interface WayKnot {
  dir: Vec3;
  positionM: Vec3;
  surfaceHeightM: number;
  offsetFromSurfaceM: number;
  layer: WayLayer;
  mode: WayMode;
  level: number;
  arriveMoment: Moment;
  cumulativeCostS: number;
  cumulativeDistanceM: number;
  why: string;
}

export interface WaySearchStats {
  nodesExpanded: number;
  edgesTested: number;
  tilesMade: number;
  samplesRead: number;
  coarseLevel: number;
  fineLevel: number;
  windowsTotal: number;
  windowsRefined: number;
  mostHurry: number;
}

export interface FoundWay {
  whoId: string;
  worldAddress: string;
  radiusM: number;
  departMoment: Moment;
  arriveMoment: Moment;
  totalCostS: number;
  totalDurationS: number;
  totalDistanceM: number;
  knots: readonly WayKnot[];
  coarseKnots: readonly WayKnot[];
  stats: WaySearchStats;
}
export interface NoWay { readonly kind: 'no-way'; readonly why: string; readonly gaveUp: boolean; readonly stats: WaySearchStats }

export interface WayRefineRegion {
  lookDir?: Vec3;
  lookRadiusM?: number;
  fromMoment?: Moment;
  toMoment?: Moment;
  windowIndices?: readonly number[];
}

export interface FindWayOptions {
  targetResolutionM?: number;
  fineLevel?: number;
  coarseLevel?: number;
  corridorHalfCells?: number;
  maxExpansionsPerSolve?: number;
  store?: WayTileStore;
  refine?: WayRefineRegion;
  weight?: number;
}

const STEP_DIRS_16: readonly (readonly [dx: number, dy: number])[] = [
  [1, 0], [0, 1], [-1, 0], [0, -1],
  [1, 1], [-1, 1], [-1, -1], [1, -1],
  [2, 1], [1, 2], [-1, 2], [-2, 1],
  [-2, -1], [-1, -2], [1, -2], [2, -1],
];

const WINDOW_COARSE_EDGES = 8, OPEN_SEARCH_EXPANSIONS = 200000;

interface GraphState {
  coord: WayCellCoord;
  layer: WayLayer;
  offsetM: number;
  key: string;
}

function stateKey(coord: WayCellCoord, layer: WayLayer): string {
  return `${coord.face}:${coord.level}:${coord.gx}:${coord.gy}:${layer}`;
}

function defaultOffsetForLayer(who: WayBodyRecord, sample: GroundSample, layer: WayLayer, requestedOffsetM?: number): number {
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

function activeLayers(who: WayBodyRecord, startLayer: WayLayer, goalLayer: WayLayer): WayLayer[] {
  const set = new Set<WayLayer>([startLayer, goalLayer]);
  if (who.parts.land.enabled || who.parts.water.canWade) set.add('ground');
  if (who.parts.water.canSwim) set.add('water');
  if (who.parts.climb.enabled && who.parts.climb.treeCoverMin < 1) set.add('canopy');
  if (who.parts.inside.canEnterBuildings) set.add('inside');
  if (who.parts.air.enabled) set.add('air');
  if (who.parts.burrow.enabled) set.add('burrow');
  return [...set];
}

function position3d(dir: Vec3, radiusM: number, sample: GroundSample, layer: WayLayer, offsetM: number): Vec3 {
  const baseZ = layer === 'water' && sample.waterSurfaceM !== null ? sample.waterSurfaceM : sample.heightM;
  const r = radiusM + baseZ + offsetM;
  return [dir[0] * r, dir[1] * r, dir[2] * r];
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

interface Leg { readonly costS: number; readonly durationS: number; readonly distanceM: number; readonly mode: WayMode; readonly why: string }
interface Solved { readonly states: readonly GraphState[]; readonly legs: readonly Leg[]; readonly expanded: number; readonly edgesTested: number }
interface Stuck { readonly kind: 'stuck'; readonly why: string; readonly gaveUp: boolean; readonly expanded: number; readonly edgesTested: number }
const stuck = (why: string, expanded: number, edgesTested: number, gaveUp = false): Result<never, Stuck> => failed({ kind: 'stuck', why, gaveUp, expanded, edgesTested });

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

function solveAtLevel(
  who: WayBodyRecord,
  source: WayGroundSource,
  store: WayCells,
  when: Moment,
  start: GraphState,
  goal: GraphState,
  layers: readonly WayLayer[],
  allowedCells: Set<string> | null,
  maxExpansions: number,
  weight: number
): Result<Solved, Stuck> {
  const goalDir = cellToDirection(goal.coord.face, goal.coord.level, goal.coord.gx, goal.coord.gy);
  const startCellRecord = store.cell(start.coord, source, when, weight);
  const goalCellRecord = store.cell(goal.coord, source, when, weight);

  const startSelf = evaluateWayStep(
    who, startCellRecord.sample, startCellRecord.sample,
    start.layer, start.layer, start.offsetM, start.offsetM, 0.5
  );
  if (startSelf.blocked) return stuck(`start ${startSelf.why}`, 0, 1);
  const goalSelf = evaluateWayStep(
    who, goalCellRecord.sample, goalCellRecord.sample,
    goal.layer, goal.layer, goal.offsetM, goal.offsetM, 0.5
  );
  if (goalSelf.blocked) return stuck(`destination ${goalSelf.why}`, 0, 2);
  if (start.key === goal.key) return succeeded({ states: [start], legs: [], expanded: 1, edgesTested: 2 });

  const minCostPerM = minimumCostPerMetreS(who);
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
      return succeeded({ states: states.reverse(), legs: legs.reverse(), expanded, edgesTested });
    }

    const fromRec = store.cell(current.state.coord, source, when, weight);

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
      const toRec = store.cell(nextCoord, source, when, weight);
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
        const flankRec = store.cell(flankCoord, source, when, weight);
        const flankOffset = defaultOffsetForLayer(who, flankRec.sample, nextLayer);
        edgesTested++;
        const flankCheck = evaluateWayStep(
          who, fromRec.sample, flankRec.sample,
          current.state.layer, nextLayer, current.state.offsetM, flankOffset,
          Math.max(0.25, wayCellWidthM(source.radiusM, nextCoord.level))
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
        current.state.layer, nextLayer, current.state.offsetM, nextOffset, horizontalM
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

  return expanded >= maxExpansions ? stuck(`search budget ${maxExpansions} exhausted (${lastBlockReason})`, expanded, edgesTested, true) : stuck(lastBlockReason, expanded, edgesTested);
}

function chooseDeterministicChildAnchor(
  parentState: GraphState,
  who: WayBodyRecord,
  source: WayGroundSource,
  store: WayCells,
  when: Moment,
  weight: number
): GraphState {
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
      const rec = store.cell(coord, source, when, weight);
      const offsetM = defaultOffsetForLayer(who, rec.sample, parentState.layer, parentState.offsetM);
      const summary = cellTraversalSummary(who, rec.sample, parentState.layer, offsetM);
      if (!summary.blocked && summary.costPerMetreS < bestCost) {
        bestCost = summary.costPerMetreS;
        best = { coord, layer: parentState.layer, offsetM, key: stateKey(coord, parentState.layer) };
      }
    }
  }
  if (best) return best;
  const fallback: WayCellCoord = {
    face: parentState.coord.face,
    level: childLevel,
    gx: parentState.coord.gx * 2,
    gy: parentState.coord.gy * 2,
  };
  return { coord: fallback, layer: parentState.layer, offsetM: parentState.offsetM, key: stateKey(fallback, parentState.layer) };
}

function buildAllowedCorridor(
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

function buildKnotsFromSolve(
  states: readonly GraphState[],
  legs: readonly Leg[],
  source: WayGroundSource,
  store: WayCells,
  departMoment: Moment,
  when: Moment,
  exactStartDir: Vec3,
  exactGoalDir: Vec3,
  useExactEnds: boolean,
  weight: number
): WayKnot[] {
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
    const sample = isFirst || isLast
      ? source.sample(dir, wayCellWidthM(source.radiusM, st.coord.level), when)
      : store.cell(st.coord, source, when, weight).sample;
    const posM = position3d(dir, source.radiusM, sample, st.layer, st.offsetM);
    knots.push({
      dir,
      positionM: posM,
      surfaceHeightM: sample.heightM,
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
  return knots;
}

function windowShouldRefine(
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

export function findWay(
  who: WayBodyRecord,
  from: WorldWayPoint,
  to: WorldWayPoint,
  when: Moment,
  source: WayGroundSource,
  options: FindWayOptions = {}
): Result<FoundWay, NoWay> {
  const tiles = options.store ?? new WayTileStore(256);
  const beforeMade = tiles.stats.made;
  const beforeSamples = tiles.stats.samplesRead;
  const weight = options.weight ?? 1;
  const startDir = unitDir(from.dir);
  const goalDir = unitDir(to.dir);
  const targetResM = options.targetResolutionM ?? 1;
  const fineLevel = Math.min(WAY_MAX_LEVEL, Math.max(0, options.fineLevel ?? levelForCellWidthM(source.radiusM, targetResM)));

  const store = tiles.downTo(fineLevel);
  const arcM = greatCircleDistanceM(startDir, goalDir, source.radiusM);
  let coarseLevel = options.coarseLevel ?? fineLevel;
  if (options.coarseLevel === undefined && arcM > 28 * wayCellWidthM(source.radiusM, fineLevel)) {
    while (coarseLevel > 0 && arcM > 24 * wayCellWidthM(source.radiusM, coarseLevel)) coarseLevel--;
  }
  coarseLevel = Math.max(0, Math.min(fineLevel, coarseLevel));

  const layers = activeLayers(who, from.layer, to.layer);
  const makeEndpoint = (pt: WorldWayPoint, level: number): GraphState => {
    const coord = directionToCell(unitDir(pt.dir), level);
    const rec = store.cell(coord, source, when, weight + 2);
    const offsetM = defaultOffsetForLayer(who, rec.sample, pt.layer, pt.offsetFromSurfaceM);
    return { coord, layer: pt.layer, offsetM, key: stateKey(coord, pt.layer) };
  };

  const maxExpansions = options.maxExpansionsPerSolve ?? Math.max(12000, 6 * faceCellsAtLevel(coarseLevel) ** 2);
  const coarseStart = makeEndpoint(from, coarseLevel);
  const coarseGoal = makeEndpoint(to, coarseLevel);
  const coarseSolve = solveAtLevel(
    who, source, store, when,
    coarseStart, coarseGoal, layers, null, maxExpansions, weight
  );

  let totalExpanded = 0, totalEdges = 0, mostHurry = 1, windowsRefined = 0, windowsTotal = 0;
  const count = ({ expanded, edgesTested }: { readonly expanded: number; readonly edgesTested: number }) => { totalExpanded += expanded; totalEdges += edgesTested; };
  const stats = (): WaySearchStats => ({ nodesExpanded: totalExpanded, edgesTested: totalEdges, tilesMade: tiles.stats.made - beforeMade, samplesRead: tiles.stats.samplesRead - beforeSamples, coarseLevel, fineLevel, windowsTotal, windowsRefined, mostHurry });
  const again = () => findWay(who, from, to, when, source, { ...options, store: tiles, fineLevel, coarseLevel: coarseLevel + 1 });
  const none = ({ why, gaveUp }: Stuck) => coarseLevel < fineLevel ? again() : failed({ kind: 'no-way', why, gaveUp, stats: stats() });
  if (!coarseSolve.ok) { count(coarseSolve.error); return none(coarseSolve.error); }
  count(coarseSolve.value);
  const { states: coarseStates, legs: coarseLegs } = coarseSolve.value, totalDurationS = coarseLegs.reduce((sum, leg) => sum + leg.durationS, 0);
  const coarseKnots = buildKnotsFromSolve(coarseStates, coarseLegs, source, store, when, when, startDir, goalDir, coarseLevel === fineLevel, weight), end = coarseKnots.at(-1)!;
  const found = (knots: readonly WayKnot[], totalCostS: number, totalDistanceM: number) => succeeded({ whoId: who.id, worldAddress: source.worldAddress, radiusM: source.radiusM, departMoment: when, arriveMoment: end.arriveMoment, totalCostS, totalDurationS, totalDistanceM, knots, coarseKnots, stats: stats() });
  if (coarseLevel === fineLevel || coarseStates.length <= 1) {
    windowsTotal = windowsRefined = 1;
    return found(coarseKnots, end.cumulativeCostS, end.cumulativeDistanceM);
  }

  const numStates = coarseStates.length;
  const windows: [number, number][] = [];
  for (let i = 0; i < numStates - 1; i += WINDOW_COARSE_EDGES) {
    windows.push([i, Math.min(numStates - 1, i + WINDOW_COARSE_EDGES)]);
  }

  windowsTotal = windows.length;
  const corridorHalf = options.corridorHalfCells ?? 6;
  const stitchedKnots: WayKnot[] = [];
  let runningCostS = 0;
  let runningDistanceM = 0;

  for (let w = 0; w < windows.length; w++) {
    const [i0, i1] = windows[w]!;
    const shouldRefine = windowShouldRefine(coarseKnots, i0, i1, source.radiusM, options.refine, w);

    if (!shouldRefine) {
      for (let k = w === 0 ? i0 : i0 + 1; k <= i1; k++) {
        if (k > i0) {
          runningCostS += coarseLegs[k - 1]!.costS;
          runningDistanceM += coarseLegs[k - 1]!.distanceM;
        }
        const ck = coarseKnots[k]!;
        stitchedKnots.push({
          ...ck,
          cumulativeCostS: runningCostS,
          cumulativeDistanceM: runningDistanceM,
        });
      }
      continue;
    }

    windowsRefined++;
    let curStates = coarseStates.slice(i0, i1 + 1), curLegs = coarseLegs.slice(i0, i1);

    for (let nextLevel = coarseLevel + 1; nextLevel <= fineLevel; nextLevel++) {
      const aState = w === 0
        ? makeEndpoint(from, nextLevel)
        : chooseDeterministicChildAnchor(curStates[0]!, who, source, store, when, weight + 1);
      const bState = w === windows.length - 1
        ? makeEndpoint(to, nextLevel)
        : chooseDeterministicChildAnchor(curStates[curStates.length - 1]!, who, source, store, when, weight + 1);

      let refined: Result<Solved, Stuck> = stuck('no corridor', 0, 0);
      for (const margin of [corridorHalf, corridorHalf * 2 + 4, Infinity]) {
        const corridor = Number.isFinite(margin) ? buildAllowedCorridor(curStates, nextLevel, margin, [aState, bState]) : null;
        refined = solveAtLevel(
          who, source, store, when,
          aState, bState, layers, corridor,
          corridor ? Math.max(8000, corridor.size * layers.length * 4) : options.maxExpansionsPerSolve ?? OPEN_SEARCH_EXPANSIONS,
          weight + (nextLevel - coarseLevel)
        );
        count(refined.ok ? refined.value : refined.error);
        if (refined.ok) break;
      }
      if (!refined.ok) return none(refined.error);
      curStates = [...refined.value.states];
      curLegs = [...refined.value.legs];
    }

    const startsAt = coarseKnots[i0]!.arriveMoment, endsAt = coarseKnots[i1]!.arriveMoment;
    const coarseS = coarseLegs.slice(i0, i1).reduce((sum, leg) => sum + leg.durationS, 0), hurry = coarseS > 0 ? curLegs.reduce((sum, leg) => sum + leg.durationS, 0) / coarseS : 1;
    mostHurry = Math.max(mostHurry, hurry);
    const windowKnots = buildKnotsFromSolve(
      curStates, curLegs.map(leg => ({ ...leg, durationS: leg.durationS / hurry })),
      source, store, startsAt, when,
      w === 0 ? startDir : cellToDirection(curStates[0]!.coord.face, curStates[0]!.coord.level, curStates[0]!.coord.gx, curStates[0]!.coord.gy),
      w === windows.length - 1 ? goalDir : cellToDirection(curStates[curStates.length - 1]!.coord.face, curStates[curStates.length - 1]!.coord.level, curStates[curStates.length - 1]!.coord.gx, curStates[curStates.length - 1]!.coord.gy),
      true,
      weight + (fineLevel - coarseLevel)
    );

    const baseCost = runningCostS;
    const baseDist = runningDistanceM;
    for (let k = w === 0 ? 0 : 1; k < windowKnots.length; k++) {
      const wk = windowKnots[k]!;
      stitchedKnots.push({
        ...wk,
        arriveMoment: k === windowKnots.length - 1 ? endsAt : wk.arriveMoment,
        cumulativeCostS: baseCost + wk.cumulativeCostS,
        cumulativeDistanceM: baseDist + wk.cumulativeDistanceM,
      });
    }
    const lastWk = windowKnots[windowKnots.length - 1]!;
    runningCostS = baseCost + lastWk.cumulativeCostS;
    runningDistanceM = baseDist + lastWk.cumulativeDistanceM;
  }

  return found(stitchedKnots, runningCostS, runningDistanceM);
}

export function findWayPart(
  who: WayBodyRecord,
  from: WorldWayPoint,
  to: WorldWayPoint,
  when: Moment,
  source: WayGroundSource,
  windowIndex: number,
  options: Omit<FindWayOptions, 'refine'> = {}
): Result<FoundWay, NoWay> {
  return findWay(who, from, to, when, source, { ...options, refine: { windowIndices: [windowIndex] } });
}
