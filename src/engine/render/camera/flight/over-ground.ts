import { ARRIVES_S } from '../../../run/level/passing';
import { convert } from '../../../../core/physics/frames/coordinates';
import type { FlightFrames } from '../../../../core/physics/frames/flight';
import { cameraPlace, type CameraState } from './state';

// source: standing eye height, m
export const EYES = 1.7;
// source: OURS, an eye that is further from where it stood a picture ago has come to another place
const LEAP_M = 50;
// source: OURS, what is left of a rise after the time of one passing is a twentieth, and a millimetre is none
const FALL_S = ARRIVES_S / 3, NONE_M = .001;

export interface Raised { readonly frame: string; readonly radiusM: number; readonly altitudeM: number }

// source: OURS, ground that still passes into its last form may stand over an eye whose place is true; the eye of the picture then stands over that ground and comes down with it
export class EyeOverGround {
  raisedM = 0;
  // source: OURS, an eye that is held over wide ground whose finer page has not come stands still there, however high it is raised
  moving = false;
  private overM = EYES;
  private was?: readonly number[];
  private lastS = 0;

  // source: OURS, an eye held over wide ground falls from the moment that finer ground comes, and not for the time that it stood there
  stands(nowS: number) { this.lastS = nowS; }

  follow(eyeM: readonly number[], altitudeM: number, groundM: number | undefined, whole: boolean, nowS: number) {
    const { was } = this, pausedS = Math.max(0, nowS - this.lastS), leaps = !was || Math.hypot(...eyeM.map((x, k) => x - was[k]!)) > LEAP_M;
    this.was = eyeM;
    this.lastS = nowS;
    if (leaps) this.overM = EYES;
    if (groundM !== undefined && whole) this.overM = Math.min(EYES, altitudeM - groundM);
    const needM = groundM === undefined ? 0 : Math.max(0, groundM + this.overM - altitudeM), leftM = leaps ? 0 : this.raisedM * Math.exp(-pausedS / FALL_S);
    const raisedM = Math.max(needM, leftM) < NONE_M ? 0 : Math.max(needM, leftM);
    this.moving = raisedM !== this.raisedM;
    this.raisedM = raisedM;
  }
}

export function overGround(camera: CameraState, frames: FlightFrames, raised: readonly Raised[] = []): CameraState {
  if (camera.mode !== 'fly') return camera;
  const at = cameraPlace(camera, frames);
  for (const { frame: id, radiusM, altitudeM } of raised) {
    const frame = frames.known.find(one => one.id === id);
    if (!frame) continue;
    const { cell, offset: from } = convert(at, frame), awayM = Math.hypot(...from), share = (radiusM + altitudeM) / awayM;
    if (!(share > 1)) continue;
    const to = { frame, cell, offset: from.map(x => x * share) as [number, number, number] }, flyPos: [number, number, number] = [...convert(to, frames.scene).offset];
    return { ...camera, flyPos, place: { at: to, flyPos: [...flyPos] } };
  }
  return camera;
}
