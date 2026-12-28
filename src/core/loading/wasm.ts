import { heldFile, unreadable, type FileFault, type Loading } from './held-file';
import { attempt, broken, failed, succeeded, unhandled, type Result } from '../result';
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

export function wasmCore<E extends Exports>(name: string, url: () => URL, version: string, imports: WebAssembly.Imports = {}): WasmCore<E> {
  let core: E | undefined;
  const file = heldFile(name, url);
  const create = (): Result<E, FileFault> => {
    const bytes = file.bytes();
    if (!bytes.ok) return bytes;
    const instance = attempt(() => new WebAssembly.Instance(new WebAssembly.Module(bytes.value), imports), unreadable(name, 'program'));
    if (!instance.ok) return instance;
    const api = instance.value.exports;
    if (!(api.memory instanceof WebAssembly.Memory)) return failed(unreadable(name, 'program')('missing memory export'));
    return succeeded(api as WebAssembly.Exports & E);
  };
  const own = () => {
    const made = create();
    return made.ok ? made.value : broken(made.error.message);
  };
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
  return { version, own, drop: () => { core = undefined; },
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
