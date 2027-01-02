import type { WorldClimate } from '../../climate';
import { groundRelief, type World } from '../land/ground/relief';
import { atOnce } from '../../../../core/workers/steps';
import { climateUnderSteps } from './globe';
import type { Planet } from './record';
import { keepHere } from '../../../../core/memory/kept';

const climates = new WeakMap<World, WorldClimate>();
export const heldClimate = (w: World) => climates.get(w);
export function keepClimate(w: World, made: WorldClimate) {
  climates.set(w, keepHere(made));
  return made;
}
export function* climateOverSteps(w: World, p: Planet): Generator<void, WorldClimate> {
  const had = climates.get(w);
  if (had) return had;
  const high = groundRelief(w, 0);
  return keepClimate(w, yield* climateUnderSteps(p, w.radiusM, d => high([...d])));
}
export const climateOver = (w: World, p: Planet): WorldClimate => atOnce(climateOverSteps(w, p));
