import { grainM } from '../../../core/physics/matter/substances/face';
import { substance } from '../../../core/physics/matter/substances';
import { GROWS } from './age';
import { exposureForms } from './mixture';
import { isRecipe, KINDS, RECIPES } from './kinds';
import type { SurfaceRecipe } from './patterns';
import { fragments, sections } from './sections';

const clay = KINDS['dry mud']();
export const shoreSpecimens = new Map<string, SurfaceRecipe>([
  ['kaolin clay', { ...clay, sub: [substance('kaolinite'), clay.sub[1], clay.sub[2], clay.sub[3]] }],
]);

// source: test shore, one grain deep, covering half the substrate before wear
for (const [label, id, flags] of [
  ['salt','salt',exposureForms.sediment], ['silt','silt',exposureForms.sediment],
  ['moss','moss coat',GROWS | exposureForms.shoots], ['lichen','grey lichen',GROWS],
] as const) {
  const bed = KINDS.shingle();
  const living = (flags & GROWS) !== 0;
  shoreSpecimens.set(label + ' on shingle', {
    ...bed, film: substance(id), filmUm: 1e6 * grainM(id), flags,
    answers: { ...bed.answers, life: living ? .5 : 0, wind: living ? 0 : .5 },
  });
}

const specimens = new Map<string, SurfaceRecipe>(shoreSpecimens);
for (const [name, rock] of Object.entries(sections)) {
  specimens.set(name, rock);
  specimens.set(name + ' shingle', fragments(rock));
}

export function recipeNamed(name: string, seed: number): SurfaceRecipe | undefined {
  if (isRecipe(name)) return RECIPES[name](seed);
  const row = specimens.get(name);
  if (!row) return undefined;
  return row.parent ? { ...row, seed, parent: { ...row.parent, seed } } : { ...row, seed };
}

