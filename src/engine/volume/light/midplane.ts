import { evalYoungMidplaneZ } from '../../../makers/galaxy/subsystems/galaxy-field';
import { unevenBounds } from '../../../makers/galaxy/physics/gas/flow/uneven';

/** The maps' aux.x (young mid-plane: warp and corrugation) bounded per radial row over azimuth (min, max; local units). */
export function vtMidplaneRows(gas: { tables: { kpcPerUnit: number } }, ctx: Parameters<typeof evalYoungMidplaneZ>[0],
  rows: readonly { r: number; offset: number }[], nPhi: number): Float32Array {
  const out = new Float32Array(2 * rows.length);
  for (const [i, row] of rows.entries()) {
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < nPhi; j++) {
      const z = evalYoungMidplaneZ(ctx, row.r / gas.tables.kpcPerUnit, 2 * Math.PI * (j + .5) / nPhi + row.offset);
      lo = Math.min(lo, z); hi = Math.max(hi, z);
    }
    if (ctx.uneven) { const r = row.r / gas.tables.kpcPerUnit, [a, b] = unevenBounds(ctx.uneven, r, r); lo += a; hi += b; }
    out[2 * i] = lo; out[2 * i + 1] = hi;
  }
  return out;
}

/** Mid-plane range over radii [r0, r1] from vtMidplaneRows (rows on the maps' log-radius grid). */
export function vtMidplaneRange(rows: Float32Array, rMin: number, lnSpan: number, r0: number, r1: number): [number, number] {
  const nR = rows.length / 2;
  const at = (r: number) => Math.min(nR - 1, Math.max(0, Math.floor(Math.log(Math.max(r, 1e-9) / rMin) / lnSpan * nR)));
  let lo = Infinity, hi = -Infinity;
  for (let i = at(r0); i <= at(r1); i++) { lo = Math.min(lo, rows[2 * i]!); hi = Math.max(hi, rows[2 * i + 1]!); }
  return [lo, hi];
}
