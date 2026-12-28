import { failed, succeeded, type Result } from '../../../../core/result';

interface DotSheet {
  w: number;
  h: number;
  cols: number;
  n: number;
  src: string[];
  size: number[];
  extent: number[];
  scale: number[];
}

function valid(value: unknown): value is DotSheet {
  if (!value || typeof value !== 'object' || !('n' in value) || typeof value.n !== 'number') return false;
  const n = value.n;
  const sizes = (data: unknown) => Array.isArray(data) && data.length === n && data.every(Number.isFinite);
  return Number.isInteger(n) && n > 0
    && 'w' in value && Number.isFinite(value.w) && 'h' in value && Number.isFinite(value.h)
    && 'cols' in value && Number.isInteger(value.cols)
    && 'src' in value && Array.isArray(value.src) && value.src.length === n && value.src.every(v => typeof v === 'string')
    && 'size' in value && sizes(value.size) && 'extent' in value && sizes(value.extent)
    && 'scale' in value && sizes(value.scale);
}

export function dotSheet(value: unknown): Result<DotSheet, { kind: 'invalid-dot-sheet'; message: string }> {
  return valid(value) ? succeeded(value) : failed({
    kind: 'invalid-dot-sheet',
    message: 'Give each drawing a source, size, extent and scale in the dot sheet.',
  });
}
