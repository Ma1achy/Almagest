/** Old makers written in Rust, as wasm: how a worker of the page (or a test) starts one and asks it. A page's own thread never does: these makers take seconds. */
export interface Maker { memory: WebAssembly.Memory; at(): number; size(): number; room(n: number): number }
function bytes(url: URL): ArrayBuffer {
  if (typeof XMLHttpRequest === 'undefined') {
    const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): { readFileSync(u: URL): Uint8Array } } }).process.getBuiltinModule('fs'), b = fs.readFileSync(url);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  }
  const ask = new XMLHttpRequest(); ask.open('GET', url, false); ask.responseType = 'arraybuffer'; ask.send();
  if (ask.status !== 200) throw new Error(`A maker of the ground did not come: ${ask.status}`);
  return ask.response as ArrayBuffer;
}
export function startMaker<T extends Maker>(url: URL): T {
  if (typeof document !== 'undefined') throw new Error('The old makers of the ground work in a worker, not on the page');
  return new WebAssembly.Instance(new WebAssembly.Module(bytes(url)), {}).exports as unknown as T;
}
/** Doubles for the next question, and what was answered to the last. */
export const giveMaker = (c: Maker, x: ArrayLike<number>): void => { const at = c.room(x.length); new Float64Array(c.memory.buffer, at, x.length).set(x); };
export const madeBy = (c: Maker): Float32Array<ArrayBuffer> => new Float32Array(c.memory.buffer.slice(c.at(), c.at() + 4 * c.size()));
