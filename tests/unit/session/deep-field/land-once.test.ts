import { expect, it, vi } from 'vitest';
import { failed } from '../../../../src/core/result';
import * as jobs from '../../../../src/engine/run/jobs/index';
import { jobKey } from '../../../../src/engine/run/jobs/queue';
import { landFrom } from '../../../../src/session/deep-field/land-jobs';
import { NONE } from '../../../../src/universe/common';

it('asks for the land of a world under one name, whoever asks and by whatever clock', async () => {
  const request = vi.fn(async () => ({ result: failed({ kind: 'nothing-there', address: '', what: 'ground' }) }));
  const has = vi.spyOn(jobs, 'hasWorkers').mockReturnValue(true), held = vi.spyOn(jobs, 'existingWork').mockReturnValue({ request } as never);
  const clock = { seed: 1, how: NONE, mode: 'everywhere', stoppedAt: undefined };
  for (const universe of [{ seed: 1, how: NONE }, clock]) await landFrom(vi.fn(), universe).of({ address: '10/273/448/247/0>11/0/0/0/39>A1', moment: 0n });
  const keys = (request.mock.calls as unknown as Parameters<typeof jobKey>[]).map(([plan, job, asked]) => jobKey(plan, job, asked));
  expect(keys).toHaveLength(2);
  expect(new Set(keys).size).toBe(1);
  has.mockRestore();
  held.mockRestore();
});
