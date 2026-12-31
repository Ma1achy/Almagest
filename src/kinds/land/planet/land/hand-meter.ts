import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { airMass } from '../../../../core/physics/light/air-mass';
import { dot, unit } from '../../../../core/math/vec';

type Stops = number;
export type MeteredAir = 'earth' | 'dusty';
// source: cloud/land-kinds planet-surfaces/air.ts, its beam and the light of its whole sky at eleven heights of the Sun, each over the light above the air
const CLEAR: Readonly<Record<MeteredAir, { depth: number; sky: number }>> = { earth: { depth: .121, sky: .057 }, dusty: { depth: .131, sky: .064 } };
const SKY_POWER = .36;
// source: cloud/land-kinds terrain/exposure.ts, meters are set to about 12 % and the card reflects 18 %; under a low sun the card is tilted half-way to it
const CARD = 1.5, TILTED = .5;
// source: cloud/land-kinds terrain/exposure.ts curve against the film of landforms, light for light at the middle grey
const SAME_GREY = 1.09;
// source: cloud/land-kinds lands/close.ts and lands/dry.ts, cloud/rock-look rock-look/scenes.ts
const ASKED: Readonly<Record<string, number>> = {
  'kind-slot-canyon': 9, 'kind-gypsum-dunes': .86, 'rock-ice-cave': 2, 'rock-wet-dry': .8,
  ...Object.fromEntries(['salt', 'glacier-ice', 'snow', 'old-snow'].flatMap(name => ['low', 'high'].map(sun => [`kind-m-${name}-${sun}`, .74]))),
};
export function handMetered(site: string, air: MeteredAir, eye: Vector3, sun: Vector3): Stops | undefined {
  const sine = dot(unit(eye), unit(sun)); if (!(sine > 0)) return undefined;
  const { depth, sky } = CLEAR[air], beam = Math.exp(-depth * airMass(Math.asin(sine) * 180 / Math.PI));
  return Math.log2(SAME_GREY * CARD * Math.PI * (ASKED[site] ?? 1) / (beam * Math.max(sine, TILTED) + sky * sine ** SKY_POWER));
}
