import { expect, it, vi } from 'vitest';
import { alienSoon } from '../../../../../../src/makers/life/alien/sites';
import { Scene } from '../../../../../../src/makers/life/alien/living-ground/kit';
import { PLACES } from '../../../../../../src/makers/life/alien/habitats/places';
import { camera } from '../../../../../../src/makers/life/alien/habitats/views';
import { viewSaid } from '../../../../../../tools/build/alien/cams';
import kept from '../../../../../../src/makers/life/alien/sites/views.json';

it('computes a catalogue camera with its overrides without building the scene', () => {
  const place = PLACES.limn!, build = vi.spyOn(place, 'build'), ground = vi.spyOn(place, 'ground');
  try {
    expect(camera('limn-absent')).toMatchObject({ error: { kind: 'camera', camera: 'absent' } });
    expect(viewSaid('limn', 'wide')).toEqual(kept['limn-wide']);
    expect(viewSaid('limn', 'wide x=123 y=321 fov=50')).toMatchObject({ eye: [123, 321, expect.any(Number)], fov: 50 });
    expect(ground).toHaveBeenCalledTimes(2);
    expect(build, 'Only build geometry when a scene is requested').not.toHaveBeenCalled();
  } finally {
    ground.mockRestore();
    build.mockRestore();
  }
});

it('locates a plant from its placement without growing meshes for the search', () => {
  const add = vi.spyOn(Scene.prototype, 'add');
  try {
    expect(viewSaid('limn', 'close')).toEqual(kept['limn-close']);
    expect(add.mock.calls.length, 'Select the subject from transforms before constructing geometry').toBe(0);
  } finally {
    add.mockRestore();
  }
});

it('frames the island belt from live terrain without settling islands or planting trees', async () => {
  expect(await alienSoon('belt')).toMatchObject({ ok: true });
  const add = vi.spyOn(Scene.prototype, 'add').mockImplementation(() => expect.unreachable('Only build the belt when a scene is requested'));
  try {
    for (const name of ['below', 'dawn', 'falls', 'stand'] as const) {
      expect(viewSaid('belt', name)).toStrictEqual(kept[`belt-${name}`]);
    }
    expect(viewSaid('belt', 'dawn x=0 y=10 z=500 saz=42')).toMatchObject({ eye: [0, 10, 500], sun: [42, 9] });
  } finally {
    add.mockRestore();
  }
});

it('places the herd and focuses the lens before growing the surrounding ground', () => {
  const add = vi.spyOn(Scene.prototype, 'add').mockImplementation(() => expect.unreachable('Use the stems and cast to frame a cousin'));
  try {
    expect(viewSaid('deepair', 'close')).toStrictEqual(kept['deepair-close']);
    expect(viewSaid('stilt', 'eye')).toStrictEqual(kept['stilt-eye']);
  } finally {
    add.mockRestore();
  }
});
