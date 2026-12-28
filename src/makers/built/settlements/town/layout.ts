import { draw } from '../../../../core/random/chain';
import type { CivilisationSnapshot, WorldPeopleRecord } from '../people';
import type { SettlementSite } from '../siting/sites';
import { traceDownhillPath, type RegionGrid } from '../siting/terrain';
import type {
  TownSquare,
  TownStreet,
  TownWall,
  TownWaterChannel,
  TownWork,
} from '../town';
import { clampUnit, distance2M, type LocalPoint2, type Metres, type Years } from '../units';

export function makeRectRing(
  centreEast: Metres,
  centreNorth: Metres,
  halfWidthM: Metres,
  halfDepthM: Metres,
  angleRad: number,
): readonly LocalPoint2[] {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const corners: readonly [number, number][] = [
    [-halfWidthM, -halfDepthM],
    [halfWidthM, -halfDepthM],
    [halfWidthM, halfDepthM],
    [-halfWidthM, halfDepthM],
  ];
  return corners.map(([u, v]) => [centreEast + u * c - v * s, centreNorth + u * s + v * c] as const);
}

export function pointNearPolyline(point: LocalPoint2, line: readonly LocalPoint2[]): Metres {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy;
    const t = len2 > 1e-9 ? clampUnit(((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / len2) : 0;
    const px = a[0] + dx * t;
    const py = a[1] + dy * t;
    const d = Math.hypot(point[0] - px, point[1] - py);
    if (d < best) best = d;
  }
  return best;
}

function buildWaterChannelThroughTown(
  grid: RegionGrid,
  site: SettlementSite,
  maxRadiusM: Metres,
): TownWaterChannel {
  const cx = site.cellIndex % grid.size;
  const cy = (site.cellIndex / grid.size) | 0;
  let upslopeCell = site.cellIndex;
  let highestElev = grid.filledElevationM[site.cellIndex]!;
  const searchCells = Math.max(2, Math.ceil(maxRadiusM / grid.stepM));

  for (let dy = -searchCells; dy <= searchCells; dy++) {
    const ny = cy + dy;
    if (ny < 0 || ny >= grid.size) continue;
    for (let dx = -searchCells; dx <= searchCells; dx++) {
      const nx = cx + dx;
      if (nx < 0 || nx >= grid.size) continue;
      if (dx * dx + dy * dy > searchCells * searchCells) continue;
      const idx = ny * grid.size + nx;
      if (grid.isSea[idx]) continue;
      const z = grid.filledElevationM[idx]!;
      if (z > highestElev) {
        highestElev = z;
        upslopeCell = idx;
      }
    }
  }

  const traced = traceDownhillPath(grid, upslopeCell, searchCells * 3 + 4);
  const points: LocalPoint2[] = [];
  const elevationsM: Metres[] = [];
  let prevZ = Infinity;
  for (const node of traced) {
    const z = Math.min(prevZ, node.elevationM);
    prevZ = z;
    points.push(node.point);
    elevationsM.push(z);
    if (points.length >= 2 && distance2M(node.point, site.centre) > maxRadiusM * 1.45) break;
  }

  if (points.length < 2) {
    const gx = grid.gradEast[site.cellIndex]!;
    const gy = grid.gradNorth[site.cellIndex]!;
    const gLen = Math.hypot(gx, gy) || 1;
    const downEast = -gx / gLen;
    const downNorth = -gy / gLen;
    const z0 = Math.max(0.5, site.elevationM);
    points.length = 0;
    elevationsM.length = 0;
    for (let k = -2; k <= 2; k++) {
      const d = k * Math.max(40, maxRadiusM * 0.25);
      points.push([site.centre[0] + downEast * d, site.centre[1] + downNorth * d]);
      elevationsM.push(Math.max(0, z0 - (k + 2) * 0.6));
    }
  }

  return {
    id: `${site.address}/water-channel`,
    points,
    elevationsM,
    widthM: Math.max(4, grid.streamWidthAtCellM[site.cellIndex]! || 5),
  };
}

export interface TownLayout {
  readonly axisAngleRad: number;
  readonly cosA: number;
  readonly sinA: number;
  readonly perpEast: number;
  readonly perpNorth: number;
  readonly activePhases: readonly Years[];
  readonly currentRadiusM: Metres;
  readonly streets: readonly TownStreet[];
  readonly squares: readonly TownSquare[];
  readonly wall: TownWall | null;
  readonly waterChannel: TownWaterChannel;
  readonly works: readonly TownWork[];
}

export function buildTownLayout(
  site: SettlementSite,
  grid: RegionGrid,
  peopleRecord: WorldPeopleRecord,
  snapshot: CivilisationSnapshot,
  townAgeYears: Years,
): TownLayout {
  const seed = site.siteSeed;
  const base = peopleRecord.baseRecord;
  const maxGrowthRadiusM = Math.max(220, Math.min(2200, site.urbanRadiusM * 1.25 + 160));
  const waterChannel = buildWaterChannelThroughTown(grid, site, maxGrowthRadiusM);

  const axisAngleRad = draw(seed, 'town.axis.angle') * Math.PI;
  const cosA = Math.cos(axisAngleRad);
  const sinA = Math.sin(axisAngleRad);
  const perpEast = -sinA;
  const perpNorth = cosA;

  const streets: TownStreet[] = [];
  const mainHalfLenM = Math.max(95, Math.min(maxGrowthRadiusM, 95 + townAgeYears * 0.95));

  streets.push({
    id: `${site.address}/street/main-0`,
    kind: 'arterial',
    points: [
      [site.centre[0] - cosA * mainHalfLenM, site.centre[1] - sinA * mainHalfLenM],
      site.centre,
      [site.centre[0] + cosA * mainHalfLenM, site.centre[1] + sinA * mainHalfLenM],
    ],
    widthM: 9.0,
    builtYear: 0,
  });

  streets.push({
    id: `${site.address}/street/cross-1`,
    kind: 'arterial',
    points: [
      [site.centre[0] - perpEast * (mainHalfLenM * 0.8), site.centre[1] - perpNorth * (mainHalfLenM * 0.8)],
      site.centre,
      [site.centre[0] + perpEast * (mainHalfLenM * 0.8), site.centre[1] + perpNorth * (mainHalfLenM * 0.8)],
    ],
    widthM: 7.5,
    builtYear: 0,
  });

  const phaseYears: readonly Years[] = [0, 40, 100, 220, 420, 700, 1000];
  const activePhases = phaseYears.filter(yr => yr <= townAgeYears);
  const maxPhaseIdx = activePhases.length - 1;
  const currentRadiusM = Math.max(70, Math.min(maxGrowthRadiusM, 70 + maxPhaseIdx * 115 + Math.sqrt(site.populationCount) * 3.5));

  for (let p = 1; p < activePhases.length; p++) {
    const phaseYear = activePhases[p]!;
    const offsetM = 58 + p * 68;
    const spanM = Math.min(mainHalfLenM * 0.95, 75 + p * 70);
    for (const sign of [-1, 1] as const) {
      const laneId = `${site.address}/street/p${p}-${sign > 0 ? 'n' : 's'}`;
      const cx = site.centre[0] + perpEast * offsetM * sign;
      const cy = site.centre[1] + perpNorth * offsetM * sign;
      streets.push({
        id: laneId,
        kind: phaseYear >= 420 ? 'grid-street' : 'lane',
        points: [
          [cx - cosA * spanM, cy - sinA * spanM],
          [cx, cy],
          [cx + cosA * spanM, cy + sinA * spanM],
        ],
        widthM: phaseYear >= 420 ? 11.0 : 5.5,
        builtYear: phaseYear,
      });
    }
  }

  const squares: TownSquare[] = [];
  const marketCentre: LocalPoint2 = [
    site.centre[0] + cosA * 24 + perpEast * 18,
    site.centre[1] + sinA * 24 + perpNorth * 18,
  ];
  squares.push({
    id: `${site.address}/square/market-0`,
    kind: site.rank <= 2 ? 'market' : 'green',
    ring: makeRectRing(marketCentre[0], marketCentre[1], 22, 16, axisAngleRad),
    centre: marketCentre,
    builtYear: 0,
  });

  if (townAgeYears >= 100) {
    const civicCentre: LocalPoint2 = [
      site.centre[0] - cosA * 28 + perpEast * 20,
      site.centre[1] - sinA * 28 + perpNorth * 20,
    ];
    squares.push({
      id: `${site.address}/square/civic-1`,
      kind: 'civic-plaza',
      ring: makeRectRing(civicCentre[0], civicCentre[1], 18, 14, axisAngleRad),
      centre: civicCentre,
      builtYear: 100,
    });
  }

  if (base.sacred.deadPlacement !== 'none') {
    const deadDistM = base.sacred.deadPlacement === 'beside' && townAgeYears < 420 ? 48 : Math.max(120, currentRadiusM * 0.78);
    const deadCentre: LocalPoint2 = [
      site.centre[0] - perpEast * deadDistM,
      site.centre[1] - perpNorth * deadDistM,
    ];
    squares.push({
      id: `${site.address}/square/dead-0`,
      kind: 'burial-ground',
      ring: makeRectRing(deadCentre[0], deadCentre[1], 20, 15, axisAngleRad),
      centre: deadCentre,
      builtYear: 0,
    });
  }

  let wall: TownWall | null = null;
  if (townAgeYears >= 80 && (site.rank <= 3 || base.society.warRisk > 0.15)) {
    const wallBuiltYear = 80;
    const wallGoneYear = snapshot.craft.steel >= 0.45 ? 580 : null;
    const intactAtQuery = wallGoneYear === null || townAgeYears < wallGoneYear;
    const wallRadiusM = 175 + 45 * Math.min(2, site.rank === 1 ? 2 : 1);
    const segments = 16;
    const ring: LocalPoint2[] = [];
    for (let i = 0; i < segments; i++) {
      const a = (2 * Math.PI * i) / segments + axisAngleRad;
      const radialMod = 0.92 + 0.14 * draw(seed, 'town.wall.rad', i);
      ring.push([
        site.centre[0] + Math.cos(a) * wallRadiusM * radialMod,
        site.centre[1] + Math.sin(a) * wallRadiusM * radialMod,
      ]);
    }
    wall = {
      id: `${site.address}/wall/inner`,
      ring,
      gateIndices: [0, 4, 8, 12],
      builtYear: wallBuiltYear,
      goneYear: wallGoneYear,
      intactAtQuery,
    };
    if (!intactAtQuery) {
      streets.push({
        id: `${site.address}/street/ring-boulevard`,
        kind: 'ring-road',
        points: [...ring, ring[0]!],
        widthM: 14,
        builtYear: wallGoneYear!,
      });
    }
  }

  const works: TownWork[] = [];
  const waterMid = waterChannel.points[Math.floor(waterChannel.points.length / 2)]!;
  const waterMidZ = waterChannel.elevationsM[Math.floor(waterChannel.elevationsM.length / 2)]!;
  works.push({
    id: `${site.address}/work/well-0`,
    kind: 'well-house',
    at: [site.centre[0] + cosA * 10, site.centre[1] + sinA * 10],
    elevationM: site.elevationM,
    builtYear: 0,
    why: 'central fresh water supply at town heart',
  });
  if (townAgeYears >= 40) {
    works.push({
      id: `${site.address}/work/mill-1`,
      kind: 'water-mill',
      at: waterMid,
      elevationM: waterMidZ,
      builtYear: 40,
      why: 'grain mill sited on downhill water channel',
    });
  }
  if (site.isHarbour && townAgeYears >= 60) {
    works.push({
      id: `${site.address}/work/quay-1`,
      kind: 'quay',
      at: [site.centre[0] + cosA * 80, site.centre[1] + sinA * 80],
      elevationM: Math.max(0.5, site.elevationM * 0.3),
      builtYear: 60,
      why: 'sheltered harbour landing quay and storehouses',
    });
  }
  if (snapshot.movers.includes('train') && townAgeYears >= 300) {
    works.push({
      id: `${site.address}/work/station-1`,
      kind: 'station',
      at: [site.centre[0] - cosA * (currentRadiusM * 0.55), site.centre[1] - sinA * (currentRadiusM * 0.55)],
      elevationM: site.elevationM,
      builtYear: 300,
      why: 'railway terminus sited at outer edge of historic core',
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
    streets,
    squares,
    wall,
    waterChannel,
    works,
  };
}
