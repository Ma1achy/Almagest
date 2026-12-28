import { REASONS } from '../views/debug/views.dev';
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
  const reason = kernel === 4 ? cause ? 5 : 6 : kernel === 3 ? cause ? 4 : 3 : kernel;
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
