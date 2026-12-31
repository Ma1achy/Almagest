import { expect, it } from 'vitest';
import { convert, positionAt, settle } from '../../../../src/core/physics/frames/coordinates';
import { systemFrames } from '../../../../src/engine/simulate/worlds/scene';
import { madeThing } from '../../../../src/kinds/built/models/world';
import { designNamed, sceneOfDesign } from '../../../../src/session/worlds/design';
import { SECOND } from '../../../../src/universe/time/clock';

const at = (name: string, t: number) => { const scene = sceneOfDesign(designNamed(name)!, BigInt(Math.round(t * 1000)) * SECOND / 1000n), frames = systemFrames(scene).known; return { scene, frames }; };

it('keeps an eye beside the body it was set down by, while that body falls away from the rest', () => {
  const { scene, frames } = at('flight-shuttle-booster', 127), place = settle(positionAt(scene.frame, scene.look!.eye), frames);
  expect(place.frame.id).toBe(`${scene.frame.id}/world/booster-left`);
  const later = at('flight-shuttle-booster', 200).frames, own = later.find(f => f.id === place.frame.id)!, orbiter = later.find(f => f.id.endsWith('/orbiter'))!;
  const eye = { ...place, frame: own };
  expect(Math.hypot(...eye.offset)).toBeLessThan(100);
  expect(Math.hypot(...convert(eye, orbiter).offset)).toBeGreaterThan(5000);
  const before = at('flight-shuttle-booster', 127).frames.find(f => f.id === place.frame.id)!;
  expect(before.offset).toEqual(place.frame.offset);
});

it('gives each body of the craft a frame of its own, in which its pieces stand still', () => {
  const { scene, frames } = at('flight-moon-rocket', 10), laid = scene.laid!.filter(l => l.rides === 'escape');
  expect(laid).toHaveLength(1);
  const items = [...madeThing.place!.items({ settings: { laid: JSON.stringify(laid) }, body: { id: 'world', radiusM: 6.371e6, gravity: 9.8 } } as never, { frame: `${scene.frame.id}/world/ground`, level: 0, at: [0, 0, 0], layer: 0 })];
  expect(items.length).toBeGreaterThan(0);
  for (const { place } of items) { expect(frames.map(f => f.id)).toContain(place.frame); expect(place.way).toBeUndefined(); }
});
