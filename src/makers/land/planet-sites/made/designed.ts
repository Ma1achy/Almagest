import { broken } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import type { Maker, designedMakers } from '../../local-ground/makers';
import type { PlacedLand } from './placed';

type Makers = typeof designedMakers;
let held: Makers | undefined;
export const holdMakers = (makers: Makers) => { held = makers; };
// source: OURS, the makers of designed places bring whole towns, woods and alien peoples with them, which the land of a world without such a place never asks for
export const makersOfPlaces = (): Makers => held ?? broken('Load the makers of designed places before the ground of one is made');

const load = () => import('../../local-ground/makers');
export function makersFor(land?: { readonly place?: Pick<PlacedLand, 'maker'> } | null): Promise<void> | undefined {
  const maker = land?.place?.maker;
  return maker === undefined || held?.makerHere(maker) ? undefined : load().then(({ makerSoon }) => makerSoon(maker));
}
export function placeHere(maker: Maker, onHere?: () => void): boolean {
  if (held) return held.makerHere(maker, onHere);
  const coming = load();
  if (onHere) heard(coming.then(onHere), 'The makers of designed places');
  else heard(coming, 'The makers of designed places');
  return false;
}
