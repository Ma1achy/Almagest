import { expect, it } from 'vitest';
import { failed } from '../../../../../src/core/result';
import { primordialDoctor } from '../../../../../src/kinds/cosmos/primordial/verb';
import type { Take } from '../../../../../src/universe/address/faces';
import { NONE } from '../../../../../src/universe/common';

it('reports each face load failure while still reading the date of first light', async () => {
  const take: Take = async face => failed({ kind: 'not-loaded', face, why: 'planted' });
  const line = await primordialDoctor({ seed: 1, how: NONE, moment: 0n, address: null }, take);
  expect(line).toMatchObject({ of: 'primordial', state: 'fails' });
  expect(line.says).toContain('First light at');
  for (const face of ['ages', 'light', 'galaxy', 'star-tree']) {
    expect(line.says).toContain(`${face} did not load: planted`);
  }
});
