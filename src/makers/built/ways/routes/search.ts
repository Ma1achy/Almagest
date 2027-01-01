import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import { failed, succeeded, type Fault, type Result } from '../../../../core/result';
import type { Moment } from '../../../../universe/time/clock';
import type { WayMode } from './cost';
import {
  buildAllowedCorridor,
  buildKnotsFromSolve,
  chooseDeterministicChildAnchor,
  windowShouldRefine,
} from './corridor';
import {
  greatCircleDistanceM,
  knownGround,
  unitDir,
  type WayGroundSource,
  type WayLayer,
  type WayReading,
  type WorldWayPoint,
} from '../ground-sample';
import {
  activeLayers,
  defaultOffsetForLayer,
  solveAtLevel,
  stateKey,
  stuck,
  type GraphState,
  type Solved,
  type Stuck,
} from './level-search';
import type { WayBodyRecord } from '../record';
import {
  WAY_MAX_LEVEL,
  WayTileStore,
  cellToDirection,
  directionToCell,
  faceCellsAtLevel,
  levelForCellWidthM,
  wayCellWidthM,
} from '../tiles';

export interface WayKnot {
  dir: Vec3;
  positionM: Vec3;
  surfaceHeightM: number;
  figureRiseM?: number;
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

export type WayEnd = Omit<WorldWayPoint, 'offsetFromSurfaceM'> & { readonly offsetFromSurfaceM?: number };
// source: inspectWays targets a two-metre cell or 256 cells along the route
export const WAY_INSPECTION_CELL_M = 2;
export const resolutionForWayM = (from: Vec3, to: Vec3, radiusM: number): number =>
  Math.max(WAY_INSPECTION_CELL_M, greatCircleDistanceM(from, to, radiusM) / 256);

const WINDOW_COARSE_EDGES = 8, OPEN_SEARCH_EXPANSIONS = 200000;

export function findWay(
  who: WayBodyRecord,
  from: WorldWayPoint,
  to: WorldWayPoint,
  when: Moment,
  source: WayGroundSource,
  options: FindWayOptions = {}
): Result<FoundWay, NoWay> {
  return readWay(who, from, to, when, knownGround(source), options);
}

export function readWay<E extends Fault>(
  who: WayBodyRecord,
  from: WayEnd,
  to: WayEnd,
  when: Moment,
  source: WayReading<E>,
  options: FindWayOptions = {}
): Result<FoundWay, NoWay | E> {
  const tiles = options.store ?? new WayTileStore(256);
  const beforeMade = tiles.stats.made;
  const beforeSamples = tiles.stats.samplesRead;
  const weight = options.weight ?? 1;
  const startDir = unitDir(from.dir);
  const goalDir = unitDir(to.dir);
  const targetResM = options.targetResolutionM ?? 1;
  const fineLevel = Math.min(WAY_MAX_LEVEL, Math.max(0, options.fineLevel ?? levelForCellWidthM(source.radiusM, targetResM)));

  const store = tiles.readDownTo<E>(fineLevel);
  const arcM = greatCircleDistanceM(startDir, goalDir, source.radiusM);
  let coarseLevel = options.coarseLevel ?? fineLevel;
  if (options.coarseLevel === undefined && arcM > 28 * wayCellWidthM(source.radiusM, fineLevel)) {
    while (coarseLevel > 0 && arcM > 24 * wayCellWidthM(source.radiusM, coarseLevel)) coarseLevel--;
  }
  coarseLevel = Math.max(0, Math.min(fineLevel, coarseLevel));

  const layers = activeLayers(who, from.layer, to.layer);
  const makeEndpoint = (pt: WayEnd, level: number): Result<GraphState, E> => {
    const coord = directionToCell(unitDir(pt.dir), level);
    const cell = store.cell(coord, source, when, weight + 2);
    if (!cell.ok) return cell;
    const offsetM = defaultOffsetForLayer(who, cell.value.sample, pt.layer, pt.offsetFromSurfaceM);
    return succeeded({ coord, layer: pt.layer, offsetM, key: stateKey(coord, pt.layer) });
  };

  const maxExpansions = options.maxExpansionsPerSolve ?? Math.max(12000, 6 * faceCellsAtLevel(coarseLevel) ** 2);
  const coarseStart = makeEndpoint(from, coarseLevel);
  if (!coarseStart.ok) return coarseStart;
  const coarseGoal = makeEndpoint(to, coarseLevel);
  if (!coarseGoal.ok) return coarseGoal;
  const coarse = solveAtLevel(
    who, source, store, when,
    coarseStart.value, coarseGoal.value, layers, null, maxExpansions, weight
  );
  if (!coarse.ok) return coarse;
  const coarseSolve = coarse.value;

  let totalExpanded = 0, totalEdges = 0, mostHurry = 1, windowsRefined = 0, windowsTotal = 0;
  const count = ({ expanded, edgesTested }: { readonly expanded: number; readonly edgesTested: number }) => { totalExpanded += expanded; totalEdges += edgesTested; };
  const stats = (): WaySearchStats => ({
    nodesExpanded: totalExpanded,
    edgesTested: totalEdges,
    tilesMade: tiles.stats.made - beforeMade,
    samplesRead: tiles.stats.samplesRead - beforeSamples,
    coarseLevel,
    fineLevel,
    windowsTotal,
    windowsRefined,
    mostHurry,
  });
  const again = () => readWay(who, from, to, when, source, { ...options, store: tiles, fineLevel, coarseLevel: coarseLevel + 1 });
  const none = ({ why, gaveUp }: Stuck) =>
    coarseLevel < fineLevel ? again() : failed({ kind: 'no-way', why, gaveUp, stats: stats() });
  if (!coarseSolve.ok) {
    count(coarseSolve.error);
    return none(coarseSolve.error);
  }
  count(coarseSolve.value);
  const { states: coarseStates, legs: coarseLegs } = coarseSolve.value;
  const totalDurationS = coarseLegs.reduce((sum, leg) => sum + leg.durationS, 0);
  const coarseRoute = buildKnotsFromSolve(
    coarseStates, coarseLegs, source, store, when, when,
    startDir, goalDir, coarseLevel === fineLevel, weight
  );
  if (!coarseRoute.ok) return coarseRoute;
  const coarseKnots = coarseRoute.value;
  const end = coarseKnots.at(-1)!;
  const found = (knots: readonly WayKnot[], totalCostS: number, totalDistanceM: number) => succeeded({
    whoId: who.id,
    worldAddress: source.worldAddress,
    radiusM: source.radiusM,
    departMoment: when,
    arriveMoment: end.arriveMoment,
    totalCostS,
    totalDurationS,
    totalDistanceM,
    knots,
    coarseKnots,
    stats: stats(),
  });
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
      if (!aState.ok) return aState;
      const bState = w === windows.length - 1
        ? makeEndpoint(to, nextLevel)
        : chooseDeterministicChildAnchor(curStates[curStates.length - 1]!, who, source, store, when, weight + 1);
      if (!bState.ok) return bState;

      let refined: Result<Solved, Stuck> = stuck('no corridor', 0, 0);
      for (const margin of [corridorHalf, corridorHalf * 2 + 4, Infinity]) {
        const corridor = Number.isFinite(margin) ? buildAllowedCorridor(curStates, nextLevel, margin, [aState.value, bState.value]) : null;
        const solved = solveAtLevel(
          who, source, store, when,
          aState.value, bState.value, layers, corridor,
          corridor ? Math.max(8000, corridor.size * layers.length * 4) : options.maxExpansionsPerSolve ?? OPEN_SEARCH_EXPANSIONS,
          weight + (nextLevel - coarseLevel)
        );
        if (!solved.ok) return solved;
        refined = solved.value;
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
    const route = buildKnotsFromSolve(
      curStates,
      curLegs.map(leg => ({ ...leg, durationS: leg.durationS / hurry })),
      source,
      store,
      startsAt,
      when,
      w === 0
        ? startDir
        : cellToDirection(curStates[0]!.coord.face, curStates[0]!.coord.level, curStates[0]!.coord.gx, curStates[0]!.coord.gy),
      w === windows.length - 1
        ? goalDir
        : cellToDirection(
          curStates[curStates.length - 1]!.coord.face,
          curStates[curStates.length - 1]!.coord.level,
          curStates[curStates.length - 1]!.coord.gx,
          curStates[curStates.length - 1]!.coord.gy
        ),
      true,
      weight + (fineLevel - coarseLevel)
    );
    if (!route.ok) return route;
    const windowKnots = route.value;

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
