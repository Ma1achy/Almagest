import { broken } from '../../../../core/result';
import { inHalves } from '../../../../engine/render/volume/clouds/pack';
import { weatherCore, type Core } from '../core';

export interface Layer { readonly core: Core; readonly billows: Float32Array }

// source: seed 1 A2 in Node on an M3, .35 s for the block of noise that all clouds are cut from, the same in every world and at every date; so one maker with its block lives on in a hand, the one that the parcels of near clouds are read from
let idle: Layer | undefined, isShared = false;

function madeLayer(): Layer {
  const core = isShared ? weatherCore.own() : weatherCore.ask(made => made);
  isShared = true;
  core.lumps();
  return { core, billows: inHalves(new Float32Array(core.memory.buffer, core.at(), core.size())) };
}

export function takeLayer(): Layer {
  const layer = idle ?? madeLayer();
  idle = undefined;
  return layer;
}
export function giveLayer(layer: Layer): void { idle = layer; }

// source: OURS, each sky is laid with the layer of this hand. A work that pauses keeps it to itself, and one that begins beside it has another; one that is dropped gives it back, for each sky begins anew
export function* withLayer<T>(lay: (layer: Layer) => Generator<void, T>): Generator<void, T> {
  const layer = takeLayer();
  let isWhole = true;
  try {
    return yield* lay(layer);
  } catch (why) {
    isWhole = false;
    weatherCore.drop();
    isShared = false;
    return broken('each sky is laid, ' + String(why));
  } finally {
    if (isWhole) giveLayer(layer);
  }
}

export async function readyLayer(): Promise<boolean> {
  const loaded = await weatherCore.soon();
  if (loaded.ok) giveLayer(takeLayer());
  return loaded.ok;
}
