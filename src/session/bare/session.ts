import { bareCamera } from './galaxy-eye';
import { cameraIn } from '../../core/view-axes';
import { enterOrbitFromFly } from '../../core/camera';
import { BareRenderer } from '../../engine/bare';
import type { ChangeMark, GalaxyAxes, Opening } from '../../engine/bare-choice';
import { DEBUG } from '../../engine/config/debug-overlay';
import type { ViewHost } from '../../engine/view-choice';
import type { BitmapFont } from '../../engine/flat-scene';
import { GpuContext } from '../../engine/gpu/context';
import { PictureHosts } from '../../engine/picture-hosts';
import type { ChangeShelf } from '../../names/change-shelf';
import type { UniverseChanges } from '../../names/changes';
import { UniverseClock } from '../../universe/clock';
import { heard } from '../../core/spawn';
import type { BareChanges } from './kept-changes';
import type { Settings } from '../../universe/common';
import type { BareLook } from './look';
import { freshViewing } from './look-words';
import type { BareTravel } from './travel';
import type { Destination } from './address';

const NO_MARKS: ChangeMark[] = [];

/** The bare page's own session: a universe and a camera in it, without the photograph and what belongs to it. */
export class BareSession {
  readonly bare = true;
  readonly clock = new UniverseClock();
  readonly camera = bareCamera();
  readonly debug = { ...DEBUG };
  readonly obs: ViewHost['obs'] & { universeSeed?: number } & Settings = { shaderDebugMode: 0 };
  readonly gpu: GpuContext;
  readonly hosts: PictureHosts;
  private opening?: Opening;
  private dirty = true;
  private later = false;
  readonly scriptedRafActive = false;
  readonly timelinePlaying = false;
  uncapped = false;
  /** Stopped: a frame is made only when one is asked for. */ held = false;
  onWake?: () => void;
  get params() { return this.opening!.params; }
  get address() { return this.opening?.address ?? ''; }
  get structure() { return this.flat?.starFrame === this.address ? this.flat.structure : undefined; }
  travel?: BareTravel;
  look?: BareLook;
  readonly viewing = freshViewing();
  flightFrames() { return this.travel?.flightFrames() ?? this.opening!.frames; }

  orbitIn({ frame, params }: GalaxyAxes) {
    Object.assign(this.camera, cameraIn(this.camera, this.flightFrames(), frame));
    this.opening = { ...this.opening!, address: frame.id, params, frames: { scene: frame, known: [frame] } };
    enterOrbitFromFly(this.camera);
    this.markDirty();
  }

  /** The visit to a star system: what knows of systems is fetched with the first one. */
  async survey() {
    const { BareTravel } = await import('./travel');
    const travel = new BareTravel(this, this.destination.seed);
    Object.assign(travel.obs, this.destination.how);
    return travel;
  }

  async visit(found?: BareTravel) {
    await this.keeping();
    if (!this.travel) {
      const travel = found ?? await this.survey();
      this.travel ??= travel;
    }
    return this.travel;
  }

  leave() {
    this.travel?.leave();
    this.travel = undefined;
    this.markDirty();
  }

  saveOf: () => number = () => 0;
  kept?: BareChanges;
  private asked?: Promise<BareChanges>;
  onStores?: (shelf: ChangeShelf) => void;
  keeping(): Promise<BareChanges> {
    return this.asked ??= import('./kept-changes').then(({ BareChanges }) => {
      this.kept = new BareChanges(this, this.destination.seed);
      this.onStores?.(this.kept.shelf);
      this.markDirty();
      return this.kept;
    });
  }
  get changes(): UniverseChanges { return this.kept!.store; }
  changeMarks(): ChangeMark[] { return this.kept?.marks() ?? NO_MARKS; }
  changesMoved(): void { this.travel?.stars.refresh(); this.markDirty(); }

  get renderer() { return this; }
  get flat(): BareRenderer | undefined { return this.hosts.flat; }
  get ready() { return this.gpu.phase === 'ready' && !this.gpu.paused; }

  constructor(canvas: HTMLCanvasElement, private readonly destination: Destination, font: BitmapFont, notice: (why: string) => void) {
    const start = performance.now();
    this.obs.universeSeed = destination.seed;
    Object.assign(this.obs, destination.how);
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
    this.gpu.onOpticsReady = behind => {
      if (!behind) { this.markDirty(); return; }
      this.later = true;
      this.onWake?.();
    };
  }

  markDirty() { this.dirty = true; this.onWake?.(); }

  get changed() { return !this.held && this.dirty; }

  wantsFrame() { return !this.held && (this.dirty || this.later || this.uncapped && !!this.flat?.ready); }

  frame(width: number, height: number) {
    const began = performance.now(), { flat, camera, opening } = this;
    if (width !== camera.width || height !== camera.height) {
      camera.width = width;
      camera.height = height;
      this.dirty = true;
    }
    if (!this.ready || !this.wantsFrame() || !flat || flat.saturated) return;
    this.travel?.syncClock();
    const behind = !this.dirty && this.later;
    this.dirty = this.later = false;
    if (!opening) return;
    const drawn = flat.render(this, this.uncapped, began, behind);
    if (!this.asked && flat.numbers.firstMs !== null) heard(this.keeping(), 'Changes could not be read');
    return drawn;
  }
}
