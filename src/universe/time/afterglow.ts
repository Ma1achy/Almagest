import { firstLightRedshift } from '../../core/physics/cosmology';
import { succeeded, type Result } from '../../core/result';
import { cosmicInstantAt, momentAtCosmicGyr } from '../ages/cosmic-time';
import type { Common } from '../common';
import { cosmologyIn, type Cosmology } from '../cosmology';
import type { Moment } from './clock';
import type { TimeLimitFault } from './limit-words';

export interface FirstLight {
  readonly emitted: Moment;
  readonly emittedGyr: number;
  readonly radiusMpc: number;
  readonly observedTemperatureK: number;
}

export const firstLightEpoch = (law: Cosmology) => ({
  cosmicGyr: law.ageGyr(firstLightRedshift),
  etaMpc: law.etaMpc(firstLightRedshift),
});

export function firstLightAt(moment: Moment, how: Common): Result<FirstLight | null, TimeLimitFault> {
  const at = cosmicInstantAt(moment, how);
  if (!at.ok) return at;
  const law = cosmologyIn(how), emitted = firstLightEpoch(law);
  const radiusMpc = at.value.etaMpc - emitted.etaMpc;
  if (radiusMpc <= 0) return succeeded(null);
  // source: adiabatic expansion of the photon gas preserves a blackbody with temperature proportional to 1/a.
  const observedTemperatureK = law.numbers.firstLightKelvin / at.value.scaleFactor;
  return succeeded({ emitted: momentAtCosmicGyr(emitted.cosmicGyr, how), emittedGyr: emitted.cosmicGyr, radiusMpc, observedTemperatureK });
}
