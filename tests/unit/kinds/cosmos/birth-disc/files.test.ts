import { afterEach, expect, it, vi } from 'vitest';
import { FILES } from '../../../../../src/kinds/land/planet/living/air/earth';
import { discOf, makeTables } from '../../../../../src/kinds/cosmos/black-hole';

afterEach(() => vi.unstubAllGlobals());

it('returns the status to each reader and rejects a short disc table', async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: false, status: 503 });
  vi.stubGlobal('document', {});
  vi.stubGlobal('fetch', fetch);
  const disc = discOf('thick', 10, 1, 0);
  for (const read of [FILES['first-earth'].air(), makeTables(disc)]) {
    expect(await read).toMatchObject({ ok: false, error: { kind: 'http', status: 503 } });
  }
  fetch.mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(16) });
  expect(await makeTables(disc)).toMatchObject({ ok: false, error: { kind: 'program' } });
});
