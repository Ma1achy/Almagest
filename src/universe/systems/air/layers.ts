import { atmosphere } from './atmosphere';
import { seawater } from './seawater';
import { elements, emptyInventory } from '../../elements';
import { waterHydrogen } from '../orbits/condensation';
import type { Body, Make } from '../record';
import { seaAir } from './sea';
import type { retain } from '../discs/ingredients';

export const layers = ['core', 'mantle', 'crust', 'sea', 'air'] as const;
export type Layer = typeof layers[number];

export function differentiate(body: Body, retained: ReturnType<typeof retain>, ageGyr: number,
  past: { world: number; light: number }) {
  const { core, mantle: deep, crust, envelope, ...mix } = retained;
  const climate = body.make === 'sea' ? seaAir(past, ageGyr) : undefined;
  const { air, pressurePa, gases } = atmosphere(body, deep, mix.gas, envelope, climate?.gases);
  const mantle = { ...deep };
  if (pressurePa) for (const e of elements) mantle[e] -= air[e];
  const sea = emptyInventory();
  if (body.make === 'sea') {
    const water = Math.min(mix.water, mantle.H / waterHydrogen, mantle.O / (1 - waterHydrogen));
    sea.H = Math.min(mantle.H, water * waterHydrogen);
    sea.O = Math.min(mantle.O, water * (1 - waterHydrogen));
    mantle.H -= sea.H;
    mantle.O -= sea.O;
  }
  const ocean = seawater(sea, crust, mantle, gases, pressurePa, body.warmth, ageGyr);
  const layers = ocean ? { core, mantle: ocean.mantle, crust: ocean.crust, sea: ocean.sea, air } : { core, mantle, crust, sea, air };
  return { ...mix, layers, gases, climate, pressurePa, solution: ocean?.solution };
}
export type PlanetMix = ReturnType<typeof differentiate>;

export function setLayers(body: Body, retained: ReturnType<typeof retain>, ageGyr: number, past: { world: number; light: number },
  surfaceAt: (pressurePa: number) => Make, warmthAt: (surface: Make, pressurePa: number) => number): Body {
  for (;;) {
    body.mix = differentiate(body, retained, ageGyr, past);
    body.air = body.mix.pressurePa;
    const surface = surfaceAt(body.air);
    const warmth = surface === body.make && surface !== 'sea' ? body.warmth : warmthAt(surface, body.air);
    if (surface === body.make && warmth === body.warmth) return body;
    body.make = surface;
    body.warmth = warmth;
  }
}
