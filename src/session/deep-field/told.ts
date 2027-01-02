import { BoundedMap } from '../../core/memory/cache';
import type { WorldClimate } from '../../makers/land/climate';
import type { Crust } from '../../makers/land/planet-sites/living/crust';
import type { WorldLand } from '../../makers/land/planet-sites/living/gives';

export const CRUST = 'world crust', DRY_CLIMATE = 'dry climate', LAND_TOPIC = 'world land';
export interface PartNote { key: string; part: Crust | WorldClimate }
export interface LandNote { readonly of: string; readonly land: WorldLand }
export const crusts = new BoundedMap<string, Crust>(2), climates = new BoundedMap<string, WorldClimate>(2);
// source: near.ts, four worlds a hand
export const lands = new BoundedMap<string, WorldLand>(4);

export function takePart(topic: string, { key, part }: PartNote) {
  if (topic === CRUST) crusts.set(key, part as Crust);
  else climates.set(key, part as WorldClimate);
}
export const takeLand = ({ of, land }: LandNote): void => { lands.set(of, land); };
