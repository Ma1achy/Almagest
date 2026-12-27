export function gridReads() {
  let reads = 0;
  const count = (data: Float32Array) => new Proxy(data, {
    get(target, key) {
      if (typeof key === 'string' && /^\d+$/.test(key)) reads++;
      return Reflect.get(target, key);
    },
  });
  return { count, get reads() { return reads; } };
}
