/** A builder of bodies: Rust (core/) as wasm, one file for each group of animals, run in the worker that runs the jobs. */
export interface Builder { memory: WebAssembly.Memory; at(i: number): number; size(i: number): number }

/** Jobs run at once and may not wait: a worker may ask for a file and stand still until it is there. Outside a browser it is read from the disk. */
function bytes(url: URL): ArrayBuffer {
  if (typeof XMLHttpRequest === 'undefined') {
    const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): { readFileSync(u: URL): Uint8Array } } }).process.getBuiltinModule('fs'), b = fs.readFileSync(url);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  }
  const ask = new XMLHttpRequest(); ask.open('GET', url, false); ask.responseType = 'arraybuffer'; ask.send();
  if (ask.status !== 200) throw new Error(`The body builder did not come: ${ask.status}`);
  return ask.response as ArrayBuffer;
}
/** Asks the builder in a file, which is loaded with the first question. If it breaks on a record its memory is not to be trusted: the next question starts a new one. */
export function builder<C extends Builder>(file: () => URL) {
  let core: C | undefined, code: WebAssembly.Module | undefined;
  return <T>(f: (c: C, list: (i: number) => Uint32Array) => T): T => {
    const c = core ?? new WebAssembly.Instance(code ??= new WebAssembly.Module(bytes(file())), {}).exports as unknown as C; core = undefined;
    const made = f(c, i => new Uint32Array(c.memory.buffer, c.at(i), c.size(i)).slice());
    core = c; return made;
  };
}
