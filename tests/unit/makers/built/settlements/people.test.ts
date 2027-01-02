import { describe, expect, it } from 'vitest';
import { causesFromReadings, runSettlementsVerb } from '../../../../../src/engine/render/settlements';
import { ALL_PEOPLE_BASES, developmentAt, developmentOf, DEVELOPMENT_STEPS, fallOf, leaveDeltaVMs, payloadShare, USUAL_DANGERS, type DevelopmentPlan, type WorldCauses } from '../../../../../src/makers/built/settlements';
import { luminosity, SUN_K, SUN_M, type Body } from '../../../../../src/universe/systems/record';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { EARTH, EARTH_GIVES, WORLDS } from './civilisation-worlds';

const people = ALL_PEOPLE_BASES.find(p => p.family === 'human')!, planOf = (causes: WorldCauses) => developmentOf(5, people, causes, { choosesToStay: false });
const plans = Object.fromEntries(Object.entries(WORLDS).map(([name, causes]) => [name, planOf(causes)])) as Record<keyof typeof WORLDS, DevelopmentPlan>;
const stepAt = (name: keyof typeof WORLDS, years: number) => developmentAt(plans[name], years).highestActiveStep;

describe('a level follows from the world', () => {
  it('no two worlds tell the same story', () => {
    const told = Object.values(plans).map(p => JSON.stringify([p.stopSummary, ...DEVELOPMENT_STEPS.map(id => [Math.round(p.steps[id].firstReachedYears ?? -1), p.steps[id].passedVia])]));
    expect(new Set(told).size).toBe(told.length);
  });
  it('Earth comes out as Earth, within a tenth, from its heads alone', () => {
    // source: Energy Institute 2023, 604 EJ in 2022;
    // source: McEvoy & Jones 1978 and UN 2022: 5e6, 720e6, 1625e6 and 8e9 heads; fields from 8000 BC, steam 1712, a reactor 1942
    const { steam, atom, orbit } = plans.earth.steps, near = (x: number, want: number, share: number) => expect(Math.abs(x / want - 1), `${x} for ${want}`).toBeLessThan(share);
    near(steam.firstReachedYears!, 9712, 0.1); near(atom.firstReachedYears!, 9942, 0.1); near(orbit.firstReachedYears!, 9957, 0.1);
    near(developmentAt(plans.earth, steam.firstReachedYears! + 2022 - 1712).energy.totalPowerUsedW, 1.9e13, 0.5);
  });
  it.each([
    ['no ore', 'metal', /ore/], ['no oxygen', 'farming', /oxygen/], ['thin oxygen', 'fire', /fire goes out/], ['no land', 'fire', /no dry land/], ['alone', 'system', /no moon, planet or belt/],
  ] as const)('%s stops at %s and says why', (name, step, why) => {
    expect(plans[name].steps[step].possible).toBe(false);
    expect(plans[name].stopSummary).toMatch(why);
    expect(DEVELOPMENT_STEPS.slice(DEVELOPMENT_STEPS.indexOf(step) + (step === 'fire' ? 2 : 1)).filter(id => plans[name].steps[id].possible)).toEqual([]);
  });
  it('without wood metal waits for coke; without coal steam burns wood and all after it comes later; without young uranium the sea gives the atom', () => {
    const { earth, old, 'no wood': bare, 'no coal': clean } = plans;
    expect([bare.steps.metal.passedVia, clean.steps.steam.passedVia, old.steps.atom.passedVia]).toEqual(['by coke', 'by wood', 'by fusion']);
    expect(bare.steps.metal.firstReachedYears).toBeGreaterThan(3 * earth.steps.metal.firstReachedYears!);
    expect(clean.steps.electric.firstReachedYears).toBeGreaterThan(earth.steps.electric.firstReachedYears! + 100);
    expect(old.steps.atom.firstReachedYears).toBeGreaterThan(earth.steps.atom.firstReachedYears! + 100);
  });
  it('a star ten thousand times fainter feeds few, and few learn slowly', () => {
    expect(stepAt('faint star', 10000)).toBe('farming');
    expect(developmentAt(plans['faint star'], 10000).populationHeads).toBeLessThan(1e-3 * developmentAt(plans.earth, 10000).populationHeads);
  });
  it('a heavier pull asks more of a rocket, and puts off the first', () => {
    expect(plans['heavy pull'].steps.orbit.firstReachedYears).toBeGreaterThan(plans.earth.steps.orbit.firstReachedYears! + 30);
    expect(plans['crushing pull'].steps.orbit.firstReachedYears).toBeGreaterThan(plans['heavy pull'].steps.orbit.firstReachedYears!);
    expect(planOf({ ...EARTH, gravityMs2: 100 }).steps.orbit.passedVia).toBe('by nuclear rockets');
    expect(planOf({ ...EARTH, gravityMs2: 400 }).steps.orbit.possible).toBe(false);
    // source: Sutton & Biblarz 2017: 9.3 to 9.5 km/s to a low orbit of Earth
    expect(leaveDeltaVMs(EARTH) / 9400).toBeCloseTo(1, 1);
    expect(payloadShare(leaveDeltaVMs(EARTH), 4400)).toBeGreaterThan(payloadShare(leaveDeltaVMs(WORLDS['heavy pull']), 4400));
  });
  it('what nobody has said of a world is told, not made up', () => {
    const { gives: _, ...bare } = EARTH, plan = planOf(bare);
    expect(plan.steps.system.possible).toBe(false);
    expect(developmentAt(plan, 9000).reasons.join()).toMatch(/not known here: fuel laid down by life, uranium/);
  });
  it('keeps farming and wood-fired steam while fuel extractability is unknown', () => {
    const fuel = { kind: 'part-not-in-yet', what: 'recoverable fuel from mature buried carbon' } as const;
    const causes = { ...EARTH, gives: { ...EARTH_GIVES, fossilFuelJ: fuel } };
    const plan = planOf(causes);
    expect(plan.steps.farming).toEqual(plans.earth.steps.farming);
    expect(plan.steps.steam.passedVia).toBe('by wood');
    expect(plan.steps.steam.reason).toContain(fuel.what + ' is not in yet');
    expect(plan.sources.some(source => source.id === 'fossilW')).toBe(false);
    const withoutWood = planOf({ ...causes, woodShare: 0 });
    expect(withoutWood.steps.metal.reason).toContain(fuel.what + ' is not in yet');
  });
});

