import type { CandelaPerM2, MagnitudesPerArcsec2 } from '../../../core/units';
import { onTurningGround, type CameraState } from '../../../core/camera/state';
import type { Sphere } from '../../simulate/worlds/scene';

const DARK_MAG_ARCSEC2 = 21.8;
export function underAir(cam: CameraState, balls: readonly Sphere[] | undefined): boolean {
  if (!onTurningGround(cam)) return false;
  const id = cam.place!.at.frame.id.split('/').at(-2);
  return !!balls?.find(b => b.id === id)?.air;
}
export const skyGlow = (cam: CameraState, balls: readonly Sphere[] | undefined, set?: MagnitudesPerArcsec2): CandelaPerM2 =>
  set === undefined && !underAir(cam, balls) ? 0 : 108864 * 10 ** (-.4 * (set ?? DARK_MAG_ARCSEC2));
