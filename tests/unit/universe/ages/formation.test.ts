import { expect, it } from 'vitest';
import { stateAt } from '../../../../src/universe/ages/face';
import { historyOfAge } from '../../../../src/universe/ages/history';
import { lifeOfSystem } from '../../../../src/universe/ages/system';
import type { Spec } from '../../../../src/universe/systems/record';
import { YEAR_STEPS } from '../../../../src/universe/time/clock';
import { valueOf } from '../../names/value';

it('follows one seed from the cloud to the remnant and back to the same bits', () => {
  const spec: Spec = { seed: 7, mass: 1, age: 4.6, metals: 0, stars: 1 };
  const life = lifeOfSystem(spec);
  const death = life.changes.find(change => change.kind === 'planetary nebula')!;
  const timeline = [life.momentOf(-.0004), life.momentOf(.001), 0n, life.momentOf(9.5), death.moment + YEAR_STEPS];
  const at = (moment: bigint) => valueOf(stateAt({ spec }, moment));
  const [cloud, disc, sun, giant, dead] = timeline.map(at);
  expect(cloud?.system?.formation?.stage).toBe('cloud');
  expect(cloud?.body).toBeUndefined();
  expect(disc?.system?.formation?.stage).toBe('disc');
  expect(giant!.star!.radiusSuns).toBeGreaterThan(sun!.star!.radiusSuns);
  expect(giant!.star!.luminositySuns).toBeGreaterThan(sun!.star!.luminositySuns);
  expect(dead?.body?.compact?.kind).toBe('white dwarf');
  for (const [index, moment] of timeline.entries()) {
    const before = [cloud, disc, sun, giant, dead][index];
    expect(at(timeline[timeline.length - 1 - index]!)).toEqual([dead, giant, sun, disc, cloud][index]);
    expect(at(moment)).toEqual(before);
  }
  const history = historyOfAge(dead!);
  const events = history.between(timeline[0]!, timeline[4]!);
  expect(events.map(event => event.what)).toEqual(expect.arrayContaining([
    'Molecular core collapse', 'Centrifugal disc around A', 'planetary nebula',
  ]));
  expect(events.every(event => !!event.why)).toBe(true);
  expect(historyOfAge(cloud!).between(timeline[0]!, timeline[4]!)).toEqual(events);
  const world = life.today.bodies.find(body => body.kind === 'planet')!;
  const worldHistory = historyOfAge(valueOf(stateAt({ spec, body: world.id }, 0n)));
  expect(worldHistory.between(timeline[0]!, timeline[4]!).map(event => event.what)).toContain('planetary nebula');
  expect(worldHistory.missing).toContainEqual({ kind: 'part-not-in-yet', what: 'dated changes of the interior, crust, sea, air and life' });
});

it('gives a young system the same bodies and the same disc at its date as a year before and after', () => {
  const near = (of: Spec) => [-YEAR_STEPS, 0n, YEAR_STEPS].map(moment => valueOf(stateAt({ spec: of }, moment)));
  for (const seed of [5, 23]) {
    const [before, now, after] = near({ seed, mass: 1, age: 2e-3, metals: 0, stars: 1 }).map(({ stage, system }) => ({ stage, system: system!.system, disc: system!.formation!.discs[0]! }));
    for (const other of [before!, after!]) {
      expect(now!.stage).toBe(other.stage);
      expect(now!.system.bodies.map(({ id, make }) => id + make)).toEqual(other.system.bodies.map(({ id, make }) => id + make));
      for (const [i, body] of now!.system.bodies.entries()) expect(body.mass / other.system.bodies[i]!.mass).toBeCloseTo(1, 3);
      expect(now!.disc.alive).toBe(other.disc.alive);
      expect(now!.disc.gasMassKg / other.disc.gasMassKg).toBeCloseTo(1, 3);
    }
    expect(now!.disc.alive).toBe(true);
  }
  expect(near({ seed: 7, mass: 1, age: 4.6, metals: 0, stars: 1 }).map(({ system }) => system!.formation)).toEqual([undefined, undefined, undefined]);
});
