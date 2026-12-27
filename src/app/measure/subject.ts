// What is measured. The runner knows nothing else of the engine, so it can be tried on a small stand-in (toy.ts), and an older
// checkout can be measured by today's instrument.
import type { Picture } from './picture-data';
import { readOffscreen } from './offscreen';
const paced = () => (globalThis as { paced?: { on: boolean; pixels(c: HTMLCanvasElement): Promise<Uint8ClampedArray>; idle(): Promise<void> } }).paced;
/** The canvas as 8-bit RGBA. Under the guard the frame is drawn later, and read from the guard's own texture. */
export async function pixels(canvas: HTMLCanvasElement, widthPx = canvas.width): Promise<Picture> {
  const { width, height } = canvas, g = paced(); if (g?.on) { await g.idle(); return { width, height, data: await g.pixels(canvas) }; }
  const own = readOffscreen(canvas); if (own) return own;
  const heightPx = Math.max(1, Math.round(height * widthPx / width));
  const flat = new OffscreenCanvas(widthPx, heightPx).getContext('2d', { willReadFrequently: true })!; flat.fillRect(0, 0, widthPx, heightPx); flat.drawImage(canvas, 0, 0, widthPx, heightPx);
  return { width: widthPx, height: heightPx, data: flat.getImageData(0, 0, widthPx, heightPx).data };
}
