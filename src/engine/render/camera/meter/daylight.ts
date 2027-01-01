import type { Sphere } from '../../../simulate/worlds/scene';

// source: Haurwitz (1945), Insolation in relation to cloudiness and cloud density, J. Meteor. 2, 154: under a clear sky level ground gets 1098 cos z exp(-.057 / cos z) W/m2, of 1361 W/m2 cos z above the air
const [CLEAR_WM2, SLANT, SUN_WM2] = [1098, .057, 1361];
const EARTH_COLUMN_KG_M2 = 101325 / 9.80665;
// source: ESTIMATE, dust throws most of what it takes from the sun on towards the ground, and a sixth of it is lost there
const DUST_LOSS = 1 / 6;

function throughAir({ air, gravity }: Pick<Sphere, 'air' | 'gravity'>, sunUp: number): number {
  if (!air || !(sunUp > 0)) return 1;
  const columns = air.pressurePa / (gravity ?? 9.80665) / EARTH_COLUMN_KG_M2;
  return Math.exp(-columns * (Math.log(SUN_WM2 / CLEAR_WM2) + SLANT / sunUp) - DUST_LOSS * air.dust.depth / sunUp);
}

export interface EyeOverGround { readonly body: Pick<Sphere, 'air' | 'gravity'>; readonly sunUp: number; readonly farRadii: number; readonly ground: number }

// source: OURS, the share of its sun's light that a white card gets, lying level on the best lit ground between the eye and its horizon
export function litShare({ body, sunUp, farRadii, ground }: EyeOverGround): number {
  const horizon = Math.acos(Math.min(1, 1 / Math.max(1, farRadii))), zenith = Math.acos(Math.min(1, Math.max(-1, sunUp)));
  const best = Math.max(0, Math.cos(Math.max(0, zenith - horizon)));
  return best * (1 + ground * (throughAir(body, best) - 1));
}

// source: cloud/land-kinds terrain/exposure.ts, meters are set to about 12 % and the card reflects 18 %; under a low sun the card is tilted half-way to it
const CARD = 1.5, TILTED = .5;
// the light a white card held at the place sends back, over that above the air; a scene that is exposed by it says so in `exposed`, which worldMeter keeps before it reads any picture
export const cardHeld = (beam: number, sine: number, sky: number) => (beam * Math.max(sine, TILTED) + sky) / Math.PI / CARD;
