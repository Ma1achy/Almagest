import { it, expect, describe } from 'vitest';
import { sampleCauses } from '../../simulate/settlements/causes';
import {
  momentAtElapsedYears,
  buildWorldCivilisation,
  deriveWorldPeople,
  validatePeopleRecord,
  evaluateCivilisationAt,
  buildRegionGrid,
  planRegionSettlements,
} from '../../../../../src/makers/built/settlements';
import { LAND } from '../../simulate/settlements/land';
import { universeFrame, childFrame } from '../../../../../src/core/physics/frames/coordinates';
import { makeSettlementLevels, buildPeopleWorldMaps, makeSettlementHeightChange, runSettlementsVerb } from '../../../../../src/engine/render/settlements';
import type { World } from '../../../../../src/engine/render/level/world';
import { makeTestEye, sampleLevels } from '../level/sample';
import { newFields } from '../../../../../src/engine/run/fields/stubs';
import { plainGround } from '../../../makers/built/settlements/settlement-ground';

describe('settlements bones', () => {

  it('opens WorldLevel hierarchy, registers People maps and height change, and answers MCP verb', () => {
    const causes = sampleCauses(3141);
    const origin = 0n;
    const momentNow = momentAtElapsedYears(origin, 2400);
    const worldCiv = buildWorldCivilisation(
      causes,
      { peoplesRarity: 1, referenceOriginMoment: origin },
      momentNow,
      { forcePresent: true, originMoment: origin },
      { ...LAND, regionCount: 3, gridSize: 48 },
    )!;

    const regionPopSum = worldCiv.regions.reduce((s, r) => s + r.settlements.totalPopulationCount, 0);
    const regionLightSum = worldCiv.regions.reduce((s, r) => s + r.nightLightPowerW, 0);
    expect(worldCiv.totalWorldPopulationCount).toBe(regionPopSum);
    expect(worldCiv.totalNightLightPowerW).toBeCloseTo(regionLightSum, 4);

    const rootFrame = universeFrame();
    const bodyFrame = childFrame(rootFrame, {
      id: causes.bodyAddress,
      kind: 'body',
      unitPc: 1 / 3.085677581e16,
      radius: causes.radiusM * 4,
    });

    const settlementLevels = makeSettlementLevels([{ bodyFrame, world: worldCiv, showDebugOverlay: true }]);
    const worldTree: World = {
      roots: ['people-world'],
      levels: settlementLevels.levels,
    };

    const farEye = makeTestEye(bodyFrame, [0, 0, causes.radiusM * 120], momentNow);
    const { reading: farReading, scene: farScene } = sampleLevels(worldTree, farEye, 500);
    expect(farReading.chosen['people-world']).toBe(1);
    expect(farScene.marks.count).toBeGreaterThan(0);

    const firstRegion = worldCiv.regions[0]!;
    const r = causes.radiusM + 120;
    const nearEye = makeTestEye(
      bodyFrame,
      [firstRegion.centreDir[0] * r, firstRegion.centreDir[1] * r, firstRegion.centreDir[2] * r],
      momentNow,
    );
    settlementLevels.resetCost();
    const { reading: nearReading, scene: nearScene } = sampleLevels(worldTree, nearEye, 1200);
    expect(nearReading.faults).toEqual([]);
    expect((nearReading.chosen['people-building'] ?? 0) + (nearReading.chosen['people-block'] ?? 0) + (nearReading.chosen['people-town'] ?? 0)).toBeGreaterThan(0);
    expect(nearScene.patches.count + nearScene.lines.count + nearScene.marks.count).toBeGreaterThan(0);
    const cost = settlementLevels.costReport();
    expect(cost.totalItems).toBeGreaterThan(0);
    expect(cost.estimatedBytesPerItem).toBeGreaterThan(0);

    const maps = buildPeopleWorldMaps(worldCiv);
    expect(maps.length).toBe(6);
    for (const map of maps) {
      expect(map.group).toBe('People');
      const val = map.read(firstRegion.centreDir);
      expect(typeof val).toBe('number');
    }

    const fields = newFields().change(makeSettlementHeightChange(worldCiv)).seal();
    const levelled = fields.at('land.height', { body: causes.bodyAddress, dir: firstRegion.centreDir, radiusM: causes.radiusM });
    expect(Number.isFinite(levelled)).toBe(true);

    const verbSummary = runSettlementsVerb({ action: 'summary' }, worldCiv, cost);
    expect(verbSummary.ok).toBe(true);
    expect(verbSummary.why.length).toBeGreaterThan(0);
    const siteAddr = firstRegion.settlements.sites[0]!.address;
    const verbTown = runSettlementsVerb({ action: 'town', address: siteAddr }, worldCiv);
    expect(verbTown.ok).toBe(true);
    const verbWhy = runSettlementsVerb({ action: 'why', address: siteAddr }, worldCiv);
    expect(verbWhy.ok).toBe(true);
    expect(verbWhy.why.length).toBeGreaterThan(0);
  });

  it('supports other societies on non-Earth worlds and produces ruins after collapse', () => {
    const hotWorld = sampleCauses(6060, {
      temperatureK: 312,
      waterShare: 0.9,
      rainMYr: 2.2,
      oxygenFraction: 0.01,
    });
    const origin = 0n;
    const alienRecord = deriveWorldPeople(
      hotWorld,
      { peoplesRarity: 1, includeOtherSocieties: true },
      { forcePresent: true, originMoment: origin },
    )!;
    expect(alienRecord.origin).toBe('arrived');
    expect(validatePeopleRecord(alienRecord.baseRecord)).toEqual([]);

    let collapsedRecord = alienRecord;
    for (let s = 1; s < 2000; s++) {
      const cand = deriveWorldPeople(
        sampleCauses(s * 131),
        { peoplesRarity: 1 },
        { forcePresent: true, originMoment: origin },
      )!;
      if (cand.fall.years < 1e5) {
        collapsedRecord = cand;
        break;
      }
    }
    const afterCollapse = evaluateCivilisationAt(
      collapsedRecord,
      momentAtElapsedYears(origin, collapsedRecord.fall.years + 1200),
    );
    expect(afterCollapse.alive).toBe(false);
    expect(afterCollapse.stage).toBe('ruins');
    expect(afterCollapse.populationCount).toBe(0);
    const surface = plainGround();
    const grid = buildRegionGrid(surface, collapsedRecord.worldSeed, { size: 48, halfExtentM: 9600 });
    const reg = planRegionSettlements(grid, collapsedRecord, afterCollapse, `${collapsedRecord.bodyAddress}/region/0`, collapsedRecord.worldSeed);
    expect(reg.sites.length).toBe(0);
    expect(reg.ruins.length).toBeGreaterThan(0);
  });
});
