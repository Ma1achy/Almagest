import type { LitBall } from '../../../core/physics/light/ball/lambert';
import { each } from '../../../core/math/geometry/components';
import { len, scale, sub, type Vector3 } from '../../../core/math/vec';
import { PC_PER_KM } from '../../../core/physics/frames/coordinates';
import type { Metres, UnitInterval } from '../../../core/units';
import { cameraFocalPx } from '../camera/flight/state';
import type { FlatView } from '../debug-picture/view';
import type { FlatFrame } from '../frame/hosts';
import { SOLID_LEAST_PX } from '../picture/solid-point';
import { sight } from '../picture/projection';
import type { AirSpace } from '../volume/air/part';
import type { BodySpace } from '../volume/scene/bodies';

// source: pass.wgsl Ball and Balls
const MOST = 8;
const HEAD = 8, BALL = 28;
export const BALLS_BYTES = 4 * (HEAD + MOST * BALL);
// source: OURS, the highest mountains stand under a thirtieth of the radius over the mean of their worlds
const GROUND_REACH = 1.035;

interface Stood { readonly address: string; readonly at: Vector3; readonly radiusM: Metres; readonly radiusPx: number; readonly ground?: UnitInterval; readonly toward: readonly Vector3[]; readonly light: LitBall }

function worldsIn({ scene, camera }: Pick<FlatFrame, 'scene' | 'camera'>, view: FlatView): Stood[] {
  const focalPx = cameraFocalPx(camera), found: Stood[] = [];
  const airs = new Map((scene.spaces as readonly Partial<AirSpace>[]).flatMap(({ airColumns = [] }) => airColumns.map(({ address, shown = 1 }) => [address, shown] as const)));
  for (const [index, space] of (scene.spaces as readonly BodySpace[]).entries()) for (const { address, positionM, radiusM, light: whole, bareShare, ground } of space.emitters ?? []) {
    if (!whole) continue;
    // source: OURS, a ball gives its clouds up to the air that draws them
    const clear = bareShare && (airs.get(address) ?? 0), light = clear ? { ...whole, suns: whole.suns.map(sun => ({ ...sun, sentWm2Sr: each(c => sun.sentWm2Sr[c]! * (1 + clear * (bareShare[c]! - 1))) })) } : whole;
    const { eye, camera: turned } = sight(view, index), at = turned(sub(positionM, scale(eye, space.frame.unitPc * 1000 / PC_PER_KM))), awayM = len(at), radiusPx = focalPx * radiusM / Math.max(awayM, radiusM);
    if (awayM > radiusM) found.push({ address, at, radiusM, radiusPx, ground, light, toward: light.suns.map(({ toward }) => turned(toward)) });
  }
  return found.sort((a, b) => b.radiusPx - a.radiusPx).slice(0, MOST);
}
export const ballsIn = (...seen: Parameters<typeof worldsIn>): Stood[] => worldsIn(...seen).filter(({ radiusPx }) => radiusPx >= SOLID_LEAST_PX);
// source: OURS, the widest worlds alone are drawn as balls, and only they have no point where they are as wide as a pixel: any other is seen by its point
export const standAsBalls = (...seen: Parameters<typeof worldsIn>): readonly string[] => worldsIn(...seen).map(({ address }) => address);

export function ballWords(balls: readonly Stood[], [width, height, focalPx]: readonly [number, number, number], round: number, numberOf: (address: string) => number): Float32Array<ArrayBuffer> {
  const floats = new Float32Array(BALLS_BYTES / 4), words = new Uint32Array(floats.buffer);
  words.set([width, height]);
  floats[2] = focalPx;
  words[3] = round;
  words[4] = balls.length;
  balls.forEach(({ address, at, radiusM, ground, toward, light }, k) => {
    const first = HEAD + BALL * k;
    floats.set([...at, radiusM, ...light.ownWm2Sr, ground ?? 0], first);
    light.suns.slice(0, 2).forEach(({ sentWm2Sr }, n) => { floats.set(toward[n]!, first + 8 + 4 * n); floats.set(sentWm2Sr, first + 16 + 4 * n); });
    words[first + 24] = numberOf(address);
    floats[first + 25] = ground === undefined ? 0 : GROUND_REACH ** 2;
  });
  return floats;
}
