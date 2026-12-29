import { afterEach, expect, it, vi } from 'vitest';
import { causesAtPointer } from '../../../../src/app/views/facts.dev';
import { succeeded } from '../../../../src/core/result';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import type { BareSession } from '../../../../src/session';

const { shown } = vi.hoisted(() => ({ shown: vi.fn() }));
vi.mock('../../../../src/app/views/page.dev', () => ({ PanelBox: class { show = shown; } }));

afterEach(() => { vi.unstubAllGlobals(); });

it('refreshes facts at a stationary pointer when the picture date changes', async () => {
  vi.stubGlobal('devicePixelRatio', 1);
  const canvas = new EventTarget(), address = '10/273/448/247/0', clock = { now: 3n };
  const of = vi.fn(async ({ moment }: { moment: bigint }) => succeeded({
    name: { name: 'Galaxy', full: 'Galaxy' }, numbers: [],
    why: () => succeeded([{ stage: 'galaxy', value: 'Spiral', moment, numbers: [], reasons: [], from: [] }]),
  }));
  const inquire = vi.fn(async () => succeeded({ hit: { place: address }, moment: clock.now }));
  const session = { address, clock, camera: defaultCamera(), flat: { answer: {}, inquire },
    markDirty: vi.fn(), faces: async () => ({ take: () => async () => succeeded({ of }) }) } as unknown as BareSession;
  const panel = causesAtPointer(session, canvas as unknown as HTMLCanvasElement);
  panel.toggle();
  canvas.dispatchEvent(Object.assign(new Event('pointermove'), { offsetX: 10, offsetY: 10 }));
  await vi.waitFor(() => expect(shown).toHaveBeenLastCalledWith('Galaxy', expect.objectContaining({ note: expect.stringContaining('3 ticks') })));
  panel.frame();
  expect(inquire).toHaveBeenCalledTimes(1);
  clock.now = 8n;
  panel.frame();
  await vi.waitFor(() => expect(shown).toHaveBeenLastCalledWith('Galaxy', expect.objectContaining({ note: expect.stringContaining('8 ticks') })));
  expect(of).toHaveBeenLastCalledWith({ address, moment: 8n });
});
