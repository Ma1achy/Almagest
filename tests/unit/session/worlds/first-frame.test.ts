import { expect, it, vi } from 'vitest';
import { openWeb } from '../../engine/render/web/open';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import type { BareRequest } from '../../../../src/engine/render/frame/choice';
import { visibleBands } from '../../../../src/engine/render/matter/surface/answers';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { BareSelection } from '../../../../src/session/selection';
import { designNamed } from '../../../../src/session/worlds/design';
import { flightFrames } from '../../../../src/universe/time/scene-frames';

const made = vi.hoisted((): string[] => []);
const counted = vi.hoisted(() => async (original: () => Promise<Record<string, unknown>>) =>
  Object.fromEntries(Object.entries(await original()).map(([name, value]) => [name, typeof value !== 'function' ? value :
    (...asked: unknown[]) => { const answer = value(...asked); if (answer) made.push(name + ' ' + asked[0]); return answer; }])));
vi.mock('../../../../src/session/worlds/design/ground', counted);
vi.mock('../../../../src/session/worlds/design/built', counted);
vi.mock('../../../../src/session/worlds/design/giants', counted);
vi.mock('../../../../src/session/worlds/design/star', counted);
vi.mock('../../../../src/session/worlds/design/petrova', counted);

it('makes no design for the first frame of a page, and none of the others for the frame of one that is visited', () => {
  const selection = new BareSelection(undefined, undefined, undefined, openWeb()), { scene } = flightFrames(1);
  const request = { address: scene.id, seed: 1, time: 0n, viewChanged: true, picture: true, pictureBands: visibleBands, debug: { ...DEBUG },
    camera: defaultCamera(64, 48), frames: { scene, known: [scene] } } as unknown as BareRequest;
  expect(selection.answer(request).result.reading.eye.address).toBe(scene.id);
  expect(made).toEqual([]);
  const { frame, ...rest } = designNamed('mars-ground')!.scene, visited = structuredClone({ frame, ...rest });
  expect(made).toEqual(['designedGround mars-ground']);
  selection.answer({ ...request, frames: { scene: frame.parent!.parent!, known: [frame.parent!.parent!, frame.parent!, frame] }, bodies: visited });
  expect(made).toEqual(['designedGround mars-ground']);
});
