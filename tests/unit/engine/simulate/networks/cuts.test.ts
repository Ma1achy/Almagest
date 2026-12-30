import { settlementPart } from '../../../../../src/makers/built/settlements/address';
import { it, expect, describe } from 'vitest';
import { makeSimpleNode, makeSimpleLink, checkHouseCompliance } from './flow';
import {
  type NetLink,
  type Net,
  simulateCut,
  traceTapToSource,
  solveCoupledNets,
  buildTownInfrastructure,
  type HouseServiceReading,
} from '../../../../../src/makers/built/networks';
import { sampleCauses, ground, yearOf } from './town';
import { deriveWorldPeople, buildRegionGrid, evaluateCivilisationAt, momentAtElapsedYears, planRegionSettlements, buildTownAt } from '../../../../../src/makers/built/settlements';

describe('civilisation infrastructure', () => {

  it('cuts a link so those behind it fail and no others, traces taps to springs, and detects waste-water sickness', () => {
    const moment = 0n;
    const spring = makeSimpleNode('spring', 'water', 'source', 'spring', 90, 0, 100, 0, [0, 0]);
    const juncMain = makeSimpleNode('junc-main', 'water', 'junction', 'pipe', 70, 0, 0, 0, [100, 0]);
    const juncNorth = makeSimpleNode('junc-north', 'water', 'junction', 'pipe', 55, 0, 0, 0, [200, 100]);
    const juncSouth = makeSimpleNode('junc-south', 'water', 'junction', 'pipe', 55, 0, 0, 0, [200, -100]);
    const houseNorthA = makeSimpleNode('house-n1', 'water', 'user', 'pipe', 45, 0, 0, 8, [300, 120]);
    const houseNorthB = makeSimpleNode('house-n2', 'water', 'user', 'pipe', 42, 0, 0, 8, [320, 80]);
    const houseSouthA = makeSimpleNode('house-s1', 'water', 'user', 'pipe', 44, 0, 0, 8, [300, -110]);
    const houseNear = makeSimpleNode('house-near', 'water', 'user', 'pipe', 65, 0, 0, 6, [110, 20]);

    const links: readonly NetLink[] = [
      makeSimpleLink('trunk-0', 'water', 'pipe', 'spring', 'junc-main', 100, 90, 0.02),
      makeSimpleLink('spur-near', 'water', 'pipe', 'junc-main', 'house-near', 30, 30, 0.02),
      makeSimpleLink('branch-north', 'water', 'pipe', 'junc-main', 'junc-north', 140, 50, 0.02),
      makeSimpleLink('branch-south', 'water', 'pipe', 'junc-main', 'junc-south', 140, 50, 0.02),
      makeSimpleLink('spur-n1', 'water', 'pipe', 'junc-north', 'house-n1', 100, 25, 0.02),
      makeSimpleLink('spur-n2', 'water', 'pipe', 'junc-north', 'house-n2', 120, 25, 0.02),
      makeSimpleLink('spur-s1', 'water', 'pipe', 'junc-south', 'house-s1', 100, 25, 0.02),
    ];
    const treeNet: Net = {
      id: 'water-tree',
      kind: 'water',
      unit: 'L/s',
      scale: 'town',
      scopeAddress: 't',
      moment,
      ageYears: 100,
      nodes: [spring, juncMain, juncNorth, juncSouth, houseNorthA, houseNorthB, houseSouthA, houseNear],
      links,
      reasons: [],
    };

    const cutReport = simulateCut([treeNet], ['branch-north'], { gravityMs2: 9.81, centreDir: [1, 0, 0] });
    expect(cutReport.ok).toBe(true);
    if (!cutReport.ok) return;

    expect(cutReport.value.newlyFailedNodeIds.slice().sort()).toEqual(['house-n1', 'house-n2']);
    expect(cutReport.value.degradedNodeIds).toEqual([]);
    expect(cutReport.value.unaffectedSatisfiedNodeIds.slice().sort()).toEqual(['house-near', 'house-s1']);

    const ringCrossLink = makeSimpleLink('ring-tie', 'water', 'ring-main', 'junc-south', 'junc-north', 200, 50, 0.01, true);
    const ringedNet: Net = { ...treeNet, links: [...links, ringCrossLink] };
    const ringSingleCut = simulateCut([ringedNet], ['branch-north'], { gravityMs2: 9.81, centreDir: [1, 0, 0] });
    expect(ringSingleCut.ok).toBe(true);
    if (ringSingleCut.ok) {
      expect(ringSingleCut.value.newlyFailedNodeIds).toEqual([]);
    }

    const traced = traceTapToSource(cutReport.value.beforeByKind, 'house-n1', 'water');
    expect(traced.ok).toBe(true);
    if (traced.ok) {
      expect(traced.value.sourceNodeIds).toEqual(['spring']);
      expect(traced.value.legs.map(l => l.linkId).sort()).toEqual(['branch-north', 'spur-n1', 'trunk-0']);
    }

    const powerStation = makeSimpleNode('pwr-gen', 'power', 'source', 'water-mill', 30, 0, 80, 0, [0, 0]);
    const cleanPowerUser = makeSimpleNode('pwr-clean', 'power', 'user', 'substation', 25, 0, 0, 20, [20, 0]);
    const powerWire = makeSimpleLink('wire-clean', 'power', 'wire', 'pwr-gen', 'pwr-clean', 50, 60, 0.01);
    const powerNet: Net = {
      id: 'p-net',
      kind: 'power',
      unit: 'kW',
      scale: 'town',
      scopeAddress: 't',
      moment,
      ageYears: 50,
      nodes: [powerStation, cleanPowerUser],
      links: [powerWire],
      reasons: [],
    };

    const cleanWorks = makeSimpleNode('clean-0', 'waste', 'change', 'clean-works', 48, 0, 80, 0, [190, -90], {
      treatmentShare: 0.95,
      coupledPowerNodeId: 'pwr-clean',
    });
    const houseDrain = makeSimpleNode('drain-s1', 'waste', 'user', 'sewer-pipe', 56, 0, 0, 8, [300, -110]);
    const sewerLink = makeSimpleLink('sewer-0', 'waste', 'sewer-pipe', 'clean-0', 'drain-s1', 120, 50, 0.01);
    const wasteNet: Net = {
      id: 'waste-net',
      kind: 'waste',
      unit: 'L/s',
      scale: 'town',
      scopeAddress: 't',
      moment,
      ageYears: 50,
      nodes: [cleanWorks, houseDrain],
      links: [sewerLink],
      reasons: [],
    };

    const lowVulnerableWell = makeSimpleNode('low-well', 'water', 'source', 'well', 45, 5, 40, 0, [205, -95]);
    const wellPipe = makeSimpleLink('well-to-south', 'water', 'pipe', 'low-well', 'house-s1', 90, 30, 0.01);
    const twoSourceWaterNet: Net = {
      id: 'w-two',
      kind: 'water',
      unit: 'L/s',
      scale: 'town',
      scopeAddress: 't',
      moment,
      ageYears: 50,
      nodes: [spring, houseNear, lowVulnerableWell, houseSouthA],
      links: [
        makeSimpleLink('spring-to-near', 'water', 'pipe', 'spring', 'house-near', 80, 30, 0.01),
        wellPipe,
      ],
      reasons: [],
    };

    const healthyCoupled = solveCoupledNets([powerNet, wasteNet, twoSourceWaterNet], {
      gravityMs2: 9.81,
      centreDir: [1, 0, 0],
    });
    expect(healthyCoupled.water!.sickness).toEqual([]);

    const powerCutCascade = simulateCut([powerNet, wasteNet, twoSourceWaterNet], ['wire-clean'], {
      gravityMs2: 9.81,
      centreDir: [1, 0, 0],
    });
    expect(powerCutCascade.ok).toBe(true);
    if (powerCutCascade.ok) {
      expect(powerCutCascade.value.newSickness.length).toBe(1);
      expect(powerCutCascade.value.newSickness[0]!.affectedUserIds).toEqual(['house-s1']);
      expect(powerCutCascade.value.afterByKind.water!.nodeFlows['house-near']!.sicknessRate).toBe(0);
      expect(powerCutCascade.value.afterByKind.water!.nodeFlows['house-s1']!.sicknessRate).toBeGreaterThan(0.1);
    }
  });

  it('allows no house of a level without the nets of that level or a told reason', () => {
    const causes = sampleCauses(6174);
    const origin = 0n;
    const record = deriveWorldPeople(causes, { peoplesRarity: 1 }, { forcePresent: true, originMoment: origin })!;
    const grid = buildRegionGrid(ground, 6174, { size: 64, halfExtentM: 9600 });

    const lit = yearOf(record, 'electric') + 300;
    const farming = record.plan.steps.farming.firstReachedYears;
    expect(farming).not.toBeNull();
    const firstHouses = Math.ceil(farming!);
    for (const yr of [firstHouses, record.plan.citiesYears! + 100, yearOf(record, 'steam') + 50, lit]) {
      const snap = evaluateCivilisationAt(record, momentAtElapsedYears(origin, yr));
      const reg = planRegionSettlements(grid, record, snap, settlementPart(causes.bodyAddress, 'region/0'), 6174, { maxSites: 6 });
      const site = reg.sites[0]!;
      const town = buildTownAt(site, grid, record, snap);
      const townInfra = buildTownInfrastructure(town, site, grid, causes, record, snap, [1, 0, 0]);

      expect(townInfra.houses.length).toBe(town.plots.length);
      expect(checkHouseCompliance(townInfra.houses)).toBe(true);

      if (yr === 20) {
        expect(site.tier).toBe('camp');
        expect(town.plots).toHaveLength(0);
        continue;
      }
      expect(town.plots.length).toBeGreaterThan(1);
      if (yr === lit) {
        const highTier = townInfra.houses.filter(h => h.houseTier >= 2);
        expect(highTier.length).toBeGreaterThan(0);
        const healthyHighTier = highTier.filter(h => h.missingNets.length === 0);
        expect(healthyHighTier.length).toBeGreaterThan(Math.floor(highTier.length * 0.8));
        for (const h of healthyHighTier) {
          expect(h.waterLps).toBeGreaterThan(0);
          expect(h.powerW).toBeGreaterThan(0);
        }
      }

      const plot = town.plots[1];
      expect(plot, `At year ${yr} the settled town has a second plot`).toBeDefined();
      const cutWaterSpur = `${plot!.id}/spur/water`;
      const cutTownInfra = buildTownInfrastructure(
        town,
        site,
        grid,
        causes,
        record,
        snap,
        [1, 0, 0],
        new Set([cutWaterSpur]),
      );
      expect(checkHouseCompliance(cutTownInfra.houses)).toBe(true);
      const affectedHouse = cutTownInfra.houses.find(h => h.plotId === plot!.id)!;
      if (affectedHouse.houseTier >= 1) {
        expect(affectedHouse.missingNets.some(m => m.kind === 'water' && m.reason.length > 0)).toBe(true);
      }
    }

    const plantedBadHouse: HouseServiceReading = {
      plotId: 'bad',
      streetId: 's',
      houseTier: 3,
      requiredNets: ['ways', 'water', 'power'],
      servedNets: ['ways'],
      missingNets: [],
      waterLps: 0,
      wasteLps: 0,
      powerW: 0,
      heatW: 0,
      fuelW: 0,
      messagesBps: 0,
      airLps: 0,
      lightW: 0,
      soundRate: 0,
      sheltered: true,
      kept: true,
      sicknessRate: 0,
      compliant: false,
    };
    expect(checkHouseCompliance([plantedBadHouse])).toBe(false);
  });
});
