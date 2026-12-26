/** Picture codes off the main thread. One question at a time; pixels and files are handed over, not copied. */
import type { PlaceRecord } from '../place';
import { dress, markFile, type Dress, MOST_PIXELS, readFile, type Answer, type Picture } from './index';

export type Ask = { id: number } & ({ do: 'mark'; picture: Picture; record: PlaceRecord | null } | { do: 'dress'; file: ArrayBuffer; how: Dress } | { do: 'read'; file: ArrayBuffer; effort?: 0 | 1 });
export type Reply = { id: number } & ({ progress: number } | { file: ArrayBuffer | null } | { answer: Answer | null } | { error: string });
type Scope = { WorkerGlobalScope?: unknown; postMessage(m: Reply, t: Transferable[]): void; onmessage: ((e: MessageEvent<Ask>) => void) | null };

/** Kinds other than plain PNG: the browser's decoder, asked to leave colours unmultiplied. */
async function decode(file: Uint8Array): Promise<Picture | null> {
  try {
    const b = await createImageBitmap(new Blob([file as BlobPart]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    if (b.width * b.height > MOST_PIXELS) { b.close(); return null; }
    const c = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true }); if (!c) return null;
    c.drawImage(b, 0, 0); const d = c.getImageData(0, 0, b.width, b.height); b.close();
    return { width: d.width, height: d.height, data: d.data };
  } catch { return null; }
}
export async function answer(q: Ask, post: (m: Reply, t?: Transferable[]) => void): Promise<void> {
  try {
    if (q.do === 'mark') { const f = (await markFile(q.picture, q.record)).slice().buffer as ArrayBuffer; post({ id: q.id, file: f }, [f]); }
    else if (q.do === 'dress') { const f = await dress(new Uint8Array(q.file), q.how), b = f && f.slice().buffer as ArrayBuffer; post({ id: q.id, file: b }, b ? [b] : []); }
    else post({ id: q.id, answer: await readFile(new Uint8Array(q.file), decode, { effort: q.effort ?? 0, progress: progress => post({ id: q.id, progress }) }) });
  } catch (x) { post({ id: q.id, error: x instanceof Error ? x.message : 'It did not work' }); }
}
const here = globalThis as unknown as Scope;
if (here.WorkerGlobalScope) here.onmessage = e => {
  answer(e.data, (m, t = []) => here.postMessage(m, t)).catch((x: unknown) => here.postMessage({ id: e.data?.id ?? 0, error: x instanceof Error ? x.message : 'It did not work' }, []));
};
