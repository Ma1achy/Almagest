import { type Recovery } from '../engine/render/gpu/recovery/restore';
import { profileMs } from '../core/tape/profile';
import { bareCamera } from './flight/galaxy-eye';
import { cameraIn } from '../engine/render/camera/flight/view-axes';
import { enterOrbitFromFly } from '../engine/render/camera/flight/state';
import { BareRenderer } from '../engine/render/frame/render.gpu';
import type { ChangeMark, GalaxyAxes, Opening } from '../engine/render/frame/choice';
import { DEBUG } from '../engine/run/config/debug-overlay';
import type { ViewHost } from '../engine/render/views/view-choice.dev';
import type { BitmapFont } from '../engine/render/debug-picture/scene';
import { GpuContext } from '../engine/render/gpu/context.gpu';
import { PictureHosts } from '../engine/render/frame/picture-hosts';
import type { ChangeShelf } from '../names/change/shelf';
import type { UniverseChanges } from '../names/change/updates';
import { UniverseClock } from '../universe/time/clock';
import { heard } from '../core/workers/spawn';
import type { BareChanges } from './saving/kept-changes';
import type { Settings } from '../universe/common';
import type { BareLook } from './views/index.dev';
import { freshViewing } from './views/words';
import type { BareTravel } from './flight/travel';
import type { Destination } from './workers/address';

const NO_MARKS: ChangeMark[] = [];

export class BareSession {
  readonly clock = new UniverseClock();
  readonly camera = bareCamera();
  readonly debug = { ...DEBUG };
  readonly obs: ViewHost['obs'] & { universeSeed?: number } & Settings = { shaderDebugMode: 0 };
  readonly gpu: GpuContext;
  readonly hosts: PictureHosts;
  private opening?: Opening;
  private readonly opens: (() => void)[] = [];
  private dirty = true;
  private later = false;
  uncapped = false;
    held = false;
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

  async survey() {
    const { BareTravel } = await import('./flight/travel');
    const travel = new BareTravel(this, this.destination.seed);
    Object.assign(travel.obs, this.destination.how);
    return travel;
  }

  private async begun() { if (!this.opening) await new Promise<void>(done => { this.opens.push(done); }); }

  async visit(found?: BareTravel) {
    await this.keeping();
    await this.begun();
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
    return this.asked ??= import('./saving/kept-changes').then(({ BareChanges }) => {
      this.kept = new BareChanges(this, this.destination.seed);
      this.onStores?.(this.kept.shelf);
      this.markDirty();
      return this.kept;
    });
  }
  get changes(): UniverseChanges { return this.kept!.store; }
  changeMarks(): ChangeMark[] { return this.kept?.marks() ?? NO_MARKS; }
  changesMoved(): void { this.travel?.stars.refresh(); this.markDirty(); }

  get flat(): BareRenderer | undefined { return this.hosts.flat; }
  get ready() { return this.gpu.phase === 'ready' && !this.gpu.paused; }

  constructor(canvas: HTMLCanvasElement, private readonly destination: Destination, font: BitmapFont, notice: (why: string) => void, recovery: Recovery) {
    const start = profileMs();
    this.obs.universeSeed = destination.seed;
    Object.assign(this.obs, destination.how);
    this.hosts = new PictureHosts({
      font,
      worker() {
        const worker = new Worker(new URL('./workers/address.worker.ts', import.meta.url), { type: 'module' });
        worker.postMessage(destination);
        return worker;
      },
      learn: news => { this.travel?.learn(news); },
      buffers: () => this.travel?.buffers() ?? {},
    });
    this.gpu = new GpuContext(async lease => {
      const opened = await this.hosts.open(lease, this.gpu, canvas);
      if (!opened.ok) {
        if (lease.active) this.gpu.fail(opened.error.cause ?? Error(opened.error.message));
        return;
      }
      if (lease.active && this.flat) {
        this.flat.openedAt(start);
        this.flat.onOpen = data => {
          this.opening = data;
          for (const done of this.opens.splice(0)) done();
        };
        this.flat.start();
      }
    }, () => {
      this.leave();
      this.hosts.destroy();
      this.opening = undefined;
    }, notice, notice, recovery);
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
    const began = profileMs(), { flat, camera, opening } = this;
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
