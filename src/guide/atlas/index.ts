import type { CameraState } from '../../engine/render/camera/flight/state';
import type { BodyScene } from '../../engine/simulate/worlds/scene';
import type { Moment } from '../../universe/time/clock';
import bodies from './data/bodies.json';
import { parseBody, parseMix } from './record';
import { atlasCamera, atlasScene, type Bodies } from './world';

export interface AtlasWorld {
  id: string;
  name: string;
  make(time: Moment): BodyScene;
  camera(scene: BodyScene, kpcPerUnit: number): Partial<CameraState>;
}

const parsedBodies: Bodies[] = bodies.map(raw => ({
  ...raw,
  body: parseBody(raw.body),
  air: { p: raw.air.p, mix: parseMix(raw.air.mix) },
}));

export const ATLAS: readonly AtlasWorld[] = parsedBodies.map(w => ({
  id: `atlas-${w.id}`,
  name: `${w.name}, ${w.title[0]!.toLowerCase()}${w.title.slice(1)}`,
  make: t => atlasScene(w, t),
  camera: atlasCamera,
}));
