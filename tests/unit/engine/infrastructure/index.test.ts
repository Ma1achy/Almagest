import { describe, expect, it } from 'vitest';
import { positionAt, childFrame, universeFrame } from '../../../../src/core/camera/frames';
import { FlatScene } from '../../../../src/engine/debug-picture/scene';
import { newFields } from '../../../../src/engine/fields/stubs';
import { ask, choose, make } from '../../../../src/engine/level/choice';
import type { Eye, FrameReading, World } from '../../../../src/engine/level/world';
import { filmMoment, SECOND, YEAR_S } from '../../../../src/universe/time/clock';
import {
  ALL_PEOPLE_BASES,
  buildRegionGrid,
  buildTownAt,
  buildWorldCivilisation,
  deriveWorldPeople,
  evaluateCivilisationAt,
  momentAtElapsedYears,
  planRegionSettlements,
  type PeopleBaseRecord,
  type WorldCauses,
  type WorldPeopleRecord,
} from '../../../../src/makers/settlements';
import {
  allNetsInWorld,
  buildTownInfrastructure,
  buildWorldInfrastructure,
  choosePeopleNetSuite,
  INFRASTRUCTURE_DESIGN_BASES,
  NET_KIND_RECORDS,
  simulateCut,
  solveCoupledNets,
  solveNetFlow,
  traceTapToSource,
  unifiedScaleForKardashev,
  type HouseServiceReading,
  type Net,
  type NetLink,
  type NetNode,
  type SolvedNet,
  type StarSectorFace,
} from '../../../../src/makers/infrastructure';
import {
  buildInfrastructureWorldMaps,
  colourForNetLink,
  colourForNetNode,
  makeInfrastructureDamHeightChange,
  makeInfrastructureLevels,
  runInfrastructureVerb,
  sayInfrastructureFault,
} from '../../../../src/engine/infrastructure';
import { infrastructureFields } from '../../../../src/search/field/world/infrastructure';
import { EARTH_GIVES } from '../../makers/settlements/civilisation-worlds';
import { plainGround, wayFinderOn } from '../../makers/settlements/settlement-ground';
import { sunlikeSystem } from '../../makers/space-works/home';
import { evaluateSystemSpaceWorks } from '../../../../src/makers/space-works';
import { places } from '../../../../src/universe/systems/orbits/orbit';

const ground = plainGround();
const LAND = { surfaceFactory: () => ground, waysFactory: () => wayFinderOn(ground) };

function sampleCauses(worldSeed = 4242, overrides: Partial<WorldCauses> = {}): WorldCauses {
  return {
    universeSeed: 101,
    bodyAddress: `u:101/g:0/s:7/b:${worldSeed}`,
    worldSeed,
    radiusM: 6.371e6,
    gravityMs2: 9.81,
    temperatureK: 287,
    pressurePa: 101325,
    waterShare: 0.65,
    rainMYr: 1.05,
    oxygenFraction: 0.21,
    starLuminosityW: 3.828e26,
    orbitRadiusM: 1.496e11,
    systemAgeGyr: 4.6,
    oreRichness: 0.6,
    woodShare: 0.55,
    arableShare: 0.32,
    gives: EARTH_GIVES,
    ...overrides,
  };
}

type Step = keyof WorldPeopleRecord['plan']['steps'];
function yearOf(record: WorldPeopleRecord, step: Step): number {
  const years = record.plan.steps[step].firstReachedYears;
  if (years === null) throw new Error(`these people never reach ${step}`);
  return Math.round(years);
}

function peopleOf(causes: WorldCauses): WorldPeopleRecord {
  const record = deriveWorldPeople(causes, { peoplesRarity: 1 }, { forcePresent: true, originMoment: 0n })!;
  return { ...record, shocks: [], fall: { years: 1e6, cause: 'test' } };
}

function townOf(record: WorldPeopleRecord, years: number, grid = buildRegionGrid(ground, 5150, { size: 64, halfExtentM: 9600 }), peopledYears = years) {
  const snap = evaluateCivilisationAt(record, momentAtElapsedYears(0n, years));
  const then = evaluateCivilisationAt(record, momentAtElapsedYears(0n, peopledYears));
  const site = planRegionSettlements(grid, record, then, `${record.bodyAddress}/region/0`, 5150, { maxSites: 8 }).sites[0]!;
  return buildTownInfrastructure(buildTownAt(site, grid, record, snap), site, grid, record.causes, record, snap, [1, 0, 0]);
}

