import type { CameraState } from '../camera/flight/state';
import type { FlightFrames } from '../../../core/physics/frames/flight';
import { cameraPlace } from '../camera/flight/state';
import { convert, PC_PER_KM, universeFrame, type FramePosition, type Vec3 } from '../../../core/physics/frames/coordinates';
import { viewAxes } from '../camera/flight/view-axes';

export interface Slab { readonly thickM: number; readonly aheadM: number; readonly tiltDeg: number; readonly turnDeg: number; at?: FramePosition }
export interface LimitsAsked { fromM?: number; toM?: number; slab?: Slab; fade?: boolean }
export interface LimitsNow { readonly fromM: number; readonly toM: number; readonly fade: boolean; readonly halfM: number; readonly offsetM: number; readonly normal: Vec3 }

// source: the largest number a chip's 32 bits hold is 3.4e38
export const ENDLESS_M = 3e38;
export const limiting = ({ fromM, toM, slab, fade }: LimitsAsked) => fromM !== undefined || toM !== undefined || !!slab || !!fade;

const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const RAD = Math.PI / 180;
export function slabNormal({ tiltDeg, turnDeg }: Pick<Slab, 'tiltDeg' | 'turnDeg'>): Vec3 {
  const tilt = tiltDeg * RAD, turn = turnDeg * RAD;
  return [Math.sin(tilt) * Math.cos(turn), Math.sin(tilt) * Math.sin(turn), Math.cos(tilt)];
}

export function limitsNow({ fromM = 0, toM = ENDLESS_M, slab, fade = false }: LimitsAsked, camera: CameraState, frames: FlightFrames): LimitsNow {
  if (!slab) return { fromM, toM, fade, halfM: -1, offsetM: 0, normal: [0, 0, 1] };
  const world = frames.scene.parent ?? universeFrame(), [right, down, back] = viewAxes(camera, frames, world) as [Vec3, Vec3, Vec3];
  const eye = convert(cameraPlace(camera, frames), world), metres = world.unitPc * 1000 / PC_PER_KM, turned = slabNormal(slab);
  slab.at ??= { ...eye, offset: eye.offset.map((x, i) => x - back[i]! * slab.aheadM / metres) as Vec3 };
  const at = convert(slab.at, world), away = at.offset.map((x, i) => ((at.cell[i]! - eye.cell[i]!) * (world.cellSize || 0) + x - eye.offset[i]!) * metres);
  return { fromM, toM, fade, halfM: slab.thickM / 2, offsetM: dot(away, turned), normal: [dot(right, turned), dot(down, turned), -dot(back, turned)] };
}

export interface Census { shown: number; inside: number; bins: readonly number[] }
export const BINS_PER_TEN = 4, BINS = 112;
export const readCensus = (words: Uint32Array): Census => ({ shown: words[0]!, inside: words[1]!, bins: Array.from(words.subarray(2, 2 + BINS)) });
export function spanOf({ bins }: Census): readonly [number, number] | undefined {
  const first = bins.findIndex(n => n > 0), last = bins.reduce((at, n, i) => n > 0 ? i : at, -1);
  return first < 0 ? undefined : [10 ** (first / BINS_PER_TEN), 10 ** ((last + 1) / BINS_PER_TEN)];
}
