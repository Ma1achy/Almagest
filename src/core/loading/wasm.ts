import { heldFile, unreadable, type FileFault, type Loading } from './held-file';
import { attempt, attemptAsync, broken, failed, succeeded, unhandled, type Result } from '../result';
import { noteFault } from '../workers/spawn';

type MakerFileFault =
  | { kind: 'truncated-maker-file'; name: string; bytes: number }
  | { kind: 'malformed-maker-file'; name: string; bytes: number }
  | { kind: 'duplicate-maker-file'; name: string };

export function makerFileResult(name: string, bytes: number, status: number): Result<void, MakerFileFault> {
  switch (status) {
    case 0: return succeeded(undefined);
    case -1: return failed({ kind: 'truncated-maker-file', name, bytes });
    case -2: return failed({ kind: 'malformed-maker-file', name, bytes });
    case -3: return failed({ kind: 'duplicate-maker-file', name });
    default: return broken(`Unknown file status ${status} from ${name}`);
  }
}

export function loadMakerFile(name: string, bytes: number, status: number): void {
  const loaded = makerFileResult(name, bytes, status);
  if (!loaded.ok) {
    const fault = loaded.error;
    switch (fault.kind) {
      case 'truncated-maker-file': return broken(`The bundled ${fault.name} ends early at ${fault.bytes} bytes`);
      case 'malformed-maker-file': return broken(`The bundled ${fault.name} has invalid data in its ${fault.bytes} bytes`);
      case 'duplicate-maker-file': return broken(`The loader supplied ${fault.name} twice`);
      default: return unhandled(fault);
    }
  }
}

export { heldFile } from './held-file';
export interface Exports { memory: WebAssembly.Memory }
export interface WasmCore<E extends Exports> {
  readonly version: string;
  here(onHere?: () => void): boolean;
  soon(): Loading;
  ask<T>(f: (c: E) => T): T;
  own(): E;
  drop(): void;
}
export interface TwinCore<E extends Exports> extends WasmCore<E> { twin(of: E): E }

export function compileWasm(name: string, bytes: BufferSource): Result<WebAssembly.Module, FileFault> {
  return attempt(() => new WebAssembly.Module(bytes), unreadable(name, 'program'));
}

export function instantiateWasmModule<E extends Exports>(
  name: string,
  module: WebAssembly.Module,
  imports: WebAssembly.Imports = {},
): Result<E, FileFault> {
  const instance = attempt(() => new WebAssembly.Instance(module, imports), unreadable(name, 'program'));
  if (!instance.ok) return instance;
  const api = instance.value.exports;
  if (!(api.memory instanceof WebAssembly.Memory)) return failed(unreadable(name, 'program')('missing memory export'));
  return succeeded(api as WebAssembly.Exports & E);
}

export function instantiateWasm<E extends Exports>(
  name: string,
  bytes: BufferSource,
  imports: WebAssembly.Imports = {},
): Result<E, FileFault> {
  const compiled = compileWasm(name, bytes);
  return compiled.ok ? instantiateWasmModule<E>(name, compiled.value, imports) : compiled;
}

export async function instantiateWasmAsync<E extends Exports>(
  name: string,
  bytes: BufferSource,
  imports: WebAssembly.Imports = {},
): Promise<Result<E, FileFault>> {
  const made = await attemptAsync(() => WebAssembly.instantiate(bytes, imports), unreadable(name, 'program'));
  if (!made.ok) return made;
  const api = made.value.instance.exports;
  if (!(api.memory instanceof WebAssembly.Memory)) return failed(unreadable(name, 'program')('missing memory export'));
  return succeeded(api as WebAssembly.Exports & E);
}

const PAGE_BYTES = 65536;
// source: the WebAssembly specification, the state of an instance is its memory, its tables and its globals; a maker of ours that is at rest has only its memory
export function sameState<E extends Exports>(fresh: E, of: E): E {
  const wantBytes = of.memory.buffer.byteLength - fresh.memory.buffer.byteLength;
  if (wantBytes > 0) fresh.memory.grow(Math.ceil(wantBytes / PAGE_BYTES));
  new Uint8Array(fresh.memory.buffer).set(new Uint8Array(of.memory.buffer));
  return fresh;
}

export function wasmCore<E extends Exports>(name: string, url: () => URL, version: string, imports: WebAssembly.Imports = {}): TwinCore<E> {
  let core: E | undefined;
  const file = heldFile(name, url);
  let module: WebAssembly.Module | undefined;
  const create = (): Result<E, FileFault> => {
    if (!module) {
      const bytes = file.bytes();
      if (!bytes.ok) return bytes;
      const compiled = compileWasm(name, bytes.value);
      if (!compiled.ok) return compiled;
      module = compiled.value;
    }
    return instantiateWasmModule<E>(name, module, imports);
  };
  const own = () => {
    const made = create();
    return made.ok ? made.value : broken(made.error.message);
  };
  const twin = (of: E) => sameState(own(), of);
  const prepare = () => {
    if (!core) {
      const made = create();
      if (!made.ok) return made;
      core = made.value;
    }
    return succeeded(undefined);
  };
  const ready = () => {
    const result = prepare();
    if (!result.ok) noteFault(`Could not start the maker "${name}"`, result.error.message);
    return result.ok;
  };
  return { version, own, twin, drop: () => { core = undefined; },
    here: onHere => !!core || (file.here(() => { if (ready()) onHere?.(); }) && ready()),
    soon: async () => {
      const loaded = await file.soon();
      return loaded.ok ? prepare() : loaded;
    },
    ask: f => {
      const c = core ?? own(); core = undefined;
      const made = f(c); core = c;
      return made;
    } };
}
