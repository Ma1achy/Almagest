import { afterEach, expect, it, vi } from 'vitest';
import { positionAt } from '../../../../src/core/physics/frames/coordinates';
import { cameraQuaternionFromRows, facingRows } from '../../../../src/engine/render/camera/flight/orientation';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import type { Opening } from '../../../../src/engine/render/frame/choice';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import type { Waiting } from '../../../../src/session/inquiry/aside';
import { designNamed } from '../../../../src/session/worlds/design';
import { frameWorker } from './worker';

afterEach(async () => {
  (await import('../../../../src/engine/run/jobs')).stopWork();
  vi.unstubAllGlobals();
});

it('keeps the far web faint behind a lit world in the pictures after the one that told of the world', async () => {
  const address = '10/273/448/247/0', held = new Promise<never>(() => {});
  const worker = await frameWorker({ at: address, seed: 1 }, call => call.source === 'catalogue addresses' ? undefined : held, () => {}, 8);
  const { opened } = await worker.next((m): m is { opened: Opening } => 'opened' in m);
  const { scene } = designNamed('kind-w-europa-ridges')!, { look, frame } = scene, camera = defaultCamera(480, 270);
  Object.assign(camera, { mode: 'fly', flyPos: [...look!.eye], place: { at: positionAt(frame, look!.eye), flyPos: [...look!.eye] }, flyQuat: cameraQuaternionFromRows(facingRows(look!.fwd, look!.up).flat()) });
  const request = { address, time: 0n, camera, frames: { ...opened.frames, known: [...opened.frames.known, frame] }, debug: DEBUG, seed: 1, viewChanged: true, wake: true };
  const askedPx = async (more: object) => {
    const { told } = await worker.ask({ ...request, ...more, inquire: { of: 'late' } });
    const tiles = (told as Waiting).jobs.filter(({ source, job }) => source === 'web tiles' && job === 'tile');
    return tiles.map(tile => tile.askedPx);
  };
  await askedPx({ bodies: scene });
  await askedPx({});
  const after = await askedPx({});
  expect(after.length).toBeGreaterThan(0);
  for (const px of after) expect(px).toBeLessThan(1);
}, 120000);
