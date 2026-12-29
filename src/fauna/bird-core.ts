/** The builder of birds (core/src/bird), a file of its own: only a bird that is near loads it. */
import { builder, type Builder } from './builder';

const asked = builder<Builder & { bird(...a: number[]): void }>(() => new URL('./birds.wasm', import.meta.url));
/** A bird of a kind (its place in bird-kinds.ts) doing one thing (its place in HOWS). */
export interface Bird { kind: number; seed: number; hen: boolean; how: number }
/** One net for a whole loop (core/src/bird/made.rs). `corners`: two words each, its place on its feather and which feather; `still` and `moving`: two words a corner, shares of `halfM`. */
export interface BirdForm { corners: Uint32Array; still: Uint32Array; moving: Uint32Array; feathers: Uint32Array; index: Uint32Array; frames: number; halfM: number }
export const birdForm = (b: Bird, frames: number, detail: number): BirdForm => asked((c, list) => {
  c.bird(b.kind, b.seed, b.hen ? 1 : 0, b.how, frames, detail); const n = list(5);
  return { corners: list(0), still: list(1), moving: list(2), feathers: list(3), index: list(4), frames: n[0]!, halfM: new Float32Array(n.buffer)[1]! };
});
/** Version of what grows a bird: hashes of birds.wasm, and of birds.ts and the engine's law of feathers. A test fails when they change and this does not. */
export const BIRD_BUILDER = '99175cb0-e91c2863';
