import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Inventory } from '../../../../universe/elements';
import { smooth } from '../../../../universe/systems/chance';
import type { Moment } from '../../../../universe/time/clock';

export interface Eruption {
  way: Vector3;
  along: Vector3;
  nose: number;
  wide: number;
  deep: number;
  mass: number;
  shock: number;
  seed: number;
  top: number;
  rope: number;
  twist: number;
  core: number;
}

export interface StarLook {
  elements?: Inventory;
  seed: number;
  gravity: number;
  day: number;
  axes: number[];
  mask?: [number, number];
  thrown?: Eruption;
  flare?: number;
  cycle?: number;
  since?: Moment;
  deep?: true;
}

// source: Berdyugina 2005 as cloud/stars-look-3 has it (250 K on coolest stars, 1700 K on the Sun)
export function spotLight(kelvin: number): [umbra: number, penumbra: number] {
  const d = 250 + 1450 * smooth(2600, 5800, kelvin);
  return [(1 - d / kelvin) ** 4, (1 - .26 * d / kelvin) ** 4];
}
