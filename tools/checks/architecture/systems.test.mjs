import { expect, it } from 'vitest';
import { systemPlaces } from './systems.mjs';

const found = source => systemPlaces(new Map([
  ['src/makers/land/waters/gives.ts', ''], ['src/makers/land/waters/level.ts', 'export const level = 1;'], ['src/universe/time/gives.ts', ''], ['src/universe/time/clock.ts', ''],
  ['src/makers/life/biospheres/gives.ts', ''], ['src/makers/life/biospheres/web.ts', source],
])).map(fault => fault.what);

it('refuses code of another system, also when it is loaded late, and allows its types, its own code and the clock', () => {
  expect(found("import { level } from '../../land/waters/level';")).toEqual(['runs makers/land/waters/level.ts']);
  expect(found("const m = await import('../../land/waters/level');")).toEqual(['runs makers/land/waters/level.ts']);
  expect(found("import type { Waters } from '../../land/waters/gives';\nimport { type Level } from '../../land/waters/level';")).toEqual([]);
  expect(found("import './gives';\nimport '../../../universe/time/clock';")).toEqual([]);
});
