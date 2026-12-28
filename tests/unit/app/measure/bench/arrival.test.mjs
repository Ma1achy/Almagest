import { expect, it } from 'vitest';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { findPlace } from '../../../../../src/app/measure/routes/places.dev';
import { arrive } from '../../../../../src/app/measure/routes/arrival.dev';

const place = findPlace('galaxy').value;
const scene = universeFrame();
const visit = () => ({
  camera: defaultCamera(64, 48), address: 'ours', ready: true, flat: {},
  flightFrames: () => ({ scene, known: [scene] }),
});

it('waits for our full camera and clock, recording unfinished work while the view opens', async () => {
  const session = visit();
  let step = 0;
  const live = {
    failure: () => step > 7 ? 'No further replies' : undefined,
    async turn() {
      step++;
      const camera = structuredClone(session.camera);
      if (step === 3) camera.width++;
      const eye = { camera, address: step === 1 ? 'previous' : session.address, time: place.moment + (step === 2 ? 1n : 0n) };
      session.flat.answer = { coarse: step === 4, reading: { eye, chosen: { ground: 2 } },
        patches: step === 5 ? 0 : 1, late: 1909, things: 0, coming: 3 };
    },
  };
  const answer = await arrive(session, live, place, 1000, () => {}, () => 17);
  expect(answer).toMatchObject({ ok: true, value: { start: { heightM: 17, late: 1909, coming: 3, things: 0, patches: 1, groundRequested: 2 } } });
  expect(step).toBe(7);
});

it('reports a failed picture while waiting for a route', async () => {
  const answer = await arrive(visit(), { async turn() {}, failure: () => 'Lost the device' }, place, 1000, () => {});
  expect(answer).toMatchObject({ ok: false, error: { say: expect.stringContaining('Lost the device') } });
});

it('holds the recorded route height when finer ground arrives and clears unrelated lens settings', async () => {
  const session = visit();
  session.camera.nearClip = 99;
  const live = {
    failure: () => undefined,
    async turn() {
      const eye = { camera: structuredClone(session.camera), address: session.address, time: place.moment };
      session.flat.answer = { reading: { eye, chosen: { ground: 2 } }, patches: 2 };
    },
  };
  const answer = await arrive(session, live, place, 1000, () => {}, () => 21, 17);
  expect(answer).toMatchObject({ ok: true, value: { start: { heightM: 17, measuredM: 21 } } });
  expect(session.camera.nearClip).not.toBe(99);
});
