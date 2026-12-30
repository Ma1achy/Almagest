import type { NebulaGiver } from './contract';
import { NEBULA_FORM } from './contract';
import type { NebulaStore } from './store';

// source: e0d9805e3 kinds/nebula/pn-gpu.ts: rms and outer radius over the catalogue radius until the map says better
export const PLAIN_RMS = .85;
// source: e0d9805e3 kinds/nebula/pn-gpu.ts: blurred over a pixel its light reaches 2.74 of them
export const PIXEL_REACH = 2.74;

export const reachM = ({ map, radiusM }: NebulaGiver) => radiusM * (map?.reach ?? 1);

export function nebulaRows(giver: NebulaGiver, store: NebulaStore, emitterId: number, bits: (word: number) => number): number[] {
  const { map, stir, centreM, frame, radiusM, phase, groupsWSr } = giver;
  const gridM = reachM(giver), first = store.at(map?.texels), eddies = store.at(stir);
  const shown = map && first !== undefined;
  return [
    ...centreM, gridM,
    bits(first ?? 0), bits(map?.form ?? NEBULA_FORM.filled), bits(frame), bits(emitterId),
    gridM, shown ? map.rms / map.reach : PLAIN_RMS, radiusM / gridM, bits(eddies ?? 0),
    shown ? map.n : 0, shown ? map.m : 0, shown && map.coarse ? 1 : 0, eddies === undefined ? 0 : 1,
    ...phase, 0,
    0, 0, 0, 0,
    ...groupsWSr.flatMap(group => [...group.map(wattsSr => wattsSr / gridM ** 3), 0]),
  ];
}
