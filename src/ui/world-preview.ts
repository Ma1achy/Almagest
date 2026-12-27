import { spawn } from '../core/spawn';
import type { Common } from '../universe/common';
import type { Digicam } from './digicam';
import { STARS, type Near, type NearRequest } from './worlds-near';

export interface NearPort {
  postMessage(request: NearRequest): void;
  onmessage: ((event: MessageEvent<Near>) => void) | null;
  terminate(): void;
}
export type MakeNear = (failed: () => void) => NearPort;
const start: MakeNear = failed => spawn('nearby worlds', () => new Worker(new URL('./worlds-near.worker.ts', import.meta.url), { type: 'module' }), failed);

export class WorldPreview {
  private port: NearPort | null = null;
  private asked = '';
  private last: Near | null = null;

  constructor(private readonly m: Digicam, private readonly make: MakeNear = start) {}

  stop() {
    this.port?.terminate();
    this.port = null;
    this.asked = '';
    this.last = null;
  }

  worlds(key: string, how: Common, ready: boolean) {
    if (!ready || key === this.asked) return this.last;
    const e = this.m.engine!, session = e.session;
    if (session.renderer.sceneState(session.params) !== 'shown') return this.last;
    const stars = e.starsNear(STARS * 2);
    if (!stars.length) return this.last;
    this.asked = key;
    this.port?.terminate();
    const failed = () => {
      if (key !== this.asked) return;
      this.port?.terminate();
      this.port = this.last = null;
      this.m.tell('Nearby worlds could not be counted', 'amber');
    };
    try {
      const port = this.port = this.make(failed);
      port.onmessage = ({ data }) => {
        if (this.port !== port) return;
        port.terminate();
        this.port = null;
        this.last = data;
        this.m.touch();
      };
      port.postMessage({ stars, how });
    } catch (error) { console.error(error); failed(); }
    return this.last;
  }
}
