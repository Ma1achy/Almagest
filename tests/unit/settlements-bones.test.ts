import { describe, expect, it } from 'vitest';
import { at, childFrame, universeFrame } from '../../src/core/frames';
import { FlatScene } from '../../src/engine/flat-scene';
import { ask, choose, make } from '../../src/engine/world-choice';
import type { Eye, FrameReading, World } from '../../src/engine/world-level';
import { newFields } from '../../src/engine/fields/stubs';
import { filmMoment } from '../../src/universe/clock';
import {
  ALL_PEOPLE_BASES,
  ARCHITECTURE_WAYS,
  buildOrbitalNets,
  buildRegionGrid,
  buildRegionRoutes,
  buildTownAt,
  buildTownByAddress,
  buildWorldCivilisation,
  deriveWorldPeople,
  evaluateCivilisationAt,
  momentAtElapsedYears,
  planRegionSettlements,
  polygonAreaM2,
  routeKeepsToItsGround,
  selectArchitectureWay,
  validatePeopleRecord,
  waterChannelRunsDownhill,
  type WorldCauses,
} from '../../src/makers/settlements';
import {
  buildPeopleWorldMaps,
  makeSettlementHeightChange,
  makeSettlementLevels,
  runSettlementsVerb,
  surfaceOfWorld,
} from '../../src/engine/settlements';
import { groundOfCell } from '../../src/engine/fields/near';
import { failed, succeeded } from '../../src/core/result';
import { blend } from '../../src/makers/records/blend';
import { designs } from '../../src/makers/records/designs';
import { draw as drawRecord } from '../../src/makers/records/draw';
import { vary } from '../../src/makers/records/vary';
import { EARTH_GIVES } from './civilisation-worlds';
import { WORLDS } from '../../src/kinds/planet/living/record';
import { plainGround, wayFinderOn } from './settlement-ground';

const ground = plainGround(), LAND = { surfaceFactory: () => ground, waysFactory: () => wayFinderOn(ground) };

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
    ...overrides,
  };
}

function makeTestEye(bodyFrame: ReturnType<typeof childFrame>, eyeOffsetM: readonly [number, number, number], time: bigint): Eye {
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
    at: at(bodyFrame, eyeOffsetM),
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
    faults: [],
    over: 0,
    bytes: 0,
    hostBytes: 0,
    drawn: false,
    allocatedRowBytes: 0,
    ms: { clock: 0, eye: 0, ask: 0, choose: 0, make: 0, place: 0, draw: 0, count: 0 },
  };
}

