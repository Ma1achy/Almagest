import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CORNER, PLATE, ROW, STRAND } from '../../../../../src/makers/life/fauna/plans/words';

const shader = readFileSync('src/engine/render/shaders/being.wgsl', 'utf8');
const strideOf = (name: string) => Number(new RegExp(`const ${name} = (\\d+)u;`).exec(shader)?.[1]);

it('reads the rows of a body as wide as its maker writes them', () => {
  expect({ corner: strideOf('BEING_CORNER'), strand: strideOf('BEING_STRAND'), row: strideOf('BEING_ROW') }).toEqual({ corner: CORNER, strand: STRAND, row: ROW });
  expect(shader).toContain(`${PLATE}u`);
});
