import { expect, it } from 'vitest';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import { FlatStars } from '../../../../src/engine/render/debug-picture/points/stars';
import { madeGalaxy } from '../../../../src/engine/render/web/galaxy-work';
import { openAddress } from '../../../../src/session/workers/address';
import { valueOf } from '../../names/value';

it.each([['a single galaxy', null], ['two that merge', '10/203/436/210/0']])('draws the stars of %s as a worker sent them', async (_, at) => {
  const { opened: { params, frames } } = valueOf(await openAddress({ seed: 1, at }));
  const stars = new FlatStars(frames.scene, structuredClone(madeGalaxy(params)));
  const camera = { ...defaultCamera(320, 240), azimuthDeg: 40, inclinationDeg: 35, zoom: .9 }, out = new FlatScene();
  for (const zoom of [.9, 4, 30]) {
    stars.select({ ...camera, zoom }, false);
    stars.drawCatalogue(out, 0, 20_000);
    stars.drawField(out, 0, { ...camera, zoom }, 20_000);
  }
  expect(out.marks.count).toBeGreaterThan(10_000);
});
