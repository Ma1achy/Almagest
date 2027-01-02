import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { NONE } from '../../../../../src/universe/common';
import { atPlace, surfaceFaces, visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { it, expect, vi } from 'vitest';
import { designPlace } from '../../../../../src/engine/render/level/system';
import { LAND_VIEWS, landScene } from '../../../../../src/kinds/land/planet/land/views';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { pictureSphere } from '../../../../../src/session/surface/sphere';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';

const owner = plugs.find(p => p.picture?.host === 'surface')!;

it.each(['mars-ground', 'ice-ridges', 'land-glacier', 'water-glacier-ice'])('opens %s at its own ground address with the recorded gases', async id => {
  const scene = landScene(LAND_VIEWS.find(v => v.id === id)!);
  const body = scene.spheres.find(s => s.land)!;
  const parts = designPlace(scene.frame, body)!;
  const address = placeKey(parts);
  const result = await pictureSphere(vi.fn(), { address, moment: scene.time }, parts);
  if (!result.ok) return expect.fail(JSON.stringify(result.error));
  const take = facesFor(plugs, { seed: body.land!.seed, how: NONE })(owner);
  const faces = await surfaceFaces(take);
  if (!faces.ok) return expect.fail(JSON.stringify(faces.error));
  const opened = await atPlace(faces.value, { address, moment: scene.time });
  if (!opened.ok) return expect.fail(JSON.stringify(opened.error));
  const sky = opened.value.daylight!(visibleBands);
  if (!sky.ok) return expect.fail(JSON.stringify(sky.error));
  expect(sky.value.lamps).toHaveLength(1);
  const { design, sphere } = result.value;
  console.log({ address, seed: sphere.land!.seed, time: scene.time });
  expect(design?.air?.gases).toEqual(id === 'mars-ground' ? WORLDS.dry.gases : id === 'ice-ridges' ? undefined : WORLDS.wet.gases);
});
