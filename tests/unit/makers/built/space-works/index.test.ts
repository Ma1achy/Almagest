import { beforeAll, describe, expect, it } from 'vitest';
import type { CameraState } from '../../../../../src/engine/render/camera/flight/state';
import { positionAt, childFrame, PC_PER_AU, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { buildSpaceWorksPeopleMaps, dissectSpaceWork, inspectWorkTimeline, makeSpaceWorksLevels, runSpaceWorksVerb, spaceWorksRegisterFields } from '../../../../../src/engine/render/space-works';
import { ask, choose, make } from '../../../../../src/engine/render/level/choice';
import type { Cell, Eye, FrameReading, World, WorldLevel } from '../../../../../src/engine/render/level/world';
import { madeSoon } from '../../../../../src/makers/built/made/core';
import { designs } from '../../../../../src/makers/shared/records/design/designs';
import { vary } from '../../../../../src/makers/shared/records/design/vary';
import { evaluateCivilisationAt, type WorldPeopleRecord } from '../../../../../src/makers/built/settlements';
import {
  askAlienMachineBuild, askMadeCoreShapes, ASTRONOMICAL_UNIT_M, auditSpaceBase, collectorAtSwarmAddress, craftAt, describeSpaceWorkFault, evaluateGreatWorkAtMoment, evaluateSystemSpaceWorks, findSpaceBaseById, listAllSpaceBases, madeCoreAskForBase, momentAfterYears,
  singleWorkMultiLevelView, summarizeRegionSpaceWorks,
} from '../../../../../src/makers/built/space-works';
import type { Moment } from '../../../../../src/universe/time/clock';
import { otherPeople, peopleOf, seaPeople, sunlikeSystem } from './home';

function makeTestCamera(width: number, height: number): CameraState {
  return {
    inclDeg: 0,
    azDeg: 0,
    paDeg: 0,
    winding: 1,
    zoom: 1,
    width,
    height,
    baseScale256: 256,
    panGal: [0, 0, 0],
  };
}

function makeTestReading(eye: Eye): FrameReading {
  return {
    eye,
    asked: 0,
    choices: [],
    chosen: {},
    late: [], coming: 0,
    faults: [],
    over: 0,
    bytes: 0,
    hostBytes: 0,
    drawn: true,
    allocatedRowBytes: 0,
    ms: { clock: 0, eye: 0, ask: 0, choose: 0, make: 0, place: 0, draw: 0, count: 0 },
  };
}

const { system, home } = sunlikeSystem(309), record = peopleOf(system, home), { plan } = record;
const when = (years: number): Moment => momentAfterYears(record.originMoment, years), FAR = plan.steps.stars.firstReachedYears! + 300;
const worksOf = (years: number, who: WorldPeopleRecord = record) => evaluateSystemSpaceWorks(system, '10/273/448/247/0>8/12/3/0/17', when(years), [{ body: home, record: who }], false);
const late = worksOf(FAR), swarm = late.greatWorks.find(g => g.record.kind === 'stellar-swarm')!;

describe('the designs', () => {
  beforeAll(async () => { await madeSoon(); });
  it('each hand design passes or is told why not, balances, and is unchanged by it', () => {
    const before = JSON.stringify(listAllSpaceBases());
    expect(listAllSpaceBases().length).toBeGreaterThanOrEqual(165);
    for (const base of listAllSpaceBases()) {
      const strict = auditSpaceBase(base, false).result, open = auditSpaceBase(base, true).result;
      expect([base.id, strict.ok ? 'ok' : strict.error.kind]).toEqual([base.id, base.imagined ? 'imagined-disabled' : 'ok']);
      if (!strict.ok) expect(describeSpaceWorkFault(strict.error).length).toBeGreaterThan(10);
      expect([base.id, open.ok ? dissectSpaceWork(open.value).balance.balanced : open.error]).toEqual([base.id, true]);
    }
    expect(JSON.stringify(listAllSpaceBases())).toBe(before);
  });
  it('stand among the records under their own names, and vary there', () => {
    const bases = designs();
    for (const base of listAllSpaceBases()) {
      const found = bases.original(`${base.sourceGroup}:${base.id}`);
      expect(found.ok && found.value.body, base.id).toEqual({ ...base.body, id: base.id });
    }
    const one = bases.original('base:station-now'), varied = one.ok ? vary(one.value, 9, 0.5, bases) : one;
    expect(varied.ok && [varied.value.author, varied.value.name.includes('station')]).toEqual(['grown', false]);
  });
  it('the made core still builds them', () => {
    for (const id of ['station-now', 'mars-spin', 'hex-ten', 'short-drum', 'green-rocket']) {
      const found = findSpaceBaseById(id), shapes = found.ok ? askMadeCoreShapes(madeCoreAskForBase(found.value)!) : found;
      expect(shapes.ok && shapes.value.totalTriangles, id).toBeGreaterThan(20);
    }
    const machine = findSpaceBaseById('drip-count'), built = machine.ok ? askAlienMachineBuild(machine.value) : machine;
    expect(built.ok && built.value.issues).toEqual([]);
  });
});

describe('what a people builds follows from what it can', () => {
  it('nothing before orbit, and each thing only after its step', () => {
    expect(worksOf(plan.steps.orbit.firstReachedYears! - 1).totalBuiltMassKg).toBe(0);
    for (const { foundedMoment } of late.briefs) expect(foundedMoment >= when(plan.steps.orbit.firstReachedYears!)).toBe(true);
    const alone: WorldPeopleRecord = { ...record, plan: { ...plan, steps: { ...plan.steps, system: { ...plan.steps.system, possible: false, firstReachedYears: null }, swarm: { ...plan.steps.swarm, possible: false, firstReachedYears: null }, stars: { ...plan.steps.stars, possible: false, firstReachedYears: null }, beyond: { ...plan.steps.beyond, possible: false, firstReachedYears: null } } } };
    const theirs = worksOf(FAR, alone);
    expect(new Set(theirs.briefs.map(b => b.want))).toEqual(new Set(['watch', 'relay', 'live', 'carry']));
    expect(theirs.greatWorks).toEqual([]);
  });
  it('is founded when it was founded, whenever one asks, in any order', () => {
    const plain = (years: number) => { const w = worksOf(years); return JSON.stringify([w.stations.map(s => s.record), w.greatWorks.map(g => g.record)], (_, v: unknown) => typeof v === 'bigint' ? `${v}` : v); };
    const first = plain(FAR);
    for (const years of [1e6, 0, plan.steps.system.firstReachedYears!]) expect(plain(years)).toBe(first);
  });
  it('takes no more mass than is loose, nor power than they have', () => {
    expect(late.totalBuiltMassKg).toBeLessThanOrEqual(late.availableSystemMassKg);
    const hasW = evaluateCivilisationAt(record, when(FAR)).totalPowerW;
    expect(late.stations.reduce((sum, s) => sum + s.activePowerW, 0)).toBeLessThan(hasW);
    expect(late.totalWasteHeatW).toBeLessThan(1.1 * hasW);
  });
  it('a low station goes over the air but not far, as real ones do', () => {
    for (const { record: { placement } } of late.stations) if (placement.orbitUse === 'low') { expect(placement.altitudeM).toBeGreaterThan(3e5); expect(placement.altitudeM).toBeLessThan(1.4e6); }
  });
  it('nothing made to stand on ground or sea is sent to orbit', () => { for (const s of late.stations) expect(s.record.recipe.base).not.toMatch(/sea-base|pole-base|cloud-raft|vault-town|thrower/); });
  it('craft only grows', () => { let last = 0; for (let y = 0; y < 12000; y += 50) { const c = craftAt(plan, y); expect(c).toBeGreaterThanOrEqual(last); last = c; } expect(last).toBeGreaterThan(0.8); });
  it('another people builds other stations', () => {
    const theirs = worksOf(FAR, peopleOf(system, home, otherPeople));
    expect(theirs.stations.length).toBeGreaterThan(0);
    expect(new Set(late.stations.map(s => s.record.peopleId)).size).toBe(1);
    expect(theirs.stations.map(s => s.record.recipe.base)).not.toEqual(late.stations.map(s => s.record.recipe.base));
  });
  it('who lives in water has no fire, no metal, and builds nothing up here', () => expect(worksOf(1e5, peopleOf(system, home, seaPeople)).stations).toEqual([]));
  it('after their end all is left, and falls or drifts', () => {
    const after = worksOf(record.fall.years + 5000);
    expect(after.peoples).toEqual([]);
    expect(after.stations.every(s => ['derelict', 'breaking-up', 'fallen', 'depressurized'].includes(s.lifecycle.stage))).toBe(true);
  });
});

describe('the swarm', () => {
  it('takes the very share of the star that its people take', () => {
    for (const years of [plan.steps.swarm.firstReachedYears!, FAR, 2e4]) {
      const { energy, alive } = evaluateCivilisationAt(record, when(years)).development, state = evaluateGreatWorkAtMoment(swarm.record, when(years));
      if (alive) expect(Math.abs(state.activeDimmedStarlightW / energy.swarmW - 1)).toBeLessThan(1e-3);
    }
  });
  it('has millions of mirrors, asked one by one; no two rings meet, and neighbours stand clear', () => {
    const shells = swarm.record.swarmShells!, full = when(2e4), rs: number[] = [];
    expect(shells.reduce((n, s) => n + s.capacityCollectors, 0)).toBeGreaterThan(1e6);
    for (const shell of shells) for (const ring of [0, 1, shell.ringCount - 1]) {
      const at0 = (slot: number) => { const c = collectorAtSwarmAddress(system, swarm.record, shell.shellIndex, ring * shell.ringCapacity + slot, full); if (!c.ok) throw new Error(c.error.kind); return c.value; };
      const a = at0(0), b = at0(1), [x, y, z] = a.positionM;
      rs.push(Math.hypot(x, y, z));
      expect(Math.hypot(x - b.positionM[0], y - b.positionM[1], z - b.positionM[2])).toBeGreaterThan(1.5 * Math.sqrt(a.areaM2));
    }
    expect(new Set(rs.map(r => Math.round(r))).size).toBe(rs.length);
    expect(collectorAtSwarmAddress(system, swarm.record, 0, shells[0]!.capacityCollectors, full).ok).toBe(false);
  });
});

describe('levels', () => {
  it('sums agree upward', () => {
    expect(late.visibleStarLuminosityW + late.totalDimmedStarlightW).toBeCloseTo(late.naturalStarLuminosityW, -14);
    const { mark, box, parts } = singleWorkMultiLevelView(late.stations[0]!), region = summarizeRegionSpaceWorks('r', [late, late], when(FAR));
    expect([mark.massKg, box.massKg]).toEqual([parts.sumMassKg, parts.sumMassKg]);
    expect(region.totalBuiltMassKg).toBeCloseTo(2 * late.totalBuiltMassKg, -6);
    expect(late.swarmShells.reduce((n, s) => n + s.activePowerW, 0) / swarm.state.activeDimmedStarlightW).toBeCloseTo(1, 9);
  });
  it('without a people there is nothing', () => {
    const none = evaluateSystemSpaceWorks(system, 'x', 0n, [], false);
    expect([none.present, none.stations.length, none.greatWorks.length, none.groundSlots.length, none.totalDimmedStarlightW]).toEqual([false, 0, 0, 0, 0]);
    expect(buildSpaceWorksPeopleMaps(system, none, home.id)).toEqual([]);
    expect(spaceWorksRegisterFields.map(f => f.readSystem(none))).toEqual(spaceWorksRegisterFields.map(() => 0));
    expect(runSpaceWorksVerb({ action: 'summary' }, system, none).data).toEqual({ present: false });
  });
  it('are drawn as marks, lines and boxes', () => {
    const frame = childFrame(universeFrame(), { id: '10/273/448/247/0>8/12/3/0/17', kind: 'system', unitPc: PC_PER_AU, radius: 100000 }), levels = makeSpaceWorksLevels(() => [{ systemFrame: frame, system, works: late }]);
    const world: World = { roots: ['space-works/system'], levels: levels.levels as unknown as Readonly<Record<string, WorldLevel<Cell>>> }, [x, y, z] = late.stations.find(s => s.lifecycle.stage === 'kept' || s.lifecycle.stage === 'building')!.orbitState.systemPositionM;
    const eye: Eye = { address: '10/273/448/247/0>8/12/3/0/17', time: when(FAR), camera: makeTestCamera(1280, 720), frames: { scene: frame, known: [frame] }, at: positionAt(frame, [x / ASTRONOMICAL_UNIT_M + 1e-9, y / ASTRONOMICAL_UNIT_M, z / ASTRONOMICAL_UNIT_M]), sceneOffset: [0, 0, 0], focalPx: 900 };
    const reading = makeTestReading(eye), roots = ask(world, reading, { address: 'root' }, world.roots);
    make(world, reading, choose(world, reading, roots, { errorPx: 1.5, budget: 2048 }), new FlatScene());
    expect(reading.faults).toEqual([]);
    expect(levels.costReport().trianglesEmitted).toBeGreaterThan(0);
    expect(levels.costReport().linesEmitted).toBeGreaterThan(0);
  });
  it('the verb answers each question, a mirror by its address too', () => {
    for (const action of ['summary', 'apart', 'timeline', 'swarm', 'ground', 'bases', 'audit'] as const) { const told = runSpaceWorksVerb({ action }, system, late); expect([action, told.ok, told.why.length > 0]).toEqual([action, true, true]); }
    expect(runSpaceWorksVerb({ action: 'swarm', target: `${late.swarmShells[0]!.addressPrefix}/collector/2` }, system, late).ok).toBe(true);
    const { events } = inspectWorkTimeline(late.stations[0]!.record);
    expect(events.map(e => e.offsetYears)).toEqual([...events.map(e => e.offsetYears)].sort((a, b) => a - b));
  });
});

it('shows sampled collector orbits in the swarm overlay only and lists dated station names', () => {
  const frame = universeFrame();
  const eye = { time: when(FAR) } as Eye;
  const context = { systemFrame: frame, system, works: late };
  const plain = makeSpaceWorksLevels(() => [context]).levels;
  const mapped = makeSpaceWorksLevels(() => [{ ...context, showSwarm: true }]).levels;
  const systemCell = [...plain['space-works/system'].here({ address: 'root' }, eye)][0]!;
  expect(plain['space-works/system'].children(systemCell, eye)).not.toContain('space-works/swarm-shell');
  const mappedCell = [...mapped['space-works/system'].here({ address: 'root' }, eye)][0]!;
  expect(mapped['space-works/system'].children(mappedCell, eye)).toContain('space-works/swarm-shell');
  const catalog = runSpaceWorksVerb({ action: 'stations' }, system, late);
  const station = late.stations.find(row => row.lifecycle.stage === 'kept')!;
  expect(catalog.data).toMatchObject({ stations: expect.arrayContaining([
    expect.objectContaining({ address: station.record.address, name: station.record.name }),
  ]) });
  expect(runSpaceWorksVerb({ action: 'apart', target: station.record.name }, system, late).ok).toBe(true);
});
