import { makeSystem } from '../../../../../src/universe/systems/make';
import type { Spec, StarSystem } from '../../../../../src/universe/systems/record';
import { lifeOn } from '../../../../../src/search/catalogue/lives';
import type { Common } from '../../../../../src/universe/common';

export const ALL: Common = { imagined: 1, peoples: 1 };
const specs: Spec[] = Array.from({ length: 3000 }, (_, i) => ({ seed: 52000 + i, mass: 1, light: [.02, .1, .4, 1, 2][i % 5]!, age: 1 + i % 10, metals: 0, crowd: 8 }));
export const systemsOf = () => specs.map(makeSystem);
export const told = (systems: StarSystem[]) => systems.flatMap(s => s.bodies.flatMap(b => { const life = lifeOn(s, b, ALL); return life ? [{ s, b, life }] : []; }));
export const every = <T>(l: readonly T[], n: number) => l.filter((_, i) => i % Math.max(1, Math.floor(l.length / n)) === 0).slice(0, n);
