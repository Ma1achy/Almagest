import { lightSpeedKmS } from '../../../../../core/physics/cosmology/numbers';
import type { SolarMassPerKpc2 } from '../../../../../core/units';
import { broken } from '../../../../../core/result';
import { G } from '../../../../../core/physics/dynamics/units';
import type { Halo } from '../../../../../makers/cosmos/galaxy/physics/halo';

export const C = lightSpeedKmS;
export const bend = 4 * G / C ** 2;
export type Vec = readonly [number, number];
export type Matrix = readonly [xxPerKpc: number, xyPerKpc: number, yxPerKpc: number, yyPerKpc: number];
export interface Field {
  alpha: readonly [xRad: number, yRad: number];
  derivative: Matrix;
  sigma: SolarMassPerKpc2;
}
export type Lens = (position: Vec) => Field;
export const empty = (): Field => ({ alpha: [0, 0], derivative: [0, 0, 0, 0], sigma: 0 });

export function positive(x: number) {
  if (!Number.isFinite(x) || x <= 0) broken('Expected a finite positive lens parameter', RangeError);
  return x;
}

export function circular([x, y]: Vec, massInside: number, sigma: number): Field {
  const r2 = positive(x*x + y*y);
  const tangential = bend * massInside / r2;
  const delta = 2 * (Math.PI * bend * sigma - tangential) / r2;
  return {
    alpha: [tangential*x, tangential*y], sigma,
    derivative: [tangential + delta*x*x, delta*x*y, delta*x*y, tangential + delta*y*y],
  };
}

export function pointMass(mass: number): Lens {
  if (mass === 0) return empty;
  positive(mass);
  return p => circular(p, mass, 0);
}

export function sis(dispersion: number): Lens {
  if (dispersion === 0) return empty;
  const scale = positive(dispersion) ** 2 / (2 * G);
  return p => {
    const r = positive(Math.hypot(...p));
    return circular(p, 2 * Math.PI * scale * r, scale / r);
  };
}

function projection(x: number) {
  const t = (x - 1) * (x + 1);
  if (Math.abs(t) < .05) {
    let f = 0, h = 0;
    for (let k = 12; k >= 0; --k) {
      f = 1 / (2*k + 3) - t*f;
      h = 3 / (2*k + 5) - 1 / (2*k + 3) - t*h;
    }
    return { f, h, g: Math.log(x / 2) + 1 - t*f };
  }
  const s = Math.sqrt(Math.abs(t));
  const F = t > 0 ? Math.atan(s) / s : Math.acosh(1 / x) / s;
  const g = x < .5
    ? (Math.log(2 / x) * x*x / (1+s) + Math.log1p(-.5*x*x / (1+s))) / s
    : Math.log(x / 2) + F;
  return { f: (1 - F) / t, h: ((3+t)*F - 3) / (t*t), g };
}

export function nfw({ rs, rhoS }: { rs: number; rhoS: number }): Lens {
  const scale = 2 * positive(rhoS) * positive(rs);
  return p => {
    const { f, g } = projection(positive(Math.hypot(...p)) / rs);
    return circular(p, 2 * Math.PI * scale * rs**2 * g, scale * f);
  };
}

export function nfwParameters(halo: Halo) {
  return { rs: halo.rs, rhoS: 4 * halo.nfwDensity(halo.rs) };
}

export function hernquist({ mass, a }: { mass: number; a: number }): Lens {
  if (mass === 0) return empty;
  const scale = positive(mass) / (2 * Math.PI * positive(a)**2);
  return p => {
    const x = positive(Math.hypot(...p)) / a;
    const { f, h } = projection(x);
    return circular(p, mass * x*x * f, scale * h);
  };
}
