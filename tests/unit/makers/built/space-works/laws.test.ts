import { assert, describe, expect, it } from 'vitest';
import {
  airDensityAtAltitudeKgM3, ASTRONOMICAL_UNIT_M, auditSpaceBase, availableDrivesFor, availableMaterialsFor, evaluateSystemSpaceWorks, checkRigidDysonShellLaw, driveForSpeed, evaluateWorkLifecycleAt, findDriveSpec, findMaterialById, LIGHT_SPEED_MS, listAllSpaceBases, makersAt, momentAfterYears,
  orbitalDecayLifetimeYears, solveOrbitalLift, solveRadiatorBalance, solveRingWorld, solveRocketBudget, solveShadeOrMirror, solveSpinHabitatLaw, solveStarEngine, solveWorldRing, synchronousOrbitRadiusM, type PeopleSmallFace, type RocketTaskAsk, type SpaceWorkRecord,
} from '../../../../../src/makers/built/space-works';
import { emptyInventory } from '../../../../../src/universe/elements';
import { SUN_KG, type Body } from '../../../../../src/universe/systems/record';
import { stuffById } from '../../../../../src/core/physics/matter/substances/face';
import { peopleOf, sunlikeSystem } from './home';

const { system, home, moon } = sunlikeSystem(), record = peopleOf(system, home), { plan } = record;
const people: PeopleSmallFace = makersAt(record, momentAfterYears(record.originMoment, plan.steps.swarm.firstReachedYears! + 100))!;
const site = { people, address: 'x', availableMassKg: 1e24, foundedMoment: 0n, allowImagined: false };
const steel = findMaterialById('structural-steel')!;
const within = (x: number, want: number, times: number) => { expect(x, `${x} for ${want}`).toBeGreaterThan(want / times); expect(x).toBeLessThan(want * times); };

describe('rockets', () => {
  const ask = (more: Partial<RocketTaskAsk>): RocketTaskAsk => ({ payloadKg: 1e4, deltaVMs: 3600, burnDurationS: 600, surfaceGravityMs2: 0, surfaceLaunch: false, sinkTempK: 190, hullTechFactor: 0.8, radiatorKgPerM2: 6, stages: 1, ...more });
  const solved = (id: Parameters<typeof findDriveSpec>[0], more: Partial<RocketTaskAsk>) => { const r = solveRocketBudget(findDriveSpec(id), ask(more), false); if (!r.ok) throw new Error(r.error.kind); return r.value; };
  it('follow Tsiolkovsky, and carry the fuel they say', () => {
    const { startMassKg, dryMassKg, exhaustVelocityMs, propellantMassKg, deliveredMomentumNs } = solved('methane-lox', {});
    expect(startMassKg / dryMassKg).toBeCloseTo(Math.exp(3600 / exhaustVelocityMs), 4);
    expect(deliveredMomentumNs).toBeCloseTo(propellantMassKg * exhaustVelocityMs, 2);
  });
  it('requires a positive engine burn duration', () => {
    const result = solveRocketBudget(findDriveSpec('methane-lox'), ask({ burnDurationS: 0 }), false);
    expect(result).toEqual({ ok: false, error: { kind: 'invalid-parameter', name: 'burnDurationS', value: 0 } });
  });
  it('near light speed ask for more than the slow rule, and never reach it', () => {
    const { startMassKg, dryMassKg, exhaustVelocityMs } = solved('interstellar-fusion', { deltaVMs: 0.05 * LIGHT_SPEED_MS, burnDurationS: 3e8, stages: 1 });
    expect(Math.log(startMassKg / dryMassKg)).toBeCloseTo(Math.atanh(0.05) * LIGHT_SPEED_MS / exhaustVelocityMs, 5);
    expect(solveRocketBudget(findDriveSpec('antimatter-pion'), ask({ deltaVMs: LIGHT_SPEED_MS }), false).ok).toBe(false);
  });
  it('burning fuel does not take one to 65 km/s', () => expect(solveRocketBudget(findDriveSpec('methane-lox'), ask({ deltaVMs: 65000 }), false).ok).toBe(false));
  it('a sail has a push of its own by the light on it: at four times the way out a sixteenth', () => {
    // source: McInnes 1999: 9.1 uN/m2 at Earth on a perfect mirror
    const slow = { deltaVMs: 5000, burnDurationS: 5000 / 1e-4 };
    expect(solved('solar-sail', { ...slow, starFluxWm2: 1361 }).dryMassKg).toBeLessThan(1.2e4);
    expect(solveRocketBudget(findDriveSpec('solar-sail'), ask({ ...slow, starFluxWm2: 1361 / 25 }), false).ok).toBe(false);
  });
  it('the engine taken is the plainest that does it', () => {
    const all = availableDrivesFor(1, undefined, false, false);
    expect(driveForSpeed(all, 5000)!.vacExhaustMs).toBeLessThan(5000);
    expect(driveForSpeed(all, 3e5)!.id).toBe('fusion-torch');
  });
});

