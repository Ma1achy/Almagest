import type { VehicleWorks } from '../vehicles/gives';
import type { VehicleWay } from '../ways/vehicle-way';
import { failed, succeeded, unhandled, type Result } from '../../../core/result';
import type { AnswerFault } from '../../../universe/address/faces';
import type { FoundWay } from '../ways/routes/search';
import type { CivilisationSnapshot } from './people';
import type { MoverKey } from './records';
import type { RegionSettlements, SettlementSite } from './siting/sites';
import { gridCellOf, gridPointOf, type RegionGrid } from './siting/terrain';
import { distance2M, type LocalPoint2, type Metres, type Moment, type Years } from './units';

export type RouteKind = 'lane' | 'road' | 'canal' | 'rail' | 'wire' | 'ship-lane';

export interface RouteSegment {
  readonly freight?: VehicleWorks['freight'];
  readonly crossings?: VehicleWorks['crossings'];
  readonly id: string;
  readonly kind: RouteKind;
  readonly mover: MoverKey;
  readonly builtYear: Years;
  readonly fromAddress: string;
  readonly toAddress: string;
  readonly points: readonly LocalPoint2[];
  readonly elevationsM: readonly Metres[];
  readonly widthM: Metres;
  readonly lengthM: Metres;
  readonly traffic: number;
  readonly why: string;
  readonly waySurvey?: FoundWay;
  readonly vehicleSurvey?: Omit<VehicleWay, 'id' | 'way' | 'halfWidthM'>;
}

export type CrossingWorkKind = 'bridge' | 'ford' | 'lock';

export interface CrossingWork {
  readonly id: string;
  readonly kind: CrossingWorkKind;
  readonly routeId: string;
  readonly at: LocalPoint2;
  readonly deckElevationM: Metres;
  readonly waterElevationM: Metres;
  readonly spanM: Metres;
  readonly builtYear: Years;
  readonly why: string;
}

export interface RouteNetwork {
  readonly routes: readonly RouteSegment[];
  readonly works: readonly CrossingWork[];
  readonly missing: readonly MissingRoute[];
}

export interface WayAsk {
  readonly from: LocalPoint2;
  readonly to: LocalPoint2;
  readonly by: MoverKey;
  readonly on: 'land' | 'water';
  readonly kind?: RouteKind;
  readonly widthM?: Metres;
  readonly when: Moment;
  readonly worn: readonly (readonly LocalPoint2[])[];
}
export type NoWay = { readonly kind: 'not-in-yet' } | { readonly kind: 'no-way'; readonly why: string; readonly fault?: AnswerFault };
export interface WayFinder {
  find(ask: WayAsk): Result<readonly LocalPoint2[], NoWay>;
}
export interface RegionalWay {
  readonly points: readonly LocalPoint2[];
  readonly waySurvey?: FoundWay;
  readonly vehicleSurvey?: Omit<VehicleWay, 'id' | 'way' | 'halfWidthM'>;
}
export const NO_WAYS_YET: WayFinder = { find: (): Result<never, NoWay> => failed({ kind: 'not-in-yet' }) };

export interface MissingRoute {
  readonly kind: RouteKind;
  readonly fromAddress: string;
  readonly toAddress: string;
  readonly why: string;
  readonly fault?: AnswerFault;
}

function sayNoWay(fault: NoWay): string {
  switch (fault.kind) {
    case 'not-in-yet': return 'finding ways is not in yet';
    case 'no-way': return fault.why;
    default: return unhandled(fault);
  }
}

function evenlyAlong(line: readonly LocalPoint2[], stepM: Metres): LocalPoint2[] {
  return line.flatMap((to, i) => {
    const from = line[i - 1];
    if (!from) return [to];
    const n = Math.max(1, Math.ceil(distance2M(from, to) / stepM));
    return Array.from({ length: n }, (_, k): LocalPoint2 => [from[0] + (to[0] - from[0]) * (k + 1) / n, from[1] + (to[1] - from[1]) * (k + 1) / n]);
  });
}

export function findNearestSeaCell(grid: RegionGrid, siteCell: number, maxRadius = 6): number {
  const cx = siteCell % grid.size;
  const cy = (siteCell / grid.size) | 0;
  let best = -1;
  let bestDist2 = Infinity;
  for (let dy = -maxRadius; dy <= maxRadius; dy++) {
    const ny = cy + dy;
    if (ny < 0 || ny >= grid.size) continue;
    for (let dx = -maxRadius; dx <= maxRadius; dx++) {
      const nx = cx + dx;
      if (nx < 0 || nx >= grid.size) continue;
      const idx = ny * grid.size + nx;
      if (!grid.isSea[idx]) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDist2) {
        bestDist2 = d2;
        best = idx;
      }
    }
  }
  return best;
}

