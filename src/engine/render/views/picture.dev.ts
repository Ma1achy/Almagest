import { colours, ramp, viewByName } from './debug/views.dev';

export function picture(id: string, width: number, height: number, values: Float64Array | Uint32Array) {
  const view = viewByName(id)!;
  let max = 0;
  for (const n of values) if (Number.isFinite(n) && n > max) max = n;
  const top = id === 'through' ? 1 : max;
  const scale = view.categories ? view.categories.map((label, value) => ({ value, label, colour: colours[value]! })) :
    (top ? ramp : ramp.slice(0, 1)).map((colour, i) => ({ value: i * top / 2, colour, label: '' }));
  const rgb = scale.map(s => [1,3,5].map(j => parseInt(s.colour.slice(j, j + 2), 16)));
  const data = new Uint8ClampedArray(4 * values.length);
  for (let i = 0; i < values.length; i++) {
    const n = values[i]!;
    if (!Number.isFinite(n)) continue;
    const t = view.categories ? n : top ? Math.max(0, 2 * n / top) : 0;
    const lo = Math.floor(t), hi = Math.ceil(t);
    for (let j = 0; j < 3; j++) data[i * 4 + j] = rgb[lo]![j]! + (t - lo) * (rgb[hi]![j]! - rgb[lo]![j]!);
    data[i * 4 + 3] = 255;
  }
  return { width, height, data, values, view, scale, max };
}
export type DebugPicture = ReturnType<typeof picture>;
