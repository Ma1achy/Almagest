import { noteFault } from '../../../../../core/workers/spawn';
import { nextTurn } from '../../../../../core/workers/turn';
import { attemptAsync, broken, failed, type Result } from '../../../../../core/result';
import {
  checkSpec,
  frameTime,
  gifDelayCs,
  quantiseFrame,
  type GifMode,
  type GifSpec,
  type Rgb,
} from './gif';

export interface GifSource {
  width: number;
  height: number;
  frame(t: number): Promise<Uint8ClampedArray>;
}

export interface GifRecording {
  frames: number;
  end: number;
  speed: number;
  paper: Rgb;
  ink: Rgb;
  mode: GifMode;
}

export type GifEncoder = (
  frames: readonly Uint8Array[],
  spec: GifSpec,
) => Promise<Uint8Array> | Uint8Array;

export function frameTimes(n: number, end: number): number[] {
  return Array.from({ length: n }, (_, k) => frameTime(k, n, end));
}

let recording = false;

export type GifFault = { kind: 'busy' | 'frames'; message: string }
  | { kind: 'frame' | 'encoding' | 'finish'; message: string; cause: unknown };
export async function recordGif(
  src: GifSource,
  rec: GifRecording,
  encode: GifEncoder,
  onProgress: (done: number, total: number) => void = () => undefined,
  done: () => void | Promise<void> = () => undefined,
): Promise<Result<Uint8Array, GifFault>> {
  if (recording) return failed({ kind: 'busy', message: 'A GIF is already being recorded' });
  if (!Number.isSafeInteger(rec.frames) || rec.frames < 1) return failed({ kind: 'frames', message: 'A GIF needs at least one frame' });
  const spec: GifSpec = {
    width: src.width,
    height: src.height,
    paper: rec.paper,
    ink: rec.ink,
    mode: rec.mode,
    delayCs: gifDelayCs(rec.speed, rec.end, rec.frames),
  };
  checkSpec(spec);
  recording = true;
  try {
    const frames: Uint8Array[] = [];
    for (const t of frameTimes(rec.frames, rec.end)) {
      const frame = await attemptAsync(() => src.frame(t),
        cause => ({ kind: 'frame', message: 'Could not draw frame ' + (frames.length + 1), cause } as const));
      if (!frame.ok) return frame;
      const rgba = frame.value;
      if (rgba.length !== src.width * src.height * 4)
        broken('a frame is not width × height RGBA pixels');
      frames.push(quantiseFrame(rgba, spec));
      onProgress(frames.length, rec.frames);
      await nextTurn();
    }
    return await attemptAsync(async () => encode(frames, spec),
      cause => ({ kind: 'encoding', message: 'Could not encode the GIF', cause } as const));
  } finally {
    const finished = await attemptAsync(async () => done(),
      cause => ({ kind: 'finish', message: 'Could not restore the drawing', cause } as const));
    recording = false;
    if (!finished.ok) noteFault(finished.error.message, String(finished.error.cause));
  }
}

export function encodeInWorker(frames: readonly Uint8Array[], spec: GifSpec): Promise<Uint8Array> {
  checkSpec(spec);
  const worker = new Worker(new URL('./gif.worker.ts', import.meta.url), { type: 'module' });
  return new Promise<Uint8Array>((ok, fail) => {
    worker.onmessage = (e: MessageEvent<{ bytes?: Uint8Array; error?: string }>) => {
      if (e.data.bytes) ok(e.data.bytes);
      else fail(new Error(e.data.error ?? 'the GIF worker failed'));
    };
    worker.onerror = (e) => {
      fail(new Error(e.message));
    };
    worker.onmessageerror = () => {
      fail(new Error('the GIF worker sent a message that could not be read'));
    };
    try {
      const buffers = frames.map((f) => f.buffer as ArrayBuffer);
      worker.postMessage({ frames: buffers, spec }, { transfer: buffers });
    } catch (e) {
      fail(e instanceof Error ? e : new Error(String(e)));
    }
  }).finally(() => {
    worker.terminate();
  });
}

export function gifFileName(seed: number): string {
  return `almagest-drawn-${String(seed)}.gif`;
}
