import { describe, expect, it } from 'vitest';
import { childOf, draw, inSpace } from '../../../../../src/core/random/chain';
import { arrivalYears, buildWorldCivilisation, LIGHT_YEARS_PER_PC, MOST_REACH_PC, momentAtElapsedYears, politiesNear, spaceDistance3Pc, starAt, starSeenFrom, sumsByHolder, type Hold, type PolityScene, type SpacePoint3Pc, type StarAnswer, type StarsNear, type StarWorlds } from '../../../../../src/makers/built/settlements';
import { runSettlementsVerb } from '../../../../../src/engine/render/settlements';
import { EARTH, WORLDS } from './civilisation-worlds';
import { plainGround } from './settlement-ground';

const HOMES = 0.1;
function starsEvery(spacingPc: number): StarsNear & { asked: number } {
  const starIn = (cell: readonly [number, number, number]): StarWorlds => {
    const seed = inSpace(99, 'place', 7, ...cell), at = (k: number) => (cell[k]! + draw(seed, 'test.star.at', k)) * spacingPc, address = `star/${cell.join('/')}`;
    const world = draw(seed, 'test.star.home') < HOMES ? EARTH : { ...WORLDS['no oxygen'], waterShare: 0, arableShare: 0, temperatureK: 240 };
    return { address, atPc: [at(0), at(1), at(2)], worlds: [{ ...world, bodyAddress: `${address}/world`, worldSeed: childOf(seed, 'world') }] };
  };
  return { asked: 0, near(at, withinPc, most) {
    this.asked++;
    const lo = at.map(x => Math.floor((x - withinPc) / spacingPc)), hi = at.map(x => Math.floor((x + withinPc) / spacingPc)), out: StarWorlds[] = [];
    for (let x = lo[0]!; x <= hi[0]!; x++) for (let y = lo[1]!; y <= hi[1]!; y++) for (let z = lo[2]!; z <= hi[2]!; z++) out.push(starIn([x, y, z]));
    const far = (s: StarWorlds) => spaceDistance3Pc(s.atPc, at);
    return out.filter(s => far(s) <= withinPc).sort((a, b) => far(a) - far(b)).slice(0, most);
  } };
}
const scene = (peoples = 1, spacingPc = 2): PolityScene & { stars: ReturnType<typeof starsEvery> } => ({ galaxySeed: 4711, how: { imagined: 0, peoples }, stars: starsEvery(spacingPc) });
const NOW = momentAtElapsedYears(0n, 5e6), later = (years: number) => momentAtElapsedYears(NOW, years);
const PLACES: SpacePoint3Pc[] = Array.from({ length: 60 }, (_, i) => [(i % 10) * 130, Math.floor(i / 10) * 130, 0]);
const one = scene(), stars = PLACES.map(p => one.stars.near(p, 5, 1)[0]!), answers = stars.map(s => starAt(one, s, NOW));
const held = answers.filter((a): a is StarAnswer & { holder: Hold } => a.holder !== null);

describe('who holds a star', () => {
  it('there are holders, borders and stars of nobody to test on', () => {
    expect(new Set(held.map(a => a.holder.polity.seed)).size).toBeGreaterThan(1);
    expect(held.some(a => a.waiting.length > 0)).toBe(true);
    expect(held.some(a => a.status === 'colony')).toBe(true);
  });
  it('nothing comes faster than its ships, nor they than light', () => {
    for (const { star, holder: { polity, arrivedYears } } of held) {
      const { steps, fleetSpeedC } = polity.record.plan, lightYears = spaceDistance3Pc(star.atPc, polity.home.atPc) * LIGHT_YEARS_PER_PC;
      if (!lightYears) continue;
      expect(fleetSpeedC).toBeLessThanOrEqual(0.5);
      expect(arrivedYears - steps.stars.firstReachedYears!).toBeGreaterThanOrEqual(lightYears / fleetSpeedC * (1 - 1e-9));
    }
  });
  it('both sides of a border say the same, in any order: it is the first who came', () => {
    const again = scene(), back = [...stars].reverse().map(s => starAt(again, s, NOW)).reverse();
    expect(back.map(a => [a.status, a.holder?.polity.seed, a.holder?.since])).toEqual(answers.map(a => [a.status, a.holder?.polity.seed, a.holder?.since]));
    for (const { star, holder, waiting } of held) for (const other of waiting) {
      const [first, second] = [holder.polity, other.polity].map(p => momentAtElapsedYears(p.record.originMoment, arrivalYears(p, star.atPc)!));
      expect(first! <= second!).toBe(true);
    }
  });
  it('0, 1,000 and 1,000,000 years are one story: what is held stays theirs until it ends, and ends when it was said to', () => {
    for (const { star, holder } of held) for (const years of [1000, 1e5, 1e6]) {
      const then = starAt(one, star, later(years));
      const hold = [then.holder, ...then.ruins].find(h => h?.polity.seed === holder.polity.seed);
      if (years < 5e5 && hold) expect(hold.since).toBe(holder.since);
      if (holder.until > later(years) && then.status !== 'their own') expect(then.holder?.polity.seed).toBe(holder.polity.seed);
      if (holder.until <= later(years)) expect(then.holder?.polity.seed).not.toBe(holder.polity.seed);
    }
  });
  it('sums by holder are the sums of the stars', () => {
    const sums = [...sumsByHolder(answers).values()], all = answers.reduce((n, a) => n + (a.snapshot?.totalPowerW ?? 0), 0);
    expect(sums.reduce((n, s) => n + s.powerW, 0) / all).toBeCloseTo(1, 9);
  });
});

