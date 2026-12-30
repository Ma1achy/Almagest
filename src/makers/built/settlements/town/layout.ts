import { draw } from '../../../../core/random/chain';
import type { CivilisationSnapshot, WorldPeopleRecord } from '../people';
import type { SettlementSite } from '../siting/sites';
import { gridCellOf, sampleGridField, type RegionGrid } from '../siting/terrain';
import type {
  TownSquare,
  TownStreet,
  TownWaterChannel,
  TownWork,
} from '../town';
import { distance2M, type LocalPoint2, type Metres, type Years } from '../units';
import {
  distanceToPolylineM,
  ensureCounterClockwise,
  makeRectRing,
  pointInPolygon,
  polygonsOverlap,
  polylineLengthM,
  relaxPolyline,
  sampleAlongPolyline,
} from './geometry';
import { millOnStream } from './mill';
import { streetWidths } from './traffic';

export function pointNearPolyline(point: LocalPoint2, line: readonly LocalPoint2[]): Metres {
  return distanceToPolylineM(line, point[0], point[1]).distanceM;
}

function buildWaterChannelThroughTown(
  grid: RegionGrid,
  site: SettlementSite,
  maxRadiusM: Metres,
): TownWaterChannel {
  const id = `${site.address}/water-channel`;
  let channel: TownWaterChannel = { id, points: [], elevationsM: [], widthM: 0 };
  const intakeM = grid.distToFreshWaterM[site.cellIndex]!;
  let nearestM = Number.isFinite(intakeM) ? maxRadiusM + intakeM : maxRadiusM;
  for (const stream of grid.streams) {
    const hit = distanceToPolylineM(stream.points, ...site.centre);
    if (hit.distanceM > nearestM) continue;
    nearestM = hit.distanceM;
    let first = hit.segmentIndex, last = first + 1;
    while (first > 0 && distance2M(stream.points[first]!, site.centre) <= maxRadiusM) first--;
    while (last + 1 < stream.points.length && distance2M(stream.points[last]!, site.centre) <= maxRadiusM) last++;
    channel = {
      id, points: stream.points.slice(first, last + 1), elevationsM: stream.elevationsM.slice(first, last + 1),
      widthM: stream.widthsM[hit.segmentIndex]!,
    };
  }
  return channel;
}

// source: cloud/settlements d2f53bc62 settlements/towns.ts branch()
function walkCurvingRoad(
  origin: LocalPoint2,
  initialAngleRad: number,
  targetLengthM: Metres,
  grid: RegionGrid,
  maxSlope: number,
  seed: number,
  streamIndex: number,
  waterChannel: TownWaterChannel,
  existingStreets: readonly TownStreet[],
  squares: readonly TownSquare[],
  ownStreetId?: string,
  stopOnJoin = false,
  stepM: Metres = 16,
): readonly LocalPoint2[] {
  const points: LocalPoint2[] = [origin];
  let angle = initialAngleRad;
  let current = origin;
  let joined = false;

  for (let walkedM = stepM; walkedM <= targetLengthM; walkedM += stepM) {
    const gx = sampleGridField(grid, grid.gradEast, current[0], current[1]);
    const gy = sampleGridField(grid, grid.gradNorth, current[0], current[1]);
    const uphill = gx * Math.cos(angle) + gy * Math.sin(angle);
    if (Math.abs(uphill) > 0.08) {
      const cross = gx * -Math.sin(angle) + gy * Math.cos(angle);
      angle += 0.11 * Math.sign(uphill) * (cross >= 0 ? -1 : 1);
    }
    angle += 0.065 * (draw(seed, 'town.road.wander', streamIndex * 97 + Math.round(walkedM)) - 0.5);
    const next: LocalPoint2 = [current[0] + stepM * Math.cos(angle), current[1] + stepM * Math.sin(angle)];
    const cell = gridCellOf(grid, next[0], next[1]);
    if (grid.isSea[cell] || grid.slopeRatio[cell]! > maxSlope) break;
    if (walkedM > 24 && distanceToPolylineM(waterChannel.points, next[0], next[1]).distanceM < waterChannel.widthM * 0.5 + 4) {
      break;
    }
    if (stopOnJoin && squares.some(sq => pointInPolygon(sq.ring, next[0], next[1]))) break;

    if (stopOnJoin && walkedM > 32) {
      let hitStreet = false;
      for (const street of existingStreets) {
        if (street.id === ownStreetId) continue;
        const hit = distanceToPolylineM(street.points, next[0], next[1]);
        if (hit.distanceM < 11) {
          const snapped = sampleAlongPolyline(street.points, hit.alongM).point;
          points.push(snapped);
          joined = true;
          hitStreet = true;
          break;
        }
      }
      if (hitStreet) break;
    }
    points.push(next);
    current = next;
  }

  if (stopOnJoin && polylineLengthM(points) < (joined ? 32 : 58)) return [];
  return points.length >= 3 ? relaxPolyline(points, 2, 0.45) : points;
}

