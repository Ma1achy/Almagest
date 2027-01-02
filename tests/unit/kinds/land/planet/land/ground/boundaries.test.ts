import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { places } from '../../../../../../../tools/checks/rules.mjs';

it('keeps ground pages free of direct calls to living crust and material systems', () => {
  const here = 'src/kinds/land/planet/land/ground/';
  const living = 'src/makers/land/planet-sites/living/';
  const matter = 'src/engine/render/matter/';
  const files = new Map([here, living, matter].map(dir => [dir + 'gives.ts', '']));
  for (const name of ['globe', 'crust', 'ground/relief']) files.set(living + name + '.ts', '');
  files.set(matter + 'surface/ground.ts', '');
  for (const name of ['patch', 'surface-fields', 'close.gpu']) {
    const path = here + name + '.ts';
    files.set(path, readFileSync(path, 'utf8'));
  }
  const faults = () => places(files).filter(({ rule }: { rule: string }) => rule === 'system').map(f => f.file);
  expect(faults()).toEqual([]);
  const path = here + 'patch.ts';
  files.set(path, "import { readAt } from '../../../../../makers/land/planet-sites/living/globe';");
  expect(faults()).toEqual([path]);
});
