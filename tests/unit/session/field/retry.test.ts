import { expect, it, vi } from 'vitest';
import { broken, failed, succeeded } from '../../../../src/core/result';
import { nextTurn } from '../../../../src/core/workers/turn';
import { Jobs } from '../../../../src/engine/run/jobs/queue';
import { fieldAsker, type AskField } from '../../../../src/session/field/ask';
import { FieldQueue } from '../../../../src/session/field/queue';
import type { FieldPage } from '../../../../src/search/field/page';

const request = { address: { seed: 1, ticks: '0' }, field: 'universe.growth', view: { side: 2 } };
const want = { slot: 'growth', side: 2, errorPx: 10, request };

it('reports a field worker fault and retries the still wanted page once the setback is due', async () => {
  const jobs = new Jobs({ size: 1, run: () => broken('Fields run on their own worker'), stop() {} });
  const page: FieldPage = {
    field: request.field, shape: 'epoch', unit: 'ratio', state: 'used', geometry: 'points', positionUnit: '',
    log: false, positions: Float64Array.of(0, 0, 0), ids: [], side: 0, values: Float64Array.of(1),
    rgba: Uint8Array.of(255, 255, 255, 255), key: [], labels: [], mixed: false,
  };
  const ask = vi.fn<AskField>()
    .mockResolvedValueOnce(failed({ kind: 'worker', message: 'The worker failed to start' }))
    .mockResolvedValueOnce(succeeded(page));
  let nowMs = 0;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
  const expiry = new AbortController();
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(expiry.signal);
  const queue = new FieldQueue(() => jobs, ask, () => {});
  try {
    queue.want([want]);
    await nextTurn();
    expect(queue.failure(want.slot)).toBe('The worker failed to start');
    expect(timeout).toHaveBeenCalledOnce();
    queue.want([want]);
    expect(ask).toHaveBeenCalledTimes(1);
    nowMs += timeout.mock.calls[0]![0];
    expiry.abort();
    await nextTurn();
    expect(ask).toHaveBeenCalledTimes(2);
    expect(queue.page(want.slot)?.page).toBe(page);
    expect(queue.failure(want.slot)).toBeUndefined();
  } finally {
    queue.want([]);
    jobs.stop();
    timeout.mockRestore();
    clock.mockRestore();
  }
});

it('returns a named worker fault when the field worker constructor fails', async () => {
  const ask = fieldAsker(() => { throw new DOMException('Cannot start the worker', 'SecurityError'); });
  await expect(ask(request)).resolves.toMatchObject({ ok: false, error: { kind: 'worker', message: expect.stringContaining('Cannot start the worker') } });
});
