import { describe, expect, it } from 'vitest';
import { valueOf } from '../../../names/value';
import { lifeOfSystem } from '../../../../../src/universe/ages/system';
import { systemAt } from '../../../../../src/universe/births/face';
import { spaceAtOf } from './space';
import { worldPast } from '../../../../../src/makers/cosmos/interiors/past/history';
import { ladderGyr, nodeAtOrBelow } from '../../../../../src/makers/cosmos/interiors/past/ladder';

const systemOf = (seed: number) => valueOf(systemAt({ seed, mass: 1, age: 4.6, metals: 0 }, 0n)).system;
function worldsOf(seeds: readonly number[]) {
  return seeds.flatMap(seed => {
    const system = systemOf(seed);
    return system.bodies.filter(body => body.kind === 'planet').map(body => ({ system, body }));
  });
}

describe('the past of a world', () => {
  it('has rising ladder ages and finds the node at or below an age', async () => {
    for (let node = 0; node < 80; node++) {
      expect(ladderGyr(node + 1)).toBeGreaterThan(ladderGyr(node));
      expect(nodeAtOrBelow(ladderGyr(node))).toBe(node);
    }
  });

  it('ends at the air of today for every world of three systems', async () => {
    for (const world of worldsOf([1, 2, 16])) {
      const today = valueOf(valueOf(await worldPast(world, spaceAtOf(world))).atAge(world.system.spec.age));
      expect(today.airPa).toBeCloseTo(world.body.air, 6);
      expect(today.warmthK).toBeCloseTo(world.body.warmth, 6);
      expect(today.surface).toBe(world.body.make);
    }
  });

  it('gives the same state in any order of asking', async () => {
    const [world] = worldsOf([16]).filter(w => w.body.make === 'sea');
    const ages = [9, 0.05, 4.6, 1, 13];
    const first = valueOf(await worldPast(world!, spaceAtOf(world!))), second = valueOf(await worldPast(world!, spaceAtOf(world!)));
    const forth = [];
    for (const age of ages) forth.push(valueOf(first.atAge(age)));
    const back = [...ages].reverse().map(age => valueOf(second.atAge(age)));
    expect(back.reverse()).toEqual(forth);
    expect(valueOf(second.events())).toEqual(valueOf(first.events()));
  });

  it('dates its events in order and refuses a date before the birth', async () => {
    for (const world of worldsOf([1, 16])) {
      const past = valueOf(await worldPast(world, spaceAtOf(world)));
      const events = valueOf(past.events());
      expect(events.map(event => event.ageGyr)).toEqual(events.map(event => event.ageGyr).sort((a, b) => a - b));
      for (const event of events) expect(event.ageGyr).toBeLessThanOrEqual(world.system.spec.age);
      expect(past.atAge(-1)).toMatchObject({ ok: false, error: { kind: 'before-birth' } });
    }
  });

  it('lets heat, loss of air and radius act on one another', async () => {
    const giants = worldsOf([1, 2]).filter(w => w.body.make === 'neptune');
    expect(giants.length).toBeGreaterThan(0);
    for (const world of giants) {
      const past = valueOf(await worldPast(world, spaceAtOf(world)));
      const young = valueOf(past.atAge(0.05)), old = valueOf(past.atAge(4.6));
      expect(young.radiusM).toBeGreaterThan(old.radiusM);
      expect(young.heatWm2).toBeGreaterThan(old.heatWm2);
    }
  });

  it('ends a world where its star swallows it or throws it out', async () => {
    const world = worldsOf([1, 2, 16]).find(w => lifeOfSystem(w.system.spec).changes.some(c => c.body === w.body.id && c.kind === 'swallowed'))!;
    const end = lifeOfSystem(world.system.spec).changes.find(c => c.body === world.body.id)!;
    const past = valueOf(await worldPast(world, spaceAtOf(world)));
    expect(past.atAge(end.ageGyr + 0.1)).toMatchObject({ ok: false, error: { kind: 'gone' } });
    expect(valueOf(past.events(end.ageGyr + 0.1)).at(-1)).toMatchObject({ ageGyr: end.ageGyr });
  });
});