describe('heat, spin and strength', () => {
  it('a radiator is a grey body of two sides', () => {
    const r = solveRadiatorBalance(1e5, 300, 0);
    // source: 2 x 0.9 x 5.67e-8 x 300^4 = 827 W/m2
    expect(r.ok && 1e5 / r.value.areaM2).toBeCloseTo(826.7, 0);
  });
  it('turning for weight: 4 turns a minute give 9.81 m/s2 at 56 m, and steel tears by its own weight at 7.8 km', () => {
    const at = (radiusM: number) => solveSpinHabitatLaw(radiusM, 30, 9.81, 1e5, 400, false, steel, 0.2, undefined, false);
    const small = at(10), wide = at(9000);
    expect(small.ok && small.value.state.radiusM).toBeCloseTo(55.9, 1);
    expect(wide.ok).toBe(false);
    if (!wide.ok && wide.error.kind === 'material-tears-under-spin') expect(wide.error.limitRadiusM / 0.88).toBeCloseTo(6e8 / 7850 / 9.81, -1);
    const town = at(830);
    if (!town.ok) throw new Error('830 m');
    expect(town.value.state.hoopStressPa).toBeLessThanOrEqual(steel.workingStressPa);
    // source: Johnson & Holbrow 1977: 830 m turn once a minute
    expect(town.value.state.omegaRadS * 60 / (2 * Math.PI)).toBeCloseTo(1.04, 1);
  });
  it('a rigid ball round a star buckles', () => expect(checkRigidDysonShellLaw(SUN_KG, ASTRONOMICAL_UNIT_M, steel).ok).toBe(false));
  it('reads every structural material density from the shared stuffs table', () => {
    const kgM3 = (id: string) => { const s = stuffById(id); if (!s.ok) throw new Error(s.error.id); return s.value.density.value; };
    for (const [mat, stuff] of [['basalt-slag-glass', 'basalt glass'], ['aluminium-alloy', 'aluminium'], ['grown-chitin-shell', 'chitin'], ['titanium-alloy', 'titanium'], ['structural-steel', 'steel'], ['carbon-resin', 'carbon fibre'], ['aramid-polymer-yarn', 'aramid'], ['long-carbon-nanotube', 'carbon nanotube'], ['hoopstuff', 'carbon']] as const) {
      expect(findMaterialById(mat)!.densityKgM3).toBe(kgM3(stuff));
    }
  });
});