describe('the setting', () => {
  it('off means nothing, and asks for nothing', () => {
    const off = scene(0);
    expect(stars.map(s => starAt(off, s, NOW)).every(a => a.status === 'nobody' && !a.snapshot && !a.ruins.length && a.why.join() === 'peoples are off in this universe')).toBe(true);
    expect(off.stars.asked).toBe(0);
  });
  it('more only adds', () => {
    const told = (peoples: number) => politiesNear(scene(peoples), [600, 300, 0], NOW).polities.map(p => JSON.stringify([p.seed, p.home.address, p.record.fall, p.record.plan.steps.stars, String(p.record.originMoment)]));
    const some = told(0.4), all = told(1);
    expect(some.length).toBeGreaterThan(0);
    expect(all.length).toBeGreaterThan(some.length);
    expect(all).toEqual(expect.arrayContaining(some));
  });
});

it('a crowded centre costs no more than an empty arm', () => {
  const cost = (spacingPc: number) => { const s = scene(1, spacingPc), star = s.stars.near([200, 200, 0], 5, 1)[0]!; s.stars.asked = 0; return { ...starAt(s, star, NOW).cost, asked: s.stars.asked }; };
  const arm = cost(2), centre = cost(0.4);
  expect(centre.beginnings).toBe(arm.beginnings);
  expect(centre.asked).toBe(centre.beginnings);
  expect(centre.starsAsked).toBeLessThanOrEqual(32 * centre.beginnings);
  expect(centre.beginnings).toBeLessThan(400);
});

describe('from afar', () => {
  const near = held.find(a => a.status === 'home' || a.status === 'colony')!;
  it('it is seen as it was when the light left', () => {
    const from: SpacePoint3Pc = [near.star.atPc[0], near.star.atPc[1], near.star.atPc[2] + 300], seen = starSeenFrom(one, near.star, from, NOW);
    expect(Number(NOW - seen.answer.moment) / 2 ** 32 / 31557600 / (300 * LIGHT_YEARS_PER_PC)).toBeCloseTo(1, 6);
  });
  it('the star is dimmed by the share the swarm takes, and that comes back as heat', () => {
    for (const { star } of held) {
      const seen = starSeenFrom(one, star, star.atPc, NOW), { record } = seen.answer;
      if (record) expect(seen.heatW).toBeCloseTo(seen.dimmedShare * record.causes.starLuminosityW, -12);
      if (seen.heatW) expect(seen.heatK).toBeGreaterThan(50);
    }
  });
});

it('a colony hands its people, date and craft to the towns of its world', () => {
  const colony = held.find(a => a.status === 'colony' && a.record)!, record = colony.record!;
  const world = buildWorldCivilisation(record.causes, { peoplesRarity: 1 }, NOW, { forcePresent: true, peopleSeed: record.peopleSeed, originMoment: record.originMoment, baseRecord: record.baseRecord, development: { brings: new Set(['metal', 'electric', 'atom', 'orbit', 'system']) } }, { surfaceFactory: () => plainGround(), regionCount: 1, gridSize: 24, maxSitesPerRegion: 3 })!;
  expect([world.record.peopleSeed, world.record.origin]).toEqual([record.peopleSeed, record.origin]);
  expect(MOST_REACH_PC).toBe(1000);
});

it('the verb tells of a star', () => {
  const { star } = held[0]!, told = runSettlementsVerb({ action: 'star' }, null, undefined, { scene: one, star, fromPc: star.atPc, moment: NOW });
  expect(told).toMatchObject({ ok: true, data: { star: star.address, status: held[0]!.status } });
  expect(() => JSON.stringify(told)).not.toThrow();
});
