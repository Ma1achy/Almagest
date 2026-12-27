import type { InputSnapshot } from '../../core/input-snapshot';
import type { BodyScene } from '../body/scene';

export function filmSceneKey(snapshot: InputSnapshot, view: string, body: { scene: BodyScene | null; parts: string },
  camera: object, obs: object, showCritCaustics: boolean) {
  return snapshot.json([view, String(body.scene?.time), body.parts, camera, obs, showCritCaustics],
    (key, value) => key.startsWith('film') && key !== 'filmDevice' ? undefined : value);
}