function buildArterialThroughCentre(
  site: SettlementSite,
  angleRad: number,
  halfLengthM: Metres,
  grid: RegionGrid,
  maxSlope: number,
  seed: number,
  branchKey: number,
  waterChannel: TownWaterChannel,
): readonly LocalPoint2[] {
  const stepM = Math.max(16, Math.round(halfLengthM / 22));
  const forward = walkCurvingRoad(site.centre, angleRad, halfLengthM, grid, maxSlope, seed, branchKey * 2, waterChannel, [], [], undefined, false, stepM);
  const backward = walkCurvingRoad(site.centre, angleRad + Math.PI, halfLengthM, grid, maxSlope, seed, branchKey * 2 + 1, waterChannel, [], [], undefined, false, stepM);
  const combined: LocalPoint2[] = [...backward.slice().reverse().slice(0, -1), ...forward];
  if (combined.length >= 3) return combined;
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);
  return [
    [site.centre[0] - cosA * halfLengthM, site.centre[1] - sinA * halfLengthM],
    site.centre,
    [site.centre[0] + cosA * halfLengthM, site.centre[1] + sinA * halfLengthM],
  ];
}

function axisFromRoutesOrTerrain(
  site: SettlementSite,
  grid: RegionGrid,
  incomingRoutes?: readonly (readonly LocalPoint2[])[],
): number {
  if (incomingRoutes) {
    for (const line of incomingRoutes) {
      if (line.length < 2) continue;
      const hit = distanceToPolylineM(line, site.centre[0], site.centre[1]);
      if (hit.distanceM > Math.max(120, grid.stepM * 0.75)) continue;
      const sample = sampleAlongPolyline(line, hit.alongM);
      return Math.atan2(sample.tangent[1], sample.tangent[0]);
    }
  }
  const gx = grid.gradEast[site.cellIndex]!;
  const gy = grid.gradNorth[site.cellIndex]!;
  if (Math.hypot(gx, gy) > 0.015) return Math.atan2(gx, -gy);
  return draw(site.siteSeed, 'town.axis.angle') * Math.PI;
}

// source: cloud/settlements d2f53bc62 settlements/towns.ts heart()
function pickSacredHeartSite(
  site: SettlementSite,
  grid: RegionGrid,
  axisAngleRad: number,
  mainRoad: readonly LocalPoint2[],
  waterChannel: TownWaterChannel,
): LocalPoint2 {
  let bestPoint: LocalPoint2 = [
    site.centre[0] - Math.cos(axisAngleRad) * 26 - -Math.sin(axisAngleRad) * 24,
    site.centre[1] - Math.sin(axisAngleRad) * 26 - Math.cos(axisAngleRad) * 24,
  ];
  let bestScore = -Infinity;
  const centreElev = sampleGridField(grid, grid.elevationM, site.centre[0], site.centre[1]);
  for (let step = 0; step < 72; step++) {
    const angle = axisAngleRad + step * 2.399963229728653;
    const radiusM = 24 + 6.5 * Math.sqrt(step);
    const candidate: LocalPoint2 = [site.centre[0] + Math.cos(angle) * radiusM, site.centre[1] + Math.sin(angle) * radiusM];
    const cell = gridCellOf(grid, candidate[0], candidate[1]);
    if (grid.isSea[cell] || grid.slopeRatio[cell]! > 0.18) continue;
    if (distanceToPolylineM(mainRoad, candidate[0], candidate[1]).distanceM < 16) continue;
    if (distanceToPolylineM(waterChannel.points, candidate[0], candidate[1]).distanceM < waterChannel.widthM * 0.5 + 14) continue;
    const elev = sampleGridField(grid, grid.elevationM, candidate[0], candidate[1]);
    const score = 0.12 * (elev - centreElev) - radiusM / 55;
    if (score > bestScore) {
      bestScore = score;
      bestPoint = candidate;
    }
  }
  return bestPoint;
}

