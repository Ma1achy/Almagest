import { expect, it, vi } from 'vitest';
import { failed } from '../../../../../src/core/result';
import { datedLight } from '../../../../../src/engine/simulate/light/face';
import type { Take } from '../../../../../src/universe/address/faces';
import { WHOLE_UNIVERSE } from '../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../src/universe/common';

const glowOpened = vi.hoisted(() => vi.fn());
vi.mock('../../../../../src/makers/shared/light/feeds/gather', async load => {
  glowOpened();
  return load();
});

it('reads the sky without loading ground, weather and life emitters', async () => {
  const take: Take = async face => failed({ kind: 'not-in-yet', face, asker: 'test' });
  const face = datedLight(take, { seed: 1, how: NONE });
  expect((await face.of({ address: WHOLE_UNIVERSE, moment: 0n })).ok).toBe(true);
  expect(glowOpened).not.toHaveBeenCalled();
});
