/**
 * Mist in the air of the trace (falling water, cloud and fog of things, the air of old places) as an optional part. Its text (engine/body/shaders/mist.wgsl) always stands there, for the list of small lamps and what
 * others share with it; but the two functions that hold every form of mist cost as much to compile as the rest of the trace, so a scene in which no mist has been seen has them empty (cut.ts).
 * Then a list that already names some is walked by as air, until the trace with this part is ready.
 */
import { cloudOf } from './cloud';
import { MIST_BODY } from './air';
import type { PartLayer, TracePart } from './trace-part.gpu';
import type { BodyScene } from './scene';

export const mistPart: TracePart = { id: 'mist', module: '', at: {} };
/** Nothing of its own to bind: the list lies behind the air's tables. */
export class MistLayer implements PartLayer {
  readonly part = mistPart;
  /** The air of an old place, or of a state of the air, is known before anything of it is made. That things have some says the pass (`mist`). */
  static wanted(scene: BodyScene) { return scene.spheres.some(s => !!cloudOf(s)); }
  /** Named places and laid things may bring some: the trace with it is made beside the one without, so that it is there when they come. */
  static likely(scene: BodyScene) { return scene.spheres.some(s => !!s.land?.place) || !!scene.laid?.length; }
  wanted(scene: BodyScene) { return MistLayer.wanted(scene); }
  write(): void {} entries(): GPUBindGroupEntry[] { return []; } destroy(): void {}
}
/** Seconds in which mist comes in where its trace was made after the first picture of the place. */
export const MIST_COMES_S = 1.2;
/** How much of it is there in the next picture. `drawn`: the trace has the part; `seconds` since the last picture, endless after a cut. However long the last one stood, it comes in by steps that nobody sees. */
export function mistNext(share: number, drawn: boolean, seconds: number): number {
  if (!drawn) return 0;
  if (share === 0) return 0.05 / MIST_COMES_S;
  return seconds === Infinity ? 1 : Math.min(1, share + Math.min(seconds, 0.1) / MIST_COMES_S);
}
/** The list with every body at `share` of what it is: the last number of its rows (engine/body/shaders/mist.wgsl, `there`). The same list goes to things, so that both show the same. */
export function mistAt(rows: Float32Array<ArrayBuffer>, share: number): Float32Array<ArrayBuffer> {
  if (share >= 1) return rows;
  const out = rows.slice(), t = share * share * (3 - 2 * share); for (let i = 0; i < rows[0]!; i++) out[4 + 4 * MIST_BODY * (i + 1) - 1]! *= t;
  return out;
}
