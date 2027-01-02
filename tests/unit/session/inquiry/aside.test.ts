import { expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { answerHeld } from '../../../../src/session/frames';
import { BareSelection } from '../../../../src/session/selection';
import { flightFrames } from '../../../../src/universe/time/scene-frames';
import { openWeb } from '../../engine/render/web/open';

const loads = vi.hoisted(() => ({ pick: vi.fn(), nebula: vi.fn() }));
vi.mock('../../../../src/session/inquiry/pick', async original => { loads.pick(); return original(); });
vi.mock('../../../../src/session/inquiry/nebula', () => {
  loads.nebula();
  return { nebulaAt: async () => ({ ok: true, value: { atPc: [1, 2, 3], radiusPc: 4 } }) };
});

it('answers a standing picture without loading picking or nebula makers', async () => {
  const selection = new BareSelection(undefined, undefined, undefined, openWeb());
  selection.answer({ camera: defaultCamera(90, 90), debug: DEBUG, frames: flightFrames(1), time: 0n, address: '', viewChanged: false });
  const { answerAside } = await import('../../../../src/session/inquiry/aside');
  expect(answerAside(selection, { of: 'late', brief: true })).toMatchObject({ late: [] });
  expect(loads.pick).not.toHaveBeenCalled();
  expect(loads.nebula).not.toHaveBeenCalled();

  await answerHeld(selection, { of: 'late', brief: true });
  expect(loads.nebula).not.toHaveBeenCalled();
  const galaxy = '10/273/448/247/0';
  expect(await answerHeld(selection, { of: 'nebula', address: galaxy + '>dark-cloud', galaxy, moment: 0n }))
    .toEqual({ ok: true, value: { atPc: [1, 2, 3], radiusPc: 4 } });
  expect(loads.nebula).toHaveBeenCalledTimes(1);
});
