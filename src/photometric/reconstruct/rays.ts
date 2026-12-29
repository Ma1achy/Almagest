/**
 * Few rays for the average by layers (layers.ts): in motion only one texel in 4 or 8 is marched in a frame, others each time, and the histories
 * hold the rest. Blocks that no history serves, or with small bright things, get all their rays from a fixed spare share (dust-layers-rays.wgsl).
 */
import { computePipeline } from '../gpu/pipelines';
import { retire } from '../gpu/retired';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, type CameraState } from '../../core/camera';

/** Texels of a block, and of the cell in which the marched ones take turns. */
export const BLOCK = [32, 8] as const, CELL = 8;
/** Rays of a unit: a tile of the march. */
export const UNIT_RAYS = 32;
const PAIRS = [0x11, 0x88, 0x22, 0x44], ONES = [0, 5, 6, 3, 4, 1, 2, 7];
/** The texels of a cell marched in frame n: bit x + 2 y. All of them once in every `one` frames. */
export const cellMask = (one: number, n: number): number => one === 8 ? 1 << ONES[n % 8]! : one === 4 ? PAIRS[n % 4]! : one === 2 ? PAIRS[2 * (n % 2)]! | PAIRS[2 * (n % 2) + 1]! : 0xff;
/** One texel in so many, `still` frames after the view stopped (0: it moves): twice as many every other frame, until all are marched. */
export const raysAtRest = (one: number, still: number): number => Math.max(1, one >> Math.floor(still / 2));
/** The same for a view whose picture moves by so many texels a frame: faster than this, a history from few rays is softer and more restless than none. */
export const raysInMotion = (one: number, texels: number): number => Math.min(one, texels > 2 ? 2 : texels > 0.6 ? 4 : one);
/** Texels the picture moves in its middle, by the turn and by the parallax at `near`. `pixels`: width of a texel. */
export function slideOf(past: CameraState, now: CameraState, near: number, pixels = 2): number {
  const a = cameraRotationMatrix(past), b = cameraRotationMatrix(now), dot = (i: number) => a[i]! * b[i]! + a[i + 1]! * b[i + 1]! + a[i + 2]! * b[i + 2]!;
  const turn = Math.hypot(1 - dot(0), 1 - dot(3), 1 - dot(6)), e = cameraEye(past), f = cameraEye(now);
  return cameraFocalPx(now) / pixels * (Math.sqrt(turn * Math.SQRT2) + Math.hypot(f[0] - e[0], f[1] - e[1], f[2] - e[2]) / near);
}
/** Units a frame may use, as whole rows of the march's tiles: every block's own and the spare ones. */
export function unitRows(w: number, h: number, one: number, spare: number): number {
  const blocks = Math.ceil(w / BLOCK[0]) * Math.ceil(h / BLOCK[1]);
  return Math.ceil((blocks * CELL / one + spare * CELL * blocks) / Math.ceil(w / 16));
}

export interface RayPipes { allot: GPUComputePipeline; blank: GPUComputePipeline }
export async function rayPipes(dev: GPUDevice, code: string): Promise<RayPipes> {
  const module = dev.createShaderModule({ code, label: 'dust layers rays' });
  const make = (entryPoint: string) => computePipeline(dev, `dust layers ${entryPoint}`, { label: `dust layers ${entryPoint}`, layout: 'auto', compute: { module, entryPoint } });
  const [allot, blank] = await Promise.all([make('allot'), make('blank')]);
  return { allot, blank };
}

export class LayerRays {
  readonly blocks: [number, number];
  readonly score: GPUBuffer; readonly list: GPUBuffer;
  private readonly at: GPUBuffer;
  private allotGroup: GPUBindGroup | null = null; private blankGroup: GPUBindGroup | null = null;
  private turn = 0;
  constructor(private readonly dev: GPUDevice, private readonly pipes: RayPipes, private readonly w: number, private readonly h: number, private readonly light: GPUTexture) {
    this.blocks = [Math.ceil(w / BLOCK[0]), Math.ceil(h / BLOCK[1])];
    const n = this.blocks[0] * this.blocks[1], B = GPUBufferUsage;
    this.score = dev.createBuffer({ label: 'dust layers score', size: 4 * (n + 2), usage: B.STORAGE });
    // At most every texel, and a row more.
    this.list = dev.createBuffer({ label: 'dust layers units', size: 4 * (CELL * n + 2 * Math.ceil(w / 16)), usage: B.STORAGE | B.COPY_SRC });
    this.at = dev.createBuffer({ label: 'dust layers rays', size: 32, usage: B.UNIFORM | B.COPY_DST });
  }
  destroy(): void { retire(this.dev, this.score, this.list, this.at); }
  /** Lays out this frame's units; how many rows of tiles they fill. */
  allot(enc: GPUCommandEncoder, one: number, spare: number): number {
    const rows = unitRows(this.w, this.h, one, spare), n = this.turn++;
    this.dev.queue.writeBuffer(this.at, 0, Uint32Array.of(...this.blocks, rows * Math.ceil(this.w / 16), cellMask(one, n), Math.floor(n / one), Math.ceil(this.w / 4) * Math.ceil(this.h / 4), 0, 0));
    this.allotGroup ??= this.dev.createBindGroup({ layout: this.pipes.allot.getBindGroupLayout(0), entries: [this.list, this.score, this.at].map((buffer, binding) => ({ binding, resource: { buffer } })) });
    this.blankGroup ??= this.dev.createBindGroup({ layout: this.pipes.blank.getBindGroupLayout(0), entries: [{ binding: 3, resource: this.light.createView() }] });
    const p = enc.beginComputePass({ label: 'dust layers rays' });
    p.setPipeline(this.pipes.allot); p.setBindGroup(0, this.allotGroup); p.dispatchWorkgroups(1);
    p.setPipeline(this.pipes.blank); p.setBindGroup(0, this.blankGroup); p.dispatchWorkgroups(Math.ceil(this.w / 8), Math.ceil(this.h / 8));
    p.end();
    return rows;
  }
}
