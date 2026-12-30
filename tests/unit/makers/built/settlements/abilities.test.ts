import { expect, it } from 'vitest';
import { ABILITIES, ALL_PEOPLE_BASES, developmentAt, developmentOf, type WorldCauses } from '../../../../../src/makers/built/settlements';
import { keptWith } from '../../../../../src/makers/built/settlements/development/web';
import { EARTH, EARTH_GIVES } from './civilisation-worlds';

const human = ALL_PEOPLE_BASES.find(p => p.family === 'human')!, swimmer = ALL_PEOPLE_BASES.find(p => p.environment.medium === 'water')!;
const plan = (causes: WorldCauses, base = human) => developmentOf(5, base, causes, { choosesToStay: false });
const sea: WorldCauses = { ...EARTH, waterShare: 1, arableShare: 0, woodShare: 0, gives: { ...EARTH_GIVES, fossilFuelJ: 0, underwaterPowerW: 1e12, underwaterFoodW: 1e12 } };
const viaOf = (p: ReturnType<typeof plan>, id: 'metal' | 'orbit') => { const at = p.web[id]; return at.reached ? at.via : `never: ${at.why}`; };

it('every ability names what it opens and only abilities there are', () => {
  const ids = new Set(ABILITIES.map(a => a.id));
  expect(ids.size).toBe(ABILITIES.length);
  for (const a of ABILITIES) {
    expect(a.ways.length).toBeGreaterThan(0);
    for (const way of a.ways) for (const before of way.after ?? []) expect(ids.has(before)).toBe(true);
  }
});

it('comes to metal under water cold, at a vent, or by living things', () => {
  const cold = plan({ ...sea, gives: { ...sea.gives!, workableNativeMetalKg: 1e6 } }, swimmer);
  const vent = plan({ ...sea, gives: { ...sea.gives!, ventMetalKg: 1e8 } }, swimmer);
  const living = plan(sea, swimmer);
  expect([viaOf(cold, 'metal'), viaOf(vent, 'metal'), viaOf(living, 'metal')]).toEqual(['by cold working', 'at a vent', 'by living things']);
});

it('leaves a world from the sea, through ice, by nuclear rockets, or never', () => {
  const metal = { ...sea.gives!, workableNativeMetalKg: 1e6 };
  expect(viaOf(plan({ ...sea, gives: metal }, swimmer), 'orbit')).toBe('from the sea surface');
  expect(viaOf(plan({ ...sea, temperatureK: 260, gives: metal }, swimmer), 'orbit')).toBe('from the ice');
  expect(viaOf(plan({ ...EARTH, gravityMs2: 100 }), 'orbit')).toBe('by nuclear rockets');
  expect(viaOf(plan({ ...EARTH, gravityMs2: 400 }), 'orbit')).toMatch(/^never/);
});

it('skips what it does not need: computing by flow asks for no current', () => {
  const p = plan({ ...EARTH, woodShare: 0.35, gives: { ...EARTH_GIVES, fossilFuelJ: 0, reliefM: 0, heatFlowWm2: 0 } });
  expect(p.web['computing by flow'].reached).toBe(true);
});

it('loses what too few hands can no longer keep, and what hangs on it', () => {
  const p = plan(EARTH), many = keptWith(ABILITIES, p.web, 1e10), few = keptWith(ABILITIES, p.web, 3000);
  expect(many.has('chip works')).toBe(true);
  expect([few.has('farming'), few.has('metal'), few.has('atom'), few.has('computing by current'), few.has('chip works')]).toEqual([true, true, false, false, false]);
  const late = developmentAt(p, p.steps.atom.firstReachedYears! + 100), shaken = developmentAt(p, p.steps.atom.firstReachedYears! + 100, null, 1e-7);
  expect(late.able.has('atom')).toBe(true);
  expect(shaken.lost.has('atom')).toBe(true);
  expect(shaken.able.has('atom')).toBe(false);
});
