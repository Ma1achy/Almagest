import { inHalves } from '../../../../engine/render/volume/clouds/pack';
import { weatherCore, type Core } from '../core';
import type { SkyPlan } from './plan';

export interface Layer { readonly core: Core; readonly billows: Float32Array; readonly blurred?: Float32Array }

// source: seed 1 A2 in Node on an M3, .35 s for the block of noise that all clouds are cut from, the same in every world and at every date; so one maker with its block lives on in a hand, the one that the parcels of near clouds are read from
let held: Layer | undefined;

// source: kinds/land/weather/rust/src/noise.rs, the block of noise has so many cells a side, of four numbers each
export const BILLOW_SIDE = 128, BLURRED_SIDE = 8;
export function blurred(billows: Float32Array): Float32Array {
  const out = new Float32Array(4 * BLURRED_SIDE ** 3), wide = BILLOW_SIDE / BLURRED_SIDE, into = (x: number) => Math.floor(x / wide);
  for (let i = 0; i < BILLOW_SIDE ** 3; i++) {
    const x = i % BILLOW_SIDE, y = Math.floor(i / BILLOW_SIDE) % BILLOW_SIDE, z = Math.floor(i / BILLOW_SIDE ** 2), at = (into(z) * BLURRED_SIDE + into(y)) * BLURRED_SIDE + into(x);
    for (let c = 0; c < 4; c++) out[4 * at + c]! += billows[4 * i + c]! / wide ** 3;
  }
  return out;
}

export function heldLayer(): Layer {
  if (held) return held;
  const core = weatherCore.ask(made => made);
  core.lumps();
  const whole = new Float32Array(core.memory.buffer, core.at(), core.size());
  return held = { core, billows: inHalves(whole), blurred: inHalves(blurred(whole)) };
}

// source: snapshots of every thread at a living world (2 January 2027), makers that laid one sky after another had grown to 386, 144 and 114 MB, and the memory of a maker never shrinks
export function* withLayer<T>(lay: (layer: Layer) => Generator<void, T>, plan?: SkyPlan): Generator<void, T> {
  const { core, ...noise } = heldLayer();
  const readsBlock = !plan || plan.heaps || plan.storms || plan.depths.length;
  return yield* lay({ ...noise, core: readsBlock ? weatherCore.twin(core) : weatherCore.own() });
}

export async function readyLayer(): Promise<boolean> {
  const loaded = await weatherCore.soon();
  if (loaded.ok) heldLayer();
  return loaded.ok;
}
