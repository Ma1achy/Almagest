import { expect, it } from 'vitest';
import { threadPlaces } from './threads.mjs';

const faults = (file, source) => threadPlaces(new Map([[file, source]]));

it('rejects hardwareConcurrency reads anywhere in src outside the one home', () => {
  expect(faults('src/engine/run/jobs/crew.ts', 'const n = navigator.hardwareConcurrency ?? 4;')).toEqual([
    expect.objectContaining({ rule: 'thread-count', line: 1 }),
  ]);
  expect(faults('src/session/flight/arrival.ts', 'const n = globalThis.navigator?.hardwareConcurrency;')).toEqual([
    expect.objectContaining({ rule: 'thread-count', line: 1 }),
  ]);
  expect(faults('src/makers/a.ts', 'const { hardwareConcurrency } = navigator;')).toEqual([
    expect.objectContaining({ rule: 'thread-count', line: 1 }),
  ]);
  expect(faults('src/kinds/a.ts', "const n = navigator['hardwareConcurrency'];")).toEqual([
    expect.objectContaining({ rule: 'thread-count', line: 1 }),
  ]);
});

it('allows hardwareConcurrency in the single home, in types, comments, strings and outside src', () => {
  expect(faults('src/core/workers/cores.ts', 'export const n = globalThis.navigator?.hardwareConcurrency ?? 4;')).toEqual([]);
  expect(faults('src/engine/a.ts', 'export interface Nav { hardwareConcurrency?: number }\n// navigator.hardwareConcurrency\nconst s = "hardwareConcurrency";')).toEqual([]);
  expect(faults('tests/unit/a.test.ts', 'const n = navigator.hardwareConcurrency;')).toEqual([]);
});
