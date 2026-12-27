import { marchWork } from './march-work';
import { picture } from '../view-picture';
import { RAY, RAY_WORDS, type MarchRows } from './ray-record';

// source: pack_light in packed-light.wgsl, largest stored exponent 76 and 8, 9, 8 mantissa bits.
export function fault(f: Float32Array, at: number, stale: boolean, words: Uint32Array) {
  if (!words[at + RAY.stop] || !words[at + RAY.kernel] || words[at + RAY.stop]! >= 6) return 5;
  let negative = false, high = false, infinite = false;
  for (let i = RAY.tau; i < RAY_WORDS; i++) {
    const v = f[at + i]!;
    if (Number.isNaN(v)) return 1;
    if (!Number.isFinite(v)) infinite = true;
    if (v < 0) negative = true;
    if (i >= RAY.light && v > (i === RAY.light + 1 ? 511 * 2 ** 67 : 255 * 2 ** 68)) high = true;
  }
  return infinite ? 3 : negative ? 2 : high ? 4 : stale ? 6 : 0;
}

export function marchPicture(data: MarchRows, id: string, work = marchWork(data), stale?: Uint8Array) {
  const { words, width, height } = data;
  const f = new Float32Array(words.buffer, words.byteOffset, words.length);
  const values = new Float64Array(width * height);
  const times = new Map(work.rows.map(row => [row.firstRow + row.kernel, row.ms]));
  for (const t of work.tiles) {
    const ms = times.get(t.y + t.kernel);
    for (let y = t.y - data.firstRow; y < Math.min(height, t.y - data.firstRow + 2); y++) {
      for (let x = t.x; x < Math.min(width, t.x + 16); x++) {
        const i = y * width + x, a = i * RAY_WORDS;
        if (id === 'reason') values[i] = t.reason;
        else if (id === 'time') values[i] = ms ?? NaN;
        else if (id === 'faults') values[i] = fault(f, a, !!stale?.[i], words);
        else if (id === 'tau' || id === 'distance') values[i] = f[a + (id === 'tau' ? RAY.tau : RAY.endU)]!;
        else if (id === 'light' || id === 'through') {
          const k = a + (id === 'light' ? RAY.light : RAY.transmission);
          values[i] = (f[k]! + f[k + 1]! + f[k + 2]!) / 3;
        } else {
          const key = id === 'level' ? 'deepest' : id === 'end' ? 'stop' : id;
          values[i] = words[a + RAY[key as keyof typeof RAY]]!;
        }
      }
    }
  }
  if (id === 'time' && !work.slowest) throw new RangeError('Chip timestamps are not in yet');
  return picture(id, width, height, values);
}
