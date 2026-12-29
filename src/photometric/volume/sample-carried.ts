import { f16BitsToF32 } from '../procedural-half';
import { CARRY_CELLS, CARRY_STORED, type CarriedField } from './carried';
import type { V4, VtTwin } from './sample-twin';
import type { Vec3 } from '../scene/deformation';

const indices = new WeakMap<CarriedField, Map<string, number>>();

export function carriedIndex(field: CarriedField) {
  let index = indices.get(field);
  if (!index) {
    index = new Map();
    for (let i = 0; i < field.cells.length; i += 3) index.set(field.cells.subarray(i, i + 3).join(), i / 3);
    indices.set(field, index);
  }
  return index;
}

export function carriedAt(field: CarriedField, local: Vec3, brick?: number) {
  const { edge, cells, texels } = field;
  const b = brick ?? carriedIndex(field).get(local.map(x => Math.floor(x / edge)).join());
  if (b === undefined || b < 0 || 3 * b >= cells.length) return;
  const n = CARRY_STORED, block = 4 * n ** 3;
  const u = local.map((x, k) => .5 + CARRY_CELLS * Math.min(1, Math.max(0, x / edge - cells[3 * b + k]!)));
  const [x, y, z] = u.map(Math.floor) as Vec3;
  const dx = u[0]! - x, dy = u[1]! - y, dz = u[2]! - z;
  const sums = new Float64Array(8);
  for (let corner = 0; corner < 8; corner++) {
    const i = corner & 1, j = corner >> 1 & 1, k = corner >> 2;
    const w = (i ? dx : 1 - dx) * (j ? dy : 1 - dy) * (k ? dz : 1 - dz);
    if (!w) continue;
    const offset = 2 * block * b + 4 * (x + i + n * (y + j + n * (z + k)));
    for (let c = 0; c < 4; c++) {
      sums[c]! += w * f16BitsToF32(texels[offset + c]!);
      sums[c + 4]! += w * f16BitsToF32(texels[offset + block + c]!);
    }
  }
  const one = sums[3]!;
  const at: Vec3 = one > 0 ? [sums[0]! / one, sums[1]! / one, sums[2]! / one] : local;
  return { one, at, thin: one > 0 ? sums[4]! / one : 0, gas: sums[5]!, stars: sums[6]!, still: Math.min(one, sums[7]!) };
}

export function carriedOffsets(fields: readonly (CarriedField | undefined)[]) {
  let count = 0;
  const first = fields.map(field => {
    const offset = count;
    count += (field?.cells.length ?? 0) / 3;
    return offset;
  });
  return { first, count };
}

export function carriedGasSample(twin: VtTwin, sys: number, pl: Vec3, fpl: number, amp: number, inverseGas: number) {
  const c = twin.cgRead(sys, pl);
  if (c.one <= 0 && c.gas <= 0) {
    return { gd: { a: [0, 0, 0, 0] as V4, clumped: 0, d: 1e3, young: 0, dig: 0, looseGlow: 0, looseDust: 0, at: pl }, hs: twin.heights(pl) };
  }
  const gd = twin.gasDirect(sys, c.at, fpl), hs = twin.heights(c.at);
  const share = c.one * c.thin, births = Math.min(8, Math.max(.02, c.thin)) ** 0.4;
  for (let ch = 0; ch < 4; ch++) gd.a[ch] = gd.a[ch]! * share;
  gd.clumped *= share;
  gd.young *= share * births;
  gd.dig *= share * births;
  if (c.gas > 0) {
    if (c.one <= 0) gd.d = 0;
    gd.looseDust = amp * c.gas;
    gd.looseGlow = gd.looseDust * inverseGas;
  }
  return { gd, hs };
}