describe('thin air', () => {
  it('is as the standard atmosphere has it, high up', () => {
    // source: US Standard Atmosphere 1976, 400 and 600 km
    within(airDensityAtAltitudeKgM3(home, 4e5), 2.8e-12, 2.5);
    within(airDensityAtAltitudeKgM3(home, 6e5), 1.1e-13, 4);
    expect(airDensityAtAltitudeKgM3(moon, 4e5)).toBe(0);
  });
  it('pulls a station of the weight of the ISS down in a year or a few, and one at 800 km in centuries', () => {
    const audit = auditSpaceBase(listAllSpaceBases().find(b => b.id === 'station-now')!, false).result;
    if (!audit.ok) throw new Error(audit.error.kind);
    const work = audit.value, high = (altitudeM: number): SpaceWorkRecord => ({ ...work, totalDryMassKg: 4.2e5, boundingBoxM: [109, 20, 73], abandonedAfterYears: 5, keptByPeople: false, thermal: { ...work.thermal, collectorAreaM2: 2500, radiatorAreaM2: 1000 },
      placement: { ...work.placement, altitudeM, orbitalRadiusM: home.radius + altitudeM, scaleHeightM: 5e4, airDensityAtOrbitKgM3: airDensityAtAltitudeKgM3(home, altitudeM) } });
    within(orbitalDecayLifetimeYears(high(4.1e5)), 1, 4);
    expect(orbitalDecayLifetimeYears(high(8e5))).toBeGreaterThan(100);
    expect(evaluateWorkLifecycleAt(high(4.1e5), momentAfterYears(0n, 40)).stage).toBe('fallen');
  });
});

describe('great works', () => {
  const swift: Body = { ...home, id: 'swift', mass: 4.5e22, radius: 1.45e6, day: 12600, air: 0 }, wide = { ...system, bodies: [...system.bodies, swift] };
  it('no known stuff bears a lift on Earth; long nanotubes would, and are marked', () => {
    const known = solveOrbitalLift(system, home, site), dreamt = solveOrbitalLift(system, home, { ...site, people: { ...people, techLevel: 0.9 }, allowImagined: true });
    expect(known.ok || known.error.kind).toBe('tether-tears');
    if (!dreamt.ok) throw new Error(dreamt.error.kind);
    expect(dreamt.value.imagined).toBe(true);
    // source: 42,164 km from the middle of the Earth
    expect(synchronousOrbitRadiusM(home) / 4.2164e7).toBeCloseTo(1, 3);
    expect(dreamt.value.standing.workingStressPa).toBeLessThanOrEqual(dreamt.value.standing.materialLimitPa);
    const cable = dreamt.value.cable!;
    expect(cable.footWorkingTensionN).toBeCloseTo(cable.footSectionM2 * dreamt.value.standing.materialLimitPa);
    expect(cable.footPretensionN).toBeLessThanOrEqual(cable.footWorkingTensionN);
  });
  it('nor is one hung where the world hardly turns, nor for more mass than there is; a small swift one bears it', () => {
    const slow = solveOrbitalLift(system, moon, site), light = solveOrbitalLift(wide, swift, site), poor = solveOrbitalLift(wide, swift, { ...site, availableMassKg: 1 });
    expect([slow.ok || slow.error.kind, light.ok, poor.ok || poor.error.kind]).toEqual(['no-synchronous-orbit', true, 'insufficient-system-mass']);
  });
  it('without power nothing is built, and half the power takes twice as long', () => {
    const years = (totalPowerW: number) => { const r = solveWorldRing(system, home, { ...site, people: { ...people, totalPowerW } }); return r.ok ? r.value.buildDurationYears : r.error.kind; };
    expect(years(1)).toBe('insufficient-power');
    const least = Number(years(1e30));
    expect((Number(years(1e14)) - least) / (Number(years(2e14)) - least)).toBeCloseTo(2, 6);
  });
  it('a ring that stands still rides on a stream faster than its orbit', () => {
    const r = solveWorldRing(system, home, site);
    // source: the root of 2 times 7.8 km/s, casing and stream weighing the same
    expect(r.ok && Number(/(\d+) m\/s/.exec(r.value.standing.note)![1])).toBeCloseTo(Math.SQRT2 * 7800, -3);
  });
  it('a world that suits them wants no shade; one too warm wants just enough', () => {
    const shade = solveShadeOrMirror(system, { ...home, warmth: people.comfortTempRangeK[1] * 1.02 }, site);
    expect(solveShadeOrMirror(system, { ...home, warmth: people.comfortTempRangeK[1] - 1 }, site)).toBeNull();
    expect(shade?.ok && 1 + shade.value.lightChange!).toBeCloseTo(1.02 ** -4, 9);
  });
  it('a hoop of 5,000 km is imagined stuff', () => {
    expect(solveRingWorld(system, site, 5e6, 9.81).ok).toBe(false);
    const r = solveRingWorld(system, { ...site, people: { ...people, totalPowerW: 1e25 }, allowImagined: true }, 5e6, 9.81);
    expect(r.ok && [r.value.imagined, r.value.standing.workingStressPa! <= r.value.standing.materialLimitPa]).toEqual([true, true]);
    if (!r.ok) throw new Error(r.error.kind);
    const floor = r.value.interior!;
    expect(floor.floorRadiusM).toBe(r.value.radiusM);
    expect(floor.floorAreaM2).toBeCloseTo(2 * Math.PI * floor.floorRadiusM * floor.floorWidthM);
  });
  it('mirrors hang on sunlight at 1.5 g/m2, and a third of the sky moves the sun by 1.3e-13 m/s2', () => {
    const r = solveStarEngine(system, { ...site, people: { ...people, totalPowerW: 1e25 } }, 0.3);
    if (!r.ok) throw new Error(r.error.kind);
    // source: McInnes 1999: 1.53 g/m2 for the sun
    expect(Number(/([\d.]+) g/.exec(r.value.standing.note)![1]) * system.bodies[0]!.mass / SUN_KG).toBeCloseTo(1.53, 1);
    expect(r.value.starThrustN! / (3.828e26 * 0.21 / LIGHT_SPEED_MS)).toBeCloseTo(1, 2);
  });
});

