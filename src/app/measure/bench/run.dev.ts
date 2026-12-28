import type { Accounted } from '../frame/accounted.dev';
import type { BlockOptions, Raw } from '../frame/block.dev';
import type { Probe } from '../frame/contention.dev';
import type { FrameRecord } from '../frame/record.dev';
import type { FrameReport } from '../frame/report.dev';
import type { Subject } from '../measured.gpu';
import type { Move } from '../moves.dev';
import type { Picture } from '../capture/picture-data.dev';
import type { Quality } from '../schema.dev';

export interface Listener {
  options: { stamps?: boolean; split?: boolean; drop?: RegExp | null; now?: () => number };
  readonly inventory?: object;
  readonly owners: ReadonlyMap<string, number>;
  readonly live: number;
  readonly peak: number;
  begin(index: number): void;
  finish(): Promise<FrameRecord[]>;
  remove(): void;
}

interface Run<T extends Listener> {
  tap: T | null;
  quiet: boolean;
  readonly heard: FrameRecord[];
  probe(n?: number): Promise<Probe & { units: number }>;
  block(options: BlockOptions): Promise<Raw>;
  pictures(move: Move, options: {
    frames?: number; keep?: number[]; save(name: string, picture: Picture): Promise<string>;
  }): Promise<Quality>;
}

export interface Bench<T extends Listener, Book> {
  open(subject: 'engine' | 'toy', canvas: HTMLCanvasElement, width: number, height: number): Promise<Subject>;
  drawOffscreen(): void;
  resources(): Promise<Book>;
  tapDevices(options: { resources?: Book }, found: (tap: T, device: Subject['device']) => void): void;
  Tap: new (device: Subject['device'], options?: Listener['options']) => T;
  Runner: new (subject: Subject) => Run<T>;
  pageStepMs(): number;
  belongs(name: string): { module: string };
  account(frames: FrameRecord[], costs?: number[], cpuMs?: number[]): Accounted & { stampNs: number | null };
  framePair(tap: T, draw: () => Promise<void>): Promise<FrameReport>;
}
