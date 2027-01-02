import { add, len, scale, sub, type Vector3 } from '../../../core/math/vec';
import { parsecM } from '../../../core/physics/constants';
import { convert, convertVector, positionAt, type Frame } from '../../../core/physics/frames/coordinates';
import { swellOf, type Swell } from '../../../makers/land/planet-sites/land/ground/datum-radius';
import type { Daylight } from '../../../makers/shared/light/sources/daylight';
import type { FlatSpace } from '../debug-picture/scene';

export interface NearLamp { readonly positionM: Vector3; readonly radiusM: number; readonly nmgyAt1M: Vector3 }
export interface LampSpace extends FlatSpace { readonly nearLamps: NearLamp[] }
export interface DaylightIn extends Daylight { readonly centreM: Vector3; readonly near?: number; readonly swell?: Swell }

const metresOf = (frame: Frame) => frame.unitPc * parsecM;
export const pointIn = (from: Frame, positionM: Readonly<Vector3>, to: Frame): Vector3 =>
  scale(convert(positionAt(from, scale(positionM, 1 / metresOf(from))), to).offset as Vector3, metresOf(to)) as Vector3;

// source: sunlight.ts packSunlight, places of suns and balls count from the middle of the body, on the axes of the frame that is lit
export function daylightIn(day: Daylight, ground: Frame, own: Frame, toBall?: Vector3): DaylightIn {
  if (ground === own) return { ...day, centreM: [0, 0, 0], ...toBall && { swell: swellOf(toBall) } };
  const turned = (v: Readonly<Vector3>) => convertVector(v, ground, own) as Vector3;
  return { ...day, centreM: pointIn(ground, [0, 0, 0], own), ...toBall && { swell: swellOf(toBall, turned) },
    occluders: day.occluders.map(ball => ({ ...ball, positionM: turned(ball.positionM), ...ball.stretch && { stretch: turned(ball.stretch) } })),
    lamps: day.lamps.map(lamp => ({ ...lamp, disc: { ...lamp.disc, positionM: turned(lamp.disc.positionM) } })) };
}

// source: shaft.wgsl shaftAt, a row for each height of the lamp; the air between takes nothing of a light so near
function clearAir(angles: number): Float32Array {
  const air = new Float32Array(angles ? 8 * angles + 4 : 0);
  for (let i = 0; i < angles; i++) air.fill(1, 8 * i, 8 * i + 3);
  return air;
}
export function withNearLamps(day: DaylightIn, own: Frame, spaces: readonly FlatSpace[]): DaylightIn {
  const near = spaces.flatMap(space => ((space as Partial<LampSpace>).nearLamps ?? []).map(({ positionM, radiusM, nmgyAt1M }, i) => {
    const at = pointIn(space.frame, positionM, own), fromMiddle: Vector3 = [at[0] - day.centreM[0], at[1] - day.centreM[1], at[2] - day.centreM[2]];
    return { disc: { id: `near lamp ${space.frame.id} ${i}`, positionM: fromMiddle, radiusM }, fluxNmgy: scale(nmgyAt1M, 1 / len(fromMiddle) ** 2) as Vector3, air: clearAir(day.angles) };
  }));
  return near.length ? { ...day, lamps: [...day.lamps, ...near], near: near.length } : day;
}
export function strongestNear({ lamps, centreM, near = 0 }: DaylightIn, eyeM: Vector3) {
  const from = lamps.length - near, rows = lamps.slice(from).map(({ disc, fluxNmgy }, i) => {
    const middleM = disc.positionM as Vector3, fromEyeM = sub(add(middleM, centreM), eyeM) as Vector3;
    return { fromEyeM, wideM: disc.radiusM, light: from + i, sent: fluxNmgy.reduce((sum, x) => sum + x, 0) * (len(middleM) / len(fromEyeM)) ** 2 };
  });
  return rows.sort((a, b) => b.sent - a.sent)[0];
}
