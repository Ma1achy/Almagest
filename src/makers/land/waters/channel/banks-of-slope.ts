import { exp, log } from '../../../../core/math/det';
import type { Banks } from './section';

export interface BedRecord extends Banks { readonly d84M: number; readonly middleStoneM: number }

// source: the lowland, gravel, peat and torrent stretches of cloud/rivers-lakes (waters.rs, scenes2.rs), each at its slope.
const RECORDS: readonly (readonly [slope: number, record: BedRecord])[] = [
  [0.00025, { bankM: 1.4, bar: 0.9, riffle: 0.3, steps: [0, 1], green: 1, hillsM: 0.35, d84M: 0.01, middleStoneM: 0.004 }],
  [0.0045, { bankM: 0.9, bar: 0.9, riffle: 0.35, steps: [0, 1], green: 1, hillsM: 0.5, d84M: 0.11, middleStoneM: 0.05 }],
  [0.012, { bankM: 0.55, bar: 0.6, riffle: 0.35, steps: [0.6, 2.2], green: 1, hillsM: 0.6, d84M: 0.16, middleStoneM: 0.07 }],
  [0.045, { bankM: 1.3, bar: 0.3, riffle: 0.3, steps: [0.85, 1.1], green: 0.9, hillsM: 1.6, d84M: 0.75, middleStoneM: 0.16 }],
];

export function bedOfSlope(slope: number): BedRecord {
  const s = Math.max(slope, RECORDS[0]![0]);
  let i = 0;
  while (i < RECORDS.length - 2 && s > RECORDS[i + 1]![0]) i++;
  const [from, a] = RECORDS[i]!, [to, b] = RECORDS[i + 1]!;
  const t = Math.min(1, log(s / from) / log(to / from));
  const between = (x: number, y: number) => x + (y - x) * t;
  const size = (x: number, y: number) => exp(between(log(x), log(y)));
  return {
    bankM: between(a.bankM, b.bankM), bar: between(a.bar, b.bar), riffle: between(a.riffle, b.riffle),
    steps: [between(a.steps[0], b.steps[0]), between(a.steps[1], b.steps[1])], green: between(a.green, b.green),
    hillsM: between(a.hillsM, b.hillsM), d84M: size(a.d84M, b.d84M), middleStoneM: size(a.middleStoneM, b.middleStoneM),
  };
}
