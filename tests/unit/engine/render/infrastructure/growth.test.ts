import { it, expect, describe } from 'vitest';
import { sampleCauses, yearOf, peopleOf, LAND, spaceFor } from '../../simulate/infrastructure/town';
import { momentAtElapsedYears, buildWorldCivilisation } from '../../../../../src/makers/built/settlements';
import {
  type StarSectorFace,
  buildWorldInfrastructure,
  unifiedScaleForKardashev,
  traceTapToSource,
  simulateCut,
  allNetsInWorld,
} from '../../../../../src/makers/built/infrastructure';
import { filmMoment, YEAR_S } from '../../../../../src/universe/time/clock';
import { universeFrame, childFrame } from '../../../../../src/core/physics/frames/coordinates';
import {
  colourForNetLink,
  colourForNetNode,
  makeInfrastructureLevels,
  buildInfrastructureWorldMaps,
  makeInfrastructureDamHeightChange,
  runInfrastructureVerb,
} from '../../../../../src/engine/render/infrastructure';
import type { World } from '../../../../../src/engine/render/level/world';
import { makeTestEye, sampleLevels } from '../level/sample';
import { newFields } from '../../../../../src/engine/run/fields/stubs';
import { infrastructureFields } from '../../../../../src/search/field/world/infrastructure';

