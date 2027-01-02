import { afterEach, expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { lightSpeedKmS } from '../../../../src/core/physics/cosmology/numbers';
import { PC_PER_KM, UNIVERSE_CELL_PC, type FramePosition } from '../../../../src/core/physics/frames/coordinates';
import type { Look } from '../../../../src/session/web/stream';
import { NONE } from '../../../../src/universe/common';
import { steps } from '../../../../src/universe/time/clock';
import { litNowAt, TODAY } from '../../../../src/universe/time/now';
import { valueOf } from '../../names/value';
import { pageWorker } from './worker';

const startup = vi.hoisted(() => ({ epochs: [] as number[], release: undefined as (() => void) | undefined, isReleased: false }));
vi.mock('../../../../src/kinds/land/planet/land/page/maker', async original => {
  if (!startup.isReleased) await new Promise<void>(done => { startup.release = done; });
  return original();
});
vi.mock('../../../../src/session/web/stream', async original => {
  const actual = await original<typeof import('../../../../src/session/web/stream')>();
  class WatchedWeb extends actual.EndlessWeb {
    override look(eye: FramePosition, view?: Look) {
      if (view?.epoch) startup.epochs.push(view.epoch.eta);
      super.look(eye, view);
    }
  }
  return { ...actual, EndlessWeb: WatchedWeb };
});

afterEach(() => { vi.unstubAllGlobals(); });

it('cannot rewind the web when the first makers arrive after the clock advances', async () => {
  const { opened, ask } = await pageWorker({ at: null, seed: 1 });
  const request = { address: opened.address, frames: opened.frames, camera: defaultCamera(640, 400), debug: DEBUG, viewChanged: true };
  const time = steps(UNIVERSE_CELL_PC / PC_PER_KM / lightSpeedKmS);
  const then = valueOf(litNowAt(NONE, time));
  expect(then.eta).toBe(TODAY.eta + 1);
  try {
    await ask({ ...request, time: 0n });
    await ask({ ...request, time });
  } finally {
    startup.isReleased = true;
    startup.release?.();
    await vi.dynamicImportSettled();
  }
  expect(startup.epochs).toEqual([TODAY.eta, then.eta]);
});