describe('power', () => {
  const YEARS = [0, 3000, 9500, 10100, 11000, 1e5];
  it('heat given off is the sum of what each source gives', () => {
    for (const plan of Object.values(plans)) for (const years of YEARS) {
      const { foodW, woodW, fossilW, waterW, windW, sunW, groundHeatW, atomW, swarmW, wasteHeatGivenOffW, totalPowerUsedW } = developmentAt(plan, years).energy, sum = foodW + woodW + fossilW + waterW + windW + sunW + groundHeatW + atomW + swarmW;
      expect(Math.abs(wasteHeatGivenOffW - sum)).toBeLessThanOrEqual(1e-9 * sum);
      expect(totalPowerUsedW).toBe(wasteHeatGivenOffW);
    }
  });
  it('no more coal is burnt than old life laid down, and none where it laid none', () => {
    const burnt = (plan: DevelopmentPlan) => { let sum = 0; for (let y = 8000; y < 14000; y += 2) sum += developmentAt(plan, y + 1).energy.fossilW * 2 * 31557600; return sum; };
    expect(burnt(plans.earth) / EARTH_GIVES.fossilFuelJ).toBeGreaterThan(0.8);
    expect(burnt(plans.earth) / EARTH_GIVES.fossilFuelJ).toBeLessThan(1.001);
    expect(burnt(plans['no coal'])).toBe(0);
  });
  it('a swarm takes no more than the star gives and the rocks can build', () => {
    const { swarmCollectedShare, energy } = developmentAt(plans.earth, 1e5);
    expect(swarmCollectedShare).toBeCloseTo(EARTH_GIVES.feedstockKg / (4 * Math.PI * EARTH.orbitRadiusM ** 2), 4);
    expect(energy.swarmW).toBeLessThan(EARTH.starLuminosityW);
  });
});