it('commits the ground pads and yards against the same stock as stations and great works', () => {
  const at = momentAfterYears(record.originMoment, plan.steps.swarm.firstReachedYears! + 100);
  const works = evaluateSystemSpaceWorks(system, '10/273/448/247/0>8/12/3/0/17', at, [{ body: home, record }], false);
  expect(works.groundSlots.length).toBeGreaterThan(0);
  const committedKg = works.stations.reduce((sum, station) => sum + station.record.totalWetMassKg, 0)
    + works.greatWorks.reduce((sum, work) => sum + work.record.massNeededKg, 0)
    + works.groundSlots.reduce((sum, slot) => sum + slot.massKg, 0);
  expect((works.availableSystemMassKg - works.uncommittedSystemMassKg) / committedKg).toBeCloseTo(1, 6);
});

it('leaves an unlit station at the temperature of its surroundings', () => {
  const station = auditSpaceBase(listAllSpaceBases().find(b => b.id === 'station-now')!, false).result;
  assert(station.ok);
  const thermal = { ...station.value.thermal, starFluxWm2: 0, sinkTempK: 80 };
  const state = evaluateWorkLifecycleAt({ ...station.value, thermal }, station.value.foundedMoment);
  expect(state.passiveEquilibriumTempK).toBe(80);
});

it('refuses to build when the system inventory cannot supply hulls or fuel', () => {
  const elements = emptyInventory();
  expect(availableMaterialsFor(1, elements, false)).toEqual([]);
  expect(availableDrivesFor(1, elements, false, false)).toEqual([]);
  const systemWithoutStock = { ...system, spec: { ...system.spec, elements } };
  const at = momentAfterYears(record.originMoment, plan.steps.swarm.firstReachedYears! + 100);
  const built = evaluateSystemSpaceWorks(systemWithoutStock, '10/273/448/247/0>8/12/3/0/17', at, [{ body: home, record }], false);
  expect(built.stations).toEqual([]);
  expect(built.greatWorks).toEqual([]);
  expect(built.groundSlots).toEqual([]);
  expect(built.refusals.some(row => row.fault.kind === 'work-material-unavailable')).toBe(true);
});
