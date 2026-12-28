import type { Vector3 } from './kit';
import { starColour } from './light';

export const num = (o: Record<string, string>, k: string, d: number): number => o[k] === undefined ? d : +o[k]!;
export const pixOf = (fov: number, size = 1920): number => 2 * Math.tan(fov * Math.PI / 360) / size;

type Camera = Record<string, number | number[]>;

export function sceneView(eye: Vector3, look: Vector3, fov: number, stops: number,
  starK: Parameters<typeof starColour>[0] | undefined, view?: Camera): Camera {
  return { stops, size: [1920, 1200], eye, look, fov, spp: 96, sun: [215, 42],
    ...(starK ? { star: starColour(starK) } : {}), ...view };
}
