import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import { NONE } from '../../../../src/universe/common';
import { census } from '../../../../src/ui/agent/subjects/census.dev';
import type { InspectionAsk, Probe } from '../../../../src/ui/inspect/inspection.dev';
import { openAddress } from '../../../../src/session/workers/address';

vi.mock('../../../../src/session/workers/address', () => ({ openAddress: vi.fn() }));

it('counts 29 empty ocean-world readings by the missing link and compares the next run', async () => {
  const star = '10/273/448/247/0>8/12/3/0/17';
  const worlds = Array.from({ length: 29 }, (_, index) => ({ address: `${star}>A${index + 1}`, tags: ['planet', 'ocean'] }));
  const land = { address: `${star}>B1`, tags: ['planet', 'rock'] };
  let linked = false;
  const probe: Probe = async (words, address) => {
    if (words[0] === 'star-tree') return succeeded([{ address: star }]);
    if (words[0] === 'facts') return succeeded({ nearby: [land, ...worlds] });
    if (words[1] === 'native') return failed({ kind: 'part-not-in-yet', what: 'dated tool-use lineage' });
    return succeeded({ data: { settlements: +(linked && address === worlds[0]?.address) } });
  };
  const visit = {};
  const inspection = { visit, probe: async () => ({ ask: probe }) } as unknown as NonNullable<InspectionAsk['inspection']>;
  const ask: InspectionAsk = { inspection, how: NONE, seed: 12, moment: 0n, address: star,
    take: async face => failed({ kind: 'not-in-yet', asker: 'census test', face }),
    args: ['settlements summary'], flags: { value: 'data.settlements', tag: 'ocean', worlds: '29', trace: 'settlements native --address {world}' } };
  const first = await census(ask);
  expect(first).toMatchObject({ ok: true, value: { summary: { requested: 29, surveyed: 29, shortfall: 0 }, counts: [{
    count: 29, state: 'not in yet', reason: 'Not in yet: dated tool-use lineage',
    examples: [{ go: `go "${worlds[0]?.address}"`, next: `settlements native --address "${worlds[0]?.address}"` }, expect.any(Object)],
  }] } });
  expect(first).toMatchObject({ value: { next: expect.stringContaining('--value data.settlements --trace "settlements native --address {world}" --full') } });
  linked = true;
  const second = await census(ask);
  expect(second).toMatchObject({ ok: true, value: { previous: { seed: 12, delta: [
    { state: 'not in yet', before: 29, after: 28, delta: -1 }, { state: 'answer', before: 0, after: 1, delta: 1 },
  ] } } });
});

it('opens a generated galaxy for the requested seed when the visit has another seed', async () => {
  const galaxy = '10/261/230/254/0';
  vi.mocked(openAddress).mockResolvedValue(succeeded({ opened: { address: galaxy } }) as Awaited<ReturnType<typeof openAddress>>);
  const probe: Probe = vi.fn(async () => succeeded([]));
  const inspection = { visit: {}, probe: async () => ({ ask: probe }) } as unknown as NonNullable<InspectionAsk['inspection']>;
  await census({ inspection, how: NONE, seed: 1, moment: 0n, address: '10/273/448/247/0',
    take: async face => failed({ kind: 'not-in-yet', asker: 'census test', face }), args: ['facts'], flags: { seed: '12' } });
  expect(openAddress).toHaveBeenCalledWith({ at: null, seed: 12, how: NONE, time: 0n });
  expect(probe).toHaveBeenCalledWith(['star-tree', 'near', galaxy, '0', '0', '0', '1000', '64'], galaxy);
});