export interface TownLayout {
  readonly axisAngleRad: number;
  readonly cosA: number;
  readonly sinA: number;
  readonly perpEast: number;
  readonly perpNorth: number;
  readonly activePhases: readonly Years[];
  readonly currentRadiusM: Metres;
  readonly sacredCentre: LocalPoint2;
  readonly streets: readonly TownStreet[];
  readonly squares: readonly TownSquare[];
  readonly waterChannel: TownWaterChannel;
  readonly works: readonly TownWork[];
}

export function buildTownLayout(
  site: SettlementSite,
  grid: RegionGrid,
  peopleRecord: WorldPeopleRecord,
  snapshot: CivilisationSnapshot,
  townAgeYears: Years,
  incomingRoutes?: readonly (readonly LocalPoint2[])[],
): TownLayout {
  const seed = site.siteSeed;
  const base = peopleRecord.baseRecord;
  const maxGrowthRadiusM = Math.max(220, Math.min(2200, site.urbanRadiusM * 1.25 + 160));
  const waterChannel = buildWaterChannelThroughTown(grid, site, maxGrowthRadiusM);

  const axisAngleRad = axisFromRoutesOrTerrain(site, grid, incomingRoutes);
  const cosA = Math.cos(axisAngleRad);
  const sinA = Math.sin(axisAngleRad);
  const perpEast = -sinA;
  const perpNorth = cosA;
  const maxSlope = 0.26 + 0.2 * base.food.paddy;

  const streets: TownStreet[] = [];
  const { laneM, arterialM } = streetWidths(snapshot.movers);
  const mainHalfLenM = Math.max(120, Math.min(maxGrowthRadiusM, 120 + townAgeYears * 0.95));

  const mainPoints = buildArterialThroughCentre(site, axisAngleRad, mainHalfLenM, grid, maxSlope, seed, 1, waterChannel);
  streets.push({
    id: `${site.address}/street/main-0`,
    kind: 'arterial',
    points: mainPoints,
    widthM: arterialM,
    builtYear: 0,
  });

  const crossAngle = axisAngleRad + Math.PI * 0.5 + 0.22 * (draw(seed, 'town.cross.skew') - 0.5);
  const crossPoints = buildArterialThroughCentre(site, crossAngle, mainHalfLenM * 0.78, grid, maxSlope, seed, 2, waterChannel);
  streets.push({
    id: `${site.address}/street/cross-1`,
    kind: 'arterial',
    points: crossPoints,
    widthM: arterialM,
    builtYear: 0,
  });

  const sacredCentre = pickSacredHeartSite(site, grid, axisAngleRad, mainPoints, waterChannel);
  const sacredRing = makeRectRing(sacredCentre[0], sacredCentre[1], 14, 11, axisAngleRad);

  // source: cloud/settlements d2f53bc62 settlements/towns.ts heart()
  const squares: TownSquare[] = [];
  const isUrban = site.rank <= 2 || site.tier === 'city' || site.tier === 'metropolis' || site.tier === 'market-town';
  const greenHalfL = isUrban ? (site.rank === 1 ? 38 : 30) : 26 + 16 * draw(seed, 'town.green.len');
  const greenHalfB = isUrban ? 15 : 13 + 7 * draw(seed, 'town.green.wid');
  const greenOffsetM = greenHalfB * 0.75 + arterialM * 0.6 + 6;
  const greenCentre: LocalPoint2 = [
    site.centre[0] + cosA * 18 + perpEast * greenOffsetM,
    site.centre[1] + sinA * 18 + perpNorth * greenOffsetM,
  ];
  const greenLocal: readonly [number, number][] = [
    [-greenHalfL, -greenHalfB * 0.75],
    [greenHalfL, -greenHalfB * 0.9],
    [greenHalfL * 0.82, greenHalfB * 0.72],
    [-greenHalfL * 0.95, greenHalfB],
  ];
  const greenRing = ensureCounterClockwise(
    greenLocal.map(([u, v]): LocalPoint2 => [greenCentre[0] + u * cosA - v * sinA, greenCentre[1] + u * sinA + v * cosA]),
  );
  if (!polygonsOverlap(greenRing, sacredRing, 2)) {
    squares.push({
      id: `${site.address}/square/market-0`,
      kind: isUrban ? 'market' : 'green',
      ring: greenRing,
      centre: greenCentre,
      builtYear: 0,
    });
    streets.push({
      id: `${site.address}/street/green-ring-0`,
      kind: 'lane',
      points: [...greenRing, greenRing[0]!],
      widthM: isUrban ? Math.max(laneM, 6) : Math.max(laneM, 4.2),
      builtYear: 0,
    });
  }

  const phaseYears: readonly Years[] = [0, 40, 100, 220, 420, 700, 1000];
  const activePhases = phaseYears.filter(yr => yr <= townAgeYears);
  const maxPhaseIdx = activePhases.length - 1;
  const currentRadiusM = Math.max(85, Math.min(maxGrowthRadiusM, 85 + maxPhaseIdx * 105 + Math.sqrt(site.populationCount) * 3.4));

  if (townAgeYears >= 100 && isUrban) {
    const civicCentre: LocalPoint2 = [
      site.centre[0] - cosA * 34 + perpEast * 26,
      site.centre[1] - sinA * 34 + perpNorth * 26,
    ];
    const civicRing = makeRectRing(civicCentre[0], civicCentre[1], 18, 14, axisAngleRad);
    if (!squares.some(sq => polygonsOverlap(sq.ring, civicRing, 2)) && !polygonsOverlap(civicRing, sacredRing, 2)) {
      squares.push({
        id: `${site.address}/square/civic-1`,
        kind: 'civic-plaza',
        ring: civicRing,
        centre: civicCentre,
        builtYear: 100,
      });
    }
  }

  if (base.sacred.deadPlacement !== 'none') {
    const deadDistM = base.sacred.deadPlacement === 'beside' && townAgeYears < 420 ? 54 : Math.max(125, currentRadiusM * 0.72);
    const deadCentre: LocalPoint2 = [
      site.centre[0] - perpEast * deadDistM,
      site.centre[1] - perpNorth * deadDistM,
    ];
    const deadRing = makeRectRing(deadCentre[0], deadCentre[1], 18, 14, axisAngleRad);
    if (!grid.isSea[gridCellOf(grid, deadCentre[0], deadCentre[1])] && !polygonsOverlap(deadRing, sacredRing, 2)) {
      squares.push({
        id: `${site.address}/square/dead-0`,
        kind: 'burial-ground',
        ring: deadRing,
        centre: deadCentre,
        builtYear: 0,
      });
    }
  }

  // source: cloud/settlements d2f53bc62 settlements/towns.ts old() and branch()
  const orderShare = base.society.planningOrder;
  for (let p = 1; p < activePhases.length; p++) {
    const phaseYear = activePhases[p]!;
    const phaseRadiusM = 60 + p * (isUrban ? 72 : 52);
    const wantBranches = isUrban ? 2 + Math.min(2, p) : Math.min(2, p);
    let added = 0;
    for (let attempt = 0; attempt < 14 && added < wantBranches; attempt++) {
      const sourceIdx = Math.floor(draw(seed, 'town.branch.src', p * 31 + attempt) * streets.length);
      const source = streets[sourceIdx]!;
      const sourceLen = polylineLengthM(source.points);
      if (sourceLen < 35) continue;
      const alongFrac = 0.12 + 0.76 * draw(seed, 'town.branch.pos', p * 31 + attempt);
      const sample = sampleAlongPolyline(source.points, sourceLen * alongFrac);
      const distCentre = distance2M(sample.point, site.centre);
      if (distCentre < 24 || distCentre > phaseRadiusM * 0.92) continue;
      const side = draw(seed, 'town.branch.side', p * 31 + attempt) < 0.5 ? 1 : -1;
      const branchAngle = Math.atan2(sample.tangent[0] * side, -sample.tangent[1] * side) +
        0.28 * (draw(seed, 'town.branch.ang', p * 31 + attempt) - 0.5);
      const targetLenM = 68 + 145 * draw(seed, 'town.branch.len', p * 31 + attempt);
      const pts = walkCurvingRoad(
        sample.point,
        branchAngle,
        targetLenM,
        grid,
        maxSlope,
        seed,
        p * 100 + attempt,
        waterChannel,
        streets,
        squares,
        source.id,
        true,
      );
      if (pts.length < 2) continue;
      const branchWidthM = phaseYear >= 420 ? Math.max(laneM, 6 + 2 * orderShare) : Math.max(laneM, isUrban ? 5.5 : 4.2);
      streets.push({
        id: `${site.address}/street/p${p}-b${added}`,
        kind: phaseYear >= 420 ? 'grid-street' : 'lane',
        points: pts,
        widthM: branchWidthM,
        builtYear: phaseYear,
      });
      added++;
    }
  }

  const works: TownWork[] = [];
  const wellDepthM = grid.wellDepthM[gridCellOf(grid, ...site.centre)]!;
  if (Number.isFinite(wellDepthM)) {
    works.push({
      id: `${site.address}/work/well-0`,
      kind: 'well-house',
      at: site.centre,
      wellDepthM,
      elevationM: site.elevationM,
      builtYear: 0,
      why: `Fresh groundwater ${wellDepthM.toFixed(1)} m below the town centre`,
    });
  }
  const mill = townAgeYears >= 40 && site.arableHa > 0 ? millOnStream(grid, site, currentRadiusM, 40) : undefined;
  if (mill) works.push(mill);
  if (site.quay && townAgeYears >= 60) {
    works.push({
      ...site.quay,
      id: `${site.address}/work/quay-1`,
      builtYear: 60,
      why: `${site.quay.berths.length} berths with shelter and navigable water at the coast`,
    });
  }
  if (snapshot.movers.includes('train') && townAgeYears >= 300) {
    const stationAt: LocalPoint2 = [site.centre[0] - cosA * (currentRadiusM * 0.55), site.centre[1] - sinA * (currentRadiusM * 0.55)];
    works.push({
      id: `${site.address}/work/station-1`,
      kind: 'station',
      at: stationAt,
      elevationM: Math.max(0.2, sampleGridField(grid, grid.elevationM, stationAt[0], stationAt[1])),
      builtYear: 300,
      why: 'railway terminus sited at outer edge of historic core',
    });
    works.push({
      id: `${site.address}/work/warehouse-1`,
      kind: 'warehouse',
      at: [stationAt[0] + perpEast * 28, stationAt[1] + perpNorth * 28],
      elevationM: Math.max(0.2, sampleGridField(grid, grid.elevationM, stationAt[0] + perpEast * 28, stationAt[1] + perpNorth * 28)),
      builtYear: 310,
      why: 'goods yard and warehouse beside railway terminus',
    });
  }

  return {
    axisAngleRad,
    cosA,
    sinA,
    perpEast,
    perpNorth,
    activePhases,
    currentRadiusM,
    sacredCentre,
    streets,
    squares,
    waterChannel,
    works,
  };
}
