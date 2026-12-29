/**
 * H II regions narrower than a pixel of the picture, drawn as points. The march works at half that size and widens every region to its rays,
 * so there a region of half a pixel is a ball some four pixels wide. The pass of points puts the same light (lines and the cluster's own stars,
 * tile-cull-count.wgsl region_flux) in one place, and the march keeps what is left (sample/glow.wgsl vt_in_march): together the light is what it was.
 */
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, SplatArchetype, SplatComponent, Word } from '../types';
import { packHalf2x16AsU32, packPopulationBits, packSplatFlags } from '../types';
import { at, convert, type Frame, type Vec3 } from '../../core/frames';
import type { HiiScene } from './hii-gpu';

/** Emitter family of a region (tile-cull-count.wgsl FAMILY_REGION). */
export const FAMILY_REGION = 3;
/** Own width of a region (rms of an even ball, pixels) from which the march takes over, and at which it draws all: vt_in_march has the same two. */
export const POINT_PX = [.5, 1] as const;
/** Share of a region's light that is drawn as a point. radius: of its front, over its distance times the focal length: pixels. */
export function pointShare(radius: number): number {
  const t = Math.min(1, Math.max(0, (Math.sqrt(.2) * radius - POINT_PX[0]) / (POINT_PX[1] - POINT_PX[0])));
  return 1 - t * t * (3 - 2 * t);
}

export interface RegionsShown { of: Pick<HiiScene, 'lights'>; frame: Frame; frames: readonly Frame[] }

/** One record a region, in the scene's frame, and what its share needs: place and front radius there. */
export function regionRecords({ of, frame, frames }: RegionsShown): { records: Float32Array<ArrayBuffer>; places: Float64Array; count: number } {
  const n = of.lights.length, records = new Float32Array(n * STRIDE), words = new Uint32Array(records.buffer), places = new Float64Array(4 * n);
  of.lights.forEach(({ system, light: r }, i) => {
    const o = i * STRIDE, own = frames[system]!, p = convert(at(own, r.at), frame).offset, [high, hydrogen, low, rim, stars] = r.light;
    places.set([...p, r.radius * own.unitPc / frame.unitPc], 4 * i);
    p.forEach((x, k) => { records[o + Word.pos + k] = x; records[o + Word.quat + k] = x - Math.fround(x); });
    records[o + Word.quat + 3] = 2;
    words[o + Word.meta] = packPopulationBits(0, SplatComponent.CLUMP, 0, packSplatFlags({ archetype: SplatArchetype.POINT_STAR, emitterFamily: FAMILY_REGION }));
    // The shader takes softplus of it.
    records[o + Word.log_amp] = hydrogen > 0 ? Math.log(Math.expm1(hydrogen)) : -22;
    words[o + Word.spec01] = packHalf2x16AsU32(high / hydrogen, low / hydrogen);
    words[o + Word.spec23] = packHalf2x16AsU32(rim / hydrogen, stars / hydrogen);
    words[o + Word.seed_id] = system << 24;
  });
  return { records, places, count: n };
}

/** The share of each as a point, seen from `eye` with this focal length in pixels. */
export function regionWeights(places: Float64Array, count: number, eye: Vec3, focal: number, out: Float32Array, from = 0): void {
  for (let i = 0; i < count; i++) {
    const d = Math.hypot(places[4 * i]! - eye[0], places[4 * i + 1]! - eye[1], places[4 * i + 2]! - eye[2]);
    out[from + i] = pointShare(places[4 * i + 3]! * focal / Math.max(d, 1e-30));
  }
}

export class RegionPoints {
  private made: ReturnType<typeof regionRecords> | null = null;
  private of: RegionsShown['of'] | null = null;
  private slot = -1;
  /** The list they were written into is a new one. */
  forget() { this.slot = -1; }
  /** Puts them into the frame's list from slot `start`; how many there are, 0 where `shown` has none or more than `room`. */
  upload(device: GPUDevice, target: GPUBuffer, start: number, weights: Float32Array, shown: RegionsShown | null, eye: Vec3, focal: number, room: number): number {
    if (!shown?.of.lights.length || shown.of.lights.length > room) { this.slot = -1; return 0; }
    if (this.of !== shown.of) { this.of = shown.of; this.made = regionRecords(shown); this.slot = -1; }
    const { records, places, count } = this.made!;
    if (this.slot !== start) { device.queue.writeBuffer(target, start * STRIDE * 4, records); this.slot = start; }
    regionWeights(places, count, eye, focal, weights, start);
    return count;
  }
}
