import { exp } from '../../../core/math/det';
import { PANE_M, windowLight } from '../../../core/physics/matter/substances/glass';
import type { HabitatBase } from '../anywhere/design';

// source: Beer–Lambert absorption through the town glass design. A lens feeds the pane through a second piece of glass.
// source: the visible band at 550 nm is the photopic reference used here.
const visible = windowLight.wavelengthUm.indexOf(0.55);
export function windowTransmission(collector: HabitatBase['collector'], wallM: number): number {
  if (collector === 'lamps') return 0;
  const thicknessM = Math.max(PANE_M, wallM) + (collector === 'lens' ? PANE_M : 0);
  return exp(-windowLight.lossPerM[visible]! * thicknessM);
}