const { system, home } = sunlikeSystem(309);
function spaceFor(record: WorldPeopleRecord, moment: bigint) {
  const works = evaluateSystemSpaceWorks(system, 'u:101/g:0/s:7', moment, [{ body: home, record }], false);
  return { works, homeBodyId: home.id, homeAtM: places(system, moment).get(home.id)! };
}

function makeTestEye(
  bodyFrame: ReturnType<typeof childFrame>,
  eyeOffsetM: readonly [number, number, number],
  time: bigint,
): Eye {
  return {
    address: bodyFrame.id,
    time,
    camera: {
      position: [0, 0, 0],
      direction: [0, 0, -1],
      up: [0, 1, 0],
      fovRad: Math.PI / 3,
      width: 1280,
      height: 720,
    } as unknown as Eye['camera'],
    frames: { universe: bodyFrame.parent!, current: bodyFrame } as unknown as Eye['frames'],
    at: positionAt(bodyFrame, eyeOffsetM),
    sceneOffset: [0, 0, 0],
    focalPx: 900,
  };
}

function emptyReading(eye: Eye): FrameReading {
  return {
    eye,
    asked: 0,
    choices: [],
    chosen: {},
    late: [],
    coming: 0,
    faults: [],
    over: 0,
    bytes: 0,
    hostBytes: 0,
    drawn: false,
    allocatedRowBytes: 0,
    ms: { clock: 0, eye: 0, ask: 0, choose: 0, make: 0, place: 0, draw: 0, count: 0 },
  };
}

function checkNetConservation(solved: SolvedNet): { readonly ok: boolean; readonly delta: number } {
  const totalIn = solved.totalSourceIn + solved.totalStoreDischarged;
  const totalOutPlusLosses = solved.totalUserDelivered + solved.totalStoreCharged + solved.totalLosses;
  const delta = Math.abs(totalIn - totalOutPlusLosses);
  // source: a double keeps 16 figures, so sums of gigawatts are only exact to their size times 1e-12
  return { ok: delta <= Math.max(1e-7, totalIn * 1e-12), delta };
}

function checkHouseCompliance(houses: readonly HouseServiceReading[]): boolean {
  for (const h of houses) {
    for (const req of h.requiredNets) {
      const served = h.servedNets.includes(req);
      const explained = h.missingNets.some(m => m.kind === req && m.reason.trim().length > 0);
      if (!served && !explained) return false;
    }
  }
  return true;
}

function makeSimpleNode(
  id: string,
  netKind: Net['kind'],
  role: NetNode['role'],
  subkind: string,
  elevationM: number,
  headM: number,
  capacity: number,
  demandBase: number,
  atPt: readonly [number, number] = [0, 0],
  extra: Partial<NetNode> = {},
): NetNode {
  return {
    id,
    netKind,
    scale: 'town',
    role,
    subkind,
    designBaseId: INFRASTRUCTURE_DESIGN_BASES[0]!.id,
    at: atPt,
    elevationM,
    headM,
    capacity,
    demandBase,
    storeCapacity: role === 'store' ? capacity * 3 : 0,
    storeLevel: role === 'store' ? capacity * 2 : 0,
    treatmentShare: 0,
    priority: 2,
    keeper: 'civic',
    builtYear: 0,
    bestYears: [0, 120],
    ruinedYear: null,
    reusedYear: null,
    condition: 1,
    state: 'working',
    stillTurning: false,
    why: 'test node',
    ...extra,
  };
}

