import * as det from '../../../math/det';
import type { FilterWindow } from '../filters/windows';

export interface Bands {
  channels: [um: number, weight: number][][]; z: number;

  widths?: readonly (number | null)[];
  readonly filters?: readonly { readonly id: string; readonly windows: readonly FilterWindow[] }[];
}

export const onLine = (b: Bands, c: number, um: number, most: number) => {
  const width = b.widths?.[c];
  return width != null && width <= most && b.channels[c]!.some(([at]) => Math.abs(det.log(at / (um * (1 + b.z)))) <= width / 2);
};

export const mean3 = (bands: Bands, f: (um: number) => number): [number, number, number] => [0, 1, 2].map(c => {
  let sum = 0, all = 0;
  for (const [um, w] of bands.channels[c]!) { sum += w * f(um / (1 + bands.z)); all += w; }
  return all > 0 ? sum / all : 0;
}) as [number, number, number];

export function interpolateAt(um: readonly number[], v: readonly number[], x: number): number {
  const n = um.length - 1;
  if (x <= um[0]!) return v[0]!;
  if (x >= um[n]!) return v[n]!;
  let i = 0;
  while (x > um[i + 1]!) i++;
  return v[i]! + (v[i + 1]! - v[i]!) * det.log(x / um[i]!) / det.log(um[i + 1]! / um[i]!);
}
