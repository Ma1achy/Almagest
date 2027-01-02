import { expect, it } from 'vitest';
import { barePlace } from '../../../src/app/place-reading';
import { defaultCamera } from '../../../src/engine/render/camera/flight/state';
import type { BareSession } from '../../../src/session/index';
import { flightFrames } from '../../../src/universe/time/scene-frames';

it('tells where it is while a system has its frame and its bodies are still on their way', () => {
  const frames = flightFrames(1), balls = { now: undefined as { id: string; position: number[] }[] | undefined };
  const session = {
    camera: { ...defaultCamera(64, 64), mode: 'fly', flyPos: [0, 0, 0], flyQuat: [0, 0, 0, 1] }, clock: { now: 5n }, debug: {}, flightFrames: () => frames,
    flat: { answer: { reading: { eye: { address: '10/273/448/247/0' } } }, numbers: { late: 1 }, host: { stats: { frame: 3 } } },
    travel: { targets: [{ id: 'Earth', name: 'Earth' }], stars: { frame: frames.scene, focus: {}, balls: () => balls.now } },
  } as unknown as BareSession;
  expect(barePlace(session)).toMatchObject({ busy: true, frame: frames.scene.id, moment: '5' });
  balls.now = [{ id: 'Earth', position: [0, 0, 7] }];
  expect(JSON.stringify(barePlace(session))).toContain('Earth');
});
