import { childOf, draw } from '../../core/chain';
import type { CivilisationSnapshot, WorldPeopleRecord } from './people';
import { selectArchitectureWay } from './records';
import type { SettlementSite } from './sites';
import { gridCellOf, sampleGridField, traceDownhillPath, type RegionGrid } from './terrain';
import {
  clampUnit,
  distance2M,
  polygonAreaM2,
  polygonCentroid,
  type LocalPoint2,
  type Metres,
  type Moment,
  type PopulationCount,
  type Ratio,
  type SquareMetres,
  type Years,
} from './units';

export type PlotUse =
  | 'home'
  | 'home-shop'
  | 'home-block'
  | 'work-smith'
  | 'work-mill'
  | 'work-factory'
  | 'work-office'
  | 'sacred'
  | 'rule-hall'
  | 'market'
  | 'dead'
  | 'open-green';

export interface TownStreet {
  readonly id: string;
  readonly kind: 'arterial' | 'lane' | 'grid-street' | 'ring-road';
  readonly points: readonly LocalPoint2[];
  readonly widthM: Metres;
  readonly builtYear: Years;
}

export interface TownSquare {
  readonly id: string;
  readonly kind: 'market' | 'green' | 'civic-plaza' | 'burial-ground';
  readonly ring: readonly LocalPoint2[];
  readonly centre: LocalPoint2;
  readonly builtYear: Years;
}

export interface TownWall {
  readonly id: string;
  readonly ring: readonly LocalPoint2[];
  readonly gateIndices: readonly number[];
  readonly builtYear: Years;
  readonly goneYear: Years | null;
  readonly intactAtQuery: boolean;
}

export interface TownWaterChannel {
  readonly id: string;
  readonly points: readonly LocalPoint2[];
  readonly elevationsM: readonly Metres[];
  readonly widthM: Metres;
}

export interface TownWork {
  readonly id: string;
  readonly kind: 'water-mill' | 'quay' | 'bridge' | 'well-house' | 'station' | 'warehouse';
  readonly at: LocalPoint2;
  readonly elevationM: Metres;
  readonly builtYear: Years;
  readonly why: string;
}

export interface BuildingSlot {
  readonly id: string;
  readonly plotId: string;
  readonly architectureWayId: string;
  readonly planKind: string;
  readonly roofForm: string;
  readonly wallMaterial: string;
  readonly footprint: readonly LocalPoint2[];
  readonly baseElevationM: Metres;
  readonly heightM: Metres;
  readonly storeys: number;
  readonly wealth: Ratio;
  readonly repair: Ratio;
  readonly rooms: null;
}

export interface TownPlot {
  readonly id: string;
  readonly blockId: string;
  readonly ring: readonly LocalPoint2[];
  readonly centre: LocalPoint2;
  readonly areaM2: SquareMetres;
  readonly elevationM: Metres;
  readonly frontEdgeIndex: number;
  readonly use: PlotUse;
  readonly wealth: Ratio;
  readonly trade: Ratio;
  readonly storeys: number;
  readonly residents: PopulationCount;
  readonly workers: PopulationCount;
  readonly builtYear: Years;
  readonly goneYear: Years | null;
  readonly building: BuildingSlot;
  readonly why: string;
}

export interface TownBlockSummary {
  readonly id: string;
  readonly centre: LocalPoint2;
  readonly ring: readonly LocalPoint2[];
  readonly baseElevationM: Metres;
  readonly meanHeightM: Metres;
  readonly totalFootprintM2: SquareMetres;
  readonly totalResidents: PopulationCount;
  readonly plotIds: readonly string[];
}

export interface TownPlan {
  readonly address: string;
  readonly siteSeed: number;
  readonly centre: LocalPoint2;
  readonly baseElevationM: Metres;
  readonly foundedYear: Years;
  readonly queryMoment: Moment;
  readonly townAgeYears: Years;
  readonly targetPopulationCount: PopulationCount;
  readonly totalResidents: PopulationCount;
  readonly totalFootprintM2: SquareMetres;
  readonly radiusM: Metres;
  readonly streets: readonly TownStreet[];
  readonly squares: readonly TownSquare[];
  readonly wall: TownWall | null;
  readonly waterChannel: TownWaterChannel;
  readonly works: readonly TownWork[];
  readonly blocks: readonly TownBlockSummary[];
  readonly plots: readonly TownPlot[];
  readonly reasons: readonly string[];
}

