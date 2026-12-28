import { inReach, nearThreshold, NEAR_REACH_KPC as REACH, shownToKpc } from '../../../../makers/cosmos/galaxy/scene/stellar/near-light';
import { nearMotion, nearWeight } from '../../../../makers/cosmos/galaxy/subsystems/near/view';
import { NEAR_ROWS } from '../../../../makers/cosmos/galaxy/subsystems/stars/stellar-pattern';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE } from '../../../../makers/cosmos/galaxy/types';
import { type GalaxyStructureContext } from '../../../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { drawnShares, lightOf } from '../../../../makers/cosmos/galaxy/subsystems/near/starfield';
import type { NearRequest } from '../../../../makers/cosmos/galaxy/subsystems/near/groups.worker';
import { NEAR_CAP, rowKpc, keep, type NearInput, type NearView, nearInput, type NearList, NearStars } from '../../../../makers/cosmos/galaxy/subsystems/near/stars';

const NONE = new Float32Array(8 * NEAR_ROWS);
type Shown = NearList & { visibleLimit: number; view: NearView; keep: Float32Array; drawn?: { key: string; tables: Float32Array[] } };
type StarBuffer = Pick<GPUBuffer, 'size' | 'destroy'>;
interface StarDevice {
  createBuffer(descriptor: GPUBufferDescriptor): StarBuffer;
  createCommandEncoder(): {
    copyBufferToBuffer(from: StarBuffer, start: number, to: GPUBuffer, offset: number, size: number): void;
    finish(): GPUCommandBuffer;
  };
  queue: {
    writeBuffer(target: StarBuffer, offset: number, data: ArrayBuffer, start: number, size: number): void;
    submit(commands: GPUCommandBuffer[]): void;
  };
}

export class NearGroups {
  private readonly input?: NearInput;
  private worker?: Worker;
  private here?: NearStars;
  private asked?: NearView;
  private spare?: Float32Array<ArrayBuffer>;
  private fresh?: Shown;
  private dirty = false;
  private shown?: Shown;
  private buffer?: StarBuffer;
  private slot = -1;
  private on?: { device: StarDevice; target: GPUBuffer };

  constructor(ctx?: GalaxyStructureContext, splats?: Float32Array, count = 0, private readonly again?: () => void) { this.input = nearInput(ctx, splats, count); }

  get inverseReach() { return this.shown && (this.shown.count || this.input!.short) ? 1 / this.input!.reach : 0; }
  key = '';
  get keep() { const k = this.shown?.keep, w = this.part; return !k || w === 1 ? k : k.map((x, i) => i % 4 < 3 ? 1 - w * (1 - x) : x); }
  private part = 1;
  drawn(luts: readonly Float32Array[], k: readonly number[], key: string): Float32Array[] {
    const field = this.input?.field, s = this.shown;
    if (!s) return [];
    if (!field) return luts.map(() => NONE);
    if (s.drawn?.key !== key) {
      const limits = Array.from({ length: NEAR_ROWS }, (_, i) => [nearThreshold(rowKpc(i), s.visibleLimit), inReach(rowKpc(i))] as const);
      s.drawn = { key, tables: luts.map(lut => drawnShares(field.kinds, lut, k, limits)) };
    }
    return this.part === 1 ? s.drawn.tables : s.drawn.tables.map(t => t.map(x => x * this.part));
  }
  copies = false;
  get copy() {
    return this.copies && this.shown ? this.shown.records.subarray(0, this.shown.count * STRIDE) : null;
  }
  private moved = false;
  weight(index: number) {
    const s = this.shown!;
    return this.moved ? this.part * nearWeight(this.input!, s.records, index, this.stood!, s.visibleLimit) : this.part;
  }
  private stood?: number[];
  pending = false;
  submitted = 0;
  get omitted() { return this.shown?.omitted ?? 0; }
  get holding() { return this.pending && !this.shown; }

