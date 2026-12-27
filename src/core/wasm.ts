import { noteFault } from './spawn';

export interface Exports { memory: WebAssembly.Memory }
export interface WasmCore<E extends Exports> {
  readonly version: string;
  here(onHere?: () => void): boolean;
  soon(): Promise<void>;
  ask<T>(f: (c: E) => T): T;
  own(): E;
  drop(): void;
}
const waits = () => typeof document !== 'undefined';

export interface HeldFile {   bytes(): ArrayBuffer; here(onHere?: () => void): boolean; soon(): Promise<void> }
export function heldFile(name: string, url: () => URL): HeldFile {
  let code: ArrayBuffer | undefined, coming: Promise<void> | undefined;
  const lost = (why: number) => new Error(`The maker "${name}" did not come: ${why}`);
  const bytes = (): ArrayBuffer => {
    if (code) return code;
    if (waits()) throw new Error(`The maker "${name}" is not here yet`);
    if (typeof XMLHttpRequest === 'undefined') {
      const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): { readFileSync(u: URL): Uint8Array } } }).process.getBuiltinModule('fs'), b = fs.readFileSync(url());
      return code = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    }
    const ask = new XMLHttpRequest(); ask.open('GET', url(), false); ask.responseType = 'arraybuffer'; ask.send();
    if (ask.status !== 200) throw lost(ask.status);
    return code = ask.response as ArrayBuffer;
  };
  const here = (onHere: () => void = () => {}): boolean => {
    if (code || !waits()) return true;
    coming ??= fetch(url()).then(r => {
      if (!r.ok) throw lost(r.status);
      return r.arrayBuffer();
    }).then(b => { code = b; }).finally(() => { coming = undefined; });
    coming.then(onHere, (e: unknown) => noteFault('Could not load the maker "' + name + '"', String(e)));
    return false;
  };
  return { bytes, here, soon: async () => { if (!here()) await coming; } };
}
export function wasmCore<E extends Exports>(name: string, url: () => URL, version: string, imports: WebAssembly.Imports = {}): WasmCore<E> {
  let core: E | undefined;
  const { bytes, here, soon } = heldFile(name, url), own = () => new WebAssembly.Instance(new WebAssembly.Module(bytes()), imports).exports as unknown as E;
  return { version, here, soon, own, drop: () => { core = undefined; },
    ask: f => {
      const c = core ?? own(); core = undefined;
      const made = f(c); core = c;
      return made;
    } };
}
