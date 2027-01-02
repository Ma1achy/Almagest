import { SURFACE_HIT_FLOATS } from '../../../../../../src/engine/render/picture/contract';
import { HISTORY_PIXEL_BYTES, RADIANCE_PIXEL_BYTES, reprojectUniformWords, resolveUniformWords } from '../../../../../../src/engine/render/picture/pack';
import { carryCode, meanCode, resolveCode } from '../../../../../../src/engine/render/picture/shader-code';
import { hitCode } from '../../../../../../src/engine/render/picture/within-pixel/hit-code';
import { LOOK_PIXEL_BYTES, MEAN_PIXEL_BYTES, meanUniformWords, SHOWN_PIXEL_BYTES } from '../../../../../../src/engine/render/picture/within-pixel/words';
import { drawNative } from '../../../../helpers/native';

const code = meanCode(), at = (entry: string) => code.lastIndexOf('@compute', code.indexOf(`fn ${entry}(`)), take = at('takeLook'), keep = at('keepMean'), show = at('showMean');
const LAWS = code.slice(0, take), TAKE = code.slice(0, keep), KEEP = LAWS + code.slice(keep, show), SHOW = LAWS + code.slice(show);
const carry = carryCode(), entries = [...carry.matchAll(/@compute/g)].map(({ index }) => index);
export const CARRY = carry.slice(0, entries[0]) + carry.slice(carry.indexOf('// source: Ward'));
const LOOK = hitCode(`
alias Whole = PictureHit;
@group(0) @binding(0) var<storage, read> whole: array<Whole>;
@group(0) @binding(1) var<storage, read_write> hits: array<PictureHit>;
// #place hits
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { putHit(id.x, whole[id.x]); }`, 'look');

export const FOCAL_PX = 1000, PICTURE = RADIANCE_PIXEL_BYTES / 4, LIGHT = HISTORY_PIXEL_BYTES / 4, TRACED = 2, KNOWN = 4, MOVED = 1;
const words = (floats: Float32Array) => new Uint32Array(floats.buffer);

export type Seen = (x: number, y: number) => { readonly depthM: number; readonly light: number; readonly through?: number; readonly water?: number; readonly movedPx?: readonly [number, number] } | undefined;
export type Before = (solid: boolean) => { readonly light: number; readonly through: number };
export interface Star { readonly x: number; readonly y: number; readonly wm2: number }

export class Looked {
  readonly pixels: number;
  carry = CARRY;
  private hits = new Float32Array(0);
  private picture = new Float32Array(0);
  private means: Float32Array;
  private shown: Float32Array;
  private carried: Float32Array;
  private stood: Float32Array;
  private count = 0;
  private readonly meter = new Uint32Array(260);

  constructor(readonly width: number, readonly height: number, private readonly before: Before, whiteWm2Sr = 0, private readonly star?: Star, private readonly unmet: (x: number, y: number) => boolean = () => false) {
    this.pixels = width * height;
    this.means = new Float32Array(this.pixels * MEAN_PIXEL_BYTES / 4);
    this.shown = new Float32Array(this.pixels * SHOWN_PIXEL_BYTES / 4);
    this.carried = new Float32Array(this.pixels * SHOWN_PIXEL_BYTES / 4);
    this.stood = new Float32Array(this.pixels);
    new Float32Array(this.meter.buffer)[259] = whiteWm2Sr;
  }

  private get size() { return [this.width, this.height] as const; }

  private solids(seen: Seen, [right, down]: readonly [number, number]) {
    const grid = new Float32Array(this.pixels * SURFACE_HIT_FLOATS);
    for (let y = 0; y < this.height; y++) for (let x = 0; x < this.width; x++) {
      const hit = seen(x + .5 + right, y + .5 + down), at = SURFACE_HIT_FLOATS * (y * this.width + x);
      if (!hit) continue;
      const through = hit.through ?? 0;
      grid.set([hit.depthM, ...hit.movedPx ?? [0, 0], 0, 0, 0, 1, 0, 0, 0, 0, 0, hit.light, hit.light, hit.light, 0, through, through, through, -(hit.water ?? 0)], at);
      if (hit.movedPx) words(grid)[at + 7] = MOVED;
    }
    return grid;
  }

