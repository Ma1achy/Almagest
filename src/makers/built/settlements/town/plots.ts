import { childOf, draw } from '../../../../core/random/chain';
import type { ArchitectureWaySummary } from '../architecture-ways';
import type { CivilisationSnapshot, WorldPeopleRecord } from '../people';
import type { SettlementSite } from '../siting/sites';
import { gridCellOf, sampleGridField, type RegionGrid } from '../siting/terrain';
import type { PlotUse, TownBlockSummary, TownPlot, TownStreet, TownWall } from '../town';
import {
  clampUnit,
  distance2M,
  polygonAreaM2,
  polygonCentroid,
  type LocalPoint2,
  type Metres,
  type PopulationCount,
  type SquareMetres,
  type Years,
} from '../units';
import { buildingFootprintsForLot, type LotPlanForm } from './footprints';
import {
  distanceToPolylineM,
  ensureCounterClockwise,
  makeRectRing,
  polygonsOverlap,
  polygonBounds,
  polylineLengthM,
  sampleAlongPolyline,
  SpatialGrid,
} from './geometry';
import type { TownLayout } from './layout';
import { streetWidths } from './traffic';
import { quarters } from './quarters';

interface PlacedLot {
  readonly ring: readonly LocalPoint2[];
  readonly streetId: string;
}

interface IndexedStreetSegment {
  readonly streetId: string;
  readonly widthM: Metres;
  readonly segment: readonly [LocalPoint2, LocalPoint2];
}

function indexStreetSegments(street: TownStreet, grid: SpatialGrid<IndexedStreetSegment>): void {
  const marginM = street.widthM * 0.5 + 3;
  for (let i = 1; i < street.points.length; i++) {
    const a = street.points[i - 1]!;
    const b = street.points[i]!;
    grid.insert(polygonBounds([a, b], marginM), { streetId: street.id, widthM: street.widthM, segment: [a, b] });
  }
}

function isLotFree(
  ring: readonly LocalPoint2[],
  ownStreetId: string,
  grid: RegionGrid,
  maxSlope: number,
  layout: TownLayout,
  streetIndex: SpatialGrid<IndexedStreetSegment>,
  lotIndex: SpatialGrid<PlacedLot>,
): boolean {
  const centre = polygonCentroid(ring);
  for (const point of [centre, ...ring]) {
    const cell = gridCellOf(grid, point[0], point[1]);
    if (grid.isSea[cell] || grid.slopeRatio[cell]! > maxSlope) return false;
    if (distanceToPolylineM(layout.waterChannel.points, point[0], point[1]).distanceM < layout.waterChannel.widthM * 0.5 + 3.5) {
      return false;
    }
  }
  for (const square of layout.squares) {
    if (polygonsOverlap(square.ring, ring, 0.5)) return false;
  }
  const nearSegments = streetIndex.queryBox(polygonBounds(ring, 2));
  for (const entry of nearSegments) {
    if (entry.streetId === ownStreetId) continue;
    if (distanceToPolylineM(entry.segment, centre[0], centre[1]).distanceM < entry.widthM * 0.5 + 1.5) return false;
    for (const corner of ring) {
      if (distanceToPolylineM(entry.segment, corner[0], corner[1]).distanceM < entry.widthM * 0.5 - 0.3) return false;
    }
  }
  const nearby = lotIndex.queryBox(polygonBounds(ring, 1));
  for (const existing of nearby) {
    if (polygonsOverlap(existing.ring, ring, 0.25)) return false;
  }
  return true;
}

