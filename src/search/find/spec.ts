import type { StarAt } from '../../names/place/where';
import { laidName } from '../../universe/systems/laid';

export const specOf = (s: StarAt) => ({ seed: s.seed, mass: 1, light: s.light, age: s.age, metals: s.metals, ...laidName(s.in) && { laid: laidName(s.in) }, ...s.elements && { elements: s.elements }, ...(s.dead ? { dead: s.dead } : {}), ...(s.crowd !== undefined ? { crowd: s.crowd } : {}) });
