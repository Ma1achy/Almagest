import { SCREEN } from '../../../engine/render/debug-picture/scene';
import { flat as code } from '../../../engine/render/debug-picture/code';
import { decodeRows, layoutOf } from '../../drawing/rows/decode.dev.mjs';
import { NEAR_M } from '../../../engine/render/debug-picture/view';

type Row = Record<string, unknown>;
const RANGES: Record<string, (row: Row, spaces: number) => (string | false)[]> = {
  Point: (r, spaces) => [r.frame !== SCREEN && (r.frame as number) >= spaces && 'frame past the spaces'],
  Mark: (r, spaces) => [...RANGES.Point!(r.point as Row, spaces), (r.shape as number) > 4 && 'shape out of range',
    ...['sizePx', 'leastPx', 'diameterM'].map(k => (r[k] as number) < 0 && k + ' below zero')],
  Letter: (r, spaces) => [...RANGES.Point!(r.point as Row, spaces), ((r.size as number) & 255) > 8 && 'glyph too wide', (r.size as number) >>> 8 > 16 && 'glyph too high'],
  View: r => [!((r.pixelX as number) > 0) && 'pixelX not above zero', !((r.metres as number) > 0) && 'metres not above zero'],
};
const notFinite = (v: unknown, path: string): string[] => typeof v === 'string' ? [path + ' is ' + v] :
  Array.isArray(v) ? v.flatMap((x, i) => notFinite(x, path + '[' + i + ']')) :
    typeof v === 'object' && v ? Object.entries(v).flatMap(([k, x]) => notFinite(x, path ? path + '.' + k : k)) : [];

export function rowBytesOf(type: string) {
  return layoutOf(type, [code]).size;
}

export function readRows(words: Uint32Array, type: string, stride: number, first: number, end: number, count: number, spaces: number, asType?: string) {
  const decodeAs = asType ?? type;
  const layout = layoutOf(decodeAs, [code]);
  const rowBytes = layout.size;
  const bytes = asType
    ? new Uint8Array(words.buffer, words.byteOffset + first * rowBytes, (end - first) * rowBytes).slice().buffer
    : words.slice(first * stride, end * stride).buffer;
  const totalRows = asType ? Math.floor((count * stride * 4) / rowBytes) : count;
  return (decodeRows(bytes, layout).rows as unknown[]).map((value, i) => {
    const marks = [
      ...notFinite(value, ''),
      ...(!asType && typeof value === 'object' && value ? RANGES[type]?.(value as Row, spaces).filter(Boolean) as string[] ?? [] : []),
      ...first + i >= totalRows ? ['past the count'] : [],
    ];
    const fields = typeof value === 'object' && value !== null ? value as Row : { value };
    return { row: first + i, ...fields, ...marks.length && { marks } };
  });
}

export function depthGrey(values: ArrayLike<number>) {
  let least = Infinity, most = 0, nonFinite = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i]!;
    if (!Number.isFinite(v)) nonFinite++;
    else if (v > 0) { least = Math.min(least, v); most = Math.max(most, v); }
  }
  const span = Math.log(most / least) || 1;
  const grey = Uint8Array.from(values, v => v > 0 && Number.isFinite(v) ? Math.round(64 + 191 * Math.log(v / least) / span) : 0);
  // source: engine/render/debug-picture/view.ts, reversed infinite projection: depth is the near plane's distance over the distance
  const metres = (v: number) => NEAR_M / v;
  return { grey, nonFinite, drawn: most > 0, ...most > 0 && { nearestM: metres(most), farthestM: metres(least) } };
}