// source: cloud/settlements d2f53bc62 settlements/towns.ts wall()
function buildSnugTownWall(
  site: SettlementSite,
  grid: RegionGrid,
  corePlots: readonly Omit<TownPlot, 'residents'>[],
  streets: readonly TownStreet[],
  peopleRecord: WorldPeopleRecord,
  snapshot: CivilisationSnapshot,
  townAgeYears: Years,
): { readonly wall: TownWall | null; readonly ringStreet: TownStreet | null } {
  const isWalledClass = site.tier === 'city' || site.tier === 'metropolis' || site.tier === 'market-town';
  if (!isWalledClass || townAgeYears < 80 || !(site.rank <= 2 || peopleRecord.baseRecord.society.warRisk > 0.15)) {
    return { wall: null, ringStreet: null };
  }
  const sectors = 32;
  const radii = new Array<number>(sectors).fill(70);
  for (const plot of corePlots) {
    for (const corner of plot.ring) {
      const distM = distance2M(corner, site.centre);
      if (distM > 480) continue;
      const angle = Math.atan2(corner[1] - site.centre[1], corner[0] - site.centre[0]);
      const sector = Math.floor(((angle / (2 * Math.PI)) + 1) * sectors) % sectors;
      if (distM > radii[sector]!) radii[sector] = distM;
    }
  }
  for (let pass = 0; pass < 5; pass++) {
    for (let i = 0; i < sectors; i++) {
      const avg = (radii[(i + 1) % sectors]! + radii[(i + sectors - 1) % sectors]!) * 0.5;
      if (avg * 0.93 > radii[i]!) radii[i] = avg * 0.93;
    }
  }
  const ring: LocalPoint2[] = radii.map((r, i) => {
    const angle = (2 * Math.PI * (i + 0.5)) / sectors;
    for (let span = r + 16; span > 55; span -= 8) {
      const pt: LocalPoint2 = [site.centre[0] + Math.cos(angle) * span, site.centre[1] + Math.sin(angle) * span];
      if (!grid.isSea[gridCellOf(grid, pt[0], pt[1])]) return pt;
    }
    return [site.centre[0] + Math.cos(angle) * 55, site.centre[1] + Math.sin(angle) * 55];
  });
  const gateIndices: number[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const mid: LocalPoint2 = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
    if (streets.some(street => distanceToPolylineM(street.points, mid[0], mid[1]).distanceM < street.widthM + 6)) {
      gateIndices.push(i);
    }
  }
  const wallBuiltYear = 80;
  const wallGoneYear = snapshot.craft.steel >= 0.45 ? 580 : null;
  const intactAtQuery = wallGoneYear === null || townAgeYears < wallGoneYear;
  const wall: TownWall = {
    id: `${site.address}/wall/inner`,
    ring,
    gateIndices: gateIndices.length ? gateIndices : [0, 8, 16, 24],
    builtYear: wallBuiltYear,
    goneYear: wallGoneYear,
    intactAtQuery,
  };
  const { arterialM } = streetWidths(snapshot.movers);
  const ringStreet: TownStreet | null = intactAtQuery
    ? null
    : {
        id: `${site.address}/street/ring-boulevard`,
        kind: 'ring-road',
        points: [...ring, ring[0]!],
        widthM: arterialM,
        builtYear: wallGoneYear!,
      };
  return { wall, ringStreet };
}

