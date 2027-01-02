import { trafficWear } from '../kit/exposure';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { succeeded, type Result } from '../../../core/result';
import { seconds, YEAR_S, steps, type Moment } from '../../../universe/time/clock';
import {
  greatCircleDistanceM,
  unitDir,
  type GroundSample,
  type WayGroundSource,
  type WayLayer,
  type WorldWayPoint,
} from './ground-sample';
import type { WayBodyRecord } from './record';
import { findWay, type FindWayOptions, type FoundWay, type NoWay } from './routes/search';
import { directionToCell, faceCellsAtLevel, wayCellWidthM } from './tiles';
import type { RepeatingWaySchedule } from './closed-form';

export type RoadRank = 'trace' | 'path' | 'track' | 'road' | 'artery';

export interface WayPlace {
  id: string;
  name: string;
  dir: Vec3;
  layer?: WayLayer;
  offsetFromSurfaceM?: number;
  foundedMoment: Moment;
  abandonedMoment?: Moment;
}

export interface RouteDemand {
  id: string;
  fromPlaceId: string;
  toPlaceId: string;
  who: WayBodyRecord;
  trips: number;
  beganMoment: Moment;
  endedMoment?: Moment;
}

export interface GrownRoad {
  id: string;
  fromPlaceId: string;
  toPlaceId: string;
  whoId: string;
  rank: RoadRank;
  peakUse: number;
  meanUse: number;
  widthM: number;
  beganMoment: Moment;
  way: FoundWay;
  why: string;
}

export interface RoadNetwork {
  worldAddress: string;
  radiusM: number;
  atMoment: Moment;
  gridLevel: number;
  roads: readonly GrownRoad[];
  missing: readonly { readonly demand: string; readonly why: string }[];
  cellUse: ReadonlyMap<string, number>;
  sourceWithRoads: WayGroundSource;
}

function cellKey(face: number, gx: number, gy: number): string {
  return `${face}:${gx}:${gy}`;
}

export function cellsAlong(line: readonly Vec3[], gridLevel: number): Set<string> {
  const cells = new Set<string>(), cellRad = 2 / faceCellsAtLevel(gridLevel);
  line.forEach((to, i) => {
    const from = line[i - 1] ?? to, steps = Math.max(1, Math.ceil(2 * greatCircleDistanceM(from, to, 1) / cellRad));
    for (let k = 1; k <= steps; k++) {
      const { face, gx, gy } = directionToCell(unitDir([0, 1, 2].map(c => from[c]! + (to[c]! - from[c]!) * k / steps) as Vec3), gridLevel);
      cells.add(cellKey(face, gx, gy));
    }
  });
  return cells;
}

function classifyRoad(use: number, bodyWidthM: number): { rank: RoadRank; widthM: number } {
  if (use >= 40) return { rank: 'artery', widthM: Math.max(bodyWidthM * 4.5, 7.5) };
  if (use >= 15) return { rank: 'road', widthM: Math.max(bodyWidthM * 3.0, 4.8) };
  if (use >= 5) return { rank: 'track', widthM: Math.max(bodyWidthM * 2.0, 2.4) };
  if (use >= 1.5) return { rank: 'path', widthM: Math.max(bodyWidthM * 1.4, 1.1) };
  return { rank: 'trace', widthM: Math.max(bodyWidthM * 1.1, 0.4) };
}

export function overlayRoadUseSource(
  base: WayGroundSource,
  cellUse: ReadonlyMap<string, number>,
  gridLevel: number,
  stateTag: string
): WayGroundSource {
  return {
    worldAddress: base.worldAddress,
    radiusM: base.radiusM,
    stateKey: `${base.stateKey ?? 'base'}+roads:${stateTag}`,
    sample(dir: Vec3, cellWidthM: number, when: Moment): GroundSample {
      const s = base.sample(dir, cellWidthM, when);
      const coord = directionToCell(unitDir(dir), gridLevel);
      const added = cellUse.get(cellKey(coord.face, coord.gx, coord.gy)) ?? 0;
      if (added <= 0) return s;
      return { ...s, roadUse: s.roadUse + added };
    },
  };
}

