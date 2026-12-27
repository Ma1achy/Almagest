import { encodeIndexed, type GifSpec } from './gif';

interface Job {
  frames: ArrayBuffer[];
  spec: GifSpec;
}

self.onmessage = (e: MessageEvent<Job>) => {
  try {
    const bytes = encodeIndexed(
      e.data.frames.map((f) => new Uint8Array(f)),
      e.data.spec,
    );
    self.postMessage({ bytes }, { transfer: [bytes.buffer] });
  } catch (err) {
    self.postMessage({ error: err instanceof Error ? err.message : String(err) });
  }
};
