import type { GroundCauses } from '../../../makers/land/surface';
import { derive, LIQUID, WORLDS, type World as Climate } from '../../../makers/land/history/world';
import { molar, wet } from '../living/record';
import type { Land } from './relief';
import { painted } from './made';

export interface Forcing {
  pressurePa: number;
  temperatureK: number;
  molarKg: number;
  dayS: number;
  starK: number;
  fluxWm2: number;
  tideWm2: number;
}

export function natural(land: Land, forcing: Forcing): Land {
  return { ...land, forcing, close: !land.made || !painted(land.made) };
}

export function climateOf(land: Pick<Land, 'gravity' | 'oldestGyr' | 'planet' | 'forcing'>): Climate {
  const p = land.planet, sky = land.forcing;
  const age = land.oldestGyr * 1e9;
  if (!p && !sky) return { ...WORLDS.mars!, g: land.gravity, age };
  const sea = p && wet(p);
  // source: history/world.ts derive, living/of-body.ts pastOf (solar constant in W/m²).
  const climate = derive({
    temperatureK: sky?.temperatureK ?? p!.warmth,
    g: land.gravity, age, day: sky?.dayS ?? p!.day,
    p: sky?.pressurePa ?? p!.pressure, mu: sky?.molarKg ?? molar(p!.gases),
    star: sky?.starK ?? p?.past?.star ?? 5772,
    sun: sky ? sky.fluxWm2 / 1361 : p?.past?.light ?? (p!.warmth / 288) ** 4,
    liquid: sea ? LIQUID.water : null, o2: p?.gases.o2, life: (p?.gases.o2 ?? 0) > .02 ? 1 : 0,
  });
  climate.heat += sky?.tideWm2 ?? 0;
  return climate;
}

export function causesOf(land: Land, rock: GroundCauses['rock'] = 'basalt'): GroundCauses {
  const made = land.made;
  const ageGyr = typeof made === 'object' && 'grown' in made ? made.age : land.oldestGyr;
  const climate = climateOf({ ...land, oldestGyr: ageGyr });
  return {
    seed: land.seed, climate, rock, water: land.planet?.water ?? 0, gravityMS2: land.gravity,
    ageGyr, pressurePa: climate.p, heatWm2: climate.heat,
  };
}