export function growRoadNetwork(
  baseSource: WayGroundSource,
  places: readonly WayPlace[],
  demands: readonly RouteDemand[],
  atMoment: Moment,
  options: Omit<FindWayOptions, 'store'> & { gridLevel?: number } = {}
): RoadNetwork {
  const placeById = new Map(places.map(p => [p.id, p]));
  const activeDemands = demands
    .filter(d => {
      if (d.beganMoment > atMoment) return false;
      if (d.endedMoment !== undefined && d.endedMoment <= atMoment) return false;
      const a = placeById.get(d.fromPlaceId), b = placeById.get(d.toPlaceId);
      if (!a || !b) return false;
      if (a.foundedMoment > atMoment || b.foundedMoment > atMoment) return false;
      if (a.abandonedMoment !== undefined && a.abandonedMoment <= atMoment) return false;
      if (b.abandonedMoment !== undefined && b.abandonedMoment <= atMoment) return false;
      return d.trips > 0;
    })
    .sort((a, b) => (a.beganMoment < b.beganMoment ? -1 : a.beganMoment > b.beganMoment ? 1 : a.id.localeCompare(b.id)));

  const fineCellM = options.targetResolutionM ?? 2;
  let gridLevel = options.gridLevel ?? options.fineLevel;
  if (gridLevel === undefined) {
    gridLevel = 0;
    while (gridLevel < 20 && wayCellWidthM(baseSource.radiusM, gridLevel) > fineCellM * 1.414) gridLevel++;
  }

  const cellUse = new Map<string, number>();
  const missing: { demand: string; why: string }[] = [];
  const rawBuilt: { demand: RouteDemand; way: FoundWay; cells: string[] }[] = [];

  for (let idx = 0; idx < activeDemands.length; idx++) {
    const d = activeDemands[idx]!;
    const pFrom = placeById.get(d.fromPlaceId)!;
    const pTo = placeById.get(d.toPlaceId)!;
    const currentSource = overlayRoadUseSource(baseSource, cellUse, gridLevel, `${atMoment.toString()}:${idx}`);
    const pointAt = (place: WayPlace): WorldWayPoint => ({
      domain: 'world',
      worldAddress: baseSource.worldAddress,
      radiusM: baseSource.radiusM,
      dir: place.dir,
      layer: place.layer ?? 'ground',
      offsetFromSurfaceM: place.offsetFromSurfaceM ?? 0,
    });
    const found = findWay(d.who, pointAt(pFrom), pointAt(pTo), d.beganMoment, currentSource, { ...options, fineLevel: gridLevel });
    if (!found.ok) { missing.push({ demand: d.id, why: found.error.why }); continue; }
    const way = found.value;

    const wearAdd = trafficWear(d.trips, d.who.parts.roads.leavesWear);
    const cells = [...cellsAlong(way.knots.map(k => k.dir), gridLevel)];
    for (const key of cells) {
      cellUse.set(key, (cellUse.get(key) ?? 0) + wearAdd);
    }
    rawBuilt.push({ demand: d, way, cells });
  }

  const roads: GrownRoad[] = rawBuilt.map(({ demand, way, cells }) => {
    let peakUse = 0;
    let sumUse = 0;
    for (const key of cells) {
      const u = cellUse.get(key) ?? 0;
      if (u > peakUse) peakUse = u;
      sumUse += u;
    }
    const meanUse = cells.length ? sumUse / cells.length : 0;
    const { rank, widthM } = classifyRoad(peakUse, demand.who.parts.body.widthM);
    const sharedShare = peakUse > trafficWear(demand.trips, demand.who.parts.roads.leavesWear) * 1.15;
    return {
      id: demand.id,
      fromPlaceId: demand.fromPlaceId,
      toPlaceId: demand.toPlaceId,
      whoId: demand.who.id,
      rank,
      peakUse,
      meanUse,
      widthM,
      beganMoment: demand.beganMoment,
      way,
      why: sharedShare
        ? `${rank} worn to ${peakUse.toFixed(1)} use by joined traffic between ${demand.fromPlaceId} and ${demand.toPlaceId}`
        : `${rank} of ${peakUse.toFixed(1)} use laid along least-cost corridor from ${demand.fromPlaceId} to ${demand.toPlaceId}`,
    };
  });

  return {
    worldAddress: baseSource.worldAddress,
    radiusM: baseSource.radiusM,
    atMoment,
    gridLevel,
    roads,
    missing,
    cellUse,
    sourceWithRoads: overlayRoadUseSource(baseSource, cellUse, gridLevel, `${atMoment.toString()}:final`),
  };
}

export function planMigrationWay(
  who: WayBodyRecord,
  winterRangeDir: Vec3,
  summerRangeDir: Vec3,
  epochMoment: Moment,
  source: WayGroundSource,
  orbitalYearS = YEAR_S,
  options: FindWayOptions = {}
): Result<{ way: FoundWay; schedule: RepeatingWaySchedule }, NoWay> {
  const fromPt: WorldWayPoint = {
    domain: 'world',
    worldAddress: source.worldAddress,
    radiusM: source.radiusM,
    dir: winterRangeDir,
    layer: who.parts.air.enabled ? 'air' : who.parts.water.canSwim && !who.parts.land.enabled ? 'water' : 'ground',
    offsetFromSurfaceM: 0,
  };
  const toPt: WorldWayPoint = {
    ...fromPt,
    dir: summerRangeDir,
  };
  const found = findWay(who, fromPt, toPt, epochMoment, source, options);
  if (!found.ok) return found;
  const way = found.value;
  const periodTicks = steps(orbitalYearS);
  const dwellS = Math.max(0, orbitalYearS / 2 - seconds(way.arriveMoment - way.departMoment));
  return succeeded({ way, schedule: { kind: 'pingpong', dwellS, periodTicks } });
}

export function growAntRivers(
  antBody: WayBodyRecord,
  nestDir: Vec3,
  foodSites: readonly { id: string; dir: Vec3; richness: number; foundMoment: Moment }[],
  atMoment: Moment,
  source: WayGroundSource,
  options: Omit<FindWayOptions, 'store'> = {}
): RoadNetwork {
  const places: WayPlace[] = [
    { id: 'nest', name: 'Nest', dir: nestDir, foundedMoment: 0n },
    ...foodSites.map(f => ({ id: f.id, name: f.id, dir: f.dir, foundedMoment: f.foundMoment })),
  ];
  const demands: RouteDemand[] = [];
  const sortedFood = [...foodSites].sort((a, b) => b.richness - a.richness || a.id.localeCompare(b.id));
  for (let wave = 0; wave < 3; wave++) {
    for (const f of sortedFood) {
      demands.push({
        id: `ant-${f.id}-w${wave}`,
        fromPlaceId: 'nest',
        toPlaceId: f.id,
        who: antBody,
        trips: f.richness * 25,
        beganMoment: f.foundMoment + BigInt(wave),
      });
    }
  }
  return growRoadNetwork(source, places, demands, atMoment, options);
}

