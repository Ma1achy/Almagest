import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { places } from '../../../../../tools/checks/rules.mjs';

const names = (path: string, shader: string) => {
  const sources = [path, shader].map(name => 'src/' + name);
  return places(new Map(sources.map(file => [file, readFileSync(file, 'utf8')])))
    .filter(p => p.rule === 'twice' && p.what.includes(' also in ')).map(p => p.what);
};

it.each([
  ['universe/address/field.ts', 'kinds/cosmos/planet-forming-disc/belts/field.wgsl'],
  ['kinds/land/planet/living/air/earth.ts', 'kinds/land/planet/living/air/earth.wgsl'],
  ['engine/render/drawn/marks/coats.ts', 'engine/render/drawn/paint/shaders/oil.wgsl'],
  ['core/physics/matter/types.ts', 'engine/render/matter/base.wgsl'],
  ['names/picture/alpha.ts', 'kinds/land/planet/shaders/solid/common.wgsl'],
  ['kinds/land/rock-roof/world.ts', 'kinds/land/planet/shaders/solid/common.wgsl'],
  ['session/galaxy/star.ts', 'kinds/cosmos/star/shaders/star.wgsl'],
  ['universe/sky/index.ts', 'kinds/land/weather/march/picture.wgsl'],
  ['kinds/life/microscopic/tissues/leaf.ts', 'kinds/life/microscopic/cell.wgsl'],
  ['kinds/life/microscopic/noise.ts', 'kinds/life/microscopic/tissues/skin.wgsl'],
  ['kinds/life/microscopic/sand.ts', 'kinds/life/microscopic/tissues/geometry.wgsl'],
])('gives different operations distinct names in %s and %s', (path, shader) => {
  expect(names(path, shader)).toEqual([]);
});
