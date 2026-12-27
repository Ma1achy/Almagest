/** The glow of the night sky before a film: air glows of itself, space does not, and neither does the sky of a world without air. */
import { onTurningGround, type CameraState } from '../../core/camera/state';
import type { Sphere } from '../worlds/scene';

/** cd/m² of a dark site on Earth without a moon, 21.8 mag/arcsec². */
const DARK = 21.8;
/** Does the camera stand on, or fly just above, ground with air over it? The frame of a ground ends in the id of its ball and `ground`. */
export function underAir(cam: CameraState, balls: readonly Sphere[] | undefined): boolean {
  if (!onTurningGround(cam)) return false;
  const id = cam.place!.at.frame.id.split('/').at(-2);
  return !!balls?.find(b => b.id === id)?.air;
}
/** cd/m². `set`: what the visitor chose, in mag/arcsec²; it counts anywhere. */
export const skyGlow = (cam: CameraState, balls: readonly Sphere[] | undefined, set?: number) => set === undefined && !underAir(cam, balls) ? 0 : 108864 * 10 ** (-.4 * (set ?? DARK));
