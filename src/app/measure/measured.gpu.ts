import type { Picture } from './capture/picture-data.dev';
import type { Move, Scene } from './moves.dev';

export type Drawn = 'drawn' | 'nothing to draw' | 'busy';
export interface Switch { name: string; what: string }
export interface Subject {
  readonly name: string;
  readonly device: GPUDevice;
  readonly canvas: HTMLCanvasElement;

  load(scene: Scene): Promise<string | null>;
  size(width: number, height: number): void;

  drawnSize(): { width: number; height: number };

  loading(): string[];

  pose(move: Move, index: number, frames: number): void;

  draw(): Drawn;

  picture(): Promise<Picture>;

  reference(): Promise<Picture>;

  settle(maxMs: number): Promise<number | null>;
  switches(): Switch[];

  turn(name: string, on: boolean): void;

  settings(patch: Record<string, unknown>): void;

  counters(): Promise<Record<string, number>>;
  memory(): { liveBytes: number; peakBytes: number } | null;
  boot(): { firstMs: number | null; settledMs: number | null };

  replay?(): Promise<void>;
  heat?(): Promise<{ width: number; height: number; unit: string; values: Uint32Array; rows?: ReturnType<typeof import('../../engine/render/volume/march-work.dev').marchWork>['rows']; time?: import('../../engine/render/views/picture.dev').DebugPicture | null } | null>;
  close(): void;
}
