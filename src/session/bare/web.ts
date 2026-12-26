import { cameraPlace, type CameraState, type FlightFrames } from '../../core/camera';
import { convert, universeFrame, type FramePosition } from '../../core/frames';
import { spawn } from '../../core/spawn';
import type { FlatCatalogue } from '../../engine/flat-catalogue';
import { webCentreMpc, webRadiusMpc } from '../flight-web';
import { WebGrowth } from './web-growth';
import type { Mpc } from './web-load';
import type { WebMessage, WebRequest } from './web.worker';

// source: the flight's 6.07 million marks of 48 bytes; a second ball may stand beside the first
const MOST_GALAXIES = 8_000_000;
// source: engine/shaders/flat.wgsl Mark, 48 bytes
const WORDS = 12;

/** What is looked at, Mpc: in orbit the point turned about, in flight the eye. */
export function lookedAtMpc(camera: CameraState, frames: FlightFrames): Mpc {
  const place: FramePosition = (camera.mode ?? 'orbit') === 'orbit' ? { frame: frames.scene, cell: [0, 0, 0], offset: [...camera.panGal] } : cameraPlace(camera, frames);
  const root = universeFrame(), at = convert(place, root);
  // source: core/frames UNIVERSE_CELL_PC, one cell of the universe's frame is 1 Mpc
  return at.cell.map((cell, i) => cell + at.offset[i]! / root.cellSize) as Mpc;
}

/** The web on the bare page: made beside the picture round what is looked at, and kept on the chip. */
export class BareWeb {
  private readonly growth = new WebGrowth(webRadiusMpc, MOST_GALAXIES, [...webCentreMpc] as Mpc);
  private worker?: Worker;
  private busy = false;
  /** The ball that replaces all is kept here until it is whole: what is on show stays. */ private spare?: Uint32Array<ArrayBuffer>[];
  error = '';

  constructor(private readonly seed: number, private readonly catalogue: FlatCatalogue, private readonly changed: () => void,
    private readonly make: () => Worker = () => new Worker(new URL('./web.worker.ts', import.meta.url), { type: 'module' })) {}

  get galaxies() { return this.catalogue.count; }
  get making() { return this.busy; }

  follow(camera: CameraState, frames: FlightFrames) {
    if (this.busy || this.error) return;
    const ball = this.growth.next(lookedAtMpc(camera, frames));
    if (!ball) return;
    this.busy = true;
    if (ball.anew) this.spare = [];
    if (!this.worker) {
      this.worker = spawn('Web', this.make, error => this.receive({ error }));
      this.worker.onmessage = ({ data }: MessageEvent<WebMessage>) => this.receive(data);
    }
    this.worker.postMessage({ seed: this.seed, centreMpc: ball.centreMpc, earlier: ball.earlier } satisfies WebRequest);
  }

  private add(words: Uint32Array<ArrayBuffer>) {
    this.catalogue.add(words, WORDS);
    this.catalogue.count += words.length / WORDS;
  }

  private receive(data: WebMessage) {
    if ('marks' in data) {
      this.growth.total += data.marks.length / WORDS;
      if (this.spare) this.spare.push(data.marks);
      else this.add(data.marks);
    } else {
      this.busy = false;
      if ('error' in data) this.error = data.error;
      else if (this.spare) {
        this.catalogue.destroy();
        for (const words of this.spare) this.add(words);
      }
      this.spare = undefined;
    }
    this.changed();
  }

  destroy() {
    this.worker?.terminate();
    this.worker = undefined;
  }
}
