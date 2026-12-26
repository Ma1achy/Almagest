import { heard } from '../../core/spawn';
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
import type { BareWeb } from './web';

/** The bare page's own session: one galaxy of the universe, without the photograph and what belongs to it. */
export class BareSession {
  readonly bare = true;
  readonly clock = new UniverseClock();
  readonly camera = defaultCamera();
  readonly debug = { ...DEBUG };
  readonly obs: ViewHost['obs'] & { universeSeed?: number } = { shaderDebugMode: 0 };
  readonly gpu: GpuContext;
  readonly hosts: PictureHosts;
  private opening?: Opening;
  private dirty = true;
  readonly scriptedRafActive = false;
  readonly timelinePlaying = false;
  uncapped = false;
  /** Stopped: a frame is made only when one is asked for. */ held = false;
  onWake?: () => void;
  readonly paramsEpoch = 0;
  get params() { return this.opening!.params; }
  get address() { return this.opening!.address; }
  travel?: BareTravel;
  web?: BareWeb;
  private webAsked = false;
  flightFrames() { return this.travel?.flightFrames() ?? this.opening!.frames; }

  /** The visit to a star system: what knows of systems is fetched with the first one. */
  async visit() {
    if (!this.travel) {
      const { BareTravel } = await import('./travel');
      this.travel ??= new BareTravel(this, this.destination.seed);
    }
    return this.travel;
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
    this.obs.universeSeed = destination.seed;
    this.hosts = new PictureHosts({
      font,
      worker() {
        const worker = new Worker(new URL('./address.worker.ts', import.meta.url), { type: 'module' });
        worker.postMessage({ ...destination, web: true } satisfies Destination);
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
      this.web?.destroy();
      this.web = undefined;
      this.webAsked = false;
      this.hosts.destroy();
      this.opening = undefined;
    }, notice, notice);
    this.gpu.onOpticsReady = () => this.markDirty();
  }

  markDirty() { this.dirty = true; this.onWake?.(); }

  /** Nothing of it is fetched or made before the first picture is up. */
  private followWeb() {
    const { flat, web } = this;
    if (web) web.follow(this.camera, this.flightFrames());
    else if (flat && flat.numbers.firstMs !== null && !this.webAsked) {
      this.webAsked = true;
      heard(import('./web').then(({ BareWeb }) => {
        if (this.flat !== flat) return;
        this.web = new BareWeb(this.destination.seed, flat.host.catalogue, () => this.markDirty());
        this.markDirty();
      }), 'The web did not load');
    }
  }
  wantsFrame() { return !this.held && (this.dirty || this.uncapped && !!this.flat?.ready); }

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
    const drawn = flat.render(this, this.uncapped, began);
    this.followWeb();
    return drawn;
  }
}
