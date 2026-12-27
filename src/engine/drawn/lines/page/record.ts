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

export async function recordGif(
  src: GifSource,
  rec: GifRecording,
  encode: GifEncoder,
  onProgress: (done: number, total: number) => void = () => undefined,
  done: () => void | Promise<void> = () => undefined,
): Promise<Uint8Array> {
  if (recording) throw new Error('a GIF is already being recorded');
  if (!(rec.frames >= 1)) throw new Error('a GIF needs at least one frame');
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
      const rgba = await src.frame(t);
      if (rgba.length !== src.width * src.height * 4)
        throw new Error('a frame is not width × height RGBA pixels');
      frames.push(quantiseFrame(rgba, spec));
      onProgress(frames.length, rec.frames);
      await new Promise((ok) => setTimeout(ok, 0));
    }
    return await encode(frames, spec);
  } finally {
    recording = false;
    await done();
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
