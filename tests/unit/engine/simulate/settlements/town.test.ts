import { it, expect, describe } from 'vitest';
import { sampleCauses } from './causes';
import {
  deriveWorldPeople,
  evaluateCivilisationAt,
  momentAtElapsedYears,
  buildRegionGrid,
  planRegionSettlements,
  buildRegionRoutes,
  routeKeepsToItsGround,
  buildTownAt,
  waterChannelRunsDownhill,
  polygonAreaM2,
  buildOrbitalNets,
} from '../../../../../src/makers/built/settlements';
import { plainGround, wayFinderOn } from '../../../makers/built/settlements/settlement-ground';
import { EARTH_GIVES } from '../../../makers/built/settlements/civilisation-worlds';

describe('settlements bones', () => {

  it('keeps every land road off sea cells and water running downhill through every town', () => {
    const causes = sampleCauses(2026);
    const origin = 0n;
    const record = deriveWorldPeople(causes, { peoplesRarity: 1 }, { forcePresent: true, originMoment: origin })!;
    const snapshot = evaluateCivilisationAt(record, momentAtElapsedYears(origin, 2300));
    const surface = plainGround();
    const grid = buildRegionGrid(surface, 2026, { size: 64, halfExtentM: 9600 });
    const settlements = planRegionSettlements(grid, record, snapshot, `${causes.bodyAddress}/region/0`, 2026, { maxSites: 12 });
    const network = buildRegionRoutes(grid, settlements, snapshot, wayFinderOn(surface));

    expect(network.routes.length).toBeGreaterThan(0);
    for (const route of network.routes) {
      expect(routeKeepsToItsGround(grid, route)).toBe(true);
    }

    expect(settlements.sites.length).toBeGreaterThan(2);
    for (const site of settlements.sites) {
      const town = buildTownAt(site, grid, record, snapshot);
      expect(waterChannelRunsDownhill(town.waterChannel)).toBe(true);
    }
  });

  it('obeys Zipf rank law and guarantees food capacity for all heads at every age', () => {
    const causes = sampleCauses(8888);
    const origin = 0n;
    const record = deriveWorldPeople(causes, { peoplesRarity: 1 }, { forcePresent: true, originMoment: origin })!;
    const surface = plainGround();
    const grid = buildRegionGrid(surface, 8888, { size: 64, halfExtentM: 9600 });

    for (const yr of [0, 100, 500, 1000, 2400]) {
      const snap = evaluateCivilisationAt(record, momentAtElapsedYears(origin, yr));
      expect(snap.foodCapacityHeads).toBeGreaterThanOrEqual(snap.populationCount);
      const reg = planRegionSettlements(grid, record, snap, `${causes.bodyAddress}/region/0`, 8888, { maxSites: 12 });
      expect(reg.totalFoodCapacityHeads).toBeGreaterThanOrEqual(reg.totalPopulationCount);
      if (reg.sites.length >= 4) {
        const p1 = reg.sites[0]!.populationCount;
        for (let i = 1; i < reg.sites.length; i++) {
          const prev = reg.sites[i - 1]!.populationCount;
          const cur = reg.sites[i]!.populationCount;
          expect(cur).toBeLessThanOrEqual(prev);
          const expected = p1 * Math.pow(i + 1, -reg.rankExponentApplied);
          expect(cur).toBeGreaterThanOrEqual(expected * 0.65 - 15);
          expect(cur).toBeLessThanOrEqual(expected * 1.35 + 15);
        }
      }
    }
  });

  it('grows one coherent town from its first camp across settled centuries with matching sums across levels', () => {
    const causes = sampleCauses(5150);
    const origin = 0n;
    const record = deriveWorldPeople(causes, { peoplesRarity: 1 }, { forcePresent: true, originMoment: origin })!;
    const surface = plainGround();
    const grid = buildRegionGrid(surface, 5150, { size: 64, halfExtentM: 9600 });

    const snapCamp = evaluateCivilisationAt(record, origin);
    const cultivated = record.plan.steps.farming.firstReachedYears!;
    expect(cultivated).toBeGreaterThan(0);
    const settled = momentAtElapsedYears(origin, cultivated);
    const snap0 = evaluateCivilisationAt(record, settled);
    const snap100 = evaluateCivilisationAt(record, momentAtElapsedYears(settled, 100));
    const snap1000 = evaluateCivilisationAt(record, momentAtElapsedYears(settled, 1000));

    const regCamp = planRegionSettlements(grid, record, snapCamp, `${causes.bodyAddress}/region/0`, 5150, { maxSites: 10 });
    const reg0 = planRegionSettlements(grid, record, snap0, `${causes.bodyAddress}/region/0`, 5150, { maxSites: 10 });
    const reg100 = planRegionSettlements(grid, record, snap100, `${causes.bodyAddress}/region/0`, 5150, { maxSites: 10 });
    const reg1000 = planRegionSettlements(grid, record, snap1000, `${causes.bodyAddress}/region/0`, 5150, { maxSites: 10 });

    const founderAddr = regCamp.sites[0]!.address;
    const siteCamp = regCamp.sites.find(s => s.address === founderAddr)!;
    const site0 = reg0.sites.find(s => s.address === founderAddr)!;
    const site100 = reg100.sites.find(s => s.address === founderAddr)!;
    const site1000 = reg1000.sites.find(s => s.address === founderAddr)!;

    const townCamp = buildTownAt(siteCamp, grid, record, snapCamp);
    const town0 = buildTownAt(site0, grid, record, snap0);
    const town100 = buildTownAt(site100, grid, record, snap100);
    const town1000 = buildTownAt(site1000, grid, record, snap1000);

    expect(town0.townAgeYears).toBe(0);
    expect(siteCamp.tier).toBe('camp');
    expect(town0.centre).toEqual(siteCamp.centre);
    expect(townCamp.address).toBe(founderAddr);
    expect(townCamp.plots).toHaveLength(0);
    expect(townCamp.streets).toHaveLength(0);
    expect(town0.address).toBe(founderAddr);
    expect(town100.address).toBe(founderAddr);
    expect(town1000.address).toBe(founderAddr);
    expect(town0.centre).toEqual(townCamp.centre);
    expect(town100.centre).toEqual(town0.centre);
    expect(town1000.centre).toEqual(town0.centre);

    const heartPlot0 = town0.plots.find(p => p.use === 'sacred')!;
    const heartPlot100 = town100.plots.find(p => p.id === heartPlot0.id)!;
    const heartPlot1000 = town1000.plots.find(p => p.id === heartPlot0.id)!;
    expect(heartPlot100.centre).toEqual(heartPlot0.centre);
    expect(heartPlot1000.centre).toEqual(heartPlot0.centre);

    const earlyStreetIds = town0.streets.map(s => s.id);
    for (const id of earlyStreetIds) {
      expect(town100.streets.some(s => s.id === id)).toBe(true);
      expect(town1000.streets.some(s => s.id === id)).toBe(true);
    }

    expect(town100.plots.length).toBeGreaterThan(town0.plots.length);
    expect(town1000.plots.length).toBeGreaterThan(town100.plots.length);
    expect(town1000.radiusM).toBeGreaterThan(town0.radiusM);

    const plotResidentSum = town1000.plots.reduce((s, p) => s + p.residents, 0);
    const blockResidentSum = town1000.blocks.reduce((s, b) => s + b.totalResidents, 0);
    const blockFootprintSum = town1000.blocks.reduce((s, b) => s + b.totalFootprintM2, 0);
    const slotFootprintSum = town1000.plots.reduce((s, p) => s + polygonAreaM2(p.building.footprint), 0);

    expect(town1000.totalResidents).toBe(site1000.populationCount);
    expect(plotResidentSum).toBe(town1000.totalResidents);
    expect(blockResidentSum).toBe(town1000.totalResidents);
    expect(blockFootprintSum).toBeCloseTo(town1000.totalFootprintM2, 3);
    expect(slotFootprintSum).toBeCloseTo(town1000.totalFootprintM2, 3);
  });

  it('activates orbital nets, stellar swarm, and emissions only after causal milestones', () => {
    const causes = sampleCauses(9001, { gives: EARTH_GIVES });
    const origin = 0n;
    const record = deriveWorldPeople(causes, { peoplesRarity: 1 }, { forcePresent: true, originMoment: origin, development: { choosesToStay: false } })!;

    const earlySnap = evaluateCivilisationAt(record, momentAtElapsedYears(origin, 200));
    const earlyOrbit = buildOrbitalNets(causes, earlySnap);
    expect(earlyOrbit.swarm.active).toBe(false);
    expect(earlyOrbit.emissions.radioPowerW).toBe(0);

    const lateSnap = evaluateCivilisationAt(record, momentAtElapsedYears(origin, record.plan.steps.swarm.firstReachedYears! + 100));
    const lateOrbit = buildOrbitalNets(causes, lateSnap);
    expect(lateSnap.alive).toBe(true);
    expect(lateOrbit.swarm.active).toBe(true);
    expect(lateOrbit.swarm.collectedPowerW).toBeGreaterThan(0);
    expect(lateOrbit.emissions.nightLightPowerW).toBeGreaterThan(0);
    expect(lateOrbit.emissions.radioPowerW).toBeGreaterThan(0);
    expect(lateOrbit.emissions.radioFluxWm2At(1e9)).toBeGreaterThan(0);
  });
});
