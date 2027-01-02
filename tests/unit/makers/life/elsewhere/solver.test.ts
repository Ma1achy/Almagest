import { describe, expect, it } from 'vitest';
import { PLACE_KINDS, placeKind } from '../../../../../src/makers/life/elsewhere/kinds';
import { solvePlace } from '../../../../../src/makers/life/elsewhere/solver';
import { seededPlaces } from '../../../../../src/makers/life/elsewhere/twenty';
import { elsewhereVerb } from '../../../../../src/makers/life/elsewhere/verb';
import { systemElsewhere } from '../../../../../src/makers/life/elsewhere/from-body';
import type { StarSystem } from '../../../../../src/universe/systems/record';

describe('life elsewhere', () => {
  it('answers each place with a reason, the same every time', () => {
    const once = seededPlaces(5, 20), again = seededPlaces(5, 20);
    expect(once).toEqual(again);
    for (const { verdict } of once) expect(verdict.why.length).toBeGreaterThan(5);
    expect(once.filter(s => s.verdict.outcome === 'none').length).toBeGreaterThan(3);
    expect(once.some(s => s.verdict.outcome === 'small')).toBe(true);
  });

  it('keeps imagined chemistries off unless asked', () => {
    const chems = (imagined: boolean) => new Set(seededPlaces(1, 400, imagined).flatMap(s => s.verdict.chem ? [s.verdict.chem] : []));
    expect([...chems(false)]).toEqual(['water-carbon']);
    expect(chems(true).size).toBeGreaterThan(1);
  });

  it('says why none, by solvent, energy, stuff or time', () => {
    const why = (kind: string) => solvePlace(placeKind(kind)!.made(11), 11).why;
    expect(why('comet')).toMatch(/too short|melted|stood/);
    expect(why('methane-lake')).toMatch(/no water/);
    expect(why('high-pressure-ice')).toMatch(/no .*P/);
  });

  it('leaves remains where life began and the liquid went', () => {
    const failedOne = seededPlaces(1, 2000).find(s => s.verdict.outcome === 'failed')!;
    expect(failedOne.verdict.sign).not.toMatch(/nothing/);
  });

  it('reads the bodies of a system and refuses a bad ask', () => {
    const body = (over: object) => ({ id: 'x', name: 'x', kind: 'moon', make: 'ice', about: 'p', orbit: null, mass: 4.8e22, radius: 1.56e6, temperature: 0, day: 1, tilt: 0, lean: 0, turn: 0, locked: true, warmth: 100, air: 0, tide: 0.05, ...over });
    const system = { spec: { seed: 1, age: 4.5 }, bodies: [body({}), body({ id: 'g', kind: 'planet', make: 'giant', mass: 1.9e27, radius: 7e7 })], pairs: [], belts: [] } as unknown as StarSystem;
    const told = systemElsewhere(system);
    expect(told.find(t => t.body === 'x')!.places.map(p => p.name)).toContain('sea under the ice');
    expect(told.find(t => t.body === 'g')!.places[0]!.name).toBe('cloud decks');
    const ask = { args: ['at', 'nowhere'], flags: {}, seed: 1, how: { imagined: 0 } };
    expect(elsewhereVerb(ask).ok).toBe(false);
    expect(elsewhereVerb({ ...ask, args: ['kinds'] })).toMatchObject({ ok: true });
    expect(PLACE_KINDS.length).toBeGreaterThanOrEqual(10);
  });
});
