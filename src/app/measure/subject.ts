// What is measured. The runner knows nothing else of the engine, so it can be tried on a small stand-in (toy.ts), and an older
// checkout can be measured by today's instrument.
import type { Picture } from './picture';
import { readOffscreen } from './offscreen';
import type { Move, Scene } from './scenes';

export type Drawn = 'drawn' | 'nothing to draw' | 'busy';
export interface Switch { name: string; what: string }
export interface Subject {
  readonly name: string;
  readonly device: GPUDevice;
  readonly canvas: HTMLCanvasElement;
  /** Loads a scene and its cameras. Gives why it cannot be drawn, or null. Must leave nothing of the scene before. */
  load(scene: Scene): Promise<string | null>;
  size(width: number, height: number): void;
  /** Resolution really drawn by the engine (accounting for internal render scale). */
  drawnSize(): { width: number; height: number };
  /** Plain-English names of engine parts still loading or refining; empty when settled. */
  loading(): string[];
  /** Puts the camera, and the edit if there is one, where frame `index` of the move wants it. Same index, same picture. */
  pose(move: Move, index: number, frames: number): void;
  /** Encodes and submits one frame, at once. */
  draw(): Drawn;
  /** The frame just drawn. Asked for in the same task as `draw`. */
  picture(): Promise<Picture>;
  /** The pose as it is now, drawn until nothing changes, as well as the engine can. */
  reference(): Promise<Picture>;
  /** Draws until the picture has settled; ms, or null if it did not in time. */
  settle(maxMs: number): Promise<number | null>;
  switches(): Switch[];
  /** Turns one module or term off, or back on. */
  turn(name: string, on: boolean): void;
  /** Settings of an arm; an empty table brings back the defaults. */
  settings(patch: Record<string, unknown>): void;
  /** Rays, reads and the like of one frame, counted in a frame of its own: counting costs time. */
  counters(): Promise<Record<string, number>>;
  memory(): { liveBytes: number; peakBytes: number } | null;
  boot(): { firstMs: number | null; settledMs: number | null };
  /** Cost per pixel as an engine count (march steps, reads), if this build can say it. */
  replay?(): Promise<void>;
  heat?(): Promise<{ width: number; height: number; unit: string; values: Uint32Array; rows?: ReturnType<typeof import('../../engine/volume/march-view').marchWork>['rows']; time?: import('../../engine/debug-picture').DebugPicture | null } | null>;
  close(): void;
}
const paced = () => (globalThis as { paced?: { on: boolean; pixels(c: HTMLCanvasElement): Promise<Uint8ClampedArray>; idle(): Promise<void> } }).paced;
/** The canvas as 8-bit RGBA. Under the guard the frame is drawn later, and read from the guard's own texture. */
export async function pixels(canvas: HTMLCanvasElement, widthPx = canvas.width): Promise<Picture> {
  const { width, height } = canvas, g = paced(); if (g?.on) { await g.idle(); return { width, height, data: await g.pixels(canvas) }; }
  const own = readOffscreen(canvas); if (own) return own;
  const heightPx = Math.max(1, Math.round(height * widthPx / width));
  const flat = new OffscreenCanvas(widthPx, heightPx).getContext('2d', { willReadFrequently: true })!; flat.fillRect(0, 0, widthPx, heightPx); flat.drawImage(canvas, 0, 0, widthPx, heightPx);
  return { width: widthPx, height: heightPx, data: flat.getImageData(0, 0, widthPx, heightPx).data };
}