type RouteMeta = {
    readonly id: string;
    readonly kind: RouteKind;
    readonly mover: MoverKey;
    readonly builtYear: Years;
    readonly fromAddress: string;
    readonly toAddress: string;
    readonly widthM: Metres;
    readonly traffic: number;
    readonly why: string;
};
function buildSegment(grid: RegionGrid, points: readonly LocalPoint2[], meta: RouteMeta): { readonly segment: RouteSegment; readonly works: readonly CrossingWork[] } {
  const cells = points.map(([east, north]) => gridCellOf(grid, east, north));
  const elevationsM = cells.map(cell => (meta.kind === 'ship-lane' ? 0 : Math.max(0, grid.elevationM[cell]!)));
  let lengthM = 0;
  for (let i = 1; i < points.length; i++) lengthM += distance2M(points[i - 1]!, points[i]!);

  const works: CrossingWork[] = [];
  if (meta.kind !== 'ship-lane' && meta.kind !== 'wire') {
    let workCounter = 0;
    let inStream = false;
    for (let i = 1; i < cells.length - 1; i++) {
      const cell = cells[i]!;
      const streamW = grid.streamWidthAtCellM[cell]!;
      if (streamW > 0 && !inStream) {
        inStream = true;
        workCounter++;
        const kind: CrossingWorkKind = meta.kind === 'lane' && streamW < 4.5 ? 'ford' : 'bridge';
        const waterZ = Math.max(0, grid.filledElevationM[cell]!);
        works.push({
          id: `${meta.id}-${kind}-${workCounter}`,
          kind,
          routeId: meta.id,
          at: points[i]!,
          deckElevationM: kind === 'bridge' ? waterZ + 2.2 : waterZ,
          waterElevationM: waterZ,
          spanM: Math.max(4, streamW * 1.4),
          builtYear: meta.builtYear,
          why:
            kind === 'bridge'
              ? `${meta.kind} spans ${streamW.toFixed(1)} m stream`
              : `shallow ${streamW.toFixed(1)} m stream crossing`,
        });
      } else if (streamW === 0) {
        inStream = false;
      }
      if (meta.kind === 'canal' && Math.abs(elevationsM[i]! - elevationsM[i - 1]!) >= 2.4) {
        workCounter++;
        works.push({
          id: `${meta.id}-lock-${workCounter}`,
          kind: 'lock',
          routeId: meta.id,
          at: points[i]!,
          deckElevationM: elevationsM[i]!,
          waterElevationM: elevationsM[i - 1]!,
          spanM: 12,
          builtYear: meta.builtYear,
          why: `canal lock step of ${Math.abs(elevationsM[i]! - elevationsM[i - 1]!).toFixed(1)} m`,
        });
      }
    }
  }

  return {
    segment: {
      ...meta,
      points,
      elevationsM,
      lengthM,
    },
    works,
  };
}

const CLOSE_ENOUGH = 0.5;

export function buildRegionRoutes(
  grid: RegionGrid,
  settlements: RegionSettlements,
  snapshot: CivilisationSnapshot,
  ways: WayFinder = NO_WAYS_YET,
): RouteNetwork {
  const searches = regionRouteSearches(grid, settlements, snapshot);
  let next = searches.next();
  while (!next.done) {
    const way = ways.find(next.value);
    next = searches.next(way.ok ? succeeded({ points: way.value }) : way);
  }
  return next.value;
}

