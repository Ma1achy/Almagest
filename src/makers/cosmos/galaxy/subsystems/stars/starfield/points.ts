import { type TreeCell } from '../../../../../../universe/web/octree';
import { starCells } from '../star-cells';
import { RADIATIVE_SPLAT_3D_FLOATS, Word, packHalf2x16AsU32 } from '../../../types';
import { smoothstep01 } from '../../galaxy-field';
import { invSoftplusF32, SplatBufferWriter } from '../../writer';

export const splatLum1e6LsunR = (logAmp: number) => logAmp > 20 ? logAmp : Math.log1p(Math.exp(logAmp));
export const lightOf = (logAmp: number) => logAmp <= -22 ? 0 : splatLum1e6LsunR(logAmp);

export const EMPTY_CELL_F32 = new Float32Array(0);

export function stellarAgeLogYears(ageLogYears: number, elapsedMyr: number): number | undefined {
  if (elapsedMyr === 0) return ageLogYears;
  const years = 10 ** ageLogYears + elapsedMyr * 1e6;
  return years > 0 ? Math.log10(years) : undefined;
}

export function writePoint(writer: SplatBufferWriter, x: number, y: number, z: number,
  lum: number, age: number, logZ: number, scale: number, meta: number, seed: number) {
  const j = writer.count++ * RADIATIVE_SPLAT_3D_FLOATS;
  writer.buf[j + Word.pos] = x;
  writer.buf[j + Word.pos + 1] = y;
  writer.buf[j + Word.pos + 2] = z;
  writer.words[j + Word.meta] = meta;
  writer.buf[j + Word.scale] = writer.buf[j + Word.scale + 1] = writer.buf[j + Word.scale + 2] = scale;
  writer.buf[j + Word.quat + 3] = 1;
  writer.buf[j + Word.log_amp] = lum <= 1e-9 ? -22 : invSoftplusF32(lum);
  writer.words[j + Word.spec01] = packHalf2x16AsU32(age, logZ);
  writer.words[j + Word.seed_id] = seed;
}

export function compactStars(
  records: Float32Array, weights: Float32Array, owners: Int32Array | undefined,
  outSplats: Float32Array, outWeights: Float32Array, outSourceAnchors: Int32Array | undefined,
  weightStartIdx: number, written: number, maxDynamicSlots: number, view: ReturnType<typeof starCells>,
  spans: { end: number; cell: TreeCell }[],
) {
  const stride = RADIATIVE_SPLAT_3D_FLOATS;
  const { eye: [eyeX, eyeY, eyeZ], nearClip } = view;
  const scores = new Float64Array(written);
  for (let i = 0; i < written; i++) {
    const o = i * stride;
    const lum = lightOf(records[o + Word.log_amp]!);
    if (!lum) continue;
    const dx = records[o]! - eyeX, dy = records[o+1]! - eyeY, dz = records[o+2]! - eyeZ;
    scores[i] = weights[weightStartIdx+i]! * lum / Math.max(nearClip*nearClip, dx*dx + dy*dy + dz*dz);
  }
  const floor = scores.slice().sort()[written - maxDynamicSlots - 1]!;
  const src = new Uint32Array(records.buffer, records.byteOffset, records.length);
  const dst = new Uint32Array(outSplats.buffer, outSplats.byteOffset, outSplats.length);
  let n = 0;
  let span = 0;
  for (let i = 0; i < written; i++) {
    if (i === spans[span]!.end) {
      spans[span]!.end = n;
      span++;
    }
    const score = scores[i]!;
    if (score <= floor) continue;
    const fade = floor > 0 ? smoothstep01(1, 2, score / floor) : 1;
    outWeights[weightStartIdx+n] = weights[weightStartIdx+i]! * fade;
    for (let k = 0; k < stride; k++) dst[n*stride+k] = src[i*stride+k]!;
    if (outSourceAnchors) outSourceAnchors[n] = owners![i]!;
    n++;
  }
  if (spans.length) spans[span]!.end = n;
  return n;
}