  waterAt(x: number, y: number): number { return -this.hits[SURFACE_HIT_FLOATS * (y * this.width + x) + 19]!; }

  resolved(apart: boolean): Float32Array {
    const sparse = new Float32Array(this.pixels * PICTURE), tiles = new Uint32Array(this.pixels + 8);
    for (let i = 0; i < this.pixels; i++) {
      const depthM = this.hits[SURFACE_HIT_FLOATS * i]!, { light, through } = this.before(depthM > 0);
      sparse.set([light, light, light, depthM || 1e38, through, through, through], PICTURE * i);
      words(sparse)[PICTURE * i + 11] = this.unmet(i % this.width, Math.floor(i / this.width)) ? 0 : TRACED | KNOWN;
    }
    if (this.star) {
      tiles[this.star.y * this.width + this.star.x] = 1;
      new Float32Array(tiles.buffer).set([this.star.wm2, this.star.wm2, this.star.wm2, 1e30], this.pixels);
    }
    const uniform = resolveUniformWords(this.width, this.height, 1, true, 0, this.height, 0, { pxInfoOffset: 0, ptSlotsOffset: this.pixels, focalPx: FOCAL_PX }, 0, Number(apart));
    return drawNative(resolveCode(), [uniform, sparse, this.hits, new Float32Array(this.pixels * LIGHT), new Float32Array(this.pixels * PICTURE), new Uint32Array(3), tiles], this.size, 2, 4);
  }

  private step(begins: boolean, look: Float32Array): Float32Array {
    const { width, height } = this, uniform = meanUniformWords(width, height, { rowStart: 0, rowCount: height }, { begins, takes: !begins, looks: this.count, whitePerRef: 1 });
    this.picture = this.resolved(true) as typeof this.picture;
    const bound = () => [uniform, this.picture, this.hits, look, this.means, this.shown, this.carried, this.meter, this.stood];
    const carried = drawNative(TAKE, bound(), this.size, 2, 6);
    this.means = drawNative(TAKE, bound(), this.size, 2, 4);
    this.carried = carried;
    const seen = drawNative(SHOW, bound(), this.size, 2, 1);
    this.shown = drawNative(KEEP, bound(), this.size, 2, 5);
    return seen.filter((_, i) => i % PICTURE === 0);
  }

  first(seen: Seen, place: readonly [number, number], movedPx?: number, asideM = 0, useSurfaceMotion = true): Float32Array {
    const { width, height } = this;
    this.hits = this.solids(seen, place);
    if (movedPx !== undefined) {
      const c = Math.cos(movedPx / FOCAL_PX), s = Math.sin(movedPx / FOCAL_PX);
      const uniform = reprojectUniformWords(width, height, movedPx !== 0 || asideM !== 0, false, FOCAL_PX, FOCAL_PX, 0, true, [c, 0, s], [0, 1, 0], [-s, 0, c], [asideM, 0, 0], 0, height, [], 0, useSurfaceMotion);
      const bound = () => [uniform, new Float32Array(this.pixels * LIGHT), this.hits, new Float32Array(PICTURE * this.pixels), new Float32Array(PICTURE * this.pixels), this.shown, this.carried, this.stood, new Float32Array(this.pixels)];
      const carried = drawNative(this.carry, bound(), this.size, 2, 6);
      this.stood = drawNative(this.carry, bound(), this.size, 2, 8);
      this.carried = carried;
    }
    this.count = 1;
    return this.step(true, new Float32Array(this.pixels * LOOK_PIXEL_BYTES / 4));
  }

  again(seen: Seen, place: readonly [number, number]): Float32Array {
    this.count++;
    return this.step(false, drawNative(LOOK, [this.solids(seen, place), new Float32Array(this.pixels * LOOK_PIXEL_BYTES / 4)], [this.pixels, 1], 1, 1));
  }
}
