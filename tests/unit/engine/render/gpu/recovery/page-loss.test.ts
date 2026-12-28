import { afterEach, expect, it, vi } from 'vitest';
import { ENGINE_EVENT, type EngineState } from '../../../../../../src/engine/render/gpu/recovery/state';
import { loseDevice } from '../../../../../page-loss.gpu';
import { simulated } from '../../../../session/device';

afterEach(() => { vi.unstubAllGlobals(); });

it('requires the canvas to change devices even when the engine announces recovery', async () => {
  vi.stubGlobal('window', new EventTarget());
  const tell = (state: EngineState) => window.dispatchEvent(new CustomEvent(ENGINE_EVENT, { detail: { state, text: state } }));
  const { canvas, device } = simulated();
  const replacement = simulated().device;
  let configured = device;
  Object.assign(canvas.getContext('webgpu')!, { getConfiguration: () => ({ device: configured }) });
  Object.assign(device, { lost: Promise.resolve({ reason: 'destroyed' }) });
  for (const next of [device, replacement]) {
    vi.mocked(device.destroy).mockImplementationOnce(() => {
      tell('recovering');
      configured = next;
      tell('running');
    });
    expect(await loseDevice(canvas)).toEqual({
      reason: 'destroyed', states: ['recovering', 'running'], text: 'running', replaced: next === replacement,
    });
  }
});
