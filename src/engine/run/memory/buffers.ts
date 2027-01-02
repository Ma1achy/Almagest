import { isKeptHere } from '../../../core/memory/kept';

function buffersIn(value: unknown, each?: (x: object) => void) {
  const seen = new Set<object>(), buffers = new Set<ArrayBuffer>();
  function collect(x: unknown): void {
    if (!x || typeof x !== 'object' || seen.has(x)) return;
    seen.add(x);
    each?.(x);
    if (x instanceof ArrayBuffer) buffers.add(x);
    else if (ArrayBuffer.isView(x)) {
      if (x.buffer instanceof ArrayBuffer) buffers.add(x.buffer);
    } else for (const child of Object.values(x)) collect(child);
  }
  collect(value);
  return buffers;
}
export const arraysOf = (value: unknown): ArrayBuffer[] => [...buffersIn(value)];

// source: HTML structured clone, a buffer that is not handed over is copied; what the maker goes on reading has to be
export function arraysToGive(made: unknown): ArrayBuffer[] {
  const kept: object[] = [], all = buffersIn(made, x => { if (isKeptHere(x)) kept.push(x); });
  if (kept.length) for (const buffer of buffersIn(kept)) all.delete(buffer);
  return [...all];
}

export const madeBytes = (made: object) => arraysOf(made).reduce((sum, b) => sum + b.byteLength, 0);
