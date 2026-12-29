import { picture } from '../debug-picture';
import { REASONS } from '../debug-views';
import { KERNEL, PRIM, RAY, RAY_WORDS, type MarchRows } from './ray-record';

const totals = () => ({ rays: 0, steps: 0, empty: 0, cells: 0, samples: 0, clouds: 0, regions: 0, shells: 0, nebulae: 0, clusters: 0, sums: 0, screens: 0 });
type Work = ReturnType<typeof totals>;
const reads = (Object.keys(totals()) as (keyof Work)[]).filter(k => k !== 'rays');
type Tile = Work & { x: number; y: number; kernel: string; why: string; cause: string | null; reason: number };
type Row = Work & { firstRow: number; kernel: string; ms: number | null; busiest: Tile };

function tile(data: MarchRows, x: number, y: number): Tile {
  const u = data.words, work = totals();
  let kernel = 0, demand = 0, systems = 0, slot = 0, cause = 0;
  for (let j = y; j < Math.min(y + 2, data.height); j++) {
    for (let i = x; i < Math.min(x + 16, data.width); i++) {
      const a = RAY_WORDS * (j * data.width + i);
      kernel = Math.max(kernel, u[a + RAY.kernel]!);
      const ask = u[a + RAY.requested]!;
      if (ask > demand || (ask === demand && !cause)) {
        demand = ask;
        cause = u[a + RAY.cause]!;
        slot = u[a + RAY.causeSlot]!;
      }
      systems = Math.max(systems, u[a + RAY.systems]!);
      if (u[a + RAY.stop]! && u[a + RAY.stop]! < 6) work.rays++;
      for (const name of reads) work[name] += u[a + RAY[name]]!;
    }
  }
  const reason = kernel >= 5 ? 7 : kernel === 4 ? cause ? 5 : 6 : kernel === 3 ? cause ? 4 : 3 : kernel;
  const why = REASONS[reason]! + (reason === 4 && systems > 1 ? ' and several systems' : '');
  return { x, y: y + data.firstRow, kernel: KERNEL[kernel]!, reason, why, cause: cause ? PRIM[cause] + ' slot ' + slot : null, ...work };
}

export function marchWork(data: MarchRows) {
  const tiles: Tile[] = [], rows: Row[] = [];
  let busiest: Tile | null = null, slowest: Row | null = null;
  for (let y = 0; y < data.height; y += 2) {
    const kernels = new Map<string, Row>();
    for (let x = 0; x < data.width; x += 16) {
      const t = tile(data, x, y);
      tiles.push(t);
      if (t.kernel === KERNEL[0]) continue;
      if (!busiest || busiest.steps < t.steps) busiest = t;
      let row = kernels.get(t.kernel);
      if (!row) {
        const ms = data.times.find(r => r.firstRow === t.y && r.kernel === t.kernel)?.ms ?? null;
        row = { firstRow: t.y, kernel: t.kernel, ms, busiest: t, ...totals() };
        kernels.set(t.kernel, row);
        rows.push(row);
        if (ms !== null && (!slowest || ms > slowest.ms!)) slowest = row;
      }
      if (row.busiest.steps < t.steps) row.busiest = t;
      row.rays += t.rays;
      for (const name of reads) row[name] += t[name];
    }
  }
  return { tiles, rows, busiest, slowest };
}

export function describeRow(row: Row) {
  const t = row.busiest;
  return [row.kernel, 'march row ' + row.firstRow, row.ms === null ? 'untimed' : row.ms.toFixed(3) + ' ms',
    ...reads.filter(k => row[k]).map(k => row[k] + ' ' + k), 'most steps at ' + t.x + ',' + t.y, t.why, t.cause].filter(Boolean).join(' · ');
}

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