describe('civilisation infrastructure', () => {

  it('is closed-form across jump vs stepped, query order, and 30 vs 240 fps, with matching level sums and LODs', () => {
    const causes = sampleCauses(8128);
    const origin = 0n;
    const reached = yearOf(peopleOf(causes), 'system') + 300;
    const targetMoment = momentAtElapsedYears(origin, reached);
    const starSector: StarSectorFace = {
      sectorAddress: 'u:101/g:0/sector:core',
      stars: [
        { starAddress: 'u:101/g:0/s:7', positionPc: [0, 0, 0], luminosityW: 3.828e26, populationCount: 1e10, hasSwarm: true, swarmShare: 0.15, settledYear: 0, alive: true },
        { starAddress: 'u:101/g:0/s:12', positionPc: [2.2, -0.8, 0.3], luminosityW: 2.1e26, populationCount: 4e8, hasSwarm: false, swarmShare: 0, settledYear: reached - 100, alive: true },
      ],
    };

    const buildAt = (m: bigint) => {
      const civ = buildWorldCivilisation(
        causes,
        { peoplesRarity: 1, referenceOriginMoment: origin },
        m,
        { forcePresent: true, originMoment: origin },
        { ...LAND, regionCount: 2, gridSize: 32 },
      )!;
      const res = buildWorldInfrastructure(civ, 1, { space: spaceFor(civ.record, m), starSector });
      if (!res.ok) throw new Error('expected infrastructure');
      return res.value;
    };

    const jumped = buildAt(targetMoment);
    for (const yr of [0, 400, reached / 2, reached - 100]) buildAt(momentAtElapsedYears(origin, yr));
    const stepped = buildAt(targetMoment);

    expect(stepped.environment).toEqual(jumped.environment);
    expect(stepped.totalTownDeliveredByKind).toEqual(jumped.totalTownDeliveredByKind);

    const t30 = filmMoment(targetMoment, 30, 1 / 30, 1);
    const t240 = filmMoment(targetMoment, 240, 1 / 240, 1);
    expect(t30).toBe(t240);
    expect(buildAt(t30).totalTownDeliveredByKind).toEqual(buildAt(t240).totalTownDeliveredByKind);

    for (const reg of jumped.regions) {
      for (const town of reg.towns) {
        const streetWaterDemandSum = town.streets.reduce((s, st) => s + (st.demandByKind.water ?? 0), 0);
        const houseWaterDemandSum = town.nets
          .find(n => n.kind === 'water')!
          .nodes.filter(n => n.childScopeAddress !== undefined)
          .reduce((s, n) => s + (town.solvedByKind.water!.nodeFlows[n.id]?.requestedDemand ?? 0), 0);
        expect(streetWaterDemandSum).toBeCloseTo(houseWaterDemandSum, 6);
      }
      const townPowerSum = reg.towns.reduce((s, t) => s + (t.solvedByKind.power?.totalUserDelivered ?? 0), 0);
      expect(reg.totalDeliveredByKind.power).toBeCloseTo(townPowerSum, 6);
    }
    const regionPowerSum = jumped.regions.reduce((s, r) => s + (r.totalDeliveredByKind.power ?? 0), 0);
    expect(jumped.totalTownDeliveredByKind.power).toBeCloseTo(regionPowerSum, 6);

    expect(unifiedScaleForKardashev(0.95, false)).toBe('world');
    expect(unifiedScaleForKardashev(2.05, false)).toBe('system');
    expect(unifiedScaleForKardashev(2.8, true)).toBe('stars');

    const starMsgSolved = jumped.stars!.solvedByKind.messages!;
    expect(starMsgSolved.maxLatencyS).toBeGreaterThan(YEAR_S * 5);
    const starPowerSolved = jumped.stars!.solvedByKind.power!;
    expect(starPowerSolved.totalUserDelivered).toBeGreaterThan(0);

    const rootFrame = universeFrame();
    const bodyFrame = childFrame(rootFrame, {
      id: causes.bodyAddress,
      kind: 'body',
      unitPc: 1 / 3.085677581e16,
      radius: causes.radiusM * 8,
    });

    const firstTown = jumped.regions[0]!.towns[0]!;
    const sampleTapId = `${firstTown.town.plots[1]!.id}/tap/water`;
    const traceRes = traceTapToSource(firstTown.solvedByKind, sampleTapId, 'water');
    expect(traceRes.ok).toBe(true);
    const cutRes = simulateCut(firstTown.nets, [firstTown.nets[0]!.links[0]!.id], {
      gravityMs2: causes.gravityMs2,
      centreDir: jumped.regions[0]!.centreDir,
    });
    expect(cutRes.ok).toBe(true);

    const sampleLink = firstTown.nets[0]!.links[0]!;
    const sampleNode = firstTown.nets[0]!.nodes[0]!;
    expect(colourForNetLink(sampleLink, undefined, { mode: 'flows' })).toBeGreaterThan(0);
    expect(colourForNetLink(sampleLink, undefined, { mode: 'years' })).toBeGreaterThan(0);
    if (traceRes.ok) expect(colourForNetNode(sampleNode, undefined, { mode: 'trace', trace: traceRes.value })).toBeGreaterThan(0);
    if (cutRes.ok) expect(colourForNetNode(sampleNode, undefined, { mode: 'cut', cut: cutRes.value })).toBeGreaterThan(0);

    const infraLevels = makeInfrastructureLevels([
      {
        bodyFrame,
        world: jumped,
        debug: { mode: 'flows' },
      },
    ]);
    const worldTree: World = {
      roots: infraLevels.roots,
      levels: infraLevels.levels,
    };

    const farEye = makeTestEye(bodyFrame, [0, 0, causes.radiusM * 240], targetMoment);
    const { reading: farReading, scene: farScene } = sampleLevels(worldTree, farEye, 500);
    expect(farReading.chosen['infrastructure-system']).toBe(1);
    expect(farScene.lines.count + farScene.marks.count).toBeGreaterThan(0);

    const firstReg = jumped.regions[0]!;
    const r = causes.radiusM + 45;
    const nearEye = makeTestEye(
      bodyFrame,
      [firstReg.centreDir[0] * r, firstReg.centreDir[1] * r, firstReg.centreDir[2] * r],
      targetMoment,
    );
    infraLevels.resetCost();
    const { reading: nearReading } = sampleLevels(worldTree, nearEye, 1400);
    expect(nearReading.faults).toEqual([]);
    expect((nearReading.chosen['infrastructure-street'] ?? 0) + (nearReading.chosen['infrastructure-town'] ?? 0)).toBeGreaterThan(0);
    const cost = infraLevels.costReport();
    expect(cost.totalItems).toBeGreaterThan(0);
    expect(cost.estimatedBytesPerItem).toBeGreaterThan(0);

    const maps = buildInfrastructureWorldMaps(jumped);
    expect(maps.length).toBe(5);
    for (const map of maps) {
      expect(map.group).toBe('People');
      expect(typeof map.read(firstReg.centreDir)).toBe('number');
    }

    const fields = newFields().change(makeInfrastructureDamHeightChange(jumped)).seal();
    expect(Number.isFinite(fields.at('land.height', { body: causes.bodyAddress, dir: firstReg.centreDir, radiusM: causes.radiusM }))).toBe(true);
    expect(infrastructureFields.length).toBe(7);

    for (const action of ['summary', 'net', 'trace', 'cut', 'years', 'slots', 'why'] as const) {
      const ans = runInfrastructureVerb({ action }, jumped, 1, cost);
      expect(ans.ok).toBe(true);
    }
    expect(allNetsInWorld(jumped).length).toBeGreaterThan(10);
  });
});
