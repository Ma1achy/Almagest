import { expect, it } from 'vitest';
import { worldRecipePlaces } from './world-recipe.mjs';

const found = files => worldRecipePlaces(new Map(Object.entries(files))).map(({ file, line, what }) => [file, line, what]);

it('refuses a second road to the land of a world, and leaves its home and the tests alone', () => {
  const second = "const at = 1;\nconst planet = livingPlanet(system, body);\n";
  expect(found({ 'src/session/things/far.ts': second })).toEqual([['src/session/things/far.ts', 2, 'livingPlanet']]);
  expect(found({ 'src/session/map/body.ts': 'surfaceToday(system, body).land' })).toEqual([['src/session/map/body.ts', 1, 'surfaceToday']]);
  expect(found({ 'src/session/deep-field/dated-surface.ts': second, 'tests/unit/a.test.ts': second, 'src/session/map/good.ts': 'surfaceOf(today, body, moment); planetFacts(system, body)' })).toEqual([]);
});
