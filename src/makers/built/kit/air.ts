import { payloadKg } from '../../../core/physics/dynamics/buoyancy';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Support, VehicleRefusal, VehicleSite } from './parts';
import { bucklingPa } from './strain';

export interface AirSupport {
  readonly liftN: number;
  readonly attachedKg: number;
  readonly liftWorkW: number;
  readonly inducedDragN: number;
  readonly radiusM?: number;
  readonly burner?: { readonly heatW: number; readonly rangeM: number };
}

export function airSupport(
  support: Extract<Support, { kind: 'envelope' | 'wing' | 'rotor' }>,
  site: VehicleSite, massKg: number, airspeedMps: number, maxSpanM: number, speedMps: number,
): Result<AirSupport, VehicleRefusal> {
  const densityKgM3 = site.air?.densityKgM3;
  if (densityKgM3 === undefined || !Number.isFinite(densityKgM3) || densityKgM3 <= 0)
    return failed({ kind: 'refused-vehicle', law: 'air', says: 'This lifting surface needs an atmosphere.' });
  const weightN = site.gravityMS2 * massKg;
  if (support.kind === 'envelope') {
    const filling = support.filling;
    const maxRadiusM = Math.min(support.maxRadiusM, maxSpanM / 2);
    if (filling.kind === 'vacuum') {
      const gaugeM = support.skinKgM2 / filling.densityKgM3;
      const limitPa = bucklingPa(filling.youngPa, filling.poisson, gaugeM, maxRadiusM);
      if (limitPa < site.air!.pressurePa)
        return failed({ kind: 'refused-vehicle', law: 'buckling', says: 'Stiffen the evacuated envelope against the outside pressure.',
          actual: site.air!.pressurePa, limit: limitPa, unit: 'Pa' });
      const capacityKg = payloadKg(maxRadiusM, support.skinKgM2, densityKgM3);
      if (capacityKg < massKg)
        return failed({ kind: 'refused-vehicle', law: 'lift', says: 'Displace more gas than the mass of the rigid hull and its load.',
          actual: capacityKg, limit: massKg, unit: 'kg' });
      const displacedKg = payloadKg(maxRadiusM, 0, densityKgM3);
      return succeeded({ liftN: displacedKg * site.gravityMS2, attachedKg: displacedKg - capacityKg, radiusM: maxRadiusM, liftWorkW: 0, inducedDragN: 0 });
    }
    const ambientK = site.air?.temperatureK;
    if (filling.kind === 'heated-air' && (ambientK === undefined || !(ambientK > 0 && ambientK < filling.gasTemperatureK)))
      return failed({ kind: 'refused-vehicle', law: 'lift', says: 'A heated envelope needs a known air temperature below its operating gas temperature.' });
    // source: Ideal gas law at equal pressure and gas composition inside and outside the open envelope.
    const gasDensityKgM3 = filling.kind === 'light-gas' ? filling.densityKgM3 : densityKgM3 * ambientK! / filling.gasTemperatureK;
    const contrastKgM3 = densityKgM3 - gasDensityKgM3;
    const capacityKg = payloadKg(maxRadiusM, support.skinKgM2, contrastKgM3);
    if (capacityKg < massKg)
      return failed({ kind: 'refused-vehicle', law: 'lift', says: 'The largest envelope the workshop can make cannot lift the load.',
        actual: capacityKg, limit: massKg, unit: 'kg' });
    let lowM = 0;
    let highM = maxRadiusM;
    for (let step = 0; step < 52; step++) {
      const radiusM = (lowM + highM) / 2;
      if (payloadKg(radiusM, support.skinKgM2, contrastKgM3) < massKg) lowM = radiusM;
      else highM = radiusM;
    }
    const attachedKg = payloadKg(highM, 0, gasDensityKgM3) +
      payloadKg(highM, 0, contrastKgM3) - payloadKg(highM, support.skinKgM2, contrastKgM3);
    const heatW = filling.kind === 'heated-air' ? 4 * Math.PI * highM ** 2 * filling.heatLossWM2 : 0;
    if (filling.kind === 'heated-air' && heatW > filling.burnerW)
      return failed({ kind: 'refused-vehicle', law: 'power', says: 'The burner cannot replace the heat lost from this envelope.',
        actual: heatW, limit: filling.burnerW, unit: 'W' });
    const burner = filling.kind === 'heated-air' ? { heatW, rangeM: filling.heatStoreJ / heatW * speedMps } : undefined;
    return succeeded({ liftN: payloadKg(highM, 0, densityKgM3) * site.gravityMS2, attachedKg, radiusM: highM, liftWorkW: 0, inducedDragN: 0, burner });
  }

  if (support.kind === 'wing') {
    // source: NASA Glenn, lift equation and quadratic induced drag polar with C_L at the required lift.
    const pressurePa = 0.5 * densityKgM3 * airspeedMps ** 2;
    const liftN = pressurePa * support.areaM2 * support.liftCoefficient;
    if (!(airspeedMps > 0) || liftN < weightN)
      return failed({ kind: 'refused-vehicle', law: 'lift', says: 'The wing stalls at the requested speed with this load.',
        actual: liftN, limit: weightN, unit: 'N' });
    const inducedDragN = support.inducedDragFactor * weightN ** 2 / (pressurePa * support.areaM2);
    return succeeded({ liftN, attachedKg: 0, inducedDragN, liftWorkW: 0 });
  }

  // source: Rankine–Froude actuator disk momentum theory, induced hover power divided by rotor figure of merit.
  const liftWorkW = weightN * Math.sqrt(weightN / (2 * densityKgM3 * support.areaM2)) / support.figureOfMerit;
  return succeeded({ liftN: weightN, attachedKg: 0, inducedDragN: 0, liftWorkW });
}
