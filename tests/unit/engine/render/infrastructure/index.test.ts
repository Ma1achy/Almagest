import { it, expect, describe } from 'vitest';
import { buildWorldInfrastructure, solveNetFlow, type Net, NET_KIND_RECORDS, type StarSectorFace, type SolvedNet } from '../../../../../src/makers/built/infrastructure';
import { sayInfrastructureFault, buildInfrastructureWorldMaps, runInfrastructureVerb } from '../../../../../src/engine/render/infrastructure';
import { makeSimpleNode, makeSimpleLink, checkNetConservation } from '../../simulate/infrastructure/flow';
import { sampleCauses, yearOf, peopleOf, LAND, spaceFor } from '../../simulate/infrastructure/town';
import { momentAtElapsedYears, buildWorldCivilisation } from '../../../../../src/makers/built/settlements';
import { SECOND } from '../../../../../src/universe/time/clock';

describe('civilisation infrastructure', () => {
  it('is off at first with peoples (rarity 0) and handles every fault kind explicitly', () => {
    const offBuilt = buildWorldInfrastructure(null, 0);
    expect(offBuilt.ok).toBe(false);
    if (!offBuilt.ok) {
      expect(offBuilt.error.kind).toBe('peoples-off');
      expect(sayInfrastructureFault(offBuilt.error)).toContain('off');
    }
    expect(buildInfrastructureWorldMaps(null)).toEqual([]);

    const absentBuilt = buildWorldInfrastructure(null, 0.5);
    expect(absentBuilt.ok).toBe(false);
    if (!absentBuilt.ok) {
      expect(absentBuilt.error.kind).toBe('absent-on-world');
      expect(sayInfrastructureFault(absentBuilt.error)).toContain('absent');
    }

    const verbOff = runInfrastructureVerb({ action: 'summary' }, null, 0);
    expect(verbOff.ok).toBe(false);
    if (!verbOff.ok) expect(verbOff.error.kind).toBe('peoples-off');

    expect(sayInfrastructureFault({ kind: 'unknown-address', address: 'x' })).toContain('x');
    expect(sayInfrastructureFault({ kind: 'unknown-net-kind', netKind: 'mana' })).toContain('mana');
    expect(sayInfrastructureFault({ kind: 'unknown-node', nodeId: 'n1', netId: 'w' })).toContain('n1');
    expect(sayInfrastructureFault({ kind: 'unknown-link', linkId: 'l1', netId: 'w' })).toContain('l1');
    expect(sayInfrastructureFault({ kind: 'invalid-action', action: 'fly' })).toContain('fly');
  });

  it('enforces gravity and hydraulic pumping law: water runs down or is pumped with power that is there', () => {
    const moment = 0n;
    const highSpring = makeSimpleNode('spring-high', 'water', 'source', 'spring', 80, 0, 50, 0);
    const lowHouse = makeSimpleNode('house-low', 'water', 'user', 'well', 20, 0, 0, 12);
    const downhillDitch = makeSimpleLink('ditch-down', 'water', 'ditch', 'spring-high', 'house-low', 600, 40, 0.05, false);

    const downhillSolved = solveNetFlow(
      { id: 'w-down', kind: 'water', unit: 'L/s', scale: 'town', scopeAddress: 't', moment, ageYears: 10, nodes: [highSpring, lowHouse], links: [downhillDitch], reasons: [] },
      { gravityMs2: 9.81, centreDir: [1, 0, 0], scopePowerPoolW: 0 },
    );
    expect(downhillSolved.totalUserDelivered).toBeCloseTo(downhillSolved.totalDemand, 6);
    expect(downhillSolved.totalShortfall).toBe(0);
    expect(downhillSolved.totalPumpPowerUsedW).toBe(0);
    expect(checkNetConservation(downhillSolved).ok).toBe(true);

    const lowWell = makeSimpleNode('well-low', 'water', 'source', 'well', 15, 0, 50, 0, [0, 0], { coupledPowerNodeId: 'pwr-pump-user' });
    const hillHouse = makeSimpleNode('house-hill', 'water', 'user', 'well', 55, 0, 0, 10);
    const uphillDitch = makeSimpleLink('ditch-up', 'water', 'ditch', 'well-low', 'house-hill', 400, 40, 0.02, false);

    const openUphillSolved = solveNetFlow(
      { id: 'w-open-up', kind: 'water', unit: 'L/s', scale: 'town', scopeAddress: 't', moment, ageYears: 10, nodes: [lowWell, hillHouse], links: [uphillDitch], reasons: [] },
      { gravityMs2: 9.81, centreDir: [1, 0, 0], scopePowerPoolW: 1e6 },
    );
    expect(openUphillSolved.totalUserDelivered).toBe(0);

    const uphillPipe = makeSimpleLink('pipe-up', 'water', 'pipe', 'well-low', 'house-hill', 400, 40, 0, false);
    const uphillNet: Net = {
      id: 'w-pipe-up',
      kind: 'water',
      unit: 'L/s',
      scale: 'town',
      scopeAddress: 't',
      moment,
      ageYears: 50,
      nodes: [lowWell, hillHouse],
      links: [uphillPipe],
      reasons: [],
    };

    const unpoweredSolved = solveNetFlow(uphillNet, {
      gravityMs2: 9.81,
      centreDir: [1, 0, 0],
      scopePowerPoolW: 0,
    });
    expect(unpoweredSolved.totalUserDelivered).toBe(0);
    expect(unpoweredSolved.failedNodeIds).toContain('house-hill');

    // source: P = rho * g * (Q * 1e-3) * dH / eta = 1000 * 9.81 * (5 * 1e-3) * 40 / 0.68 = 2885.294 W for 5 L/s.
    const wattsForFiveLps = (1000 * 9.81 * 0.005 * 40) / NET_KIND_RECORDS.water.pumpEfficiency;
    const halfPoweredSolved = solveNetFlow(uphillNet, {
      gravityMs2: 9.81,
      centreDir: [1, 0, 0],
      availablePowerByNodeW: { 'well-low': wattsForFiveLps },
    });
    expect(halfPoweredSolved.totalUserDelivered).toBeCloseTo(5.0, 4);
    expect(halfPoweredSolved.totalPumpPowerUsedW).toBeCloseTo(wattsForFiveLps, 3);

    const fullPoweredSolved = solveNetFlow(uphillNet, {
      gravityMs2: 9.81,
      centreDir: [1, 0, 0],
      availablePowerByNodeW: { 'well-low': wattsForFiveLps * 4 },
    });
    expect(fullPoweredSolved.totalUserDelivered).toBeCloseTo(fullPoweredSolved.totalDemand, 4);
    expect(fullPoweredSolved.totalPumpPowerUsedW).toBeGreaterThan(wattsForFiveLps);
  });

  it('conserves what goes in minus told losses across all nets, scales, diurnal hours, and planted faults', () => {
    const causes = sampleCauses(1729, { temperatureK: 277 });
    const origin = 0n;
    const inSpace = yearOf(peopleOf(causes), 'system') + 200;
    const momentEvening = momentAtElapsedYears(origin, inSpace) + BigInt(Math.round(19.5 * 3600)) * SECOND;
    const worldCiv = buildWorldCivilisation(
      causes,
      { peoplesRarity: 1, referenceOriginMoment: origin },
      momentEvening,
      { forcePresent: true, originMoment: origin },
      {
        ...LAND,
        regionCount: 2,
        gridSize: 48,
      },
    )!;

    const starSector: StarSectorFace = {
      sectorAddress: 'u:101/g:0/sector:0',
      stars: [
        { starAddress: 'u:101/g:0/s:7', positionPc: [0, 0, 0], luminosityW: 3.828e26, populationCount: 8e9, hasSwarm: true, swarmShare: 0.12, settledYear: 0, alive: true },
        { starAddress: 'u:101/g:0/s:8', positionPc: [1.4, 0.5, 0], luminosityW: 1.9e26, populationCount: 5e7, hasSwarm: false, swarmShare: 0, settledYear: inSpace - 50, alive: true },
      ],
    };

    const built = buildWorldInfrastructure(worldCiv, 1, {
      space: spaceFor(worldCiv.record, momentEvening),
      starSector,
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const infra = built.value;

    let checkedNets = 0;
    let positiveLossNets = 0;
    for (const reg of infra.regions) {
      for (const solved of Object.values(reg.solvedByKind)) {
        if (!solved) continue;
        expect(checkNetConservation(solved).ok).toBe(true);
        if (solved.totalLosses > 0) positiveLossNets++;
        checkedNets++;
      }
      for (const town of reg.towns) {
        for (const solved of Object.values(town.solvedByKind)) {
          if (!solved) continue;
          expect(checkNetConservation(solved).ok).toBe(true);
          if (solved.totalLosses > 0) positiveLossNets++;
          checkedNets++;
        }
      }
    }
    for (const solved of Object.values(infra.worldSolvedByKind)) {
      if (!solved) continue;
      expect(checkNetConservation(solved).ok).toBe(true);
      checkedNets++;
    }
    for (const solved of Object.values(infra.system.solvedByKind)) {
      if (!solved) continue;
      expect(checkNetConservation(solved), solved.net.id).toEqual({ ok: true, delta: expect.any(Number) });
      checkedNets++;
    }
    for (const solved of Object.values(infra.stars!.solvedByKind)) {
      if (!solved) continue;
      expect(checkNetConservation(solved).ok).toBe(true);
      checkedNets++;
    }
    expect(checkedNets).toBeGreaterThan(20);
    expect(positiveLossNets).toBeGreaterThan(5);

    const sampleSolved = infra.regions[0]!.towns[0]!.solvedByKind.water!;
    const plantedLeak: SolvedNet = { ...sampleSolved, totalUserDelivered: sampleSolved.totalUserDelivered + 1.5 };
    expect(checkNetConservation(plantedLeak).ok).toBe(false);
  });
});
