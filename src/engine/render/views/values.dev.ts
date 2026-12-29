export const GRID = [64, 36] as const;

export interface Under { value?: number; item?: number; metres?: number; what: string }
export interface LookValues { least?: number; most?: number; median?: number; share: number; under?: Under }

const ROWS = ['nothing', 'surface', 'line', 'mark', 'letter', 'mark of the web'];

export function readProbe(floats: Float32Array, stride: number, surface = false): LookValues {
  const known: number[] = [], [width, height] = GRID;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const value = floats[y * stride + x]!;
    if (value >= 0 && Number.isFinite(value)) known.push(value);
  }
  known.sort((a, b) => a - b);
  const [value = -1, item = -1, row = -1, metres = -1] = floats.subarray(height * stride, height * stride + 4);
  return {
    ...known.length && { least: known[0]!, most: known.at(-1)!, median: known[known.length >> 1]! }, share: known.length / (width * height),
    ...row >= 0 && { under: { what: surface && value < 0 ? (row === 1 ? 'surface reading not in yet' : 'no surface') : ROWS[row] ?? 'nothing', ...value >= 0 && { value }, ...item >= 0 && { item }, ...metres >= 0 && { metres } } },
  };
}

export function rangeOf({ least, most }: LookValues, logarithmic: boolean): readonly [number, number] | undefined {
  if (least === undefined || most === undefined || !(most > 0)) return;
  // source: OURS, a range at least a tenth of its top wide, so that one value alone has a colour
  if (!logarithmic) return [0, most];
  const low = Math.max(least, most * 1e-12);
  return [Math.min(low, most / 1.1), most];
}
export const moved = (a: readonly [number, number] | undefined, b: readonly [number, number]) =>
  // source: OURS, a fiftieth of an end is not seen in the colours
  !a || Math.abs(a[0] - b[0]) > .02 * Math.abs(b[0]) || Math.abs(a[1] - b[1]) > .02 * Math.abs(b[1]);
