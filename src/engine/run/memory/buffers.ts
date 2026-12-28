export function arraysOf(value: unknown): ArrayBuffer[] {
  const seen = new Set<object>(), buffers = new Set<ArrayBuffer>();
  function collect(x: unknown): void {
    if (!x || typeof x !== 'object' || seen.has(x)) return;
    seen.add(x);
    if (x instanceof ArrayBuffer) buffers.add(x);
    else if (ArrayBuffer.isView(x)) {
      if (x.buffer instanceof ArrayBuffer) buffers.add(x.buffer);
    } else for (const child of Object.values(x)) collect(child);
  }
  collect(value);
  return [...buffers];
}

export const madeBytes = (made: object) => arraysOf(made).reduce((sum, b) => sum + b.byteLength, 0);