function makeSimpleLink(
  id: string,
  netKind: Net['kind'],
  subkind: string,
  fromNodeId: string,
  toNodeId: string,
  lengthM: number,
  bearsNow: number,
  lossPerKm: number,
  bidirectional = false,
  points: readonly (readonly [number, number])[] = [[0, 0], [lengthM, 0]],
  elevationsM: readonly number[] = [0, 0],
): NetLink {
  return {
    id,
    netKind,
    scale: 'town',
    subkind,
    fromNodeId,
    toNodeId,
    bidirectional,
    points,
    elevationsM,
    lengthM,
    widthM: 1,
    bearsNew: bearsNow,
    bearsNow,
    lossPerKm,
    keeper: 'civic',
    builtYear: 0,
    bestYears: [0, 120],
    ruinedYear: null,
    reusedYear: null,
    condition: 1,
    state: 'working',
    mendAtMoment: null,
    redundantCorridor: false,
    follows: 'street',
    why: 'test link',
  };
}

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
    for (const yr of [20, record.plan.citiesYears! + 100, yearOf(record, 'steam') + 50, lit]) {
      const snap = evaluateCivilisationAt(record, momentAtElapsedYears(origin, yr));
      const reg = planRegionSettlements(grid, record, snap, `${causes.bodyAddress}/region/0`, 6174, { maxSites: 6 });
      const site = reg.sites[0]!;
      const town = buildTownAt(site, grid, record, snap);
      const townInfra = buildTownInfrastructure(town, site, grid, causes, record, snap, [1, 0, 0]);

      expect(townInfra.houses.length).toBe(town.plots.length);
      expect(checkHouseCompliance(townInfra.houses)).toBe(true);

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

      const cutWaterSpur = `${town.plots[1]!.id}/spur/water`;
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
      const affectedHouse = cutTownInfra.houses.find(h => h.plotId === town.plots[1]!.id)!;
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

  it('makes two towns of one people alike in kind and towns of unlike peoples unlike', () => {
    const origin = 0n;
    const grid = buildRegionGrid(ground, 3030, { size: 64, halfExtentM: 9600 });

    const makeRecordWithBase = (base: PeopleBaseRecord, causes: WorldCauses): WorldPeopleRecord => {
      const template = deriveWorldPeople(causes, { peoplesRarity: 1, includeOtherSocieties: true }, { forcePresent: true, originMoment: origin })!;
      return { ...template, baseRecord: base, parentBases: [base.id, base.id], blendWeight: 0 };
    };

    const humanBase = ALL_PEOPLE_BASES.find(b => b.id === 'harbour-city-now')!;
    const seaBase = ALL_PEOPLE_BASES.find(b => b.id === 'weft')!;
    const darkSoundBase = ALL_PEOPLE_BASES.find(b => b.id === 'toll')!;
    const daylightBase = ALL_PEOPLE_BASES.find(b => b.id === 'umbrel')!;

    const humanCauses = sampleCauses(3030);
    const humanRecord = makeRecordWithBase(humanBase, humanCauses);
    const humanSnap = evaluateCivilisationAt(humanRecord, momentAtElapsedYears(origin, 2350));
    const humanReg = planRegionSettlements(grid, humanRecord, humanSnap, 'r-human', 3030, { maxSites: 6 });

    const humanTownA = buildTownInfrastructure(
      buildTownAt(humanReg.sites[0]!, grid, humanRecord, humanSnap),
      humanReg.sites[0]!,
      grid,
      humanCauses,
      humanRecord,
      humanSnap,
      [1, 0, 0],
    );
    const humanTownB = buildTownInfrastructure(
      buildTownAt(humanReg.sites[1]!, grid, humanRecord, humanSnap),
      humanReg.sites[1]!,
      grid,
      humanCauses,
      humanRecord,
      humanSnap,
      [1, 0, 0],
    );

    expect(humanTownA.choice.activeKinds).toEqual(humanTownB.choice.activeKinds);
    expect(humanTownA.choice.usesLamps).toBe(true);
    expect(humanTownB.choice.usesLamps).toBe(true);
    expect(humanTownA.nightLightPowerW).toBeGreaterThan(0);

    const seaCauses = sampleCauses(3031, { waterShare: 0.92 });
    const seaRecord = makeRecordWithBase(seaBase, seaCauses);
    const seaSnap = evaluateCivilisationAt(seaRecord, momentAtElapsedYears(origin, 1400));
    const seaTown = buildTownInfrastructure(
      buildTownAt(humanReg.sites[0]!, grid, seaRecord, seaSnap),
      humanReg.sites[0]!,
      grid,
      seaCauses,
      seaRecord,
      seaSnap,
      [1, 0, 0],
    );
    expect(seaTown.choice.pipesAir).toBe(true);
    expect(seaTown.choice.activeKinds).toContain('air');
    expect(seaTown.choice.canBurnFuel).toBe(false);
    expect(seaTown.smokeFluxKgS).toBe(0);
    expect(seaTown.choice.activeKinds).not.toEqual(humanTownA.choice.activeKinds);

    const darkCauses = sampleCauses(3032, { temperatureK: 460 });
    const darkRecord = makeRecordWithBase(darkBaseOrThrow(darkSoundBase), darkCauses);
    const darkSnap = evaluateCivilisationAt(darkRecord, momentAtElapsedYears(origin, 1600));
    const darkTown = buildTownInfrastructure(
      buildTownAt(humanReg.sites[0]!, grid, darkRecord, darkSnap),
      humanReg.sites[0]!,
      grid,
      darkCauses,
      darkRecord,
      darkSnap,
      [1, 0, 0],
    );
    expect(darkTown.choice.usesLamps).toBe(false);
    expect(darkTown.nightLightPowerW).toBe(0);
    expect(darkTown.choice.pipesSound).toBe(true);
    expect(darkTown.choice.activeKinds).toContain('sound');
    expect(darkTown.choice.activeKinds).not.toEqual(seaTown.choice.activeKinds);

    const sunCauses = sampleCauses(3033, { temperatureK: 282 });
    const sunRecord = makeRecordWithBase(daylightBase, sunCauses);
    const sunSnap = evaluateCivilisationAt(sunRecord, momentAtElapsedYears(origin, 1400));
    const sunChoice = choosePeopleNetSuite(sunRecord, sunCauses, sunSnap);
    expect(sunChoice.pipesDaylight).toBe(true);
    expect(sunChoice.activeKinds).toContain('light');
  });

  it('grows the same net across 0, 100, and 1,000 years as one story and leaves ruins and dead turning relays', () => {
    const causes = sampleCauses(5150);
    const origin = 0n;
    const whole = peopleOf(causes);
    const fallen = yearOf(whole, 'orbit') + 500;
    const record: WorldPeopleRecord = { ...whole, fall: { years: fallen, cause: 'test' } };
    const grid = buildRegionGrid(ground, 5150, { size: 64, halfExtentM: 9600 });

    const t0 = townOf(record, 0, grid);
    const t100 = townOf(record, record.plan.citiesYears! + 100, grid);
    const t1000 = townOf(record, yearOf(record, 'steam') + 100, grid);

    const w0 = t0.nets.find(n => n.kind === 'water')!;
    const w100 = t100.nets.find(n => n.kind === 'water')!;
    const w1000 = t1000.nets.find(n => n.kind === 'water')!;

    for (const foundingNode of w0.nodes.filter(n => n.role === 'source')) {
      const in100 = w100.nodes.find(n => n.id === foundingNode.id)!;
      const in1000 = w1000.nodes.find(n => n.id === foundingNode.id)!;
      expect(in100.at).toEqual(foundingNode.at);
      expect(in1000.at).toEqual(foundingNode.at);
      expect(in1000.builtYear).toBe(0);
    }

    const ditchId = `${t0.townAddress}/net/water/link/ditch-0`;
    expect(w0.links.some(l => l.id === ditchId)).toBe(true);
    expect(w100.links.some(l => l.id === ditchId)).toBe(true);
    expect(w1000.links.some(l => l.id === ditchId)).toBe(true);

    const aqueductId = `${t0.townAddress}/net/water/link/aqueduct`;
    expect(w0.links.some(l => l.id === aqueductId)).toBe(false);
    expect(w100.links.some(l => l.id === aqueductId)).toBe(true);
    expect(w1000.links.some(l => l.id === aqueductId)).toBe(true);

    const towerId = `${t0.townAddress}/net/water/store/water-tower`;
    expect(w100.nodes.some(n => n.id === towerId)).toBe(false);
    expect(w1000.nodes.some(n => n.id === towerId)).toBe(true);
    expect(w1000.links.some(l => l.subkind === 'ring-main' && l.redundantCorridor)).toBe(true);

    const ruinMoment = momentAtElapsedYears(origin, fallen + 1400);
    const ruinWorldCiv = buildWorldCivilisation(
      causes,
      { peoplesRarity: 1, referenceOriginMoment: origin },
      ruinMoment,
      { forcePresent: true, originMoment: origin },
      { ...LAND, regionCount: 2, gridSize: 48 },
    )!;
    const ruinWorldAdjusted = {
      ...ruinWorldCiv,
      record,
      snapshot: evaluateCivilisationAt(record, ruinMoment),
    };
    const ruinInfra = buildWorldInfrastructure(ruinWorldAdjusted, 1, { space: spaceFor(record, ruinMoment) });
    expect(ruinInfra.ok).toBe(true);
    if (ruinInfra.ok) {
      expect(ruinInfra.value.system.deadRelaysStillTurning).toBeGreaterThan(0);
      const sysMsg = ruinInfra.value.system.nets.find(n => n.kind === 'messages')!;
      const deadRelays = sysMsg.nodes.filter(n => n.subkind === 'relay' && n.state === 'ruined' && n.stillTurning);
      expect(deadRelays.length).toBeGreaterThan(0);

      const siteForRuinTown = planRegionSettlements(
        grid,
        record,
        evaluateCivilisationAt(record, momentAtElapsedYears(origin, fallen - 100)),
        `${causes.bodyAddress}/region/0`,
        5150,
      ).sites[0]!;
      const collapsedSnap = evaluateCivilisationAt(record, ruinMoment);
      const collapsedTown = buildTownAt(siteForRuinTown, grid, record, collapsedSnap);
      const collapsedTownInfra = buildTownInfrastructure(
        collapsedTown,
        siteForRuinTown,
        grid,
        causes,
        record,
        collapsedSnap,
        [1, 0, 0],
      );
      const dryAqueduct = collapsedTownInfra.nets
        .find(n => n.kind === 'water')!
        .links.find(l => l.subkind === 'aqueduct')!;
      expect(dryAqueduct.state).toBe('ruined');
      expect(collapsedTownInfra.solvedByKind.water!.linkFlows[dryAqueduct.id]!.flowIn).toBe(0);
    }
  });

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
      levels: infraLevels.levels as unknown as World['levels'],
    };

    const farEye = makeTestEye(bodyFrame, [0, 0, causes.radiusM * 240], targetMoment);
    const farReading = emptyReading(farEye);
    const farScene = new FlatScene();
    const farChosen = choose(worldTree, farReading, ask(worldTree, farReading, { address: 'root' }, worldTree.roots), {
      errorPx: 4,
      budget: 500,
    });
    make(worldTree, farReading, farChosen, farScene);
    expect(farReading.chosen['infrastructure-system']).toBe(1);
    expect(farScene.lines.count + farScene.marks.count).toBeGreaterThan(0);

    const firstReg = jumped.regions[0]!;
    const r = causes.radiusM + 45;
    const nearEye = makeTestEye(
      bodyFrame,
      [firstReg.centreDir[0] * r, firstReg.centreDir[1] * r, firstReg.centreDir[2] * r],
      targetMoment,
    );
    const nearReading = emptyReading(nearEye);
    const nearScene = new FlatScene();
    infraLevels.resetCost();
    const nearChosen = choose(worldTree, nearReading, ask(worldTree, nearReading, { address: 'root' }, worldTree.roots), {
      errorPx: 4,
      budget: 1400,
    });
    make(worldTree, nearReading, nearChosen, nearScene);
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

