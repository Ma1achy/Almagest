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
