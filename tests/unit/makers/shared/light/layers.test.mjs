import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { places } from '../../../../../tools/checks/rules.mjs';

it('keeps the card readable alone and leaves session types and loaders at the edge', () => {
  const paths = ['src/makers/shared/light', 'src/engine/render/light/sky', 'src/engine/render/light/lamps', 'src/core/physics/light', 'src/engine/simulate/light'];
  const files = new Map();
  for (const dir of paths) {
    for (const name of readdirSync(dir, { recursive: true })) {
      if (name.startsWith('lens/') || !/\.(ts|wgsl)$/.test(name)) continue;
      const file = dir + '/' + name;
      files.set(file, readFileSync(file, 'utf8'));
    }
  }
  const field = 'src/search/field/space/light.ts';
  files.set(field, readFileSync(field, 'utf8'));
  for (const name of readdirSync('src', { recursive: true })) {
    const path = 'src/' + name;
    if (!files.has(path) && !path.endsWith('/plug.ts') && /\.(ts|wgsl|json)$/.test(path)) files.set(path, '');
  }
  for (const file of ['src/ui/agent/serve.dev.ts', 'src/makers/land/surfaces/sea.ts', 'src/makers/cosmos/galaxy/spectrum/band-colours.ts']) {
    files.set(file, readFileSync(file, 'utf8'));
  }
  const planted = new Map([['src/session/plug/contract.ts', '']]);
  planted.set(paths[0] + '/inspect.ts', "import type { VerbAsk } from '../../../session/plug/contract';");
  expect(places(planted)).toContainEqual(expect.objectContaining({ rule: 'layer', file: paths[0] + '/inspect.ts' }));
  const existing = JSON.parse(readFileSync('tools/checks/rules.json', 'utf8'));
  const checked = places(files);
  const fresh = checked.filter(f => paths.some(p => f.file.startsWith(p + '/')) || f.file === field)
    .filter(f => !existing.some(e => e.rule === f.rule && e.key === f.key));
  expect(fresh.map(f => f.rule + ' ' + f.key), 'Use the existing physical laws and face contract.').toEqual([]);
  expect(checked.filter(f => ['layer', 'plug-form', 'plug'].includes(f.rule)), 'Use a type-only plug card and pass face requests into light.').toEqual([]);
});
