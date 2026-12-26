import { defaultCamera } from '../../core/camera';
import { BareRenderer } from '../../engine/bare';
import type { Opening } from '../../engine/bare-choice';
import { DEBUG } from '../../engine/config';
import type { ViewHost } from '../../engine/view-choice';
import type { BitmapFont } from '../../engine/flat-scene';
import { GpuContext } from '../../engine/gpu/context';
import { PictureHosts } from '../../engine/picture-hosts';
import { UniverseClock } from '../../universe/clock';
import type { BareTravel } from './travel';
import type { Destination } from './address';

/** The bare page's own session: one galaxy of the universe, without the photograph and what belongs to it. */
export class BareSession {
  readonly bare = true;
  readonly clock = new UniverseClock();
  readonly camera = defaultCamera();
  readonly debug = { ...DEBUG };
  readonly obs: ViewHost['obs'] = { shaderDebugMode: 0 };
  readonly gpu: GpuContext;
  readonly hosts: PictureHosts;
  private opening?: Opening;
  private dirty = true;
  readonly scriptedRafActive = false;
  readonly timelinePlaying = false;
  uncapped = false;
  onWake?: () => void;
  readonly paramsEpoch = 0;
  get params() { return this.opening!.params; }
  get address() { return this.opening!.address; }
  travel?: BareTravel;
  flightFrames() { return this.travel?.flightFrames() ?? this.opening!.frames; }

  async visitStar(xPx: number, yPx: number) {
    if (!this.opening || !this.flat?.structure || this.travel) return false;
    const { BareTravel } = await import('./travel');
    if (this.travel || !this.opening || !this.flat) return false;
    const travel = new BareTravel(this, this.destination.seed);
    if (!travel.pick(xPx, yPx)) { travel.leave(); return false; }
    this.travel = travel;
    return true;
  }

  leave() {
    this.travel?.leave();
    this.travel = undefined;
    this.markDirty();
  }
  get renderer() { return this; }
  get flat(): BareRenderer | undefined { return this.hosts.flat; }
  get ready() { return this.gpu.phase === 'ready' && !this.gpu.paused; }

  constructor(canvas: HTMLCanvasElement, private readonly destination: Destination, font: BitmapFont, notice: (why: string) => void) {
    const start = performance.now();
    this.hosts = new PictureHosts({
      font,
      worker() {
        const worker = new Worker(new URL('./address.worker.ts', import.meta.url), { type: 'module' });
        worker.postMessage(destination);
        return worker;
      },
      learn: news => { this.travel?.learn(news); },
      buffers: () => this.travel?.buffers() ?? {},
    });
    this.gpu = new GpuContext(async lease => {
      await this.hosts.open(lease, this.gpu, canvas);
      if (lease.active && this.flat) {
        this.flat.openedAt(start);
        this.flat.onOpen = data => { this.opening = data; };
        this.flat.start();
      }
    }, () => {
      this.leave();
      this.hosts.destroy();
      this.opening = undefined;
    }, notice, notice);
    this.gpu.onOpticsReady = () => this.markDirty();
  }

  markDirty() { this.dirty = true; this.onWake?.(); }
  wantsFrame() { return this.dirty || this.uncapped && !!this.flat?.ready; }

  frame(width: number, height: number) {
    const began = performance.now(), { flat, camera, opening } = this;
    if (width !== camera.width || height !== camera.height) {
      camera.width = width;
      camera.height = height;
      this.dirty = true;
    }
    if (!this.ready || !this.wantsFrame() || !flat || flat.saturated) return;
    this.dirty = false;
    if (!opening) return;
    return flat.render(this, this.uncapped, began);
  }
}
