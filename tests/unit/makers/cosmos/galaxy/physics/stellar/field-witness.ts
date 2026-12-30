import { SCENE_RD } from '../../../../../../../src/core/physics/dynamics/units';
import { buildGalaxyStructureContext } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { NearField } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/near/starfield';
import { fieldInput } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/near/population';
import type { ProceduralGalaxyParams } from '../../../../../../../src/makers/cosmos/galaxy/types';

export const liveField = (p: ProceduralGalaxyParams) => new NearField(fieldInput(buildGalaxyStructureContext(p)), () => 1);

export function scanDisc(field: NearField, lo: number, hi: number, witness: (old: number, middle: number, phi: number, radius: number) => void) {
  const rings = 12, sectors = 128;
  for (let i = 0; i < rings; i++) {
    const radius = lo + (hi - lo) * (i + .5) / rings;
    for (let j = 0; j < sectors; j++) {
      const phi = 2 * Math.PI * (j + .5) / sectors;
      const [old, middle] = field.density(radius * Math.cos(phi), radius * Math.sin(phi), 0);
      witness(old * radius, middle * radius, phi, radius);
    }
  }
}

export function outerFirstHarmonic(field: NearField) {
  let re = 0, im = 0, total = 0;
  scanDisc(field, 2 * SCENE_RD, 3.5 * SCENE_RD, (old, middle, phi) => {
    const light = old + middle;
    re += light * Math.cos(phi);
    im += light * Math.sin(phi);
    total += light;
  });
  return 2 * Math.hypot(re, im) / total;
}

export function fieldDifference(reference: NearField, changed: NearField) {
  let change = 0, total = 0;
  scanDisc(reference, SCENE_RD, 5 * SCENE_RD, (old, middle, phi, radius) => {
    const [nextOld, nextMiddle] = changed.density(radius * Math.cos(phi), radius * Math.sin(phi), 0);
    change += Math.abs(nextOld * radius - old) + Math.abs(nextMiddle * radius - middle);
    total += old + middle;
  });
  return change / total;
}
