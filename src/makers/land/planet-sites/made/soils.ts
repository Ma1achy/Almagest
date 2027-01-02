import { broken } from '../../../../core/result';
import type { Colour } from '../../surfaces/colour';
import type { Material } from '../../surfaces/materials';

// source: surface classes used by Colour.ground in planet-land-2, grouped by the eight ground recipes.
const classes = {
  limestone: ['limestone'],
  granite: ['granite'],
  basalt: ['basalt'],
  shale: ['shale', 'redRock'],
  soil: ['soil', 'gravel'],
  'dune sand': ['sand'],
  leaves: ['grass', 'dryGrass', 'forest'],
  snow: ['snow', 'oldSnow', 'blueIce'],
} satisfies Record<string, Material[]>;

export const soilNames = Object.keys(classes);

export function soilMixture(mats: Colour['mats']) {
  const slots = new Map<Float64Array, number>();
  Object.values(classes).forEach((group, index) => {
    for (const name of group) {
      const material = mats[name];
      if (material) slots.set(material, index);
    }
  });
  const shares = new Float32Array(soilNames.length);
  const cover = (material: Float64Array, area: number) => {
    if (area === 0) return;
    const slot = slots.get(material);
    if (slot === undefined) return broken('Give every exposed soil a ground recipe');
    for (let i = 0; i < shares.length; i++) shares[i]! *= 1 - area;
    shares[slot]! += area;
  };
  return { shares, cover };
}
