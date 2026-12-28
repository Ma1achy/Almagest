import type { Scene } from '../../living-ground/kit';
import type { Matter } from './matter';

export function finish(scene: Scene, name: string, matter: Matter, exposed: boolean): number {
  const key = 'built-' + name, skin = matter.skin;
  const lichen = exposed && matter.exposedLichen !== undefined ? matter.exposedLichen : skin.lichen;
  const make = () => lichen === skin.lichen ? skin : { ...skin, lichen };
  const id = scene.material(key, make);
  return scene.mat[id]!.lichen === lichen ? id : scene.material(key + '/' + lichen, make);
}
