import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import type { FindPage } from '../../../../src/search/find/verb';
import type { VerbFault } from '../../../../src/session/plug/contract';
import { searchRows } from '../../../../src/ui/search/rows';

const address = '10/273/448/247/0';
const mark = { address, label: 'Veiled shore', moment: 0n };
const result: FindPage = { address, moment: 0n, marks: [mark], unavailable: [], matches: [{
  address, name: { name: mark.label, full: `${mark.label}, Beyond` }, tags: ['galaxy'],
  numbers: [{ what: 'Stellar mass', value: 100, unit: 'solar masses' }],
}] };

function pendingPage() {
  let resolve!: (page: ReturnType<typeof succeeded<FindPage>>) => void;
  const promise = new Promise<ReturnType<typeof succeeded<FindPage>>>(ready => { resolve = ready; });
  return { promise, resolve };
}

it('shows the latest search, marks its actual address and reports a missing source', async () => {
  const markPlaces = vi.fn(), paint = vi.fn();
  const old = pendingPage(), recent = pendingPage();
  const error: VerbFault = { kind: 'part-not-in-yet', what: 'storm readings' };
  const ask = vi.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(recent.promise).mockResolvedValueOnce(failed(error));
  const list = searchRows({ ask, mark: markPlaces, changed: paint });

  const before = list.submit('old');
  const after = list.submit('new');
  expect(ask).toHaveBeenLastCalledWith('new', '');
  recent.resolve(succeeded(result));
  await after;
  old.resolve(succeeded({ ...result, matches: [], marks: [] }));
  await before;
  expect(markPlaces).toHaveBeenCalledTimes(1);
  expect(markPlaces).toHaveBeenCalledWith([mark]);
  expect(list.rows()).toContainEqual(expect.objectContaining({ id: address, name: 'Veiled shore', lit: true, says: expect.stringContaining('100 solar masses') }));
  await list.submit('storm');
  expect(list.rows().some(row => row.text?.toLowerCase().includes('not in yet'))).toBe(true);
  expect(markPlaces).toHaveBeenLastCalledWith([]);
});

it('can find a tag with the name blank', async () => {
  const asked = vi.fn(async () => succeeded(result)), markPlaces = vi.fn();
  const list = searchRows({ ask: asked, mark: markPlaces, changed: vi.fn() });
  expect(list.rows()[1]!.type!('galaxy')).toBe(true);
  expect(asked).toHaveBeenCalledExactlyOnceWith('', 'galaxy');
});

it('asks for nearby facts without starting a journey', () => {
  const asked = vi.fn(async () => succeeded(result));
  const list = searchRows({ ask: asked, mark: vi.fn(), changed: vi.fn() });
  list.rows().find(row => row.id === 'find-nearby')?.run?.();
  expect(asked).toHaveBeenCalledExactlyOnceWith('', '', true);
});

it('marks provisional answers and ignores progress from a superseded search', async () => {
  const markPlaces = vi.fn(), old = pendingPage(), latest = pendingPage();
  const progress: ((page: FindPage) => void)[] = [];
  const signals: AbortSignal[] = [];
  const rows = searchRows({ ask: vi.fn(), mark: markPlaces, changed: vi.fn(), stream: (_, __, ___, signal, publish) => {
    signals.push(signal);
    progress.push(publish);
    return signals.length === 1 ? old.promise : latest.promise;
  } });
  const first = rows.submit('spiral');
  progress[0]!(result);
  expect(markPlaces).toHaveBeenLastCalledWith([mark]);
  const second = rows.submit('barred spiral');
  expect(signals[0]?.aborted).toBe(true);
  progress[0]!(result);
  expect(markPlaces).toHaveBeenCalledTimes(1);
  const next = { ...result, address: 'another', marks: [{ ...mark, address: 'another' }] };
  progress[1]!(next);
  expect(markPlaces).toHaveBeenLastCalledWith(next.marks);
  old.resolve(succeeded(result));
  latest.resolve(succeeded(next));
  await Promise.all([first, second]);
  expect(markPlaces).toHaveBeenLastCalledWith(next.marks);
});

it('makes a weak wish only after resting over a result and preserves a later course on leaving', async () => {
  const { SearchHover } = await import('../../../../src/ui/search/hover');
  type Plan = import('../../../../src/session').BareSession['forecast'];
  const visit = {
    forecast: undefined as Plan,
    anticipate(plan: Plan) { this.forecast = plan; },
    expect: vi.fn(),
    markDirty: vi.fn(),
  };
  const hover = new SearchHover(visit);
  const list = searchRows({ ask: async () => succeeded(result), changed: vi.fn(), mark: vi.fn(), over: where => hover.over(where) });
  await list.submit('shore');
  const row = list.rows().find(row => row.id === address)!;
  row.over!(0);
  hover.frame(1000);
  row.over!(0.5);
  hover.frame(1199);
  expect(visit.forecast).toBeUndefined();
  hover.frame(1200);
  expect(visit.forecast?.search).toEqual({ address, dwellMs: 200 });
  expect(visit.expect.mock.calls).toEqual([['over', [{ address }]]]);
  row.over!(null);
  expect(visit.expect).toHaveBeenLastCalledWith('over', []);
  expect(visit.forecast).toBeUndefined();
  row.over!(1);
  hover.frame(2000);
  hover.frame(2200);
  const chosen = { search: { address: '9/-7/7/-12/1', dwellMs: 200 } };
  visit.anticipate(chosen);
  row.over!(null);
  expect(visit.forecast).toBe(chosen);
  row.over!(1);
  hover.frame(3000);
  hover.frame(3200);
  expect(visit.forecast).toBe(chosen);
});
