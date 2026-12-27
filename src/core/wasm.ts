/**
 * The one way a maker in Rust comes into the engine: its file is sent for when it is first needed, held once, started again when it breaks, and named by a version.
 *
 * For a new maker, `Example` in src/place/example.wasm:
 *   const core = wasmCore<Example>('example', () => new URL('./example.wasm', import.meta.url), '0123456789ab');
 * - The version is the first twelve signs of the file's sha256; tests/unit/core/wasm-paths.test.ts fails when they part. What is kept between visits (`keep` of a job) goes by it.
 * - The address stands in the file that asks, in this form, or the build does not find the .wasm.
 * - Its Rust lies beside it, with Cargo.toml and Cargo.lock. Build: RUSTFLAGS="--remap-path-prefix $HOME=/build" cargo build --release --target wasm32-unknown-unknown,
 *   and no env!("CARGO_MANIFEST_DIR") in what is built: the flag does not reach that.
 * - It takes no imports, or plain functions of numbers given as `imports`, and is asked in a job, in a worker. The page itself asks only what is small, and after `here` has said yes.
 */
export interface Exports { memory: WebAssembly.Memory }
export interface WasmCore<E extends Exports> {
  readonly version: string;
  /** Whether it can be asked now. In a worker always; on the page the first question sends for the file, and `onHere` is called when it has come. */
  here(onHere?: () => void): boolean;
  /** Until it can be asked. */
  soon(): Promise<void>;
  /** Asks it. What `f` gives back must be a copy: its memory is the next question's. */
  ask<T>(f: (c: E) => T): T;
  /** One of its own, for work whose memory must last over many questions; it goes when nobody holds it. */
  own(): E;
  /** Lets go of its memory: the next question starts a new one. For makers that hold a whole world at a time. */
  drop(): void;
}
/** A page may not stand still for a file, a worker may. */
const waits = () => typeof document !== 'undefined';

/** A file that a maker needs: sent for when it is first needed, held once. */
export interface HeldFile { /** Throws on the page until it is here. */ bytes(): ArrayBuffer; here(onHere?: () => void): boolean; soon(): Promise<void> }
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
    coming ??= fetch(url()).then(r => { if (!r.ok) throw lost(r.status); return r.arrayBuffer(); }).then(b => { code = b; }, e => { coming = undefined; throw e; });
    coming.then(onHere, (e: unknown) => console.error(e));
    return false;
  };
  return { bytes, here, soon: async () => { if (!here()) await coming; } };
}
export function wasmCore<E extends Exports>(name: string, url: () => URL, version: string, imports: WebAssembly.Imports = {}): WasmCore<E> {
  let core: E | undefined;
  const { bytes, here, soon } = heldFile(name, url), own = () => new WebAssembly.Instance(new WebAssembly.Module(bytes()), imports).exports as unknown as E;
  return { version, here, soon, own, drop: () => { core = undefined; },
    ask: f => {
      // If it breaks on a question its memory is not to be trusted: the next one starts a new one.
      const c = core ?? own(); core = undefined;
      const made = f(c); core = c;
      return made;
    } };
}