  update(picture: NearView, now: boolean) {
    const n = this.input;
    if (!n) return;
    if (this.fresh) this.show();
    const step = Math.min(1e-3, .05 * shownToKpc(lightOf(8), picture.limit) / REACH);
    const { stale, view, distance, part } = nearMotion(picture, this.shown?.view, this.stood, n.reach, step);
    this.stood = [...picture.eye];
    this.pending = stale;
    if (stale && !this.asked) {
      if (now || !this.start()) {
        this.receive(view, (this.here ??= new NearStars(n)).list(view));
        this.show();
        this.pending = false;
      } else {
        const request: NearRequest = { view: this.asked = view, out: this.spare };
        this.worker!.postMessage(request, this.spare ? [this.spare.buffer] : []);
        this.spare = undefined;
      }
    }
    const shown = this.shown;
    this.part = this.pending ? part : 1;
    this.moved = false;
    if (shown && !this.part) {
      this.shown = undefined;
      this.spare = shown.records;
      this.part = 1;
    } else if (shown) {
      const short = n.short ?? 0;
      const limit = Math.min(shown.limit, picture.limit - short);
      if (limit !== shown.visibleLimit) {
        shown.visibleLimit = limit;
        shown.keep = keep(limit + short);
        shown.drawn = undefined;
      }
      this.moved = distance(shown.view) > 0 || limit !== shown.limit;
    }
    this.key = shown && this.inverseReach
      ? `${shown.view.eye},${shown.view.ahead},${shown.view.half},${shown.limit},${shown.visibleLimit},${shown.count},${this.part}` : '';
  }

  private receive(view: NearView, list: NearList) {
    this.fresh = { ...list, view, visibleLimit: list.limit, keep: keep(list.deep) };
  }

  private show() {
    if (this.shown) this.spare = this.shown.records;
    this.shown = this.fresh;
    this.fresh = undefined;
    this.dirty = true;
    this.slot = -1;
  }

  private start(): boolean {
    if (this.worker) return true;
    if (typeof Worker === 'undefined' || this.here) return false;
    try {
      const worker = this.worker = new Worker(new URL('../../../../makers/cosmos/galaxy/subsystems/near/groups.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<NearList>) => {
        if (this.worker !== worker || !this.asked) return;
        this.receive(this.asked, data);
        this.asked = undefined;
        this.again?.();
      };
      worker.onerror = worker.onmessageerror = (e: Event) => {
        if (this.worker !== worker) return;
        e.preventDefault();
        console.error('Cannot list nearby stars in the worker.', e);
        this.stop(); this.here = new NearStars(this.input!);
        this.again?.();
      };
      worker.postMessage(this.input);
      return true;
    } catch (error) {
      this.stop();
      console.error('Cannot start the nearby star worker.', error);
      return false;
    }
  }

  upload(device: StarDevice, target: GPUBuffer, start: number, weights: Float32Array): number {
    const n = this.shown?.count ?? 0, bytes = STRIDE * 4;
    this.submitted = n;
    if (!n) return 0;
    if (this.on?.target !== target) this.slot = -1;
    if (this.on && this.on.device !== device) {
      this.buffer = undefined;
      this.dirty = true;
    }
    this.on = { device, target };
    if (this.dirty) {
      if (!this.buffer || this.buffer.size < n * bytes) {
        this.buffer?.destroy();
        this.buffer = device.createBuffer({ label: 'near stars', size: Math.min(NEAR_CAP, Math.ceil(n * 1.25)) * bytes, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
      }
      device.queue.writeBuffer(this.buffer, 0, this.shown!.records.buffer, 0, n * bytes);
      this.dirty = false;
    }
    if (this.moved) for (let i = 0; i < n; i++) weights[start + i] = this.weight(i);
    else weights.fill(this.part, start, start + n);
    if (this.slot !== start) {
      const encoder = device.createCommandEncoder();
      encoder.copyBufferToBuffer(this.buffer!, 0, target, start * bytes, n * bytes);
      device.queue.submit([encoder.finish()]);
      this.slot = start;
    }
    return n;
  }

  stop() { this.worker?.terminate(); this.worker = undefined; this.asked = undefined; }
  destroy() { this.stop(); this.buffer?.destroy(); this.buffer = undefined; }
}
