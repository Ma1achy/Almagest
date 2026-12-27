/** The worlds of the atlas that have a scene, for a list. The full records (record.ts, worlds.json) are read by its own tools: check.ts, mix.ts, sketch.ts. */
import type { CameraState } from '../../core/camera/state';
import type { BodyScene } from '../../engine/worlds/scene';
import type { Moment } from '../../universe/time/clock';
import bodies from './data/bodies.json';
import { atlasCamera, atlasScene, type Bodies } from './world';

export interface AtlasWorld { id: string; name: string; make(time: Moment): BodyScene; camera(scene: BodyScene, kpcPerUnit: number): Partial<CameraState> }
export const ATLAS: readonly AtlasWorld[] = (bodies as unknown as Bodies[]).map(w => ({ id: `atlas-${w.id}`, name: `${w.name}, ${w.title[0]!.toLowerCase()}${w.title.slice(1)}`, make: t => atlasScene(w, t), camera: atlasCamera }));
