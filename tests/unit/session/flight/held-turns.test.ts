import { expect, it, vi } from 'vitest';
import type { BareSession } from '../../../../src/session/index';
import { stop, look } from '../../../../src/ui/agent/frames/data.gpu';
import { simulated } from '../device';

it('reads a held picture without advancing the queue for late work', async () => {
  const { device, encoder } = simulated();
  Object.assign(encoder, { copyTextureToBuffer: vi.fn() });
  const answer = (late: string[]) => ({ reading: { late, ms: {}, made: [] } });
  const flat = {
    host: { stats: { frame: 1 }, held: () => [], replay: () => [], picture: { readings: [] } }, scene: { groups: [] },
    answer: answer([]), look: false, draw() {}, numbers: { late: 0 },
  };
  const session = {
    flat, gpu: { lease: { device }, faults: {} }, camera: { width: 1, height: 1 }, markDirty() {}, flightFrames() {},
    frame() { flat.look = false; flat.answer = answer(['web']); },
  } as unknown as BareSession;
  const turn = vi.fn(async () => {});
  try {
    await stop(session, { turn });
    expect(turn).toHaveBeenCalled();
    turn.mockClear();
    const result = await look(session, { turn });
    expect(turn).not.toHaveBeenCalled();
    expect(result).toMatchObject({ held: true, late: ['web'] });
  } finally { vi.unstubAllGlobals(); }
});
