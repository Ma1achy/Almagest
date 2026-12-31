export const WORLD_RECIPE_SAYS = {
  'world-recipe': 'This makes the land of a world without its inside and its past, so it differs from the land the page draws. Ask datedSurface, surfaceOf or planetOf of session/deep-field/dated-surface, or planetFacts where only a kind of world is wanted.',
};

const HOMES = new Set(['src/session/deep-field/crust.ts', 'src/session/deep-field/dated-surface.ts', 'src/session/deep-field/surface.ts', 'src/session/star-systems/surface.ts', 'src/makers/land/planet-sites/living/of-body.ts']);
const CALL = /\b(livingPlanet|surfaceToday)\(/g;

export function worldRecipePlaces(files) {
  return [...files].filter(([file]) => file.startsWith('src/') && file.endsWith('.ts') && !HOMES.has(file)).flatMap(([file, text]) =>
    [...text.matchAll(CALL)].map(found => ({ rule: 'world-recipe', file, line: text.slice(0, found.index).split('\n').length, what: found[1], key: `${file}: ${found[1]}` })));
}
