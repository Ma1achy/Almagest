import { expect, it } from 'vitest';
import { plugFaults } from '../../../../../src/session/plug/register';
import { facesFor } from '../../../../../src/session/plug/faces';
import type { Plug } from '../../../../../src/session/plug/contract';
import life from '../../../../../src/session/life-web/plug';
import { NONE } from '../../../../../src/universe/common';
import { placeKey } from '../../../../../src/universe/address/place-key';

const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1' });
const reader = { id: 'reader', name: 'Life reader', ticket: 'life', reads: ['life'] } satisfies Plug;

it('opens the life face and identifies a missing source by name', async () => {
  expect(plugFaults([reader, life])).toEqual([]);
  const take = facesFor([reader, life], { seed: 12, how: NONE })(reader);
  const opened = await take('life');
  expect(opened.ok).toBe(true);
  if (!opened.ok) return;
  expect(await opened.value.of({ address, moment: 0n })).toEqual({
    ok: false, error: { kind: 'not-in-yet', face: 'ages', asker: 'life-web' },
  });
});