function makeRectRing(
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

function pointNearPolyline(point: LocalPoint2, line: readonly LocalPoint2[]): Metres {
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

export function buildTownAt(
  site: SettlementSite,
  grid: RegionGrid,
  peopleRecord: WorldPeopleRecord,
  snapshot: CivilisationSnapshot,
  queryMoment: Moment = snapshot.moment,
): TownPlan {
  const townAgeYears = Math.max(0, snapshot.elapsedYears - site.foundedYear);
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

  const plots: TownPlot[] = [];
  const craftMean =
    (snapshot.craft.wood + snapshot.craft.stone + snapshot.craft.brick + snapshot.craft.iron + snapshot.craft.steel) / 5;
  const archWay = selectArchitectureWay(
    craftMean,
    grid.meanTemperatureK,
    grid.meanRainMYr,
    site.isHarbour,
    seed,
  );

  const sacredCentre: LocalPoint2 = [
    site.centre[0] - cosA * 16 - perpEast * 18,
    site.centre[1] - sinA * 16 - perpNorth * 18,
  ];
  const sacredRing = makeRectRing(sacredCentre[0], sacredCentre[1], 13, 10, axisAngleRad);
  const sacredElev = Math.max(0.2, sampleGridField(grid, grid.elevationM, sacredCentre[0], sacredCentre[1]));
  plots.push({
    id: `${site.address}/plot/sacred-0`,
    blockId: `${site.address}/block/heart`,
    ring: sacredRing,
    centre: sacredCentre,
    areaM2: polygonAreaM2(sacredRing),
    elevationM: sacredElev,
    frontEdgeIndex: 0,
    use: 'sacred',
    wealth: 0.9,
    trade: 0.2,
    storeys: 2,
    residents: 0,
    workers: 6,
    builtYear: 0,
    goneYear: null,
    building: {
      id: `${site.address}/bldg/sacred-0`,
      plotId: `${site.address}/plot/sacred-0`,
      architectureWayId: archWay.id,
      planKind: archWay.planKind,
      roofForm: archWay.roofForm,
      wallMaterial: archWay.wallName,
      footprint: makeRectRing(sacredCentre[0], sacredCentre[1], 9, 7, axisAngleRad),
      baseElevationM: sacredElev,
      heightM: archWay.storeyHeightM * 2.8,
      storeys: 2,
      wealth: 0.9,
      repair: snapshot.alive ? 0.92 : 0.25,
      rooms: null,
    },
    why: 'founding sacred landmark at town nucleus',
  });

  const rawPlots: Omit<TownPlot, 'residents'>[] = [];
  let seq = 0;

  for (let p = 0; p < activePhases.length; p++) {
    const phaseYear = activePhases[p]!;
    const ringRadiusM = 36 + p * 62;
    const plotsInPhase = p === 0 ? 6 : 8 + p * 4;

    for (let k = 0; k < plotsInPhase; k++) {
      seq++;
      const angle = axisAngleRad + (2 * Math.PI * k) / plotsInPhase + 0.12 * draw(seed, 'town.plot.ang', p * 100 + k);
      const radialJitter = 0.85 + 0.3 * draw(seed, 'town.plot.rad', p * 100 + k);
      const eastM = site.centre[0] + Math.cos(angle) * ringRadiusM * radialJitter;
      const northM = site.centre[1] + Math.sin(angle) * ringRadiusM * radialJitter;
      const pt: LocalPoint2 = [eastM, northM];

      const cell = gridCellOf(grid, eastM, northM);
      if (grid.isSea[cell]) continue;
      if (pointNearPolyline(pt, waterChannel.points) < waterChannel.widthM * 0.75 + 4) continue;

      const plotSeed = childOf(seed, 'individual', p * 1000 + k);
      const distRatio = clampUnit(distance2M(pt, site.centre) / Math.max(100, currentRadiusM));
      const wealth = clampUnit(0.2 + 0.65 * (1 - distRatio * 0.6) * (0.65 + 0.7 * draw(plotSeed, 'town.plot.wealth')));
      const trade = clampUnit((1 - distRatio) * (0.4 + 0.6 * draw(plotSeed, 'town.plot.trade')));
      const canHighRise = snapshot.craft.steel >= 0.4 && base.usesLifts && distRatio < 0.45 && townAgeYears >= 420;
      const baseStoreys = canHighRise
        ? 4 + Math.floor(draw(plotSeed, 'town.plot.high') * 8)
        : Math.max(1, Math.min(4, Math.round(archWay.storeyRange[0] + (1 - distRatio) * 1.6 + wealth)));

      const useRoll = draw(plotSeed, 'town.plot.use');
      const use: PlotUse =
        trade > 0.62 && useRoll < 0.45
          ? 'home-shop'
          : p >= 2 && distRatio > 0.55 && snapshot.craft.iron > 0.4 && useRoll < 0.2
            ? 'work-factory'
            : canHighRise && useRoll < 0.35
              ? 'work-office'
              : canHighRise
                ? 'home-block'
                : useRoll < 0.08
                  ? 'work-smith'
                  : 'home';

      const halfW = use === 'work-factory' ? 16 : use === 'home-block' ? 14 : 7 + 5 * wealth;
      const halfD = use === 'work-factory' ? 14 : 9 + 7 * (1 - distRatio * 0.4);
      const ring = makeRectRing(eastM, northM, halfW, halfD, angle + Math.PI * 0.5);
      const footprint = makeRectRing(eastM, northM, halfW * 0.72, halfD * 0.62, angle + Math.PI * 0.5);
      const elev = Math.max(0.2, sampleGridField(grid, grid.elevationM, eastM, northM));
      const blockIndex = Math.floor((k * 4) / plotsInPhase);
      const plotId = `${site.address}/plot/p${p}-${k}`;
      const blockId = `${site.address}/block/p${p}-q${blockIndex}`;
      const repair = snapshot.alive ? clampUnit(0.55 + 0.45 * wealth) : clampUnit(0.15 + 0.25 * Math.exp(-townAgeYears / 400));

      rawPlots.push({
        id: plotId,
        blockId,
        ring,
        centre: pt,
        areaM2: polygonAreaM2(ring),
        elevationM: elev,
        frontEdgeIndex: 0,
        use,
        wealth,
        trade,
        storeys: baseStoreys,
        workers: use.startsWith('work') ? Math.round(6 + 18 * baseStoreys) : use === 'home-shop' ? 3 : 0,
        builtYear: phaseYear,
        goneYear: null,
        building: {
          id: `${site.address}/bldg/p${p}-${k}`,
          plotId,
          architectureWayId: archWay.id,
          planKind: archWay.planKind,
          roofForm: archWay.roofForm,
          wallMaterial: archWay.wallName,
          footprint,
          baseElevationM: elev,
          heightM: baseStoreys * archWay.storeyHeightM,
          storeys: baseStoreys,
          wealth,
          repair,
          rooms: null,
        },
        why: `phase ${phaseYear} yr ${use} (${archWay.id}, ${baseStoreys} storeys)`,
      });
    }
  }

  const targetPopulationCount = snapshot.alive ? site.populationCount : 0;
  const housingIndices = rawPlots
    .map((plot, idx) => ({ idx, cap: plot.use.startsWith('home') ? Math.max(1, plot.storeys * plot.areaM2) : 0 }))
    .filter(item => item.cap > 0);
  const capSum = housingIndices.reduce((s, item) => s + item.cap, 0) || 1;
  const residentByIndex = new Int32Array(rawPlots.length);
  let assignedResidents = 0;

  for (let i = 0; i < housingIndices.length; i++) {
    const item = housingIndices[i]!;
    const isLast = i === housingIndices.length - 1;
    const count = isLast
      ? Math.max(0, targetPopulationCount - assignedResidents)
      : Math.round((targetPopulationCount * item.cap) / capSum);
    residentByIndex[item.idx] = count;
    assignedResidents += count;
  }

  for (let i = 0; i < rawPlots.length; i++) {
    plots.push({
      ...rawPlots[i]!,
      residents: residentByIndex[i]!,
    });
  }

  const byBlock = new Map<string, TownPlot[]>();
  for (const plot of plots) {
    const list = byBlock.get(plot.blockId);
    if (list) list.push(plot);
    else byBlock.set(plot.blockId, [plot]);
  }

  const blocks: TownBlockSummary[] = [];
  for (const [blockId, members] of byBlock) {
    let minE = Infinity;
    let maxE = -Infinity;
    let minN = Infinity;
    let maxN = -Infinity;
    let sumFootprint = 0;
    let sumHeightWeighted = 0;
    let sumElev = 0;
    let sumResidents = 0;
    for (const m of members) {
      const fpArea = polygonAreaM2(m.building.footprint);
      sumFootprint += fpArea;
      sumHeightWeighted += m.building.heightM * fpArea;
      sumElev += m.elevationM;
      sumResidents += m.residents;
      for (const corner of m.ring) {
        if (corner[0] < minE) minE = corner[0];
        if (corner[0] > maxE) maxE = corner[0];
        if (corner[1] < minN) minN = corner[1];
        if (corner[1] > maxN) maxN = corner[1];
      }
    }
    const ring: readonly LocalPoint2[] = [
      [minE, minN],
      [maxE, minN],
      [maxE, maxN],
      [minE, maxN],
    ];
    blocks.push({
      id: blockId,
      centre: polygonCentroid(ring),
      ring,
      baseElevationM: sumElev / members.length,
      meanHeightM: sumFootprint > 0 ? sumHeightWeighted / sumFootprint : 4,
      totalFootprintM2: sumFootprint,
      totalResidents: sumResidents,
      plotIds: members.map(m => m.id),
    });
  }

  const totalResidents = plots.reduce((sum, p) => sum + p.residents, 0);
  const totalFootprintM2 = plots.reduce((sum, p) => sum + polygonAreaM2(p.building.footprint), 0);

  return {
    address: site.address,
    siteSeed: seed,
    centre: site.centre,
    baseElevationM: site.elevationM,
    foundedYear: site.foundedYear,
    queryMoment,
    townAgeYears,
    targetPopulationCount,
    totalResidents,
    totalFootprintM2,
    radiusM: currentRadiusM,
    streets,
    squares,
    wall,
    waterChannel,
    works,
    blocks,
    plots,
    reasons: [
      site.why,
      `town age ${townAgeYears.toFixed(0)} yr across ${activePhases.length} growth phases`,
      `architecture way ${archWay.id} (${archWay.clime}, craft ${archWay.craft.toFixed(2)})`,
    ],
  };
}

export function waterChannelRunsDownhill(channel: TownWaterChannel): boolean {
  for (let i = 1; i < channel.elevationsM.length; i++) {
    if (channel.elevationsM[i]! > channel.elevationsM[i - 1]! + 1e-6) return false;
  }
  return channel.elevationsM.length >= 2;
}
