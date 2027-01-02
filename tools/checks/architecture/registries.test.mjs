import { expect, it } from 'vitest';
import { registryPlaces } from './registries.mjs';

const PLANTS = 'export const PLANTS: Record<string, {\n  n: number;\n}> = {\n  oak: { n: 1 },\n};\n';
const found = (reader, adder = "import { PLANTS } from './plants';\nPLANTS['old-oak'] = { n: 2 };\n") => registryPlaces(new Map([
  ['src/plants.ts', PLANTS], ['src/ages.ts', adder], ['src/wood.ts', "import { PLANTS as ALL } from './plants';\n" + reader],
])).map(({ file, line }) => file + ':' + line);

it('finds a choice among all that other files have added, and lets a name be looked up', () => {
  expect(found('const wild = Object.keys(ALL).sort();')).toEqual(['src/wood.ts:2']);
  expect(found('const wild = [...ALL];')).toEqual(['src/wood.ts:2']);
  expect(found("const oak = ALL.oak, has = 'oak' in ALL;")).toEqual([]);
});

it('allows a list that only its own file fills', () => {
  expect(found('const wild = Object.keys(ALL).sort();', '')).toEqual([]);
});
