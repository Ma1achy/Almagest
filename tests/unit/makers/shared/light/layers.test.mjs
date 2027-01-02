import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { places, read } from '../../../../../tools/checks/rules.mjs';

it('keeps the card readable alone and leaves session types and loaders at the edge', () => {
  const paths = ['src/makers/shared/light', 'src/engine/render/light/sky', 'src/engine/render/light/lamps', 'src/core/physics/light', 'src/engine/simulate/light'];
  const field = 'src/search/field/space/light.ts';
  const callers = ['src/ui/agent/serve.dev.ts', 'src/makers/land/surfaces/sea.ts', 'src/makers/cosmos/galaxy/spectrum/band-colours.ts'];
  const inLight = file => file === field || paths.some(p => file.startsWith(p + '/') && !file.startsWith(p + '/lens/'));
  const files = new Map([...read('.')].flatMap(([file, text]) => {
    if (inLight(file) || callers.includes(file) || file.endsWith('.ts') && text.includes('.twin') && !file.endsWith('/plug.ts')) {
      return [[file, text]];
    }
    return file.endsWith('/plug.ts') ? [] : [[file, '']];
  }));
  const planted = new Map([['src/session/plug/contract.ts', '']]);
  planted.set(paths[0] + '/inspect.ts', "import type { VerbAsk } from '../../../session/plug/contract';");
  expect(places(planted)).toContainEqual(expect.objectContaining({ rule: 'layer', file: paths[0] + '/inspect.ts' }));
  const existing = JSON.parse(readFileSync('tools/checks/rules.json', 'utf8'));
  const checked = places(files);
  const fresh = checked.filter(f => inLight(f.file))
    .filter(f => !existing.some(e => e.rule === f.rule && e.key === f.key));
  expect(fresh.map(f => f.rule + ' ' + f.key), 'Use the existing physical laws and face contract.').toEqual([]);
  expect(checked.filter(f => (inLight(f.file) || callers.includes(f.file)) && ['layer', 'plug-form', 'plug'].includes(f.rule)),
    'Use a type-only plug card and pass face requests into light.').toEqual([]);
});
