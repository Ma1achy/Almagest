import { smoothstep01 } from '../../../../core/math/smooth';
import { inReach, nearThreshold } from '../../scene/stellar/near-light';
import { ownedByCatalogue, proceduralShare } from '../../scene/stellar/solar-neighbourhood';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, Word } from '../../types';
import type { NearInput, NearView } from './groups';

export function nearFraction(distanceKpc: number, limit: number, lum1e6LsunR: number) {
  return inReach(distanceKpc) * smoothstep01(1, 2, lum1e6LsunR / nearThreshold(distanceKpc, limit));
}

export function localShare(input: NearInput, records: Float32Array, offset: number, lum1e6LsunR: number,
  distanceKpc: number, heightKpc: number) {
  if (!input.real || !ownedByCatalogue(records[offset]!, records[offset + 1]!, records[offset + 2]!, lum1e6LsunR, input.kpcPerUnit)) return 1;
  return proceduralShare(distanceKpc, heightKpc, lum1e6LsunR);
}

export const NearWord = { lum1e6LsunR: Word.scale, fraction: Word.scale + 1 } as const;

export function nearWeight(input: NearInput, records: Float32Array, index: number, eye: readonly number[], limit: number) {
  const offset = index * STRIDE;
  const dx = records[offset]! - eye[0]!, dy = records[offset + 1]! - eye[1]!, dz = records[offset + 2]! - eye[2]!;
  const distanceKpc = Math.sqrt(dx * dx + dy * dy + dz * dz) * input.kpcPerUnit;
  const lum = records[offset + NearWord.lum1e6LsunR]!;
  const fraction = nearFraction(distanceKpc, limit, lum);
  if (!fraction) return 0;
  const share = localShare(input, records, offset, lum, distanceKpc, dz * input.kpcPerUnit);
  return fraction * share / records[offset + NearWord.fraction]!;
}

/** Half the picture's angle, rad, from which on the stars are listed all round; and the step of the eye, as a share of the reach, under which it stands. */
const ROUND = .12, STANDS = 1e-5;
/** Ways of the eye from the place of a list, as shares of the reach, between which its stars pass over into the glow. */
const PASSES = [.1, .5] as const;
// source: NearGroups' magnitude step for rebuilding the cone.
export const LIMIT_STEP_MAG = .05;
const turn = (a: readonly number[], b: readonly number[]) => Math.acos(Math.max(-1, Math.min(1, a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!)));

export function nearMotion(picture: NearView, was: NearView | undefined, stood: number[] | undefined, reach: number, step: number) {
  const { eye, ahead, half, limit } = picture;
  const moved = (before: number[]) => Math.hypot(...before.map((x, i) => x - eye[i]!)) / reach;
  const distance = (view: NearView) => moved(view.eye);
  const flies = stood && moved(stood) > STANDS;
  const room = Math.min(.25 * half + .07, 2 * half);
  const wide = half + room > 1.6 || half > ROUND && !flies ? Math.PI : half + room;
  const view = { eye: [...eye], ahead: [...ahead], half: wide, limit };
  const angle = was ? turn(was.ahead, ahead) : 0;
  const stale = !was || distance(was) > step || was.half < Math.PI && (was.half - half - angle < .5 * room || wide >= Math.PI)
    || was.half > 1.5 * wide || Math.abs(was.limit - limit) > LIMIT_STEP_MAG;
  const part = was && angle <= was.half + half ? 1 - smoothstep01(...PASSES, distance(was)) : 0;
  return { stale, view, distance, part };
}
