import type { PointPass } from '../debug-picture/points.gpu';
import type { SurfacePass } from '../matter/surface/picture.gpu';
import { succeeded, type Result } from '../../../core/result';
import { profileMs } from '../../../core/tape/profile';
import type { CameraState } from '../camera/flight/state';
import type { FlightFrames } from '../../../core/physics/frames/flight';
import type { BareEnds } from '../debug-picture/draws';
import type { PicturePass } from '../debug-picture/passes.gpu';
import type { FrameReading } from '../level/world';
import type { FlatScene } from '../debug-picture/scene';

export type HostName = 'flat' | 'volume' | 'body' | 'surface' | 'point' | 'lens' | 'telescope' | 'film' | 'photograph';
export interface FlatFrame extends Partial<PicturePass> {
  readonly points?: PointPass;
  readonly surface?: SurfacePass;
  camera: CameraState;
  frames: FlightFrames;
  scene: FlatScene;
  force: boolean;
  readonly reading?: FrameReading & BareEnds;
}

type Need<F> = F extends unknown ? keyof F : never;

export interface Host<F> {
  readonly name: HostName;
  readonly needs: readonly Need<F>[];
  prepare(frame: F): boolean;
  draw(frame: F): boolean;
  destroy(): void;
  readonly reusable?: boolean;
  readonly waiting?: boolean;
  readonly drawnRows?: number;
  readonly bytes: number;
  readonly chipMs: number | null;
}

export type HostFault = { kind: 'canvas' | 'setup'; message: string; cause?: unknown };
export interface Guest<F> {
  name: HostName;
  attached?(): void;
  load(): Promise<Result<Host<F>, HostFault>>;
}

export class Hosts<F> {
  private readonly active: { host: Host<F>; ready: boolean }[] = [];
  readonly readings: { name: HostName; drawn: boolean; prepareMs: number; drawMs: number; bytes: number; chipMs: number | null }[] = [];
  private generation = 0;

  add(host: Host<F>) {
    this.active.push({ host, ready: false });
    this.readings.push({ name: host.name, drawn: false, prepareMs: 0, drawMs: 0, bytes: 0, chipMs: null });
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
        guest.attached?.();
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

  get reusable() { return this.active.every(part => part.host.reusable); }
  get waiting() { return this.active.some(part => part.host.waiting); }
  get ready() { return this.active.some(part => part.ready); }

  needs(field: Need<F>) { return this.active.some(part => part.host.needs.includes(field)); }

  draw(frame: F, upTo = Infinity, told?: (host: Host<F>) => void) {
    let drawn = false;
    for (let i = 0; i < this.active.length; i++) {
      const { host, ready } = this.active[i]!, reading = this.readings[i]!, start = profileMs();
      if (upTo <= 0) break;
      reading.drawn = ready && host.draw(frame);
      if (reading.drawn) {
        drawn = true;
        upTo--;
        told?.(host);
      }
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
