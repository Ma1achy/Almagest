import type { BodyScene } from '../../../../src/engine/simulate/worlds/scene';
import { placed, systemFrame } from '../../../../src/session/star-systems/scene';
import { designNamed, designNames } from '../../../../src/session/worlds/design';
import { PLACES, type Place } from '../../../../src/ui/place/index';
import { makeSystem } from '../../../../src/universe/systems/make';
import { specKey, type StarSystem } from '../../../../src/universe/systems/record';
import { sceneFrame } from '../../../../src/universe/time/scene-frames';

export function lightScenes(places: readonly Pick<Place, 'system'>[] = PLACES, names = designNames): readonly BodyScene[] {
  const systems = new Map<string, StarSystem>();
  const parent = sceneFrame(1);
  const scenes = places.map(({ system: { at, bent: _, ...spec } }) => {
    const key = specKey(spec);
    let system = systems.get(key);
    if (!system) systems.set(key, system = makeSystem(spec));
    return placed(system, systemFrame(system, parent, at), 0n, null);
  });
  for (const name of names) {
    const design = designNamed(name);
    if (design) scenes.push(design.scene);
  }
  return scenes;
}
