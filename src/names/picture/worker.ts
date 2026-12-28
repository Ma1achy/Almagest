import { attempt, attemptAsync, failed, succeeded, unhandled, type Result } from '../../core/result';
import type { PlaceRecord } from '../place';
import { dress, markFile, type Dress, MOST_PIXELS, readFile, type Answer, type Picture } from './index';

export type Ask = { id: number } & ({ do: 'mark'; picture: Picture; record: PlaceRecord | null } | { do: 'dress'; file: ArrayBuffer; how: Dress } | { do: 'read'; file: ArrayBuffer; effort?: 0 | 1 });
export type Reply = { id: number } & ({ progress: number } | { file: ArrayBuffer | null } | { answer: Answer | null } | { error: string });
type Scope = { WorkerGlobalScope?: unknown; postMessage(m: Reply, t: Transferable[]): void; onmessage: ((e: MessageEvent<Ask>) => void) | null };

type DecodeFault = { kind: 'bitmap' | 'pixels'; cause: unknown } | { kind: 'canvas' | 'oversize' };
async function decode(file: Uint8Array): Promise<Result<Picture, DecodeFault>> {
  const image = await attemptAsync(() => createImageBitmap(new Blob([file as BlobPart]), {
    premultiplyAlpha: 'none', colorSpaceConversion: 'none',
  }), cause => ({ kind: 'bitmap', cause } as const));
  if (!image.ok) return image;
  const b = image.value;
  try {
    if (b.width * b.height > MOST_PIXELS) return failed({ kind: 'oversize' });
    const pixels = attempt(() => {
      const c = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true });
      if (!c) return null;
      c.drawImage(b, 0, 0);
      return c.getImageData(0, 0, b.width, b.height);
    }, cause => ({ kind: 'pixels', cause } as const));
    if (!pixels.ok) return pixels;
    if (!pixels.value) return failed({ kind: 'canvas' });
    const { width, height, data } = pixels.value;
    return succeeded({ width, height, data });
  } finally { b.close(); }
}

export async function answer(q: Ask, post: (m: Reply, t?: Transferable[]) => void): Promise<void> {
  const id = q.id;
  if (q.do === 'read') {
    let error: string | undefined;
    const answer = await readFile(new Uint8Array(q.file), async file => {
      const result = await decode(file);
      if (result.ok) return result.value;
      const kind = result.error.kind;
      switch (kind) {
        case 'oversize': error = 'The picture is too large'; break;
        case 'bitmap': error = 'The picture could not be opened'; break;
        case 'canvas': case 'pixels': error = 'The browser could not read the picture'; break;
        default: return unhandled(kind);
      }
      return null;
    }, { effort: q.effort ?? 0, progress: progress => post({ id, progress }) });
    post(error ? { id, error } : { id, answer });
    return;
  }
  const result = q.do === 'mark' ? await markFile(q.picture, q.record) : await dress(new Uint8Array(q.file), q.how);
  if (!result.ok) return post({ id, error: result.error.message });
  const file = result.value && result.value.slice().buffer;
  post({ id, file }, file ? [file] : []);
}
function isScope(scope: unknown): scope is Scope {
  return typeof scope === 'object' && scope !== null
    && 'WorkerGlobalScope' in scope && !!scope.WorkerGlobalScope
    && 'postMessage' in scope && typeof scope.postMessage === 'function';
}
const scope: unknown = globalThis;
if (isScope(scope)) {
  const here = scope;
  here.onmessage = e => {
    answer(e.data, (m, t = []) => here.postMessage(m, t)).catch((x: unknown) => {
      here.postMessage({ id: e.data?.id ?? 0, error: x instanceof Error ? x.message : 'It did not work' }, []);
    });
  };
}
