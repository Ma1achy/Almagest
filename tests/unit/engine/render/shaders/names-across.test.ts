import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { places } from '../../../../../tools/checks/rules.mjs';

const names = (path: string, shader: string) => {
  const sources = [path, shader].map(name => 'src/' + name);
  return places(new Map(sources.map(file => [file, readFileSync(file, 'utf8')])))
    .filter(p => p.rule === 'twice' && p.what.includes(' also in ')).map(p => p.what);
};

it.each([
  ['universe/address/field.ts', 'kinds/young-disc/belts/field.wgsl'],
  ['kinds/planet/living/air/earth.ts', 'kinds/planet/living/air/earth.wgsl'],
  ['engine/render/drawn/marks/coats.ts', 'engine/render/drawn/paint/shaders/oil.wgsl'],
  ['core/physics/matter/types.ts', 'engine/render/matter/base.wgsl'],
  ['names/picture/alpha.ts', 'kinds/planet/shaders/solid-common.wgsl'],
  ['kinds/rock-roof/world.ts', 'kinds/planet/shaders/solid-common.wgsl'],
  ['session/star.ts', 'kinds/star/shaders/star.wgsl'],
  ['universe/sky/index.ts', 'kinds/weather/march/picture.wgsl'],
  ['kinds/small/leaf.ts', 'kinds/small/cell.wgsl'],
  ['kinds/small/noise.ts', 'kinds/small/hide.wgsl'],
  ['kinds/small/sand.ts', 'kinds/small/z.wgsl'],
])('gives different operations distinct names in %s and %s', (path, shader) => {
  expect(names(path, shader)).toEqual([]);
});
