import type { MassAhead } from '../../../../engine/render/light/lens/ahead';
import { len, sub, type Vector3 } from '../../../../core/math/vec';
import { skyBend, type SkyBend } from '../../../../core/physics/light/lens/sweep';
import { FRAME_POINT_WORDS, type PackedFramePointBatch } from '../../../../engine/render/picture/contract';
import type { Sight } from '../../../../engine/render/picture/projection';

export type HoleAhead = Pick<MassAhead, 'wayInCamera' | 'distanceM' | 'distanceRg'>;

const BASIS: readonly Vector3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
// source: contract.ts, the words of a packed point
const POWER = 4, UNIT = 8, FRAME = 9;
// source: OURS, a second image with less of the light of its star than this is lost beside the first
const LEAST_GAIN = 1e-3;

export function starsBehind(batch: PackedFramePointBatch, { wayInCamera, distanceM, distanceRg }: HoleAhead, sightOf: (frame: number) => Sight, bend: SkyBend = skyBend(distanceRg), reachRad = Math.PI): PackedFramePointBatch {
  const nearest = Math.cos(Math.min(reachRad, Math.PI));
  const W = FRAME_POINT_WORDS, from = batch.data, words = new Uint32Array(from.buffer, from.byteOffset, from.length);
  const out = new Float32Array(2 * W * batch.count), seen = new Map<number, { eye: Vector3; hole: Vector3 }>();
  let count = 0;
  const put = (row: number) => { out.set(from.subarray(row, row + W), W * count); return W * count++; };
  for (let i = 0; i < batch.count; i++) {
    const row = W * i, frame = words[row + FRAME]!;
    let place = seen.get(frame);
    if (!place) {
      const sight = sightOf(frame);
      place = { eye: [...sight.eye] as Vector3, hole: BASIS.map(axis => { const seenAs = sight.camera(axis); return seenAs[0] * wayInCamera[0] + seenAs[1] * wayInCamera[1] + seenAs[2] * wayInCamera[2]; }) as Vector3 };
      seen.set(frame, place);
    }
    const { eye, hole } = place, v = sub([from[row]!, from[row + 1]!, from[row + 2]!], eye), away = len(v);
    if (!(away * from[row + UNIT]! > distanceM)) { put(row); continue; }
    const cosine = (v[0] * hole[0] + v[1] * hole[1] + v[2] * hole[2]) / away;
    if (cosine < nearest) { put(row); continue; }
    const side: Vector3 = [v[0] / away - cosine * hole[0], v[1] / away - cosine * hole[1], v[2] / away - cosine * hole[2]], sine = len(side);
    const images = sine > 1e-9 ? bend.images(Math.atan2(sine, cosine)) : [];
    images.forEach(({ turn, gain }, k) => {
      if (k && gain < LEAST_GAIN) return;
      const at = put(row), along = Math.cos(turn), across = (k ? -1 : 1) * Math.sin(turn) / sine;
      for (let c = 0; c < 3; c++) {
        out[at + c] = eye[c]! + away * (along * hole[c]! + across * side[c]!);
        out[at + POWER + c] = from[row + POWER + c]! * gain;
      }
    });
  }
  return { ...batch, count, data: out.subarray(0, W * count) };
}
