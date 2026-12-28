import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { workerFaults } from '../../../src/core/workers/spawn';
import { Book } from '../../../src/guide/keep';
import { listenKeys } from '../../../src/ui/controls/browser';
import { Pads, type PadLike } from '../../../src/ui/controls/pads';
import { Profile, save } from '../../../src/ui/controls/profile';
import { read } from '../../../src/ui/controls/track';
import { UniversePage } from '../../../src/ui/universe/page';
import { zip } from '../../../src/ui/picture/zip';
import { shareTab } from '../../../src/app/agent-tab.dev';

function denied(): never { throw Error('denied'); }
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('addEventListener', vi.fn());
  vi.stubGlobal('removeEventListener', vi.fn());
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('tells of each refused control without breaking the others', async () => {
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('navigator', { keyboard: { getLayoutMap: denied } });
  const off = listenKeys({} as never);
  const pads = new Pads(() => {}, () => ({}));
  pads.latest = { vibrationActuator: { playEffect: async () => denied() } } as unknown as PadLike;
  pads.shake(1, 5);
  expect(save(denied, new Profile())).toBe(false);
  await vi.waitFor(() => expect(workerFaults.join()).toContain('controller could not vibrate'));
  expect(workerFaults.join()).toContain('keyboard layout could not be read');
  expect(workerFaults.join()).toContain('Could not save your controls');
  off();
});

it('shows clipboard rejection on the page', async () => {
  const tell = vi.fn();
  const page = new UniversePage({ out: { copyText: denied }, sound: vi.fn(), tell } as never);
  page['copyCode']({ start: 'spiral', seed: 1 } as never);
  await vi.waitFor(() => expect(tell).toHaveBeenCalledWith('Could not copy the code', 'amber'));
  expect(workerFaults.join()).toContain('Could not copy the code');
});

it('leaves unreadable guides intact and reports failed writes and backups', () => {
  const set = vi.fn();
  const guide = new Book({ get: denied, set }, '1');
  guide.set({ on: false });
  expect(set).not.toHaveBeenCalled();
  expect(workerFaults.join()).toContain('Your guide could not be read');
  new Book({ get: () => 'not JSON', set: denied }, '1');
  expect(workerFaults.join()).toContain('opened or backed up');
  const open = new Book({ get: () => null, set: denied }, '1');
  open.set({ on: false });
  expect(workerFaults.join()).toContain('guide could not be saved');
  expect(open.import('{')).toMatchObject({ ok: false, error: { kind: 'json' } });
});

it('distinguishes a bad flight, a broken file and an oversized archive', async () => {
  expect(read('null')).toMatchObject({ ok: false, error: { kind: 'flight' } });
  expect(read('{')).toMatchObject({ ok: false, error: { kind: 'json' } });
  const file = Object.assign(new Blob(), { arrayBuffer: denied });
  expect(await zip([{ name: 'image', file }])).toMatchObject({ ok: false, error: { kind: 'read', name: 'image' } });
  expect(await zip([{ name: 'a'.repeat(65536), file }])).toMatchObject({ ok: false, error: { kind: 'size' } });
  expect((await zip([{ name: 'image', file: new Blob(['words']) }])).ok).toBe(true);
});

it.each(['refused', 'unreadable', 'offline'])('identifies an %s agent connection and reports leave failure', async mode => {
  const mark = { style: {}, textContent: '', onclick: vi.fn(), remove: vi.fn() };
  vi.stubGlobal('document', { createElement: () => mark, body: { append() {} } });
  const send = vi.fn().mockRejectedValue(Error('offline'));
  if (mode === 'refused') send.mockResolvedValueOnce({ ok: false, status: 403 });
  if (mode === 'unreadable') send.mockResolvedValueOnce({ ok: true, json: async () => ({ words: 1 }) });
  vi.stubGlobal('fetch', send);
  await shareTab();
  expect(mark.textContent).toContain(mode === 'refused' ? 'refused (403)' : mode === 'offline' ? 'Cannot reach' : 'could not be read');
  mark.onclick();
  await vi.waitFor(() => expect(workerFaults.join()).toContain('Could not disconnect'));
  expect(send).toHaveBeenCalledTimes(2);
});
