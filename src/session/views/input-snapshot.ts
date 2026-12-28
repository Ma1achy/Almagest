function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || a.constructor !== b.constructor) return false;
  if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b)) {
    if (a.byteLength !== b.byteLength) return false;
    const x = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), y = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    return true;
  }
  if (Array.isArray(a)) {
    const other = b as unknown[];
    return a.length === other.length && a.every((v, i) => same(v, other[i]));
  }
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every(k => Object.hasOwn(b, k) && same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

export class InputSnapshot<T = unknown> {
  private last?: T;
  private text = '';

  changed(value: T) {
    if (same(this.last, value)) return false;
    this.last = structuredClone(value);
    return true;
  }

  json(value: T, replacer?: (key: string, value: unknown) => unknown) {
    if (this.changed(value)) this.text = JSON.stringify(value, replacer);
    return this.text;
  }

  get value() { return this.last; }
  clear() { this.last = undefined; }
}
