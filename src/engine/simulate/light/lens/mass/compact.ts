import { broken } from '../../../../../core/result';
import { bend, positive } from './fields';
import { integrate } from '../../../../../core/math/integration/quadrature';

export const gravitationalRadiusKpc = (massSolar: number) => positive(massSolar) * bend / 4;
export const criticalImpactM = 3 * Math.sqrt(3);

export function shadowAngle(observerRadiusM: number) {
  if (!(observerRadiusM > 3)) broken('Static observer must be outside the photon sphere', RangeError);
  return Math.asin(criticalImpactM * Math.sqrt(1 - 2/observerRadiusM) / observerRadiusM);
}

export function schwarzschild(impactM: number) {
  if (!(impactM >= 0 && Number.isFinite(impactM))) broken('Invalid impact', RangeError);
  if (impactM < criticalImpactM) return { status: 'captured' } as const;
  if (impactM === criticalImpactM) return { status: 'critical' } as const;

  const rhs = (impactM-criticalImpactM)/impactM * (1+criticalImpactM/impactM);
  let lo = 0, hi = 1;
  for (let i = 0; i < 60; i++) {
    const e = (lo+hi)/2;
    const below = rhs < .5 ? e*e*(3-2*e) < rhs : (1-e)**2*(1+2*e) > (criticalImpactM/impactM)**2;
    if (below) lo = e;
    else hi = e;
  }
  const e = (lo+hi)/2;
  const q = 1 / (impactM * Math.sqrt((1+2*e)/3));
  const angle = integrate(v => {
    const t = 1-v*v;
    const flat = Math.sqrt(1+t);
    const curved = Math.sqrt(2*e + v*v*(6*q-1-2*q*v*v));
    return [8*q*(1+t+t*t)/(flat*curved*(flat+curved))];
  }, 0, 1)[0]!;
  return { status: 'escaped', closestM: 1/q, angle } as const;
}

export function kerrBoundary(spin: number, inclination: number, azimuth: number) {
  if (!(Math.abs(spin) < 1 && inclination >= 0 && inclination <= Math.PI && Number.isFinite(azimuth))) {
    broken('Invalid Kerr spin or angle', RangeError);
  }
  const c = Math.cos(azimuth), s = Math.sin(azimuth);
  if (spin === 0) return { x: criticalImpactM*c, y: criticalImpactM*s, orbitM: 3 };
  const offset = spin * Math.sin(inclination);
  const gap = Math.sqrt(1-spin*spin);
  let lo = 1+gap, hi = 5;
  for (let i = 0; i < 60; ++i) {
    const r = (lo+hi)/2;
    const delta = (r-1-gap)*(r-1+gap);
    const x = 2*r*Math.sqrt(delta)/(r-1)*c - offset;
    if (r*r + spin*spin - 2*r*delta/(r-1) + offset*x > 0) lo = r;
    else hi = r;
  }
  const r = (lo+hi)/2;
  const radius = 2*r*Math.sqrt((r-1-gap)*(r-1+gap))/(r-1);
  return { x: radius*c - offset, y: radius*s, orbitM: r };
}
