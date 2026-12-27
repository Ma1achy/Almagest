import type { SmallScene } from '../kinds/small/scene-list';
import type { BodyScene } from '../engine/body/scene';
import { livingScene } from '../kinds/planet/living/example';
import { thingAt } from '../kinds/small/scene-thing';

export function smallScene(s: SmallScene): BodyScene {
  const scene = livingScene('wet', { clouds: 'off' }), world = scene.spheres.find(b => b.id === 'world')!;
  world.spin = { pole: world.spin!.pole, periodS: 1e14 };
  return { ...scene, frame: { ...scene.frame, id: s.id }, small: [thingAt(s.thing)] };
}
