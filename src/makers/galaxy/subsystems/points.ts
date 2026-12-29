import { FIELD_WORDS, FieldWord, POINT_BYTES, POINT_PRECISE, POINT_WORDS, PointWord, SOURCE_FLOATS, Word,
  SourceArchetype, SourceFlags, metaArchetype, metaFlags } from '../../../generated/abi';

export function sourceSeedIndex(row: number, offsets?: readonly [number, number][]) {
  let index = row;
  if (offsets) for (const [at, skip] of offsets) {
    if (at > row) break;
    index += skip;
  }
  return index;
}

export function isPoint(meta: number): boolean {
  return metaArchetype(meta) === SourceArchetype.POINT_STAR || !!(metaFlags(meta) & SourceFlags.IS_FOREGROUND_STAR);
}

export function splitSources(sources: Float32Array, count: number) {
  const words = new Uint32Array(sources.buffer, sources.byteOffset, sources.length);
  let n = 0;
  for (let i = 0; i < count; i++) if (isPoint(words[i * SOURCE_FLOATS + Word.meta]!)) n++;
  const fields = count - n;
  let ordered = words;
  for (let i = 0; i < fields; i++) {
    if (!isPoint(words[i * SOURCE_FLOATS + Word.meta]!)) continue;
    ordered = new Uint32Array(count * SOURCE_FLOATS);
    let a = 0, b = fields * SOURCE_FLOATS;
    for (let j = 0; j < count * SOURCE_FLOATS; j += SOURCE_FLOATS) {
      const point = isPoint(words[j + Word.meta]!);
      ordered.set(words.subarray(j, j + SOURCE_FLOATS), point ? b : a);
      if (point) b += SOURCE_FLOATS;
      else a += SOURCE_FLOATS;
    }
    break;
  }
  const records = ordered === words ? sources : new Float32Array(ordered.buffer);
  return { fields: { sources: records.subarray(0, fields * SOURCE_FLOATS), count: fields },
    points: records.subarray(fields * SOURCE_FLOATS, count * SOURCE_FLOATS) };
}

export function fieldSpectra(sources: Float32Array) {
  const words = new Uint32Array(sources.buffer, sources.byteOffset, sources.length);
  const out = new Uint32Array(sources.length / SOURCE_FLOATS * FIELD_WORDS);
  for (let i = 0, j = 0; i < words.length; i += SOURCE_FLOATS, j += FIELD_WORDS) {
    for (let k = 0; k < 4; k++) {
      out[j + k] = words[i + k]!;
      out[j + FieldWord.log_amp + k] = words[i + Word.log_amp + k]!;
    }
    out[j + FieldWord.nebular] = words[i + Word.dust_or_neb]!;
  }
  return out;
}

export function packPoints(out: Uint32Array, sources: Float32Array, first: number, count: number) {
  const words = new Uint32Array(sources.buffer, sources.byteOffset + first * SOURCE_FLOATS * 4, count * SOURCE_FLOATS);
  if (out.length < count * POINT_WORDS) throw new RangeError('Allocate space for all points');
  for (let i = 0, j = 0; i < words.length; i += SOURCE_FLOATS, j += POINT_WORDS) {
    const precise = sources[first * SOURCE_FLOATS + i + Word.quat + 3] === 2;
    for (let k = 0; k < 3; k++) {
      out[j + k] = words[i + k]!;
      out[j + PointWord.reference + k] = words[i + Word.quat + k]!;
    }
    out[j + PointWord.meta] = words[i + Word.meta]! | (precise ? POINT_PRECISE : 0);
    out[j + PointWord.colour] = words[i + (precise ? Word.scale : Word.dust_or_neb)]!;
    for (let k = 0; k < 4; k++) out[j + PointWord.log_amp + k] = words[i + Word.log_amp + k]!;
  }
}

let staging = new Uint32Array(0);
export function stagePoints(sources: Float32Array, first: number, count: number) {
  if (staging.length < count * POINT_WORDS) staging = new Uint32Array(count * POINT_WORDS);
  packPoints(staging, sources, first, count);
  return staging.subarray(0, count * POINT_WORDS);
}

export function uploadPoints(queue: GPUQueue, buffer: GPUBuffer, start: number, sources: Float32Array, first: number, count: number) {
  if (!count) return;
  const words = stagePoints(sources, first, count);
  queue.writeBuffer(buffer, start * POINT_BYTES, words.buffer, 0, words.byteLength);
}
