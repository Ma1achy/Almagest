import { broken } from '../../../core/result';
import { unit } from '../../../core/math/vec';
import { VT_INTERIOR } from '../../../universe/web/lattice';
import type { Bands } from '../../../core/physics/light/emission/bands';
import type { Bounds, Projection } from './contract';
import { LightRay } from './ray';

export type { Bounds, Projection };
export type Illuminate = (ray: LightRay, xPx: number, yPx: number) => void;

export class Radiance {
  readonly radianceWm2Sr: Float32Array<ArrayBuffer>;
  readonly depthM: Float32Array;
  readonly motionPx: Float32Array;
  readonly transmission: Float32Array;
  readonly samples: Uint32Array;
  constructor(readonly view: Projection, readonly bands: Bands) {
    const pixels = view.width * view.height;
    this.radianceWm2Sr = new Float32Array(3 * pixels);
    this.depthM = new Float32Array(pixels);
    this.motionPx = new Float32Array(2 * pixels).fill(NaN);
    this.transmission = new Float32Array(3 * pixels);
    this.samples = new Uint32Array(pixels);
  }

  get bytes() {
    return this.radianceWm2Sr.byteLength + this.depthM.byteLength + this.motionPx.byteLength +
      this.transmission.byteLength + this.samples.byteLength;
  }
}

interface Patch extends Bounds { illuminate: Illuminate }

// source: solid angle of a rectangle from its four signed corner pyramids, van Oosterom & Strackee (1983).
export function pixelSr({ width, height, focalPx }: Projection, x: number, y: number) {
  const corner = (a: number, b: number) => Math.atan2(a * b, focalPx * Math.hypot(a, b, focalPx));
  const u = x - width / 2, v = y - height / 2;
  return corner(u, v) + corner(u + 1, v + 1) - corner(u + 1, v) - corner(u, v + 1);
}

export class Picture {
  private readonly tiles = new Map<number, Patch[]>();
  private readonly across: number;
  private readonly count: number;
  private readonly target: Radiance;
  private next = 0;
  constructor(readonly view: Projection, bands: Bands) {
    this.across = Math.ceil(view.width / VT_INTERIOR);
    this.count = this.across * Math.ceil(view.height / VT_INTERIOR);
    this.target = new Radiance(view, bands);
  }

  add(illuminate: Illuminate, bounds?: Bounds) {
    if (this.next) broken('Finish collecting the light before starting the tiles');
    const { width, height } = this.view;
    const left = Math.max(0, Math.floor(bounds?.left ?? 0)), top = Math.max(0, Math.floor(bounds?.top ?? 0));
    const right = Math.min(width, Math.ceil(bounds?.right ?? width)), bottom = Math.min(height, Math.ceil(bounds?.bottom ?? height));
    const patch = { left, top, right, bottom, illuminate };
    for (let y = Math.floor(top / VT_INTERIOR); y * VT_INTERIOR < bottom; y++) {
      for (let x = Math.floor(left / VT_INTERIOR); x * VT_INTERIOR < right; x++) {
        const tile = y * this.across + x;
        const list = this.tiles.get(tile);
        if (list) list.push(patch);
        else this.tiles.set(tile, [patch]);
      }
    }
  }

  get bytes() { return this.target.bytes; }

  advance(work: number): Radiance | undefined {
    if (!(work > 0)) broken('Give the picture a positive work budget');
    const { width, height } = this.view, target = this.target;
    while (this.next < this.count && work > 0) {
      const left = (this.next % this.across) * VT_INTERIOR, top = Math.floor(this.next / this.across) * VT_INTERIOR;
      const patches = this.tiles.get(this.next);
      this.tiles.delete(this.next++);
      for (let y = top; y < Math.min(height, top + VT_INTERIOR); y++) {
        for (let x = left; x < Math.min(width, left + VT_INTERIOR); x++) {
          const i = y * width + x;
          const direction = unit([x + .5 - width / 2, y + .5 - height / 2, this.view.focalPx]);
          const ray = new LightRay(pixelSr(this.view, x, y), direction);
          if (patches) for (const patch of patches) {
            if (x >= patch.left && y >= patch.top && x < patch.right && y < patch.bottom) patch.illuminate(ray, x, y);
          }
          ray.resolve();
          target.radianceWm2Sr.set(ray.radianceWm2Sr, 3 * i);
          target.transmission.set(ray.transmission, 3 * i);
          target.depthM[i] = ray.depthM;
          if (ray.motionPx) target.motionPx.set(ray.motionPx, 2 * i);
          target.samples[i] = ray.samples;
          work -= 1 + (patches?.length ?? 0) + ray.samples;
        }
      }
    }
    return this.next === this.count ? target : undefined;
  }
}
