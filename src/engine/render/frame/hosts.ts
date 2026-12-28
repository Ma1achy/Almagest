import { succeeded, type Result } from '../../../core/result';
import { profileMs } from '../../../core/tape/profile';
import type { CameraState } from '../camera/flight/state';
import type { FlightFrames } from '../../../core/physics/frames/flight';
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

type HostFault = { kind: 'canvas' | 'setup'; message: string; cause?: unknown };
export interface Guest<F> {
  name: HostName;
  load(): Promise<Result<Host<F>, HostFault>>;
}

export class Hosts<F> {
  private readonly active: { host: Host<F>; ready: boolean }[] = [];
  readonly readings: { name: HostName; prepareMs: number; drawMs: number; bytes: number; chipMs: number | null }[] = [];
  private generation = 0;

  add(host: Host<F>) {
    this.active.push({ host, ready: false });
    this.readings.push({ name: host.name, prepareMs: 0, drawMs: 0, bytes: 0, chipMs: null });
  }

  async open(guests: readonly Guest<F>[], enabled: ReadonlySet<HostName>): Promise<Result<void, HostFault>> {
    this.destroy();
    const generation = this.generation;
    let opened = false;
    try {
      for (const guest of guests) {
        if (!enabled.has(guest.name)) continue;
        const loaded = await guest.load();
        if (!loaded.ok) return loaded;
        if (generation !== this.generation) { loaded.value.destroy(); return succeeded(undefined); }
        this.add(loaded.value);
      }
      opened = true;
      return succeeded(undefined);
    } finally {
      if (!opened && generation === this.generation) this.destroy();
    }
  }

  prepare(frame: F) {
    for (let i = 0; i < this.active.length; i++) {
      const part = this.active[i]!, start = profileMs();
      part.ready = part.host.prepare(frame);
      this.readings[i]!.prepareMs = profileMs() - start;
    }
  }

  draw(frame: F) {
    let drawn = false;
    for (let i = 0; i < this.active.length; i++) {
      const { host, ready } = this.active[i]!, reading = this.readings[i]!, start = profileMs();
      if (ready && host.draw(frame)) drawn = true;
      reading.drawMs = ready ? profileMs() - start : 0;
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