describe('one chain from a people to what stands', () => {
  const causes = sampleCauses(5150);
  const whole = peopleOf(causes);
  const late = yearOf(whole, 'orbit') + 60;
  const works = (town: ReturnType<typeof townOf>) => town.nets.flatMap(n => [...n.nodes, ...n.links]);
  const has = (town: ReturnType<typeof townOf>, subkind: string) => works(town).some(w => w.subkind === subkind);

  it('dates every work by the year the people reached what it needs', () => {
    const town = townOf(whole, late);
    const founded = town.site.foundedYear;
    const needs: Readonly<Record<string, number>> = {
      aqueduct: whole.plan.citiesYears!,
      dam: whole.plan.citiesYears!,
      'power-station': yearOf(whole, 'steam'),
      'water-tower': yearOf(whole, 'steam'),
      wire: yearOf(whole, 'electric'),
      substation: yearOf(whole, 'electric'),
    };
    for (const [subkind, since] of Object.entries(needs)) {
      const built = works(town).filter(w => w.subkind === subkind && !w.id.includes('pump'));
      expect(built.length, subkind).toBeGreaterThan(0);
      for (const work of built) expect(work.builtYear + founded, work.id).toBeGreaterThanOrEqual(Math.floor(since));
    }
    const before = townOf(whole, yearOf(whole, 'steam') - 20);
    expect(has(before, 'water-tower')).toBe(false);
    expect(has(before, 'wire')).toBe(false);
  });

  it('follows what the world gives: without ore nothing of metal stands at the same date', () => {
    const poor = peopleOf({ ...causes, oreRichness: 0 });
    expect(poor.plan.steps.electric.possible).toBe(false);
    const town = townOf(poor, late);
    for (const subkind of ['power-station', 'wire', 'substation', 'radio-mast', 'water-tower']) expect(has(town, subkind), subkind).toBe(false);
  });

  it('keeps nothing that a people who had ended would have reached later', () => {
    const early: WorldPeopleRecord = { ...whole, fall: { years: yearOf(whole, 'steam') - 100, cause: 'test' } };
    const town = townOf(early, late, undefined, early.fall.years - 50);
    for (const subkind of ['power-station', 'wire', 'water-tower']) expect(has(town, subkind), subkind).toBe(false);
    expect(has(town, 'aqueduct')).toBe(true);
  });

  it('burns no fuel for power where the coal is spent or never was', () => {
    const noCoal = peopleOf({ ...causes, woodShare: 0.55, gives: { ...EARTH_GIVES, fossilFuelJ: 0 } });
    const spent = peopleOf({ ...causes, gives: { ...EARTH_GIVES, fossilFuelJ: 1e18 } });
    for (const record of [noCoal, spent]) {
      const town = townOf(record, yearOf(record, 'electric') + 900);
      const burns = record === noCoal;
      expect(town.nets.find(n => n.kind === 'power')!.nodes.some(n => n.subkind === 'power-station')).toBe(burns);
    }
  });

  it('reads the level and never writes it', () => {
    const record = peopleOf(causes);
    const snap = evaluateCivilisationAt(record, momentAtElapsedYears(0n, late));
    const kept = JSON.stringify([record.plan, record.fall, snap.craft, snap.kardashev, snap.reachedMilestones], (_, v) => typeof v === 'bigint' ? String(v) : v);
    townOf(record, late);
    expect(JSON.stringify([record.plan, record.fall, snap.craft, snap.kardashev, snap.reachedMilestones], (_, v) => typeof v === 'bigint' ? String(v) : v)).toBe(kept);
  });

  it('nets the works that space-works made, and makes none of its own', () => {
    const at = (years: number, given: boolean) => {
      const moment = momentAtElapsedYears(0n, years);
      const civ = buildWorldCivilisation(causes, { peoplesRarity: 1 }, moment, { forcePresent: true, originMoment: 0n }, { ...LAND, regionCount: 1, gridSize: 32 })!;
      const space = spaceFor(civ.record, moment);
      const built = buildWorldInfrastructure(civ, 1, given ? { space } : {});
      if (!built.ok) throw new Error('expected infrastructure');
      return { record: civ.record, works: space.works, system: built.value.system };
    };
    const { record } = at(0, false);
    const years = yearOf(record, 'system') + 600;
    expect(at(years, false).system.nets).toEqual([]);
    expect(at(years, false).system.why).toContain('not in yet');
    expect(at(yearOf(record, 'orbit') - 10, true).system.nets).toEqual([]);

    const { works, system: inSpace } = at(years, true);
    const standing = new Set([...works.stations.map(s => s.record.id), ...works.groundSlots.map(s => s.id), ...works.greatWorks.map(g => g.record.id)]);
    const nodes = inSpace.nets.flatMap(n => n.nodes);
    expect(nodes.length).toBeGreaterThan(5);
    for (const node of nodes) expect(standing.has(node.id.slice(node.id.lastIndexOf('/') + 1)), node.id).toBe(true);

    const gathered = works.swarmShells.reduce((sum, shell) => sum + shell.activePowerW, 0);
    expect(gathered).toBeGreaterThan(0);
    const swarm = inSpace.nets.find(n => n.kind === 'power')!.nodes.find(n => n.id.endsWith('stellar-swarm'))!;
    expect(swarm.capacity).toBeCloseTo(gathered / 1000, -3);
  });
});

function darkBaseOrThrow(base: PeopleBaseRecord | undefined): PeopleBaseRecord {
  if (!base) throw new Error('expected toll people base');
  return base;
}
