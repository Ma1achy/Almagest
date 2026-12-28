import { attempt, attemptAsync, broken, failed, succeeded, type Result } from '../result';
import { heard, noteFault } from '../workers/spawn';

export type FileFault =
  | { kind: 'pending'; name: string; message: string }
  | { kind: 'http'; name: string; status: number; message: string }
  | { kind: 'read' | 'program'; name: string; cause: unknown; message: string };
type Bytes = Result<ArrayBuffer, FileFault>;
export type Loading = Promise<Result<void, FileFault>>;
export interface HeldFile {
  bytes(): Bytes;
  loaded(): ArrayBuffer;
  here(onHere?: () => void): boolean;
  soon(): Loading;
}
export const unreadable = (name: string, kind: 'read' | 'program' = 'read') => (cause: unknown): FileFault =>
  ({ kind, cause, name, message: `Could not read ${name}: ${String(cause)}` });
const refused = (name: string, status: number): Result<never, FileFault> => failed({ kind: 'http', name, status, message: `Could not load ${name} (HTTP ${status})` });

export async function fetchBytes(name: string, url: URL): Promise<Bytes> {
  const response = await attemptAsync(() => fetch(url), unreadable(name));
  if (!response.ok) return response;
  const r = response.value;
  return r.ok ? attemptAsync(() => r.arrayBuffer(), unreadable(name)) : refused(name, r.status);
}

function readNow(name: string, url: () => URL): Result<ArrayBuffer, FileFault> {
  if (typeof document !== 'undefined') return failed({ kind: 'pending', name, message: `The maker "${name}" is not here yet` });
  if (typeof XMLHttpRequest === 'undefined') return attempt(() => {
    const fs = globalThis.process.getBuiltinModule('fs');
    const b = fs.readFileSync(url());
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  }, unreadable(name));
  const sent = attempt(() => {
    const request = new XMLHttpRequest();
    request.open('GET', url(), false);
    request.responseType = 'arraybuffer';
    request.send();
    return request;
  }, unreadable(name));
  if (!sent.ok) return sent;
  const { status, response } = sent.value;
  if (status !== 200) return refused(name, status);
  return response instanceof ArrayBuffer ? succeeded(response) : failed(unreadable(name)('missing response body'));
}

export function heldFile(name: string, url: () => URL): HeldFile {
  let code: ArrayBuffer | undefined, coming: Loading | undefined;
  const keep = (result: Bytes) => {
    if (result.ok) code = result.value;
    return result;
  };
  const bytes = () => code ? succeeded(code) : keep(readNow(name, url));
  const loaded = () => {
    const read = bytes();
    return read.ok ? read.value : broken(read.error.message);
  };
  const load = async () => {
    const file = typeof document === 'undefined' ? bytes() : keep(await fetchBytes(name, url()));
    return file.ok ? succeeded(undefined) : file;
  };
  const soon = (): Loading => code ? Promise.resolve(succeeded(undefined)) : coming ??= load().finally(() => { coming = undefined; });
  const here = (onHere?: () => void) => {
    if (code) return true;
    if (typeof document === 'undefined') {
      const file = bytes();
      if (!file.ok) noteFault(`Could not load the maker "${name}"`, file.error.message);
      return file.ok;
    }
    heard(soon().then(result => {
      if (result.ok) onHere?.();
      else noteFault(`Could not load the maker "${name}"`, result.error.message);
    }), `Could not load the maker "${name}"`);
    return false;
  };
  return { bytes, loaded, here, soon };
}
