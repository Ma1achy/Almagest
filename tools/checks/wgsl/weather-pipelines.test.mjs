import { expect, it } from 'vitest';
import { MapMaker } from '../../../src/kinds/land/weather/columns/maps.gpu';
import { ColumnPass } from '../../../src/kinds/land/weather/columns/pass.gpu';
import { DomeMaker } from '../../../src/kinds/land/weather/march/dome/maker.gpu';
import { TowardMaker } from '../../../src/kinds/land/weather/march/toward.gpu';

it.each([MapMaker, ColumnPass, DomeMaker, TowardMaker])('finds each requested entry point in the assembled shader for %s', async maker => {
  const entries = [];
  const recorder = {
    createShaderModule: descriptor => descriptor,
    createComputePipelineAsync: async ({ compute }) => { entries.push(compute); },
  };
  await maker.make(recorder);
  expect(entries.length).toBeGreaterThan(0);
  for (const { module, entryPoint } of entries) expect(module.code).toContain('fn ' + entryPoint + '(');
});
