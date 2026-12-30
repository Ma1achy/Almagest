import { pow } from '../../math/det';

// source: IERS nominal Earth angular velocity, rad/s.
export const earthSpinRadS = 7.292115e-5;

// source: convective storm shower cell areal fraction (whole-weather census.rs).
export const showerCover = 0.04;

// source: Kaspi & Showman 2015 rotation scaling. The climate solver limits its approximation to 7–85 degrees.
export function hadleyEdgeRad(spinRadS: number): number {
  const rate = Math.abs(spinRadS) / earthSpinRadS;
  const degrees = rate === 0 ? 85 : Math.min(85, Math.max(7, 30 * pow(rate, -0.4)));
  return degrees * Math.PI / 180;
}
