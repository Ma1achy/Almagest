import type { CameraState, FlightFrames } from '../../core/camera/state';
import type { FlatScene } from '../debug-picture/scene';

export type HostName = 'flat' | 'volume' | 'body' | 'surface' | 'point' | 'lens' | 'telescope' | 'film' | 'photograph';
export interface FlatFrame {
  camera: CameraState;
  frames: FlightFrames;
  scene: FlatScene;
  force: boolean;
}

type Need<F> = F extends unknown ? keyof F : never;

export interface Host<F> {
  readonly name: HostName;
  readonly needs: readonly Need<F>[];
  prepare(frame: F): boolean;
  draw(frame: F): boolean;
  destroy(): void;
  readonly bytes: number;
  readonly chipMs: number | null;
}

export interface Guest<F> {
  name: HostName;
  load(): Promise<Host<F>>;
}

export class Hosts<F> {
  private readonly active: { host: Host<F>; ready: boolean }[] = [];
  readonly readings: { name: HostName; prepareMs: number; drawMs: number; bytes: number; chipMs: number | null }[] = [];
  private generation = 0;

  add(host: Host<F>) {
    this.active.push({ host, ready: false });
    this.readings.push({ name: host.name, prepareMs: 0, drawMs: 0, bytes: 0, chipMs: null });
  }

  async open(guests: readonly Guest<F>[], enabled: ReadonlySet<HostName>) {
    this.destroy();
    const generation = this.generation;
    try {
      for (const guest of guests) {
        if (!enabled.has(guest.name)) continue;
        const host = await guest.load();
        if (generation !== this.generation) { host.destroy(); return; }
        this.add(host);
      }
    } catch (error) {
      if (generation === this.generation) this.destroy();
      throw error;
    }
  }

  prepare(frame: F) {
    for (let i = 0; i < this.active.length; i++) {
      const part = this.active[i]!, start = performance.now();
      part.ready = part.host.prepare(frame);
      this.readings[i]!.prepareMs = performance.now() - start;
    }
  }

  draw(frame: F) {
    let drawn = false;
    for (let i = 0; i < this.active.length; i++) {
      const { host, ready } = this.active[i]!, reading = this.readings[i]!, start = performance.now();
      if (ready && host.draw(frame)) drawn = true;
      reading.drawMs = ready ? performance.now() - start : 0;
      reading.bytes = host.bytes;
      reading.chipMs = host.chipMs;
    }
    return drawn;
  }

  destroy() {
    this.generation++;
    while (this.active.length) this.active.pop()!.host.destroy();
    this.readings.length = 0;
  }
}
