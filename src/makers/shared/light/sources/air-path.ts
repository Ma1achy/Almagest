import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import type { SpectralBand } from '../../../../core/physics/light/spectrum/bands';
import { succeeded, type Result } from '../../../../core/result';
import { airTakes, airScaleM } from '../adapters/air';
import type { Vec3 } from '../records';
import type { PlaceSourcesQuery } from './records';
import { exp, expm1 } from '../../../../core/math/det';
import { dot, len, sub, unit, type Vector3 } from '../../../../core/math/vec';

// source: line integral of an isothermal exponential density between two heights in a plane-parallel atmosphere.
export function airPath(fromM: Vector3, eyeM: Vector3, scaleM: number, climbM = len(eyeM) - len(fromM)) {
  const to = sub(eyeM, fromM), distanceM = len(to);
  const rise = Math.max(0, climbM) / scaleM;
  const share = -expm1(-rise);
  return { columns: distanceM / scaleM * (rise ? share / rise : 1), full: share === 1, toEye: distanceM ? unit(to) : to };
}

interface ThroughAir { trans: number; scatterShare: number }

export function throughAir(query: PlaceSourcesQuery, band: SpectralBand, fromM: Vec3, toM: Vec3,
  incomingDir: Vec3): Result<ThroughAir, LightFault> {
  const { airAbove, observerBodyCenterM: centreM } = query;
  if (!airAbove) return succeeded({ trans: 1, scatterShare: 0 });
  function fullColumn(observerAltitudeM: number, zenithCosine: number): Result<ThroughAir, LightFault> {
    const slant = airTakes({ ...airAbove!, observerAltitudeM, zenithCosine }, band);
    return slant.ok ? succeeded({ trans: slant.value.letThrough, scatterShare: slant.value.spread }) : slant;
  }
  if (!centreM) return fullColumn(airAbove.observerAltitudeM, dot(incomingDir, query.observerNormal ?? [0, 0, 1]));
  const a = sub(fromM, centreM), b = sub(toM, centreM);
  const low = len(a) < len(b) ? a : b;
  const observerAltitudeM = airAbove.observerAltitudeM + (len(low) - len(sub(query.observerPositionM, centreM)));
  const { columns, full, toEye } = airPath(low, low === a ? b : a, airScaleM(airAbove));
  if (full) return fullColumn(observerAltitudeM, dot(unit(low), toEye));
  const vertical = airTakes({ ...airAbove, observerAltitudeM, zenithCosine: 1 }, band);
  if (!vertical.ok) return vertical;
  return succeeded(finiteColumn(vertical.value.opticalDepth, columns, vertical.value.spread));
}

// source: Beer-Lambert transmission and the scattering share of the extinguished power.
export function finiteColumn(opticalDepth: number, columns: number, spread: number): ThroughAir {
  const depth = opticalDepth * columns;
  return { trans: exp(-depth), scatterShare: depth ? spread * expm1(-depth) / expm1(-opticalDepth) : 0 };
}
