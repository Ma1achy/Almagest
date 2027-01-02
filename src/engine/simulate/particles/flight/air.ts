import type { Vector3 } from '../../../../core/math/vec';
import { pressurePerDensityM2S2 } from '../../../../core/physics/matter/gas-scale';
import { failed, succeeded } from '../../../../core/result';
import type { Weather } from '../../../../makers/land/weather/gives';
import type { WeatherSample } from '../../../../makers/land/weather/sky/column';
import { inParticleFrame } from '../../../../makers/shared/particles/birth';
import type { ParticleWindField } from '../../../../makers/shared/particles/types';
import type { Answer } from '../../../../universe/address/faces';

export interface ParticleAir {
  air: WeatherSample;
  fluidDensityKgM3: number;
  wind: ParticleWindField;
}

// source: particle_wind_at in law.wgsl expects a reference wind 10 m above the surface for the logarithmic profile.
const referenceM = 10;

export function particleAir(weather: Weather, gravityMS2: number, molarKgMol?: number) {
  return (direction: Vector3, cellM: number, heightM = referenceM): Answer<ParticleAir> => {
    const found = weather.at({ direction, cellM, heightM });
    if (!found.ok) return found;
    const air = found.value;
    let fluidDensityKgM3: number;
    if (molarKgMol !== undefined) fluidDensityKgM3 = air.pressurePa / pressurePerDensityM2S2(air.temperatureK, molarKgMol);
    else {
      const above = weather.at({ direction, cellM, heightM: heightM + cellM }, 'sustained');
      if (!above.ok) return above;
      // source: hydrostatic balance, pressure drop equals the weight of a column per area.
      fluidDensityKgM3 = (air.pressurePa - above.value.pressurePa) / (gravityMS2 * cellM);
    }
    if (!(fluidDensityKgM3 > 0 && Number.isFinite(fluidDensityKgM3))) return failed({ kind: 'part-not-in-yet', what: 'local air density' });
    const { velocityMS, frictionSpeedMS, unresolvedGustRmsMS, roughnessM } = air.wind;
    return succeeded({ air, fluidDensityKgM3, wind: { referenceWindMps: inParticleFrame(direction, velocityMS),
      frictionSpeedMS, gustAmplitudeMps: unresolvedGustRmsMS, roughnessLengthM: heightM === referenceM ? roughnessM : 0 } });
  };
}