export function* regionRouteSearches(
  grid: RegionGrid,
  settlements: RegionSettlements,
  snapshot: CivilisationSnapshot,
): Generator<WayAsk, RouteNetwork, Result<RegionalWay, NoWay>> {
  const sites = settlements.sites;
  if (sites.length < 2 || !snapshot.alive) return { routes: [], works: [], missing: [] };

  const routes: RouteSegment[] = [];
  const works: CrossingWork[] = [];
  const missing: MissingRoute[] = [];
  const wornLand: (readonly LocalPoint2[])[] = [];
  const linkedPairs = new Set<string>();
  const pairKey = (a: SettlementSite, b: SettlementSite) => `${Math.min(a.index, b.index)}:${Math.max(a.index, b.index)}`;

  function* lay(from: LocalPoint2, to: LocalPoint2, worn: readonly (readonly LocalPoint2[])[],
    meta: Omit<RouteMeta, 'id'>): Generator<WayAsk, boolean, Result<RegionalWay, NoWay>> {
    if (meta.builtYear > snapshot.elapsedYears) return false;
    const found = yield { from, to, by: meta.mover, on: meta.kind === 'ship-lane' || meta.kind === 'canal' ? 'water' : 'land',
      kind: meta.kind, widthM: meta.widthM, when: snapshot.moment, worn };
    const lost = (why: string, fault?: AnswerFault) => {
      missing.push({ kind: meta.kind, fromAddress: meta.fromAddress, toAddress: meta.toAddress, why, ...fault && { fault } });
      return false;
    };
    if (!found.ok) return lost(sayNoWay(found.error), 'fault' in found.error ? found.error.fault : undefined);
    const { waySurvey, vehicleSurvey } = found.value;
    const points = evenlyAlong(found.value.points, grid.stepM * CLOSE_ENOUGH);
    if (points.length < 2) return lost('the way found has no length');
    const built = buildSegment(grid, points, { ...meta, id: `route-${meta.kind}-${routes.length + 1}` });
    if (!routeKeepsToItsGround(grid, built.segment)) return lost('the way found leaves its ground: a road in the sea or a ship on land');
    routes.push(waySurvey ? { ...built.segment, waySurvey, vehicleSurvey } : built.segment);
    works.push(...built.works);
    return true;
  }

  const byFounded = [...sites].sort((a, b) => a.foundedYear - b.foundedYear || a.index - b.index);
  const localMover = snapshot.movers.includes('cart') ? 'cart' : 'foot';
  for (const [i, site] of byFounded.entries()) {
    if (!i) continue;
    const nearest = byFounded.slice(0, i).reduce((best, prev) => distance2M(site.centre, prev.centre) < distance2M(site.centre, best.centre) ? prev : best);
    const isMajor = site.rank <= 3 || nearest.rank <= 3;
    const laid = yield* lay(site.centre, nearest.centre, wornLand, {
      kind: isMajor ? 'road' : 'lane',
      mover: localMover,
      builtYear: Math.max(site.foundedYear, nearest.foundedYear) + 5,
      fromAddress: site.address,
      toAddress: nearest.address,
      widthM: isMajor ? 7.0 : 4.2,
      traffic: (site.populationCount + nearest.populationCount) / 10000,
      why: `least-cost overland link from ${site.tier} to nearest neighbour`,
    });
    if (!laid) continue;
    wornLand.push(routes.at(-1)!.points);
    linkedPairs.add(pairKey(site, nearest));
  }

  const chief = sites[0]!;
  for (const town of sites.slice(1, 4)) {
    const link = { fromAddress: town.address, toAddress: chief.address }, both = town.populationCount + chief.populationCount;
    const founded = Math.max(chief.foundedYear, town.foundedYear);
    if (!linkedPairs.has(pairKey(chief, town))) {
      const mover = snapshot.movers.includes('lorry') ? 'lorry' : localMover;
      const laid = yield* lay(town.centre, chief.centre, wornLand, { ...link, kind: 'road', mover, builtYear: founded + 40, widthM: 8.5, traffic: both / 8000, why: 'trunk trade road between market town and chief city' });
      if (laid) wornLand.push(routes.at(-1)!.points);
    }
    if (snapshot.movers.includes('barge')) {
      yield* lay(town.centre, chief.centre, [], { ...link, kind: 'canal', mover: 'barge', builtYear: founded + 80, widthM: 11, traffic: town.populationCount / 6000, why: 'low-grade bulk barge canal linking industrial towns' });
    }
    if (snapshot.movers.includes('train')) {
      yield* lay(town.centre, chief.centre, [], { ...link, kind: 'rail', mover: 'train', builtYear: founded + 120, widthM: 9, traffic: both / 4000, why: 'heavy-haul railway along gentle grade' });
    }
  }

  const wired = snapshot.reachedMilestones.find(m => m.id === 'electricity-radio');
  if (wired) {
    for (const road of routes.filter(r => r.kind === 'road' || r.kind === 'rail')) {
      routes.push({ ...road, id: `route-wire-${routes.length + 1}`, kind: 'wire', mover: 'foot', builtYear: Math.max(road.builtYear, wired.elapsedYears), elevationsM: road.elevationsM.map(z => z + 8), widthM: 1.2, why: `power and signal line following ${road.id}` });
    }
  }

  const ship = snapshot.movers.includes('ship') ? 'ship' : snapshot.movers.includes('sail') ? 'sail' : undefined;
  if (ship) {
    const harbours = sites.filter(s => s.isHarbour).flatMap(site => { const sea = findNearestSeaCell(grid, site.cellIndex); return sea < 0 ? [] : [{ site, at: gridPointOf(grid, sea) }]; });
    for (const [i, a] of harbours.entries()) for (const b of harbours.slice(i + 1)) {
      if (distance2M(a.at, b.at) === 0) continue;
      yield* lay(a.at, b.at, [], { kind: 'ship-lane', mover: ship, fromAddress: a.site.address, toAddress: b.site.address, builtYear: Math.max(a.site.foundedYear, b.site.foundedYear) + 20, widthM: 60, traffic: (a.site.populationCount + b.site.populationCount) / 12000, why: 'coastal shipping lane between sheltered harbours' });
    }
  }

  return { routes, works, missing };
}

export function routeKeepsToItsGround(grid: RegionGrid, route: RouteSegment): boolean {
  const water = route.kind === 'ship-lane';
  for (let i = 0; i < route.points.length; i++) {
    const pt = route.points[i]!;
    if (Boolean(grid.isSea[gridCellOf(grid, pt[0], pt[1])]) !== water) return false;
    if (i > 0) {
      const prev = route.points[i - 1]!;
      const steps = Math.max(2, Math.ceil(distance2M(prev, pt) / (grid.stepM * 0.4)));
      for (let k = 1; k < steps; k++) {
        const t = k / steps;
        const mx = prev[0] + (pt[0] - prev[0]) * t;
        const my = prev[1] + (pt[1] - prev[1]) * t;
        if (Boolean(grid.isSea[gridCellOf(grid, mx, my)]) !== water) return false;
      }
    }
  }
  return true;
}
