import type { WorldClimate } from '../../climate';
import { groundRelief, type World } from '../land/ground/relief';
import { climateUnder } from './globe';
import type { Planet } from './record';

const climates = new WeakMap<World, WorldClimate>();
export const heldClimate = (w: World) => climates.get(w);
export function keepClimate(w: World, made: WorldClimate) {
  climates.set(w, made);
  return made;
}
export function climateOver(w: World, p: Planet): WorldClimate {
  const had = climates.get(w);
  if (had) return had;
  const high = groundRelief(w, 0);
  return keepClimate(w, climateUnder(p, w.radiusM, d => high([...d])));
}
