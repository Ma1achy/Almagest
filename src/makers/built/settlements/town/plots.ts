import { childOf, draw } from '../../../../core/random/chain';
import type { ArchitectureWaySummary } from '../architecture-ways';
import type { CivilisationSnapshot, WorldPeopleRecord } from '../people';
import type { SettlementSite } from '../siting/sites';
import { gridCellOf, sampleGridField, type RegionGrid } from '../siting/terrain';
import type { PlotUse, TownBlockSummary, TownPlot } from '../town';
import {
  clampUnit,
  distance2M,
  polygonAreaM2,
  polygonCentroid,
  type LocalPoint2,
  type PopulationCount,
  type SquareMetres,
  type Years,
} from '../units';
import { makeRectRing, pointNearPolyline, type TownLayout } from './layout';

export function buildTownPlotsAndBlocks(
  site: SettlementSite,
  grid: RegionGrid,
  peopleRecord: WorldPeopleRecord,
  snapshot: CivilisationSnapshot,
  townAgeYears: Years,
  layout: TownLayout,
  archWay: ArchitectureWaySummary,
): {
  readonly plots: readonly TownPlot[];
  readonly blocks: readonly TownBlockSummary[];
  readonly targetPopulationCount: PopulationCount;
  readonly totalResidents: PopulationCount;
  readonly totalFootprintM2: SquareMetres;
} {
  const seed = site.siteSeed;
  const base = peopleRecord.baseRecord;
  const { axisAngleRad, cosA, sinA, perpEast, perpNorth, activePhases, currentRadiusM, waterChannel } = layout;
  const [leastStoreys, mostStoreys] = archWay.storeyRange;

  const plots: TownPlot[] = [];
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
      footprint: makeRectRing(sacredCentre[0], sacredCentre[1], 9, 7, axisAngleRad),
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
  const hasPoweredIndustry = (active.has('steam') || active.has('electric')) && snapshot.craft.iron > 0.4;
  for (let p = 0; p < activePhases.length; p++) {
    const phaseYear = activePhases[p]!;
    const ringRadiusM = 36 + p * 62;
    const plotsInPhase = p === 0 ? 6 : 8 + p * 4;

    for (let k = 0; k < plotsInPhase; k++) {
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
      const canHighRise = active.has('electric') && snapshot.craft.steel >= 0.4 && base.usesLifts
        && mostStoreys > 4 && distRatio < 0.45 && townAgeYears >= 420;
      const storeyDemand = Math.round(leastStoreys + (1 - distRatio) * 1.6 + wealth);
      const baseStoreys = canHighRise
        ? Math.max(leastStoreys, 4 + Math.floor(draw(plotSeed, 'town.plot.high') * (mostStoreys - 3)))
        : Math.max(1, Math.min(4, mostStoreys, storeyDemand));

      const useRoll = draw(plotSeed, 'town.plot.use');
      const use: PlotUse =
        trade > 0.62 && useRoll < 0.45
          ? 'home-shop'
          : p >= 2 && distRatio > 0.55 && hasPoweredIndustry && useRoll < 0.2
            ? 'work-factory'
            : canHighRise && useRoll < 0.35
              ? 'work-office'
              : canHighRise
                ? 'home-block'
                : active.has('metal') && useRoll < 0.08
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

  return { plots, blocks, targetPopulationCount, totalResidents, totalFootprintM2 };
}
