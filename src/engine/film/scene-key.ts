import type { InputSnapshot } from '../../core/input-snapshot';
import type { BodyPass } from '../body/pass';

export function filmSceneKey(snapshot: InputSnapshot, view: string, body: Pick<BodyPass, 'scene' | 'parts'>,
  camera: object, obs: object, showCritCaustics: boolean) {
  return snapshot.json([view, String(body.scene?.time), body.parts, camera, obs, showCritCaustics],
    (key, value) => key.startsWith('film') && key !== 'filmDevice' ? undefined : value);
}
