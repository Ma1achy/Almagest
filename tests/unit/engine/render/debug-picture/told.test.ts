import { valueOf } from '../../../names/value';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost, FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import { GLYPHS } from '../../../../../src/engine/render/glyphs/dots';
import type { FlatFrame, Host } from '../../../../../src/engine/render/frame/hosts';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { simulated } from '../../../session/device';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('goes on telling what a pass of the picture lacks when a new answer changes nothing, and no longer than it lacks it', async () => {
  const { device, canvas } = simulated(false), host = valueOf(await FlatHost.create(device, canvas));
  let lacks = true, prepared = 0;
  host.picture.add({ name: 'solid', needs: [], reusable: true, bytes: 0, chipMs: null, destroy() {}, draw: () => true,
    prepare({ reading }) { prepared++; if (lacks) reading!.faults.push('No light'); return true; } } as Host<FlatFrame>);
  const scene = new FlatScene(GLYPHS), frames = flightFrames(1), camera = defaultCamera();
  scene.triangle(scene.space(frames.scene), [0, 0, 0], [1, 0, 0], [1, 1, 0], 0xffffffff);
  const answer = (selectionId: number, faults: string[] = []) => {
    const reading = { selectionId, faults } as unknown as NonNullable<FlatFrame['reading']>;
    if (host.prepare({ scene, camera, frames, force: false, reading })) host.draw({ scene, camera, frames, force: false, reading });
    return reading.faults;
  };
  answer(1);
  scene.groups.forEach(rows => { rows.clean?.(); });
  const before = prepared;
  expect(answer(1, ['Of the worker'])).toEqual(['Of the worker', 'No light']);
  expect(prepared).toBe(before);
  lacks = false;
  expect(answer(2)).toEqual([]);
  expect(answer(2)).toEqual([]);
});