export function buildTownPlotsAndBlocks(
  site: SettlementSite,
  grid: RegionGrid,
  peopleRecord: WorldPeopleRecord,
  snapshot: CivilisationSnapshot,
  townAgeYears: Years,
  layout: TownLayout,
  archWay: ArchitectureWaySummary,
): {
  readonly streets: readonly TownStreet[];
  readonly wall: TownWall | null;
  readonly plots: readonly TownPlot[];
  readonly blocks: readonly TownBlockSummary[];
  readonly plotsByBlock: ReadonlyMap<string, readonly TownPlot[]>;
  readonly radiusM: Metres;
  readonly targetPopulationCount: PopulationCount;
  readonly totalResidents: PopulationCount;
  readonly totalFootprintM2: SquareMetres;
} {
  const seed = site.siteSeed;
  const base = peopleRecord.baseRecord;
  const { axisAngleRad, activePhases, currentRadiusM, sacredCentre } = layout;
  const [leastStoreys, mostStoreys] = archWay.storeyRange;
  const maxSlope = 0.26 + 0.2 * base.food.paddy;
  const bodyScale = Math.max(0.5, Math.min(2.2, base.body.doorWidthM / 0.85));

  const allStreets: TownStreet[] = [...layout.streets];
  const streetIndex = new SpatialGrid<IndexedStreetSegment>(60);
  for (const street of allStreets) indexStreetSegments(street, streetIndex);
  const lotIndex = new SpatialGrid<PlacedLot>(40);

  const plots: TownPlot[] = [];
  const sacredRing = ensureCounterClockwise(makeRectRing(sacredCentre[0], sacredCentre[1], 14, 11, axisAngleRad));
  const sacredElev = Math.max(0.2, sampleGridField(grid, grid.elevationM, sacredCentre[0], sacredCentre[1]));
  const sacredFootprints = buildingFootprintsForLot({
    ring: sacredRing,
    frontEdgeIndex: 0,
    use: 'sacred',
    planForm: 'row',
    closed: false,
    plotSeed: childOf(seed, 'individual', 0),
  });
  lotIndex.insert(polygonBounds(sacredRing), { ring: sacredRing, streetId: '' });
  plots.push({
    id: `${site.address}/plot/sacred-0`,
    blockId: `${site.address}/block/heart`,
    ring: sacredRing,
    centre: sacredCentre,
    areaM2: polygonAreaM2(sacredRing),
    elevationM: sacredElev,
    frontEdgeIndex: 0,
    use: 'sacred',
    planForm: 'row',
    closed: false,
    wealth: 0.9,
    trade: 0.2,
    storeys: leastStoreys,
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
      footprint: sacredFootprints[0]!,
      secondaryFootprints: sacredFootprints.slice(1),
      baseElevationM: sacredElev,
      heightM: archWay.storeyHeightM * leastStoreys,
      storeys: leastStoreys,
      wealth: 0.9,
      repair: snapshot.alive ? 0.92 : 0.25,
      rooms: null,
    },
    why: 'founding sacred landmark at town nucleus',
  });

  const rawPlots: Omit<TownPlot, 'residents'>[] = [];
  const { active } = snapshot.development;
  const powerYear = Math.min(...([ 'steam', 'electric' ] as const)
    .filter(step => active.has(step))
    .map(step => peopleRecord.plan.steps[step].firstReachedYears ?? Infinity));
  const hasPoweredIndustry = powerYear <= snapshot.elapsedYears && snapshot.craft.iron > 0.4;
  const isUrban = site.rank <= 2 || site.tier === 'city' || site.tier === 'metropolis' || site.tier === 'market-town';
  const canHighRise = active.has('electric') && snapshot.craft.steel >= 0.4 && base.usesLifts && mostStoreys > 4 && townAgeYears >= 420;
  const maxCorePlots = isUrban ? 120 : 68;
  let seq = 0;

  const placeLot = (
    ring: readonly LocalPoint2[],
    streetId: string,
    blockId: string,
    phaseYear: Years,
    use: PlotUse,
    planForm: LotPlanForm,
    closed: boolean,
    wantedStoreys: number,
    wealth: number,
    trade: number,
  ): boolean => {
    const ccw = ensureCounterClockwise(ring);
    if (polygonAreaM2(ccw) < 28) return false;
    if (!isLotFree(ccw, streetId, grid, maxSlope, layout, streetIndex, lotIndex)) return false;
    const idNum = ++seq;
    const plotSeed = childOf(seed, 'individual', idNum);
    const centre = polygonCentroid(ccw);
    const elev = Math.max(0.2, sampleGridField(grid, grid.elevationM, centre[0], centre[1]));
    const storeys = Math.max(leastStoreys, Math.min(mostStoreys, wantedStoreys));
    const footprints = buildingFootprintsForLot({
      ring: ccw,
      frontEdgeIndex: 0,
      use,
      planForm,
      closed,
      plotSeed,
      // source: cloud/settlements towns.ts old(), farms on village plots with land
      farm: !isUrban && site.arableHa > 0 && use === 'home' && draw(plotSeed, 'town.lot.farm') < 0.4,
      parityIndex: idNum,
    });
    const repair = snapshot.alive ? clampUnit(0.55 + 0.45 * wealth) : clampUnit(0.15 + 0.25 * Math.exp(-townAgeYears / 400));
    const plotId = `${site.address}/plot/p${phaseYear}-${idNum}`;
    lotIndex.insert(polygonBounds(ccw), { ring: ccw, streetId });
    rawPlots.push({
      id: plotId,
      blockId,
      ring: ccw,
      centre,
      areaM2: polygonAreaM2(ccw),
      elevationM: elev,
      frontEdgeIndex: 0,
      use,
      planForm,
      closed,
      wealth,
      trade,
      storeys,
      workers: use.startsWith('work') ? Math.round(6 + 18 * storeys) : use === 'home-shop' ? 3 : 0,
      builtYear: phaseYear,
      goneYear: null,
      building: {
        id: `${site.address}/bldg/p${phaseYear}-${idNum}`,
        plotId,
        architectureWayId: archWay.id,
        planKind: archWay.planKind,
        roofForm: archWay.roofForm,
        wallMaterial: archWay.wallName,
        footprint: footprints[0]!,
        secondaryFootprints: footprints.slice(1),
        baseElevationM: elev,
        heightM: storeys * archWay.storeyHeightM,
        storeys,
        wealth,
        repair,
        rooms: null,
      },
      why: `${planForm} ${use} fronting ${streetId.split('/').at(-1)} (${archWay.id}, ${storeys} storeys)`,
    });
    return true;
  };

  // source: cloud/settlements d2f53bc62 settlements/towns.ts row() and old()
  const layStreetRow = (
    street: TownStreet,
    side: 1 | -1,
    startM: Metres,
    endM: Metres,
    phaseYear: Years,
    blockTag: string,
    options: {
      readonly widthRange: readonly [Metres, Metres];
      readonly depthRange: readonly [Metres, Metres];
      readonly closed: boolean;
      readonly planForm: LotPlanForm;
      readonly gapFn?: (roll: number) => Metres;
      readonly storeysBase: number;
      readonly maxPlots: number;
      readonly usePick: (roll: number, distRatio: number) => PlotUse;
    },
  ): number => {
    let placed = 0;
    let cursorM = startM;
    const setbackM = street.widthM * 0.5 + 0.6;
    while (cursorM < endM - 4 && placed < options.maxPlots) {
      const u1 = draw(seed, 'town.row.w', seq * 7 + placed + 1);
      const u2 = draw(seed, 'town.row.d', seq * 7 + placed + 2);
      const u3 = draw(seed, 'town.row.u', seq * 7 + placed + 3);
      const frontW = (options.widthRange[0] + (options.widthRange[1] - options.widthRange[0]) * u1) * bodyScale;
      if (cursorM + frontW > endM + 0.5) break;
      const sampleA = sampleAlongPolyline(street.points, cursorM);
      const sampleB = sampleAlongPolyline(street.points, Math.min(endM, cursorM + frontW));
      const fullDepth = (options.depthRange[0] + (options.depthRange[1] - options.depthRange[0]) * u2) * bodyScale;
      const offsetPoint = (sample: { readonly point: LocalPoint2; readonly tangent: LocalPoint2 }, dist: Metres): LocalPoint2 => [
        sample.point[0] - sample.tangent[1] * side * dist,
        sample.point[1] + sample.tangent[0] * side * dist,
      ];
      let succeeded = false;
      for (const depthScale of [1, 0.7, 0.48]) {
        const backM = setbackM + fullDepth * depthScale;
        const p0 = offsetPoint(sampleA, setbackM);
        const p1 = offsetPoint(sampleB, setbackM);
        const p2 = offsetPoint(sampleB, backM);
        const p3 = offsetPoint(sampleA, backM);
        const ring: readonly LocalPoint2[] = side > 0 ? [p0, p1, p2, p3] : [p1, p0, p3, p2];
        const mid = polygonCentroid(ring);
        const distRatio = clampUnit(distance2M(mid, site.centre) / Math.max(120, currentRadiusM));
        const wealth = clampUnit(0.2 + 0.62 * (1 - distRatio * 0.55) * (0.65 + 0.7 * draw(seed, 'town.row.wl', seq + 1)));
        const trade = clampUnit((1 - distRatio) * (0.45 + 0.55 * draw(seed, 'town.row.tr', seq + 1)));
        const use = options.usePick(u3, distRatio);
        const storeys = Math.round(options.storeysBase + (1 - distRatio) * 1.1 + (wealth > 0.68 ? 1 : 0));
        if (placeLot(ring, street.id, blockTag, phaseYear, use, options.planForm, options.closed, storeys, wealth, trade)) {
          placed++;
          succeeded = true;
          break;
        }
      }
      const gap = options.gapFn ? options.gapFn(draw(seed, 'town.row.gap', seq * 5 + placed)) : 0;
      cursorM += succeeded ? frontW + gap : Math.max(4.5, frontW * 0.55);
    }
    return placed;
  };

  for (let p = 0; p < activePhases.length && rawPlots.length < maxCorePlots; p++) {
    const phaseYear = activePhases[p]!;
    const phaseBudget = p === 0 ? (isUrban ? 24 : 36) : isUrban ? 26 : 24;
    const phaseRadiusM = (isUrban ? 85 : 120) + p * (isUrban ? 62 : 58);
    let addedInPhase = 0;
    const openStreets = allStreets.filter(street => street.builtYear <= phaseYear);

    for (const street of openStreets) {
      if (addedInPhase >= phaseBudget || rawPlots.length >= maxCorePlots) break;
      const totalLenM = polylineLengthM(street.points);
      if (totalLenM < 18) continue;
      const samples = Math.max(4, Math.round(totalLenM / 14));
      let segStart = -1;
      for (let i = 0; i <= samples + 1; i++) {
        const pt = i <= samples ? sampleAlongPolyline(street.points, (totalLenM * i) / samples).point : null;
        const wobble = pt ? 0.85 + 0.3 * Math.sin(pt[0] / 75 + pt[1] / 85 + p) : 0;
        const within = pt !== null && distance2M(pt, site.centre) < phaseRadiusM * wobble;
        if (within && segStart < 0) segStart = i;
        if (!within && segStart >= 0) {
          const s0 = Math.max(6, (totalLenM * segStart) / samples);
          const s1 = Math.min(totalLenM - 6, (totalLenM * (i - 1)) / samples);
          if (s1 - s0 >= 12) {
            const sides: readonly (1 | -1)[] = draw(seed, 'town.phase.side', p * 17 + i) < 0.5 ? [1, -1] : [-1, 1];
            for (const side of sides) {
              if (addedInPhase >= phaseBudget || rawPlots.length >= maxCorePlots) break;
              const isClosedCore = (isUrban && phaseRadiusM < 280) || base.habits.closed > 0.78;
              const blockId = `${site.address}/block/${street.id.split('/').at(-1)}-s${side > 0 ? 'l' : 'r'}`;
              const added = layStreetRow(street, side, s0, s1, phaseYear, blockId, {
                widthRange: isUrban ? (isClosedCore ? [6.2, 10.5] : [10, 16]) : [13, 22],
                depthRange: isUrban ? [30, 48] : [28, 46],
                closed: isClosedCore,
                planForm: 'row',
                gapFn: isClosedCore ? undefined : r => (r < base.habits.closed ? 0 : 2.5 + 16 * r * r),
                storeysBase: isUrban ? (phaseRadiusM < 200 ? 2 : 1.5) : 1,
                maxPlots: Math.min(phaseBudget - addedInPhase, maxCorePlots - rawPlots.length),
                usePick: (roll, distRatio) => {
                  if (distRatio < 0.45 && roll < (isUrban ? 0.45 : 0.14)) return 'home-shop';
                  if (active.has('metal') && distRatio > 0.25 && roll > 0.88) return 'work-smith';
                  return 'home';
                },
              });
              addedInPhase += added;
            }
          }
          segStart = -1;
        }
      }
    }
  }

  const coreSnapshot = [...rawPlots];

  // source: cloud/settlements d2f53bc62 settlements/towns.ts spreadOut(), develop(), block()
  if (hasPoweredIndustry && townAgeYears >= 100 && isUrban) {
    const quarterYear = Math.max(0, powerYear - (snapshot.elapsedYears - townAgeYears));
    const maxIndustrialPlots = 210;
    const windCos = Math.cos(grid.windDirRad);
    const windSin = Math.sin(grid.windDirRad);
    const nearRadiusM = Math.min(220, Math.max(135, currentRadiusM * 0.28));
    const midRadiusM = Math.min(285, Math.max(175, currentRadiusM * 0.36));
    const quarterSpecs: readonly { readonly sectorAngle: number; readonly radiusM: Metres; readonly eraKey: keyof typeof quarters }[] = [
      { sectorAngle: axisAngleRad + 0.62, radiusM: nearRadiusM, eraKey: 'terrace' },
      { sectorAngle: axisAngleRad + Math.PI + 0.52, radiusM: nearRadiusM + 20, eraKey: 'terrace' },
      { sectorAngle: axisAngleRad - 0.78, radiusM: midRadiusM, eraKey: 'shed' },
      { sectorAngle: axisAngleRad + Math.PI - 0.68, radiusM: midRadiusM, eraKey: 'terrace' },
      { sectorAngle: Math.atan2(windSin, windCos), radiusM: midRadiusM + 20, eraKey: canHighRise ? 'court' : 'villa' },
      ...(canHighRise ? [{ sectorAngle: axisAngleRad + 2.1, radiusM: nearRadiusM, eraKey: 'tower' as const }] : []),
    ];

    let indAdded = 0;
    for (let q = 0; q < quarterSpecs.length && indAdded < maxIndustrialPlots; q++) {
      const spec = quarterSpecs[q]!;
      const era = quarters[spec.eraKey];
      const qCentre: LocalPoint2 = [
        site.centre[0] + Math.cos(spec.sectorAngle) * spec.radiusM,
        site.centre[1] + Math.sin(spec.sectorAngle) * spec.radiusM,
      ];
      if (grid.isSea[gridCellOf(grid, qCentre[0], qCentre[1])]) continue;
      const dirAngle = axisAngleRad + (q % 2 === 0 ? 0 : Math.PI * 0.5) + 0.14 * (draw(seed, 'town.q.ang', q) - 0.5);
      const cosQ = Math.cos(dirAngle);
      const sinQ = Math.sin(dirAngle);
      const nxQ = -sinQ;
      const nyQ = cosQ;
      const pitchM = 2 * era.depthM + era.streetWidthM + era.alleyWidthM;
      const { rows, limit: quarterLimit } = era;
      const halfLenM = era.blockLengthM * 0.5;
      let qPlaced = 0;

      for (let r = 0; r < rows && qPlaced < quarterLimit && indAdded < maxIndustrialPlots; r++) {
        const lateralM = (r - (rows - 1) * 0.5) * pitchM;
        const startPt: LocalPoint2 = [qCentre[0] + nxQ * lateralM - cosQ * halfLenM, qCentre[1] + nyQ * lateralM - sinQ * halfLenM];
        const endPt: LocalPoint2 = [qCentre[0] + nxQ * lateralM + cosQ * halfLenM, qCentre[1] + nyQ * lateralM + sinQ * halfLenM];
        const streetId = `${site.address}/street/q${q}-r${r}`;
        const qStreet: TownStreet = {
          id: streetId,
          kind: 'grid-street',
          points: [startPt, endPt],
          widthM: era.streetWidthM,
          builtYear: quarterYear,
        };
        allStreets.push(qStreet);
        indexStreetSegments(qStreet, streetIndex);
        for (const side of [1, -1] as const) {
          if (qPlaced >= quarterLimit || indAdded >= maxIndustrialPlots) break;
          const blockId = `${site.address}/block/q${q}-r${r}-${side > 0 ? 'l' : 'r'}`;
          const added = layStreetRow(qStreet, side, 4, era.blockLengthM - 4, quarterYear, blockId, {
            widthRange: [era.frontWidthM * 0.92, era.frontWidthM * 1.08],
            depthRange: [era.depthM * 0.94, era.depthM * 1.06],
            closed: era.closed,
            planForm: era.form,
            gapFn: era.closed ? undefined : () => 2.5,
            storeysBase: era.storeys,
            maxPlots: Math.min(quarterLimit - qPlaced, maxIndustrialPlots - indAdded),
            usePick: era.usePick,
          });
          qPlaced += added;
          indAdded += added;
        }
      }
    }
  }

  const { wall, ringStreet } = buildSnugTownWall(site, grid, coreSnapshot, allStreets, peopleRecord, snapshot, townAgeYears);
  if (ringStreet) allStreets.push(ringStreet);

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
  let maxPlotDistM = currentRadiusM;
  for (const [blockId, members] of byBlock) {
    let minE = Infinity;
    let maxE = -Infinity;
    let minN = Infinity;
    let maxN = -Infinity;
    let sumFootprint = 0;
    let sumHeightWeighted = 0;
    let sumElev = 0;
    let sumResidents = 0;
    for (const member of members) {
      const fpArea = polygonAreaM2(member.building.footprint);
      sumFootprint += fpArea;
      sumHeightWeighted += member.building.heightM * fpArea;
      sumElev += member.elevationM;
      sumResidents += member.residents;
      const distM = distance2M(member.centre, site.centre);
      if (distM > maxPlotDistM) maxPlotDistM = distM;
      for (const corner of member.ring) {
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
    streets: allStreets,
    wall,
    plots,
    blocks,
    plotsByBlock: byBlock,
    radiusM: maxPlotDistM,
    targetPopulationCount,
    totalResidents,
    totalFootprintM2,
  };
}
