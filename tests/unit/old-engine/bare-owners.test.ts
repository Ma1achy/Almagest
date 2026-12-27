import { expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../src/core/camera';
import { DEBUG } from '../../../src/engine/config/debug-overlay';
import { BareSelection } from '../../../src/session/bare/selection';
import { StageAround, type StageRequest } from '../../../src/session/old-stage/around';
import { flightFrames } from '../../../src/universe/scene-frames';

it('reuses the worker choices, spaces and all packed rows on a still frame, but honours a wake', () => {
  const world = new BareSelection(undefined, undefined, undefined, new StageAround());
  const request: StageRequest = { time: 0n, camera: defaultCamera(), frames: flightFrames(1), address: 'home', epoch: 0,
    empty: true, viewChanged: false, debug: { ...DEBUG } };
  const first = world.answer({ ...request, viewChanged: true, catalogue: new Float64Array([1, 2, 3]) } as StageRequest).result;
  const clear = vi.spyOn(world.out, 'clear');
  const second = world.answer(request);
  expect(second.result.reading.choices).toBe(first.reading.choices);
  expect(second.result.spaces).toBe(first.spaces);
  expect(second.result.reading.allocatedRowBytes).toBe(0);
  expect(second.transfer).toEqual([]);
  expect(clear).not.toHaveBeenCalled();
  expect(world.memory()).toMatchObject({ universe: 24, bodies: 0, crew: 0, things: 0, ground: 0 });
  expect(world.memory().workerRows).toBeGreaterThan(first.reading.bytes);
  world.answer({ ...request, wake: true });
  expect(clear).toHaveBeenCalledOnce();
});