it('a million years is one story: steps stay, whatever moment is asked first', () => {
  const years = [0, 1000, 9000, 9500, 12000, 1e5, 1e6], forth = years.map(y => developmentAt(plans.earth, y)), back = [...years].reverse().map(y => developmentAt(planOf(EARTH), y)).reverse();
  expect(back).toEqual(forth);
  for (let i = 1; i < forth.length; i++) for (const id of forth[i - 1]!.active) if (id !== 'steam') expect(forth[i]!.active.has(id)).toBe(true);
  expect(fallOf(plans.earth, { ...USUAL_DANGERS, warRisk: 1 })).toEqual(fallOf(plans.earth, { ...USUAL_DANGERS, warRisk: 1 }));
});

describe('a body of the engine', () => {
  const BARE = { waterShare: 0.5, oxygenFraction: 0, rainMYr: 1, woodShare: 0, arableShare: 0, oreRichness: 0, resources: { fossilFuelJ: 0, uraniumKg: 0, reliefM: 0 } };
  const system = makeSystem({ seed: 11, mass: 1, age: 4.6, metals: 0 }), sun: Body = system.bodies.find(b => b.kind === 'star')!;
  it('gives its own numbers', () => {
    const rocky = system.bodies.filter(b => b.kind === 'planet' && (b.make === 'rock' || b.make === 'sea'));
    expect(rocky.length).toBeGreaterThan(0);
    for (const body of rocky) {
      const causes = causesFromReadings(system, body, 'x', 1, system.spec.age, 0, BARE)!;
      expect(causes.starLuminosityW).toBeGreaterThanOrEqual(luminosity(sun));
      expect([causes.radiusM, causes.temperatureK, causes.pressurePa, causes.orbitRadiusM]).toEqual([body.radius, body.warmth, body.air, body.orbit!.a]);
      expect(causes.gives!.neighbours).toBeGreaterThan(0);
      expect(causes.gives!.fossilFuelJ).toBe(0);
      expect(causesFromReadings(system, body, 'x', 1, system.spec.age, 0.1, { ...BARE, resources: EARTH_GIVES })!.gives).toMatchObject({ fossilFuelJ: EARTH_GIVES.fossilFuelJ, uraniumKg: EARTH_GIVES.uraniumKg, heatFlowWm2: 0.1 });
    }
    expect(luminosity({ ...sun, radius: SUN_M, temperature: SUN_K }) / 3.828e26).toBeCloseTo(1, 2);
  });
  it('a star is no world', () => expect(causesFromReadings(system, sun, 'x', 1, system.spec.age, 0, BARE)).toBeNull());
});

it('asked for a star without any, the verb says so', () => expect(runSettlementsVerb({ action: 'star' }, null)).toMatchObject({ ok: false }));

it('uses woodland regrowth for the first workshop and only runoff left after withdrawals for power', () => {
  const world = { ...EARTH, woodShare: 0.01, gives: { ...EARTH_GIVES, fossilFuelJ: 0, availableRunoffM3Yr: 0 } };
  const dry = planOf(world);
  expect(dry.steps.metal.possible).toBe(true);
  expect(dry.steps.steam.passedVia).toBe('by wood');
  expect(dry.sources.some(source => source.id === 'waterW')).toBe(false);
  const river = planOf({ ...world, gives: { ...world.gives, availableRunoffM3Yr: 1e10 } });
  expect(river.sources.some(source => source.id === 'waterW')).toBe(true);
  expect(planOf({ ...world, woodShare: 1e-18 }).steps.metal.possible).toBe(false);
});
