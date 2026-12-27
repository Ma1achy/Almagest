import { emptyInventory } from '../../elements';
import type { BirthDisc } from '../orbits/birth-disc';
import { freezeK, type Condensate } from '../orbits/condensation';
import { lineKey } from './fronts';

export function sourceShare(disc: BirthDisc, radiusAu: number, delivered: number, phase: Condensate) {
  const local = radiusAu >= disc[lineKey(phase)] ? 1 : 0;
  return radiusAu >= disc.waterLineAu ? local : local * (1 - delivered) + disc.outer[phase] * delivered;
}

export function molecularIce(disc: BirthDisc, radiusAu: number, delivered: number, temperatureK: number) {
  const frozen = (phase: Condensate) => temperatureK <= freezeK[phase] ? sourceShare(disc, radiusAu, delivered, phase) : 0;
  const ammonia = frozen('ammonia'), co2 = frozen('co2'), co = frozen('co'), methane = frozen('methane');
  return {
    C: disc.co2.C * co2 + disc.co.C * co + disc.methane.C * methane,
    N: disc.ammonia.N * ammonia + disc.nitrogen.N * frozen('nitrogen'),
    O: disc.co2.O * co2 + disc.co.O * co,
    H: disc.ammonia.H * ammonia + disc.methane.H * methane,
    co: (disc.co.C + disc.co.O) * co,
  };
}

export function grainsAt(disc: BirthDisc, radiusAu: number, delivered = 0) {
  const share = (phase: Condensate) => sourceShare(disc, radiusAu, delivered, phase);
  const grains = radiusAu >= disc.rockLineAu ? { ...disc.rock } : emptyInventory();
  const soot = share('soot'), water = share('water'), ice = molecularIce(disc, radiusAu, delivered, 0);
  grains.S = disc.sulphide.S * share('sulphide');
  grains.C = disc.soot.C * soot + ice.C;
  grains.N = disc.soot.N * soot + ice.N;
  grains.O += disc.water.O * water + ice.O;
  grains.H = disc.water.H * water + ice.H;
  return { grains, ice };
}
