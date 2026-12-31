import { afterEach, beforeAll, expect, it } from 'vitest';
import { makeSystem } from '../../../../../../src/universe/systems/make';
import { withLife } from '../../../../../../src/universe/common';
import { livingPlanet } from '../../../../../../src/makers/land/planet-sites/living/of-body';
import { WORDS, landOn, spotOn } from '../../../../../../src/makers/life/alien/vegetation/tell';
import { geologySoon } from '../../../../../../src/makers/land/terrain/geology';
import { planetOf } from '../../../../../../src/session/deep-field/dated-surface';
import { landOf } from '../../../../../../src/makers/life/alien/vegetation/claim';
import { LANDS } from '../../../../../../src/makers/life/alien/vegetation/needs';
import { WILD_LANDINGS } from '../../../../../../src/ui/place/index';

beforeAll(async () => { await geologySoon(); });
afterEach(() => new Promise<void>(r => { setTimeout(r); }));
const ALL = { imagined: 1, peoples: 0 }, make = (seed: number, mass: number) => makeSystem({ seed, mass, age: 4.6, metals: 0 });
it('says the land that the ground will grow, nothing without the setting, and has words for each', () => {
  const t = performance.now(); let some = 0, bodies = 0;
  for (let i = 1; i < 300; i++) { const s = make(i, 0.6 + 0.1 * (i % 8)), full = withLife(s, ALL); s.bodies.forEach((b, k) => { bodies++; const p = livingPlanet(full, full.bodies[k]!), l = b.make === 'sea' ? landOn(p) : null; expect(landOn(livingPlanet(s, b))).toBeNull(); if (l) { some++; expect(landOf(p.imagined, p, p.past!.star)).toEqual(l); } }); }
  expect(some).toBeGreaterThan(20); console.log(`TELL ${bodies} bodies, ${some} with a land, ${(performance.now() - t).toFixed(0)} ms with making them`); for (const n of LANDS) expect(WORDS[n].length).toBeGreaterThan(5);
});
it.each(WILD_LANDINGS.map(p => [p.id, p] as const))('%s: finds a place where it stands thick, the same twice', (id, p) => {
  const s = make(p.system.seed, p.system.mass), full = withLife(s, ALL), b = full.bodies.find(x => x.id === p.ground!.world)!, t = performance.now(), planet = planetOf(full, b, 0n)!, a = spotOn(planet, b.radius)!; console.log(`TELL ${id} ${landOn(planet)!.name} ${JSON.stringify(a)} ${(performance.now() - t).toFixed(0)} ms`);
  expect(a.held).toBeGreaterThan(0.6); expect(spotOn(planet, b.radius)).toEqual(a); expect(spotOn({ ...planet, imagined: undefined }, b.radius)).toBeNull();
});
