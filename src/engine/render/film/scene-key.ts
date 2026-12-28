import type { BodyScene } from '../../simulate/worlds/scene';

interface FilmInputs {
  json(value: unknown, replacer: (key: string, value: unknown) => unknown): string;
}

export function filmSceneKey(snapshot: FilmInputs, view: string, body: { scene: BodyScene | null; parts: string },
  camera: object, obs: object, showCritCaustics: boolean) {
  return snapshot.json([view, String(body.scene?.time), body.parts, camera, obs, showCritCaustics],
    (key, value) => key.startsWith('film') && key !== 'filmDevice' ? undefined : value);
}
