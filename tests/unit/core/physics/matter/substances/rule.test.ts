import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { stuffPlaces } from '../../../../../../tools/checks/code/stuffs.mjs';

const found = (file: string, text: string) => stuffPlaces(new Map([[file, text]])).map(p => p.key);

it('finds what a stuff weighs or how it leads heat written down outside the table', () => {
  expect(
    found('src/makers/space-works/beam.ts',
    'export const GRANITE = { densityKgM3: 2750, "youngPa": 5.5e10, id: 3 };')).toEqual(
    ['space-works/beam.ts: densityKgM3: 2750', 'space-works/beam.ts: youngPa: 5.5e10']);
  expect(found('src/kinds/rock/heat.ts', 'const g = { ledWMK: 2.7 };')).toEqual(['rock/heat.ts: ledWMK: 2.7']);
});
it('lets the table itself, what is worked out, and the media of sound be', () => {
  expect(found('src/core/physics/matter/substances/tables/base.ts', 'const g = { densityKgM3: 2750 };')).toEqual([]);
  expect(found('src/makers/shared/sound/wave/medium.ts', 'const air = { densityKgM3: 1.204, soundMps: 343.2 };')).toEqual([]);
  expect(found('src/engine/simulate/matter/surface/solid.ts', 'const g = { densityKgM3: 0.6 * grain.densityKgM3 };')).toEqual([]);
});
it('lets nothing at all weigh nothing', () => {
  expect(found('src/makers/x/a.ts', 'export const empty = { densityKgM3: 0 };')).toEqual([]);
  expect(found('src/makers/x/a.ts', 'export const iron = { densityKgM3: 7870 };')).toHaveLength(1);
});

it('reads frost and hot-spring water densities from the substance tables', () => {
  const files = ['src/core/physics/matter/vapour.ts', 'src/engine/simulate/life/tree/dead.ts'];
  expect(files.flatMap(file => found(file, readFileSync(file, 'utf8')))).toEqual([]);
});
