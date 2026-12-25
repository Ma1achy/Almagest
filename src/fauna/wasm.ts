/** The bytes of a core in Rust. Jobs run at once and may not wait: a worker may ask for a file and stand still until it is there. Outside a browser it is read from the disk. */
export function coreBytes(url: URL): ArrayBuffer {
  if (typeof XMLHttpRequest === 'undefined') {
    const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): { readFileSync(u: URL): Uint8Array } } }).process.getBuiltinModule('fs'), b = fs.readFileSync(url);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  }
  const ask = new XMLHttpRequest(); ask.open('GET', url, false); ask.responseType = 'arraybuffer'; ask.send();
  if (ask.status !== 200) throw new Error(`A core did not come: ${ask.status}`);
  return ask.response as ArrayBuffer;
}