describe('settlements bones', () => {
  it('stays off at rarity 0 and monotonically adds worlds when rarity rises', () => {
    const offHits: number[] = [];
    const lowHits: number[] = [];
    const highHits: number[] = [];
    for (let seed = 1; seed <= 80; seed++) {
      const c = sampleCauses(seed * 97);
      if (deriveWorldPeople(c, { peoplesRarity: 0 })) offHits.push(seed);
      if (deriveWorldPeople(c, { peoplesRarity: 0.25 })) lowHits.push(seed);
      if (deriveWorldPeople(c, { peoplesRarity: 1.0 })) highHits.push(seed);
    }
    expect(offHits).toEqual([]);
    expect(highHits.length).toBeGreaterThan(lowHits.length);
    for (const seed of lowHits) expect(highHits).toContain(seed);
  });

  it('validates all human and other-society bases and blends without mutating originals', () => {
    expect(ALL_PEOPLE_BASES.length).toBeGreaterThanOrEqual(11);
    expect(ARCHITECTURE_WAYS.length).toBeGreaterThanOrEqual(50);
    for (const base of ALL_PEOPLE_BASES) {
      expect(validatePeopleRecord(base)).toEqual([]);
    }
    const first = ALL_PEOPLE_BASES[0]!;
    const second = ALL_PEOPLE_BASES[ALL_PEOPLE_BASES.length - 1]!;
    const snapFirst = JSON.stringify(first);
    const snapSecond = JSON.stringify(second);
    const blended = blend(`people:${first.id}`, `people:${second.id}`, 0.4, 9999, designs());
    if (!blended.ok) throw new Error(blended.error.kind);
    expect(validatePeopleRecord(blended.value.body as typeof first)).toEqual([]);
    expect(JSON.stringify(first)).toBe(snapFirst);
    expect(JSON.stringify(second)).toBe(snapSecond);
    const way = selectArchitectureWay(0.6, 286, 1.0, true, 555);
    expect(way.id.length).toBeGreaterThan(0);
  });

  it('any two bases mix, and any may vary: lawful each time, and nobody where peoples are off', () => {
    const bases = designs(), all = bases.ofKind('people');
    expect(all.map(d => d.id)).toEqual(ALL_PEOPLE_BASES.map(p => `people:${p.id}`));
    for (const a of all) for (const b of all) {
      const mixed = blend(a.id, b.id, 0.35, 5, bases);
      expect(mixed.ok ? validatePeopleRecord(mixed.value.body as (typeof ALL_PEOPLE_BASES)[number]) : mixed.error, `${a.id} ${b.id}`).toEqual([]);
    }
    for (const a of all) { const varied = vary(a, 3, 0.4, bases); expect(varied.ok ? validatePeopleRecord(varied.value.body as (typeof ALL_PEOPLE_BASES)[number]) : varied.error, a.id).toEqual([]); }
    expect(drawRecord('people', { causes: { warmth: 285 }, imagined: [] }, 1, bases)).toMatchObject({ ok: false, error: { kind: 'nothing-fits' } });
  });

  it('is closed-form across jump vs stepped, query order, and 30 vs 240 fps', () => {
    const causes = sampleCauses(777);
    const origin = 0n;
    const config = { peoplesRarity: 1, referenceOriginMoment: origin };
    const overrides = { forcePresent: true, originMoment: origin };
    const targetMoment = momentAtElapsedYears(origin, 1100);

    const jumped = buildWorldCivilisation(causes, config, targetMoment, overrides, { ...LAND, regionCount: 2, gridSize: 48 });
    expect(jumped).not.toBeNull();

    for (const yr of [0, 200, 600, 900, 1100]) {
      buildWorldCivilisation(causes, config, momentAtElapsedYears(origin, yr), overrides, { ...LAND, regionCount: 2, gridSize: 48 });
    }
    const stepped = buildWorldCivilisation(causes, config, targetMoment, overrides, { ...LAND, regionCount: 2, gridSize: 48 });
    const reverse = buildWorldCivilisation(causes, config, targetMoment, overrides, { ...LAND, regionCount: 2, gridSize: 48 });
    expect(stepped!.totalWorldPopulationCount).toBe(jumped!.totalWorldPopulationCount);
    expect(reverse!.totalWorldPopulationCount).toBe(jumped!.totalWorldPopulationCount);

    const addr = jumped!.regions[0]!.settlements.sites[0]!.address;
    const townA = buildTownByAddress(jumped!, addr)!;
    const townB = buildTownByAddress(stepped!, addr)!;
    const townReverse = buildTownByAddress(reverse!, addr)!;
    expect(townA).toEqual(townB);
    expect(townA).toEqual(townReverse);

    expect(jumped!.regions[0]!.routes.routes.length).toBeGreaterThan(0);
    const t30 = filmMoment(targetMoment, 30, 1 / 30, 1);
    const t240 = filmMoment(targetMoment, 240, 1 / 240, 1);
    expect(t30).toBe(t240);
    const snap30 = evaluateCivilisationAt(jumped!.record, t30);
    const snap240 = evaluateCivilisationAt(jumped!.record, t240);
    expect(snap30).toEqual(snap240);
  });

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

  it('grows one coherent town across 0, 100, and 1000 years with matching sums across levels', () => {
    const causes = sampleCauses(5150);
    const origin = 0n;
    const record = deriveWorldPeople(causes, { peoplesRarity: 1 }, { forcePresent: true, originMoment: origin })!;
    const surface = plainGround();
    const grid = buildRegionGrid(surface, 5150, { size: 64, halfExtentM: 9600 });

    const snap0 = evaluateCivilisationAt(record, momentAtElapsedYears(origin, 0));
    const snap100 = evaluateCivilisationAt(record, momentAtElapsedYears(origin, 100));
    const snap1000 = evaluateCivilisationAt(record, momentAtElapsedYears(origin, 1000));

    const reg0 = planRegionSettlements(grid, record, snap0, `${causes.bodyAddress}/region/0`, 5150, { maxSites: 10 });
    const reg100 = planRegionSettlements(grid, record, snap100, `${causes.bodyAddress}/region/0`, 5150, { maxSites: 10 });
    const reg1000 = planRegionSettlements(grid, record, snap1000, `${causes.bodyAddress}/region/0`, 5150, { maxSites: 10 });

    const founderAddr = reg0.sites[0]!.address;
    const site0 = reg0.sites.find(s => s.address === founderAddr)!;
    const site100 = reg100.sites.find(s => s.address === founderAddr)!;
    const site1000 = reg1000.sites.find(s => s.address === founderAddr)!;

    const town0 = buildTownAt(site0, grid, record, snap0);
    const town100 = buildTownAt(site100, grid, record, snap100);
    const town1000 = buildTownAt(site1000, grid, record, snap1000);

    expect(town0.address).toBe(founderAddr);
    expect(town100.address).toBe(founderAddr);
    expect(town1000.address).toBe(founderAddr);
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
    const earlyOrbit = buildOrbitalNets(causes, record, earlySnap);
    expect(earlyOrbit.stations.length).toBe(0);
    expect(earlyOrbit.swarm.active).toBe(false);
    expect(earlyOrbit.emissions.radioPowerW).toBe(0);

    const lateSnap = evaluateCivilisationAt(record, momentAtElapsedYears(origin, record.plan.steps.swarm.firstReachedYears! + 100));
    const moon = { address: 'a real moon', kind: 'moon', distanceM: 3e8 } as const, lateOrbit = buildOrbitalNets(causes, record, lateSnap, undefined, [moon]);
    expect(lateSnap.alive).toBe(true);
    expect(buildOrbitalNets(causes, record, lateSnap).outposts).toEqual([]);
    expect(lateOrbit.outposts.map(o => [o.targetBody, o.distanceFromHostM])).toEqual([[moon.address, moon.distanceM]]);
    expect(lateOrbit.stations.length).toBeGreaterThan(0);
    expect(lateOrbit.relays.length).toBeGreaterThan(0);
    expect(lateOrbit.telescopes.length).toBeGreaterThan(0);
    expect(lateOrbit.fleets.length).toBeGreaterThan(0);
    expect(lateOrbit.swarm.active).toBe(true);
    expect(lateOrbit.swarm.collectedPowerW).toBeGreaterThan(0);
    expect(lateOrbit.emissions.nightLightPowerW).toBeGreaterThan(0);
    expect(lateOrbit.emissions.radioPowerW).toBeGreaterThan(0);
    expect(lateOrbit.emissions.radioFluxWm2At(1e9)).toBeGreaterThan(0);
  });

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
      levels: settlementLevels.levels as unknown as World['levels'],
    };

    const farEye = makeTestEye(bodyFrame, [0, 0, causes.radiusM * 120], momentNow);
    const farReading = emptyReading(farEye);
    const farScene = new FlatScene();
    const farChosen = choose(worldTree, farReading, ask(worldTree, farReading, { address: 'root' }, worldTree.roots), {
      errorPx: 4,
      budget: 500,
    });
    make(worldTree, farReading, farChosen, farScene);
    expect(farReading.chosen['people-world']).toBe(1);
    expect(farScene.marks.count).toBeGreaterThan(0);

    const firstRegion = worldCiv.regions[0]!;
    const r = causes.radiusM + 120;
    const nearEye = makeTestEye(
      bodyFrame,
      [firstRegion.centreDir[0] * r, firstRegion.centreDir[1] * r, firstRegion.centreDir[2] * r],
      momentNow,
    );
    const nearReading = emptyReading(nearEye);
    const nearScene = new FlatScene();
    settlementLevels.resetCost();
    const nearChosen = choose(worldTree, nearReading, ask(worldTree, nearReading, { address: 'root' }, worldTree.roots), {
      errorPx: 4,
      budget: 1200,
    });
    make(worldTree, nearReading, nearChosen, nearScene);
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

  it('without fields only the sea feeds them, and few', () => {
    const headsWith = (arableShare: number) => evaluateCivilisationAt(deriveWorldPeople(sampleCauses(12, { arableShare }), { peoplesRarity: 1 }, { forcePresent: true, originMoment: 0n })!, momentAtElapsedYears(0n, 60000)).populationCount;
    expect(headsWith(0)).toBeGreaterThan(0);
    expect(headsWith(0)).toBeLessThan(0.1 * headsWith(0.32));
  });

  it('however many are wanted, no more settle than the fields of the region feed', () => {
    const record = deriveWorldPeople(sampleCauses(31), { peoplesRarity: 1 }, { forcePresent: true, originMoment: 0n })!, grid = buildRegionGrid(ground, 31, { size: 64 });
    for (const yr of [200, 1000, 2400]) {
      const reg = planRegionSettlements(grid, record, evaluateCivilisationAt(record, momentAtElapsedYears(0n, yr)), 'r', 31, { targetRegionPopulation: 1e12 });
      expect(reg.totalPopulationCount).toBeGreaterThan(0);
      expect(reg.totalPopulationCount).toBeLessThanOrEqual(reg.sites.reduce((sum, s) => sum + s.foodCapacityHeads, 0) + reg.sites.length);
    }
  });

  it('streams run where the world has fresh water, and nowhere else', () => {
    const grid = buildRegionGrid(ground, 5, { size: 64 });
    expect(grid.streams.length).toBeGreaterThan(0);
    for (const stream of grid.streams) for (const [e, n] of stream.points.slice(0, -1)) expect(ground.hasFreshWater(e, n)).toBe(true);
    expect(buildRegionGrid({ ...ground, hasFreshWater: () => false }, 5, { size: 64 }).streams).toEqual([]);
  });

  describe('ways are asked for, never made here', () => {
    const record = deriveWorldPeople(sampleCauses(2026), { peoplesRarity: 1 }, { forcePresent: true, originMoment: 0n })!;
    const snapshot = evaluateCivilisationAt(record, momentAtElapsedYears(0n, 2300)), grid = buildRegionGrid(ground, 2026, { size: 64 });
    const settlements = planRegionSettlements(grid, record, snapshot, 'r', 2026, { maxSites: 8 });
    it('without a finder there are no roads, and it says so', () => {
      const net = buildRegionRoutes(grid, settlements, snapshot);
      expect(net.routes).toEqual([]);
      expect(net.missing.length).toBeGreaterThanOrEqual(settlements.sites.length - 1);
      expect(new Set(net.missing.map(m => m.why))).toEqual(new Set(['finding ways is not in yet']));
    });
    it('a way through the sea is refused', () => {
      const net = buildRegionRoutes(grid, settlements, snapshot, { find: ({ from, to }) => succeeded([from, [-9500, 0], to]) });
      expect(net.routes.filter(r => r.kind !== 'ship-lane')).toEqual([]);
      expect(net.missing[0]!.why).toMatch(/leaves its ground/);
    });
    it('what the finder says is passed on, and each worn way is told to the next', () => {
      const worn: number[] = [], finder = wayFinderOn(ground);
      buildRegionRoutes(grid, settlements, snapshot, { find: ask => { if (ask.by === 'cart') worn.push(ask.worn.length); return finder.find(ask); } });
      expect(worn.slice(0, 3)).toEqual([0, 1, 2]);
      expect(buildRegionRoutes(grid, settlements, snapshot, { find: () => failed({ kind: 'no-way', why: 'a gorge' }) }).missing[0]!.why).toBe('a gorge');
    });
  });

  it('stands on the heights, water, warmth and rain of the world itself', () => {
    const planet = Object.values(WORLDS).find(w => w.water > 0.4 && w.water < 0.9)!, radiusM = 6.371e6, centre = [0, 0.6, 0.8] as const;
    const world = groundOfCell({ planet, seed: planet.seed, gravity: planet.gravity, oldestGyr: planet.age } as Parameters<typeof groundOfCell>[0], radiusM, { address: 'x', at: [2, 0, 0], level: 0 } as unknown as Parameters<typeof groundOfCell>[2]);
    if (!world.climate || !world.water) throw new Error('this world has no water');
    const surface = surfaceOfWorld({ ...world, climate: world.climate, water: world.water }, centre, radiusM);
    expect(surface.elevationM(0, 0)).toBe(world.height([0, 0.6, 0.8]));
    expect(surface.temperatureK(0, 0)).toBe(world.climate([0, 0.6, 0.8]).kelvin);
    expect(surface.rainMYr(0, 0)).toBeCloseTo(world.climate([0, 0.6, 0.8]).rainMm * 0.365, 9);
    expect(buildRegionGrid(surface, 1, { size: 16 }).unknown).toEqual(['ore', 'wood']);
  });
});
